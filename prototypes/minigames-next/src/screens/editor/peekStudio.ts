// Full-screen DOM video preview studio for the owner: browse archive videos with left/right arrows,
// scrub a visual filmstrip timeline, select/split/splice 1..6 moments (up to 12 s total), preview
// the spliced loop with live blur, and save a custom WebP sprite sheet for the chests & cards.
import { setRenderPaused } from "../../core/loop";
import { popOverlay, pushOverlay } from "../../core/nav";
import { haptic } from "../../core/telegram";
import { editorLook } from "../../design/parts/editor";
import {
  admin, PEEKS_PATH, wording,
  type PeekClip, type PeekCounts, type PeekFilter, type PeekItem, type PeekLimits, type PeeksList,
} from "../../services/admin";
import {
  addClip, clipProblem, DEFAULT_LIMITS, defaultClips, formatSec, removeClip, sanitizeClips, spliceNext, splitClip, totalDuration,
} from "../../services/peekClips";
import { installEditorStyles } from "../../ui/dom/editorStyles";
import { el, errBox, tk } from "../../ui/dom/parts";
import { button, ui } from "../../ui/dom/sheet";
import { installDomStyles } from "../../ui/dom/styles";
import { one } from "./fmt";
import { createTimeline } from "./peekTimeline";

const P = editorLook.peekCss;
const FILTERS: { id: PeekFilter; text: string }[] = [
  { id: "all", text: "editor.pkFilterAll" },
  { id: "auto", text: "editor.pkFilterAuto" },
  { id: "manual", text: "editor.pkFilterManual" },
  { id: "missing", text: "editor.pkFilterMissing" },
  { id: "off", text: "editor.pkFilterOff" },
];
const OVERLAY_ID = "peek-studio";
let activeClose: (() => void) | null = null;

/** Closes an open video preview studio (called on Editor.leave() or before re-opening). */
export function closePeekStudio(): void {
  activeClose?.();
}

function matchesFilter(it: PeekItem, f: PeekFilter): boolean {
  if (f === "all") return true;
  if (f === "manual") return it.state === "ready" && it.manual;
  if (f === "auto") return it.state === "ready" && !it.manual;
  if (f === "off") return it.state === "off";
  return it.state !== "ready" && it.state !== "off";
}

