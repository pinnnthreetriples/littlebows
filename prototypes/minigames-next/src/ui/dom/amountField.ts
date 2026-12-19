// The amount of the stake typed with the phone's own digit keys (owner 2026-12-19: «чтобы я мог ввести своё количество»):
// a real input over the amount's field, as the owner's editor does for names. Letters by the type set's CSS variables.
import { stakingLook } from "../../design/parts/staking";
import { ui } from "./sheet";
/** An amount of stars typed with the phone's digit keys in a field over `box` (screen px); null: nothing typed. Leaving
 *  the field or Enter takes it, Escape drops it. */
export function askAmount(box: { x: number; y: number; width: number; height: number }, value: number): Promise<number | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.pattern = "[0-9]*";
    input.value = String(value);
    input.enterKeyHint = "done";
    input.autocomplete = "off";
    // 16 px letters and more: a smaller field makes iOS zoom the page in
    input.style.cssText =
      `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;box-sizing:border-box;margin:0;` +
      `padding:0;border:${stakingLook.layout.sheet.field.rimW}px solid var(--c-gold5);border-radius:var(--r-md);outline:none;` +
      "background:var(--c-ink6);color:var(--c-white);text-align:center;z-index:var(--z-modal);" +
      "font:var(--fw-sheet-title) var(--fs-sheet-title)/1 var(--ff-sheet-title)";
    let over = false;
    const end = (keep: boolean): void => {
      if (over) return;
      over = true;
      removeEventListener("pointerdown", outside, true);
      const digits = input.value.replace(/\D/g, "");
      input.remove();
      resolve(keep && digits ? Number(digits) : null);
    };
    const outside = (e: Event): void => void (e.target !== input && end(true));
    input.addEventListener("input", () => (input.value = input.value.replace(/\D/g, "")));
    input.addEventListener("blur", () => end(true));
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") end(true);
      else if (e.key === "Escape") end(false);
    });
    ui().append(input);
    input.focus();
    input.select();
    addEventListener("pointerdown", outside, true);
  });
}
