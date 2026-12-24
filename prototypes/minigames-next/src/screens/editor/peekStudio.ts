// Full-screen DOM video preview studio for the owner: browse archive videos with left/right arrows,
// scrub a visual filmstrip timeline, select/split/splice 1..6 moments (up to 12 s total), preview
// the spliced loop with live blur, and save a custom WebP sprite sheet for the chests & cards.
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
import { notice } from "../../ui/notice";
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

export function openPeekStudio(initialFilter: PeekFilter, onCounts?: (c: PeekCounts) => void): void {
  installDomStyles();
  installEditorStyles();

  let filter: PeekFilter = initialFilter;
  let ids: number[] = [];
  let limits: PeekLimits = DEFAULT_LIMITS;
  let index = 0;
  let item: PeekItem | null = null;
  let clips: PeekClip[] = [];
  let active = 0;
  let blur = DEFAULT_LIMITS.blur_default;
  let splicing = false;
  let spliceIdx = 0;
  let reqSeq = 0;
  let closed = false;

  const root = el("section", "pk-root");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  const wrap = el("div", "pk-wrap");

  // Top bar
  const top = el("div", "pk-top");
  const backBtn = el("button", "dm-icon", "←");
  backBtn.type = "button";
  backBtn.setAttribute("aria-label", tk("page.back"));
  const titleEl = el("div", "pk-title", tk("editor.pkStudioTitle"));
  const savedThumb = el("img", "pk-saved-thumb");
  savedThumb.alt = "";
  savedThumb.hidden = true;
  top.append(backBtn, titleEl, savedThumb);

  // Filter chips
  const filterBar = el("div", "pk-filters");
  const chipBtns = FILTERS.map((f) => {
    const b = el("button", "pk-chip", tk(f.text));
    b.type = "button";
    b.dataset.id = f.id;
    b.addEventListener("click", () => {
      if (filter === f.id) return;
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

  // Timeline & editing controls
  const panel = el("div", "pk-panel");
  const timeline = createTimeline({
    onClips(next, nextActive) {
      clips = next;
      active = nextActive;
      stopSplice();
      syncControls();
    },
    onSeek(t) {
      stopSplice();
      if (video.readyState >= 1) video.currentTime = t;
      updateTime(t);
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
  root.append(wrap);
  ui().append(root);

  const applyBlurPreview = (): void => {
    const px = blur > 0 ? (blur * Math.max(P.blurRef, stage.clientWidth || P.stageMax)) / P.blurRef : 0;
    video.style.filter = px > 0 ? `blur(${px.toFixed(1)}px)` : "none";
  };

  const stopSplice = (): void => {
    if (!splicing) return;
    splicing = false;
    spliceBtn.textContent = tk("editor.pkSplice");
  };

  const startSplice = (): void => {
    if (!clips.length || !video.src) return;
    splicing = true;
    spliceIdx = 0;
    spliceBtn.textContent = tk("editor.pkSpliceStop");
    video.currentTime = clips[0].start;
    void video.play().catch(() => undefined);
  };

  const updateTime = (t: number): void => {
    const dur = item?.duration ?? (Number.isFinite(video.duration) ? video.duration : 0);
    timeLabel.textContent = `${formatSec(t)} / ${formatSec(dur)}`;
    timeline.setPlayhead(t);
  };

  const dropVideo = (): void => {
    stopSplice();
    video.pause();
    video.removeAttribute("src");
    video.load();
  };

  const setBusy = (on: boolean): void => {
    panel.classList.toggle("pk-busy", on);
    prevBtn.disabled = on || index <= 0;
    nextBtn.disabled = on || index >= ids.length - 1;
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

  const syncControls = (): void => {
    chipBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === filter)));
    prevBtn.disabled = index <= 0 || !ids.length;
    nextBtn.disabled = index >= ids.length - 1 || !ids.length;
    if (!ids.length) {
      idLabel.textContent = "—";
      badgeLabel.textContent = tk("editor.pkEmpty");
      savedThumb.hidden = true;
    } else if (item) {
      idLabel.textContent = tk("editor.pkVideoNum", { id: item.id, at: index + 1, n: ids.length });
      badgeLabel.textContent = badgeText(item);
      if (item.peek_url) {
        savedThumb.src = item.peek_url;
        savedThumb.hidden = false;
      } else {
        savedThumb.hidden = true;
      }
    }
    const dur = item?.duration ?? 0;
    const playable = !!item?.video_url && dur > 0;
    timeline.update(dur, clips, active, limits);
    const cur = clips[active];
    clipRange.textContent = cur
      ? tk("editor.pkClipRange", { i: active + 1, a: formatSec(cur.start), b: formatSec(cur.end), d: one(cur.end - cur.start) })
      : "";
    const sum = totalDuration(clips);
    const prob = clipProblem(clips, limits);
    sumLabel.textContent = tk("editor.pkSum", { cur: one(sum), max: limits.max_total, n: clips.length });
    sumLabel.className = prob ? "bad" : "";
    addBtn.disabled = !playable || clips.length >= limits.max_clips;
    splitBtn.disabled = !playable || !cur || clips.length >= limits.max_clips;
    delBtn.disabled = !playable || clips.length <= 1;
    spliceBtn.disabled = !playable || !clips.length;
    saveBtn.disabled = !playable || !!prob;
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
    if (!video.src) return;
    if (video.paused) void video.play().catch(() => undefined);
    else {
      stopSplice();
      video.pause();
    }
  });
  video.addEventListener("loadedmetadata", () => {
    if (clips[0]) video.currentTime = clips[0].start;
    applyBlurPreview();
    updateTime(video.currentTime);
  });
  video.addEventListener("timeupdate", () => {
    if (splicing && clips.length) {
      const jump = spliceNext(clips, spliceIdx, video.currentTime);
      if (jump) {
        spliceIdx = jump.index;
        active = spliceIdx;
        video.currentTime = jump.seek;
        timeline.update(item?.duration ?? 0, clips, active, limits);
      }
    }
    updateTime(video.currentTime);
  });

  // Buttons
  prevBtn.addEventListener("click", () => index > 0 && (haptic("press"), void loadVideo(index - 1)));
  nextBtn.addEventListener("click", () => index < ids.length - 1 && (haptic("press"), void loadVideo(index + 1)));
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

  saveBtn.addEventListener("click", async () => {
    if (!item) return;
    const prob = clipProblem(clips, limits);
    if (prob) {
      err.show(prob === "short" ? tk("editor.pkTooShort", { min: limits.min_total }) : tk("editor.pkTooLong", { max: limits.max_total }));
      return;
    }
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
      if (closed) return;
      item = updated;
      if (updated.counts) onCounts?.(updated.counts);
      notice("done", tk("editor.pkSaved"));
    } catch (e) {
      if (!closed) err.show(wording(e));
    } finally {
      saveBtn.textContent = tk("editor.pkSave");
      setBusy(false);
      if (!closed) syncControls();
    }
  });

  const runAction = async (action: "auto" | "off", doneKey: string): Promise<void> => {
    if (!item) return;
    err.show(null);
    stopSplice();
    setBusy(true);
    try {
      const updated = await admin<PeekItem>("POST", `${PEEKS_PATH}/${item.id}/action`, { action });
      if (closed) return;
      item = { ...item, state: updated.state, manual: updated.manual, peek_url: updated.peek_url, clips: updated.clips, blur: updated.blur, frames: updated.frames };
      if (updated.counts) onCounts?.(updated.counts);
      notice("done", tk(doneKey));
    } catch (e) {
      if (!closed) err.show(wording(e));
    } finally {
      setBusy(false);
      if (!closed) syncControls();
    }
  };
  autoBtn.addEventListener("click", () => void runAction("auto", "editor.pkResetDone"));
  hideBtn.addEventListener("click", () => void runAction("off", "editor.pkHiddenDone"));

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowLeft" && index > 0) {
      void loadVideo(index - 1);
    } else if (e.key === "ArrowRight" && index < ids.length - 1) {
      void loadVideo(index + 1);
    } else if (e.key === " " && video.src) {
      e.preventDefault();
      if (video.paused) void video.play().catch(() => undefined);
      else (stopSplice(), video.pause());
    }
  };

  function close(): void {
    if (closed) return;
    closed = true;
    reqSeq++;
    popOverlay(OVERLAY_ID);
    document.removeEventListener("keydown", onKey, true);
    dropVideo();
    root.remove();
  }

  backBtn.addEventListener("click", close);
  document.addEventListener("keydown", onKey, true);
  pushOverlay("modal", OVERLAY_ID, close);
  void loadList();
}