export function openPeekStudio(initialFilter: PeekFilter, onCounts?: (c: PeekCounts) => void): void {
  activeClose?.();
  installDomStyles();
  installEditorStyles();
  setRenderPaused(true);

  let filter: PeekFilter = initialFilter;
  let ids: number[] = [];
  let limits: PeekLimits = DEFAULT_LIMITS;
  let index = 0;
  let item: PeekItem | null = null;
  let clips: PeekClip[] = [];
  let active = 0;
  let blur = DEFAULT_LIMITS.blur_default;
  let splicing = false;
  let wantSplice = false;
  let spliceIdx = 0;
  let spliceRaf = 0;
  let seekRaf = 0;
  let pendingSeek: number | null = null;
  let stageW: number = P.stageMax;
  let busy = false;
  let reqSeq = 0;
  let closed = false;
  let toastTimer = 0;

  const root = el("section", "pk-root");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  const wrap = el("div", "pk-wrap");

  // Top bar (fixed 3-column grid so title stays centered whether thumb is shown or hidden)
  const top = el("div", "pk-top");
  const backBtn = el("button", "dm-icon", "←");
  backBtn.type = "button";
  backBtn.setAttribute("aria-label", tk("page.back"));
  const titleEl = el("div", "pk-title", tk("editor.pkStudioTitle"));
  const thumbSlot = el("div", "pk-slot");
  const savedThumb = el("canvas", "pk-saved-thumb");
  savedThumb.width = P.thumbSize;
  savedThumb.height = P.thumbSize;
  savedThumb.hidden = true;
  thumbSlot.append(savedThumb);
  top.append(backBtn, titleEl, thumbSlot);

  // Filter chips
  const filterBar = el("div", "pk-filters");
  const chipBtns = FILTERS.map((f) => {
    const b = el("button", "pk-chip", tk(f.text));
    b.type = "button";
    b.dataset.id = f.id;
    b.addEventListener("click", () => {
      if (busy || filter === f.id) return;
      haptic("press");
      filter = f.id;
      void loadList();
    });
    filterBar.append(b);
    return b;
  });

  // Video switcher: ◀  Видео №589 (1 из 480)  ▶
  const nav = el("div", "pk-nav");
  const prevBtn = el("button", "dm-icon", "◀");
  prevBtn.type = "button";
  prevBtn.setAttribute("aria-label", tk("editor.pkPrev"));
  const nextBtn = el("button", "dm-icon", "▶");
  nextBtn.type = "button";
  nextBtn.setAttribute("aria-label", tk("editor.pkNext"));
  const infoBox = el("div", "pk-info");
  const idLabel = el("div", "pk-id", "—");
  const badgeLabel = el("div", "pk-badge", "");
  infoBox.append(idLabel, badgeLabel);
  nav.append(prevBtn, infoBox, nextBtn);

  // Square 1:1 video stage
  const stageRow = el("div", "pk-stage-row");
  const stage = el("div", "pk-stage");
  const video = el("video", "pk-video");
  video.playsInline = true;
  video.muted = true;
  video.preload = "auto";
  const stageMsg = el("div", "pk-msg", tk("editor.pkLoading"));
  stage.append(video, stageMsg);
  const timeRow = el("div", "pk-time-row");
  const timeLabel = el("span", "pk-time", "0:00.0 / 0:00.0");
  const spliceBtn = button(tk("editor.pkSplice"), "violet", false);
  timeRow.append(timeLabel, spliceBtn);
  stageRow.append(stage, timeRow);

  // Toast pill inside .pk-root so feedback is always visible over the opaque studio
  const toastEl = el("div", "pk-toast");
  toastEl.hidden = true;
  const showToast = (text: string): void => {
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.hidden = false;
    toastTimer = window.setTimeout(() => void (toastEl.hidden = true), P.toastMs);
  };

  // Renders only cell (0, 0) of the WebP sprite sheet into the 44x44 canvas thumbnail
  let thumbUrl = "";
  const paintThumb = (url: string | null): void => {
    if (!url) {
      thumbUrl = "";
      savedThumb.hidden = true;
      return;
    }
    if (url === thumbUrl) return;
    thumbUrl = url;
    const img = new Image();
    img.onload = () => {
      if (closed || thumbUrl !== url) return;
      const ctx = savedThumb.getContext("2d");
      if (!ctx) return;
      const cell = Math.min(P.thumbCell, img.naturalWidth, img.naturalHeight);
      ctx.clearRect(0, 0, savedThumb.width, savedThumb.height);
      ctx.drawImage(img, 0, 0, cell, cell, 0, 0, savedThumb.width, savedThumb.height);
      savedThumb.hidden = false;
    };
    img.onerror = () => void (savedThumb.hidden = true);
    img.src = url;
  };

  const scheduleSeek = (t: number): void => {
    pendingSeek = t;
    updateTime(t);
    if (seekRaf) return;
    seekRaf = requestAnimationFrame(() => {
      seekRaf = 0;
      if (pendingSeek !== null && video.readyState >= 1) video.currentTime = pendingSeek;
      pendingSeek = null;
    });
  };

  // Timeline & editing controls
  const panel = el("div", "pk-panel");
  const timeline = createTimeline({
    onSelect(next, nextActive) {
      clips = next;
      active = nextActive;
      stopSplice();
      syncControls();
    },
    onDrag(next, nextActive) {
      clips = next;
      active = nextActive;
      stopSplice();
      syncMetaOnly();
    },
    onSeek(t) {
      stopSplice();
      scheduleSeek(t);
    },
  });
  const clipMeta = el("div", "pk-clip-meta");
  const clipRange = el("span");
  const sumLabel = el("span");
  clipMeta.append(clipRange, sumLabel);

  const tools = el("div", "pk-tools");
  const addBtn = button(tk("editor.pkAddClip"), "violet");
  const splitBtn = button(tk("editor.pkSplitClip"), "violet");
  const delBtn = button(tk("editor.pkDelClip"), "violet");
  tools.append(addBtn, splitBtn, delBtn);

  const sliderRow = el("label", "pk-slider-row");
  const blurCap = el("span", "", tk("editor.pkBlur"));
  const blurInput = el("input", "pk-slider");
  blurInput.type = "range";
  blurInput.min = String(DEFAULT_LIMITS.blur_min);
  blurInput.max = String(DEFAULT_LIMITS.blur_max);
  blurInput.step = String(P.blurStep);
  blurInput.value = String(blur);
  const blurVal = el("span", "pk-time", one(blur));
  sliderRow.append(blurCap, blurInput, blurVal);

  const err = errBox();
  const actions = el("div", "pk-actions");
  const saveBtn = button(tk("editor.pkSave"), "gold");
  const subActions = el("div", "pk-sub-actions");
  const autoBtn = button(tk("editor.pkResetAuto"), "violet");
  const hideBtn = button(tk("editor.pkHide"), "violet");
  subActions.append(autoBtn, hideBtn);
  actions.append(saveBtn, subActions);

  panel.append(timeline.el, clipMeta, tools, sliderRow, err.root, actions);
  wrap.append(top, filterBar, nav, stageRow, panel);
  root.append(wrap, toastEl);
  ui().append(root);

  const measureStage = (): void => {
    const w = stage.clientWidth;
    if (w > 0) stageW = w;
  };
  const applyBlurPreview = (): void => {
    const px = blur > 0 ? (blur * Math.max(P.blurRef, stageW)) / P.blurRef : 0;
    video.style.filter = px > 0 ? `blur(${px.toFixed(1)}px)` : "none";
  };

  const stopSplice = (): void => {
    wantSplice = false;
    if (spliceRaf) cancelAnimationFrame(spliceRaf);
    spliceRaf = 0;
    if (!splicing) return;
    splicing = false;
    spliceBtn.textContent = tk("editor.pkSplice");
  };

  const tickSplice = (): void => {
    if (!splicing || closed || !clips.length) return;
    const jump = spliceNext(clips, spliceIdx, video.currentTime);
    if (jump) {
      spliceIdx = jump.index;
      if (active !== spliceIdx) {
        active = spliceIdx;
        timeline.update(item?.duration ?? 0, clips, active, limits);
        syncMetaOnly();
      }
      if (video.readyState >= 1) video.currentTime = jump.seek;
    }
    updateTime(video.currentTime);
    spliceRaf = requestAnimationFrame(tickSplice);
  };

  const startSplice = (): void => {
    if (!clips.length || !video.src) return;
    if (video.readyState < 1) {
      wantSplice = true;
      return;
    }
    wantSplice = false;
    splicing = true;
    spliceIdx = 0;
    active = 0;
    spliceBtn.textContent = tk("editor.pkSpliceStop");
    video.currentTime = clips[0].start;
    void video.play().catch(() => undefined);
    spliceRaf = requestAnimationFrame(tickSplice);
  };

  const updateTime = (t: number): void => {
    const dur = item?.duration ?? (Number.isFinite(video.duration) ? video.duration : 0);
    timeLabel.textContent = `${formatSec(t)} / ${formatSec(dur)}`;
    timeline.setPlayhead(t);
  };

  const dropVideo = (): void => {
    stopSplice();
    if (seekRaf) cancelAnimationFrame(seekRaf);
    seekRaf = 0;
    pendingSeek = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
  };

  const setBusy = (on: boolean): void => {
    busy = on;
    panel.classList.toggle("pk-busy", on);
    chipBtns.forEach((b) => void (b.disabled = on));
    prevBtn.disabled = on || index <= 0 || !ids.length;
    nextBtn.disabled = on || index >= ids.length - 1 || !ids.length;
  };

  const badgeText = (it: PeekItem): string => {
    if (it.state === "off") return tk("editor.pkBadgeOff");
    if (it.state === "ready" && it.manual) {
      const secs = one(it.frames / (limits.fps || 10));
      return tk("editor.pkBadgeManual", { s: secs, b: one(it.blur) });
    }
    if (it.state === "ready") return tk("editor.pkBadgeAuto");
    return tk("editor.pkBadgeNone");
  };

  const syncMetaOnly = (): void => {
    const cur = clips[active];
    clipRange.textContent = cur
      ? tk("editor.pkClipRange", { i: active + 1, a: formatSec(cur.start), b: formatSec(cur.end), d: one(cur.end - cur.start) })
      : "";
    const sum = totalDuration(clips);
    const prob = clipProblem(clips, limits);
    sumLabel.textContent = tk("editor.pkSum", { cur: one(sum), max: limits.max_total, n: clips.length });
    sumLabel.className = prob ? "bad" : "";
    const playable = !!item?.video_url && (item.duration ?? 0) > 0;
    saveBtn.disabled = !playable || !!prob;
  };

  const syncControls = (): void => {
    chipBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === filter)));
    prevBtn.disabled = busy || index <= 0 || !ids.length;
    nextBtn.disabled = busy || index >= ids.length - 1 || !ids.length;
    if (!ids.length) {
      idLabel.textContent = "—";
      badgeLabel.textContent = tk("editor.pkEmpty");
      paintThumb(null);
    } else if (item) {
      idLabel.textContent = tk("editor.pkVideoNum", { id: item.id, at: index + 1, n: ids.length });
      badgeLabel.textContent = badgeText(item);
      paintThumb(item.peek_url);
    }
    const dur = item?.duration ?? 0;
    const playable = !!item?.video_url && dur > 0;
    timeline.update(dur, clips, active, limits);
    syncMetaOnly();
    const cur = clips[active];
    addBtn.disabled = !playable || clips.length >= limits.max_clips;
    splitBtn.disabled = !playable || !cur || clips.length >= limits.max_clips;
    delBtn.disabled = !playable || clips.length <= 1;
    spliceBtn.disabled = !playable || !clips.length;
    autoBtn.disabled = !item;
    hideBtn.disabled = !item || item.state === "off";
    blurVal.textContent = one(blur);
    blurInput.value = String(blur);
    applyBlurPreview();
  };

  async function loadVideo(at: number): Promise<void> {
    const seq = ++reqSeq;
    index = Math.max(0, Math.min(ids.length - 1, at));
    item = null;
    clips = [];
    active = 0;
    err.show(null);
    dropVideo();
    timeline.setStrip(null);
    paintThumb(null);
    if (!ids.length) {
      stageMsg.textContent = tk("editor.pkEmpty");
      stageMsg.hidden = false;
      syncControls();
      return;
    }
    const lid = ids[index];
    idLabel.textContent = tk("editor.pkVideoNum", { id: lid, at: index + 1, n: ids.length });
    badgeLabel.textContent = "";
    stageMsg.textContent = tk("editor.pkLoading");
    stageMsg.hidden = false;
    syncControls();
    try {
      const got = await admin<PeekItem>("GET", `${PEEKS_PATH}/${lid}`);
      if (closed || seq !== reqSeq) return;
      item = got;
      blur = got.blur;
      if (got.video_url && got.duration && got.duration > 0) {
        clips = got.clips.length ? sanitizeClips(got.clips, got.duration, limits) : defaultClips(got.duration, limits);
        active = 0;
        stageMsg.hidden = true;
        timeline.setStrip(got.strip_url);
        video.src = got.video_url;
        video.load();
        updateTime(clips[0]?.start ?? 0);
      } else {
        stageMsg.textContent = got.error || tk("editor.pkBadgeNone");
        stageMsg.hidden = false;
      }
      syncControls();
    } catch (e) {
      if (closed || seq !== reqSeq) return;
      stageMsg.textContent = wording(e);
      stageMsg.hidden = false;
      syncControls();
    }
  }

  async function loadList(keepId?: number): Promise<void> {
    const seq = ++reqSeq;
    err.show(null);
    stageMsg.textContent = tk("editor.pkLoading");
    stageMsg.hidden = false;
    try {
      const data = await admin<PeeksList>("GET", `${PEEKS_PATH}?filter=${filter}`);
      if (closed || seq !== reqSeq) return;
      ids = data.ids;
      limits = data.limits;
      blurInput.min = String(limits.blur_min);
      blurInput.max = String(limits.blur_max);
      onCounts?.(data.counts);
      const found = keepId !== undefined ? ids.indexOf(keepId) : -1;
      await loadVideo(found >= 0 ? found : 0);
    } catch (e) {
      if (closed || seq !== reqSeq) return;
      stageMsg.textContent = wording(e);
      stageMsg.hidden = false;
      syncControls();
    }
  }

  // Video events
  stage.addEventListener("click", () => {
    if (!video.src || !stageMsg.hidden) return;
    if (video.paused) void video.play().catch(() => undefined);
    else {
      stopSplice();
      video.pause();
    }
  });
  video.addEventListener("loadedmetadata", () => {
    measureStage();
    applyBlurPreview();
    if (wantSplice) return startSplice();
    if (clips[0]) video.currentTime = clips[0].start;
    updateTime(video.currentTime);
  });
  video.addEventListener("timeupdate", () => {
    if (!splicing) updateTime(video.currentTime);
  });
  video.addEventListener("ended", () => {
    if (!splicing || !clips.length) return;
    spliceIdx = 0;
    active = 0;
    video.currentTime = clips[0].start;
    void video.play().catch(() => undefined);
  });
  video.addEventListener("error", () => {
    if (!video.getAttribute("src")) return;
    stopSplice();
    stageMsg.textContent = tk("net.error");
    stageMsg.hidden = false;
  });

  // Buttons
  prevBtn.addEventListener("click", () => !busy && index > 0 && (haptic("press"), void loadVideo(index - 1)));
  nextBtn.addEventListener("click", () => !busy && index < ids.length - 1 && (haptic("press"), void loadVideo(index + 1)));
  spliceBtn.addEventListener("click", () => (haptic("press"), splicing ? (stopSplice(), video.pause()) : startSplice()));

  addBtn.addEventListener("click", () => {
    const dur = item?.duration ?? 0;
    const res = addClip(clips, video.currentTime || 0, dur, limits);
    if (!res) return;
    haptic("press");
    stopSplice();
    clips = res.clips;
    active = res.active;
    if (video.readyState >= 1) video.currentTime = clips[active].start;
    syncControls();
  });

  splitBtn.addEventListener("click", () => {
    const cur = clips[active];
    if (!cur) return;
    const at = video.currentTime > cur.start && video.currentTime < cur.end ? video.currentTime : (cur.start + cur.end) / 2;
    const res = splitClip(clips, active, at, limits);
    if (!res) return;
    haptic("press");
    stopSplice();
    clips = res.clips;
    active = res.active;
    syncControls();
  });

  delBtn.addEventListener("click", () => {
    const res = removeClip(clips, active);
    if (!res) return;
    haptic("press");
    stopSplice();
    clips = res.clips;
    active = res.active;
    syncControls();
  });

  blurInput.addEventListener("input", () => {
    blur = Number(blurInput.value);
    blurVal.textContent = one(blur);
    applyBlurPreview();
  });

  const afterMutate = (updated: PeekItem): void => {
    if (filter !== "all" && !matchesFilter(updated, filter)) {
      ids = ids.filter((x) => x !== updated.id);
      void loadVideo(Math.min(index, Math.max(0, ids.length - 1)));
    } else {
      syncControls();
    }
  };

  saveBtn.addEventListener("click", async () => {
    if (!item || busy) return;
    const prob = clipProblem(clips, limits);
    if (prob) {
      err.show(prob === "short" ? tk("editor.pkTooShort", { min: limits.min_total }) : tk("editor.pkTooLong", { max: limits.max_total }));
      return;
    }
    const seq = reqSeq;
    err.show(null);
    stopSplice();
    video.pause();
    setBusy(true);
    saveBtn.textContent = tk("editor.pkSaving");
    try {
      const updated = await admin<PeekItem>("POST", `${PEEKS_PATH}/${item.id}/cut`, {
        clips: clips.map((c) => ({ start: c.start, end: c.end })),
        blur,
      });
      if (closed || seq !== reqSeq) return;
      item = updated;
      if (updated.counts) onCounts?.(updated.counts);
      showToast(tk("editor.pkSaved"));
      afterMutate(updated);
    } catch (e) {
      if (!closed && seq === reqSeq) err.show(wording(e));
    } finally {
      saveBtn.textContent = tk("editor.pkSave");
      setBusy(false);
      if (!closed && seq === reqSeq) syncControls();
    }
  });

  const runAction = async (action: "auto" | "off", doneKey: string): Promise<void> => {
    if (!item || busy) return;
    const seq = reqSeq;
    err.show(null);
    stopSplice();
    setBusy(true);
    try {
      const updated = await admin<PeekItem>("POST", `${PEEKS_PATH}/${item.id}/action`, { action });
      if (closed || seq !== reqSeq) return;
      item = { ...item, state: updated.state, manual: updated.manual, peek_url: updated.peek_url, clips: updated.clips, blur: updated.blur, frames: updated.frames };
      blur = updated.blur;
      if (action === "auto" && item.duration && item.duration > 0) {
        clips = defaultClips(item.duration, limits);
        active = 0;
      }
      if (updated.counts) onCounts?.(updated.counts);
      showToast(tk(doneKey));
      afterMutate(item);
    } catch (e) {
      if (!closed && seq === reqSeq) err.show(wording(e));
    } finally {
      setBusy(false);
      if (!closed && seq === reqSeq) syncControls();
    }
  };
  autoBtn.addEventListener("click", () => void runAction("auto", "editor.pkResetDone"));
  hideBtn.addEventListener("click", () => void runAction("off", "editor.pkHiddenDone"));

  const onResize = (): void => {
    measureStage();
    applyBlurPreview();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (busy) return;
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    if (e.key === "ArrowLeft" && index > 0) {
      void loadVideo(index - 1);
    } else if (e.key === "ArrowRight" && index < ids.length - 1) {
      void loadVideo(index + 1);
    } else if (e.key === " " && !(t instanceof HTMLButtonElement) && video.src) {
      e.preventDefault();
      if (video.paused) void video.play().catch(() => undefined);
      else (stopSplice(), video.pause());
    }
  };

  function close(): void {
    if (closed) return;
    closed = true;
    if (activeClose === close) activeClose = null;
    reqSeq++;
    clearTimeout(toastTimer);
    popOverlay(OVERLAY_ID);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onResize);
    dropVideo();
    root.remove();
    setRenderPaused(false);
  }

  activeClose = close;
  backBtn.addEventListener("click", close);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  pushOverlay("modal", OVERLAY_ID, close);
  measureStage();
  void loadList();
}
