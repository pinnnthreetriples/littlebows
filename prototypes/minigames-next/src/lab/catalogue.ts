// Lab panels that list the WHOLE design system by reading its modules, so a new token group, catalogue entry or
// motion preset shows up here without touching the lab: every export of tokens.ts and catalog.ts, every look of
// design/parts/*.ts. Motion presets ({duration, ease, delay…}) and timings play on tap.
import gsap from "gsap";
import * as tokens from "../design/tokens";
import * as catalog from "../design/catalog";
import { art } from "../design/art";
import { fonts } from "../design/fonts";

const parts = import.meta.glob("../design/parts/*.ts", { eager: true }) as Record<string, Record<string, unknown>>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
const show = (v: unknown): string => {
  if (typeof v === "number" && Number.isInteger(v) && v > 0xffff && v <= 0xffffff)
    return `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;background:#${v.toString(16).padStart(6, "0")}"></span> 0x${v.toString(16)}`;
  return esc(typeof v === "string" ? v : JSON.stringify(v));
};
/** A tween description: something GSAP can play. */
const isPreset = (v: unknown): v is Obj => isObj(v) && ("duration" in v || "ease" in v) && Object.values(v).every((x) => typeof x !== "object");
const MOTION_KEY = /motion|time|dur|delay|stagger|gap|at$|^at|ease|hold|wait|period|speed/i;

/** One playable row: a dot runs across its track with the preset's duration, ease and delay. */
function playRow(name: string, v: unknown): string {
  const id = "m" + Math.random().toString(36).slice(2);
  const desc = isPreset(v) ? Object.entries(v).map(([k, x]) => `${k} ${show(x)}`).join(" · ") : show(v);
  return `<div class="lab-play" data-id="${id}" data-preset='${esc(JSON.stringify(v))}' style="display:flex;align-items:center;gap:8px;padding:4px 0;cursor:pointer">
    <span style="flex:0 0 46%;overflow-wrap:anywhere"><b>${esc(name)}</b> <small>${desc}</small></span>
    <span style="position:relative;flex:1;height:14px;border-radius:7px;background:#0001"><span id="${id}" style="position:absolute;left:0;top:1px;width:12px;height:12px;border-radius:6px;background:var(--c-violet9)"></span></span></div>`;
}

function play(row: HTMLElement): void {
  const dot = document.getElementById(row.dataset.id!)!;
  const v = JSON.parse(row.dataset.preset!) as unknown;
  const track = dot.parentElement!.clientWidth - 12;
  gsap.killTweensOf(dot);
  gsap.set(dot, { x: 0, scale: 1 });
  if (isPreset(v)) {
    const e = typeof v.ease === "string" ? v.ease : tokens.ease.out;
    const d = typeof v.duration === "number" ? v.duration : tokens.time.long3;
    const delay = typeof v.delay === "number" ? v.delay : 0;
    gsap.to(dot, { x: track, duration: d, ease: e, delay });
  } else if (typeof v === "string") gsap.to(dot, { x: track, duration: tokens.time.xlong4, ease: v });
  else if (typeof v === "number") gsap.to(dot, { x: track, duration: Math.max(0.05, Math.abs(v)), ease: tokens.ease.linear });
}

/** Walks a look object: motion-like leaves become playable rows, the rest a plain table. */
function walk(name: string, v: unknown, motion: boolean, out: string[]): void {
  if (isPreset(v) || (motion && (typeof v === "number" || (typeof v === "string" && /\.(in|out|inOut)|none|\(/.test(v))))) {
    out.push(playRow(name, v));
    return;
  }
  if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) walk(`${name}.${k}`, x, motion || MOTION_KEY.test(k), out);
    return;
  }
  out.push(`<div style="padding:2px 0"><b>${esc(name)}</b>: ${show(v)}</div>`);
}

function section(title: string, body: string): string {
  return `<details open style="margin:8px 0"><summary style="font:700 15px var(--ff-display);cursor:pointer">${esc(title)}</summary>${body}</details>`;
}

/** The panel's HTML: every token group, the catalogue, fonts, art count, then every look of design/parts. */
export function catalogueHtml(): string {
  const out: string[] = [];
  const groups = (mod: Obj, prefix: string, motionGroups: string[] = []) => {
    for (const [k, v] of Object.entries(mod)) {
      if (typeof v === "function") continue;
      const rows: string[] = [];
      walk(`${prefix}${k}`, v, motionGroups.includes(k), rows);
      out.push(section(`${prefix}${k}`, rows.join("")));
    }
  };
  groups(tokens as unknown as Obj, "tokens.", ["time", "ease"]);
  groups(catalog as unknown as Obj, "catalog.");
  out.push(section("fonts", Object.entries(fonts).map(([k, f]) => `<div style="font-family:${f};font-size:20px">${k}: ${f} — Игры Games ألعاب</div>`).join("")));
  out.push(section("art", `<div>${Object.keys(art).length} картинок: ${Object.keys(art).map(esc).join(", ")}</div>`));
  for (const [path, mod] of Object.entries(parts).sort(([a], [b]) => a.localeCompare(b))) {
    const file = path.split("/").pop()!;
    for (const [k, v] of Object.entries(mod)) {
      const rows: string[] = [];
      walk(k, v, false, rows);
      out.push(section(`parts/${file} → ${k}`, rows.join("")));
    }
  }
  return out.join("");
}

/** Opens the catalogue panel (tap a row with a track to play it); a second call closes it. */
let panel: HTMLElement | null = null;
export function toggleCatalogue(): void {
  if (panel) {
    panel.remove();
    panel = null;
    return;
  }
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;inset:52px 8px 8px 8px;overflow:auto;overflow-x:hidden;overflow-wrap:anywhere;padding:12px;border-radius:16px;background:var(--c-white);color:var(--c-ink6);font:500 13px var(--ff-text);z-index:6";
  d.innerHTML = `<p>Всё, что есть в <code>src/design/</code>. Строка с дорожкой — движение: нажми, чтобы проиграть. «Всё» — проиграть все подряд.</p>
    <button id="lab-all" style="min-height:32px;padding:0 12px;border-radius:16px">Всё</button>${catalogueHtml()}`;
  d.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>(".lab-play");
    if (row) play(row);
  });
  document.getElementById("ui")!.appendChild(d);
  d.querySelector<HTMLButtonElement>("#lab-all")!.onclick = () => d.querySelectorAll<HTMLElement>(".lab-play").forEach(play);
  panel = d;
}
