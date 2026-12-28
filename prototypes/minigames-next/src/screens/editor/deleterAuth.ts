// Three-step Telegram login bottom sheet for the main admin's deleter account (screens/editor/peeks.ts).
// Supports starting at phone entry or resuming a pending code / 2FA password step. Closing via X, backdrop,
// Escape or Back intentionally preserves the pending login on the server so the owner can switch apps for the code.
import {
  admin, DELETER_PATH, wording,
  type DeleterStartAnswer, type DeleterState, type DeleterVerifyAnswer,
} from "../../services/admin";
import { ApiError } from "../../services/api";
import { installEditorStyles } from "../../ui/dom/editorStyles";
import { el, errBox, tk } from "../../ui/dom/parts";
import { button, openSheet } from "../../ui/dom/sheet";
import { notice } from "../../ui/notice";

export type DeleterAuthStep = "phone" | "code" | "password";
type ConnectedAnswer = Extract<DeleterVerifyAnswer, { connected: true }>;
const AUTH_TIMEOUT_MS = 32_000;

export interface DeleterAuthOptions {
  step: DeleterAuthStep;
  phoneMask?: string;
  expiresIn?: number;
  onChanged(): void;
}

export function formatLeft(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

interface InputField {
  root: HTMLElement;
  input: HTMLInputElement;
}

function makeField(o: {
  label: string;
  type: "tel" | "text" | "password";
  inputMode?: "tel" | "numeric";
  autocomplete: "off" | "one-time-code";
  placeholder?: string;
}): InputField {
  const root = el("label", "ed-fld");
  const cap = el("span", "ed-fl");
  cap.append(el("span", "", o.label));
  const box = el("span", "ed-box");
  const input = el("input", "ed-tx");
  input.type = o.type;
  if (o.inputMode) {
    input.inputMode = o.inputMode;
    input.dir = "ltr";
  }
  input.autocomplete = o.autocomplete;
  input.enterKeyHint = "done";
  if (o.placeholder) input.placeholder = o.placeholder;
  input.setAttribute("aria-label", o.label);
  box.append(input);
  root.append(cap, box);
  return { root, input };
}

export function openDeleterAuth(o: DeleterAuthOptions): void {
  installEditorStyles();
  let step: DeleterAuthStep = o.step;
  let phoneMask = o.phoneMask ?? "";
  let expiresIn = o.expiresIn ?? 0;
  let expiresAt = Date.now() + expiresIn * 1000;
  let hasPending = o.step !== "phone";
  let busy = false;
  let closed = false;
  let connected = false;
  let dirty = false;

  const body = el("div", "ed-ask");
  const stepTitle = el("p", "dm-h");
  const note = el("p", "dm-note");
  const fieldWrap = el("div");
  const err = errBox();
  const submitBtn = button("", "gold");
  const cancelBtn = button(tk("editor.dlCancel"), "violet");
  body.append(stepTitle, note, fieldWrap, err.root, submitBtn, cancelBtn);

  const sheet = openSheet({ title: tk("editor.dlSheetTitle"), body });
  let activeInput: HTMLInputElement | null = null;

  const clearSecret = (): void => {
    if (activeInput?.type === "password") activeInput.value = "";
  };
  const closeNow = (): void => {
    if (closed) return;
    closed = true;
    clearSecret();
    sheet.close();
  };
  const isGone = (): boolean => closed || !body.isConnected;

  void sheet.done.then(() => {
    closed = true;
    clearSecret();
    if (dirty && !connected) o.onChanged();
  });

  function setBusy(on: boolean): void {
    busy = on;
    sheet.busy(on);
    if (activeInput) activeInput.disabled = on;
    submitBtn.disabled = on;
    cancelBtn.disabled = on;
  }

  function finishConnected(): void {
    connected = true;
    dirty = false;
    closeNow();
    notice("done", tk("editor.dlConnected"));
    o.onChanged();
  }

  function remainingSec(): number {
    return Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  }

  function render(): void {
    err.show(null);
    let field: InputField;
    if (step === "phone") {
      stepTitle.textContent = tk("editor.dlStepPhone");
      note.textContent = tk("editor.dlAdvice");
      field = makeField({
        label: tk("editor.dlPhoneLabel"),
        type: "tel",
        inputMode: "tel",
        autocomplete: "off",
        placeholder: tk("editor.dlPhonePh"),
      });
      submitBtn.textContent = tk("editor.dlSendCode");
    } else if (step === "code") {
      stepTitle.textContent = tk("editor.dlStepCode");
      note.textContent = tk("editor.dlCodeHint", { phone: phoneMask, left: formatLeft(remainingSec()) });
      field = makeField({
        label: tk("editor.dlCodeLabel"),
        type: "text",
        inputMode: "numeric",
        autocomplete: "one-time-code",
        placeholder: tk("editor.dlCodePh"),
      });
      submitBtn.textContent = tk("editor.dlConfirmCode");
    } else {
      stepTitle.textContent = tk("editor.dlStepPassword");
      note.textContent = tk("editor.dlPasswordHint", { phone: phoneMask });
      field = makeField({
        label: tk("editor.dlPasswordLabel"),
        type: "password",
        autocomplete: "off",
      });
      submitBtn.textContent = tk("editor.dlSignIn");
    }
    activeInput = field.input;
    field.input.disabled = busy;
    field.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void submit();
      }
    });
    fieldWrap.replaceChildren(field.root);
    cancelBtn.hidden = !hasPending;
  }

  async function syncServerState(): Promise<"done" | "synced" | "reset" | "same"> {
    try {
      const state = await admin<DeleterState>("GET", DELETER_PATH);
      if (isGone()) return "done";
      if (state.source === "db") {
        finishConnected();
        return "done";
      }
      if (state.pending !== null && state.pending !== undefined) {
        if (step !== state.pending.step) {
          phoneMask = state.pending.phone_mask;
          expiresIn = state.pending.expires_in;
          expiresAt = Date.now() + expiresIn * 1000;
          hasPending = true;
          dirty = true;
          step = state.pending.step;
          render();
          activeInput?.focus({ preventScroll: true });
          return "synced";
        }
        return "same";
      }
      if (step !== "phone") {
        hasPending = false;
        dirty = true;
        step = "phone";
        render();
        return "reset";
      }
      return "same";
    } catch {
      return "same";
    }
  }

  async function submit(): Promise<void> {
    if (busy || !activeInput) return;
    err.show(null);
    if (step === "phone") {
      const phone = activeInput.value.trim();
      if (!phone) return err.show(tk("editor.dlPhoneRequired"));
      setBusy(true);
      try {
        const res = await admin<DeleterStartAnswer>("POST", `${DELETER_PATH}/start`, { phone }, AUTH_TIMEOUT_MS);
        phoneMask = res.phone_mask;
        expiresIn = res.expires_in;
        expiresAt = Date.now() + expiresIn * 1000;
        hasPending = true;
        dirty = true;
        step = res.step;
        if (isGone()) return void o.onChanged();
        render();
        activeInput?.focus({ preventScroll: true });
      } catch (e) {
        if (!isGone()) {
          if (!(e instanceof ApiError && e.said)) {
            const s = await syncServerState();
            if (s === "done" || s === "synced") return;
          }
          if (!isGone()) err.show(wording(e));
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (step === "code") {
      const code = activeInput.value.trim();
      if (!code) return err.show(tk("editor.dlCodeRequired"));
      setBusy(true);
      try {
        const res = await admin<DeleterVerifyAnswer>("POST", `${DELETER_PATH}/verify`, { code }, AUTH_TIMEOUT_MS);
        if (res.connected) return finishConnected();
        phoneMask = res.phone_mask;
        expiresIn = res.expires_in;
        expiresAt = Date.now() + expiresIn * 1000;
        hasPending = true;
        dirty = true;
        step = res.step;
        if (isGone()) return void o.onChanged();
        render();
        activeInput?.focus({ preventScroll: true });
      } catch (e) {
        if (!isGone()) {
          const msg = wording(e);
          const s = await syncServerState();
          if (s === "done" || s === "synced") return;
          if (!isGone()) err.show(msg);
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    const password = activeInput.value;
    if (!password) return err.show(tk("editor.dlPasswordRequired"));
    setBusy(true);
    try {
      await admin<ConnectedAnswer>("POST", `${DELETER_PATH}/password`, { password }, AUTH_TIMEOUT_MS);
      finishConnected();
    } catch (e) {
      if (!isGone()) {
        const msg = wording(e);
        const s = await syncServerState();
        if (s === "done" || s === "synced") return;
        if (!isGone()) err.show(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function cancelPending(): Promise<void> {
    if (busy) return;
    err.show(null);
    setBusy(true);
    try {
      await admin<{ ok: boolean }>("POST", `${DELETER_PATH}/cancel`, {});
      dirty = false;
      closeNow();
      notice("done", tk("editor.dlCanceled"));
      o.onChanged();
    } catch (e) {
      if (!isGone()) err.show(wording(e));
    } finally {
      setBusy(false);
    }
  }

  submitBtn.addEventListener("click", () => void submit());
  cancelBtn.addEventListener("click", () => void cancelPending());
  render();
}
