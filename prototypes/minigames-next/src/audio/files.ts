// The sound's files: fetched, decoded, and where the time a file counts from is in what came out (tools/cut-sound.py wrote them).
import { playback as K } from "../design/parts/audioGraph";

/** the same sound as Opus and, for what cannot decode it (iPhones before iOS 18.4), as AAC */
export type File = readonly [ogg: string, m4a: string];
/** where the mark a file starts with was put, s; how loud a sample of it is at least */
const MARK = 0.05, MARK_LEVEL = 0.3; // not-look: written by tools/build-sound.py
const RATE = 48000; // not-look: the files' own rate
/** `opus` is taken back once a phone that promised to decode it has failed to, and never could (`proven`): it would download both files of
 *  every sound */
let proven = false, opus = !!document.createElement("audio").canPlayType('audio/ogg; codecs="opus"');

export interface Raw { data: ArrayBuffer; aac: boolean }

async function bytes(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const gone = new AbortController();
  const abort = (): void => gone.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort);
  let late: ReturnType<typeof setTimeout> | undefined;
  // (a slow network is no reason to begin again: only one that gives nothing at all)
  const wait = (): void => {
    clearTimeout(late);
    late = setTimeout(() => gone.abort(), K.patience);
  };
  wait();
  try {
    const r = await fetch(url, { signal: gone.signal });
    if (!r.ok) throw new Error(`sound ${r.status}`);
    if (!r.body) return await r.arrayBuffer();
    const got: Uint8Array[] = [];
    let size = 0;
    for (const from = r.body.getReader(); ;) {
      const { done, value } = await from.read();
      if (done) break;
      wait();
      got.push(value);
      size += value.length;
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of got) {
      all.set(part, at);
      at += part.length;
    }
    return all.buffer;
  } finally {
    signal?.removeEventListener("abort", abort);
    clearTimeout(late);
  }
}

/** Fetches a file and gives it to `read`; one that is not there or could not be read has its AAC instead (not one the network stopped giving:
 *  the AAC is bigger still). */
export async function load<T>(file: File, read: (data: ArrayBuffer, aac: boolean) => Promise<T>, { raw, signal }: { raw?: Raw; signal?: AbortSignal } = {}): Promise<T> {
  const check = (): void => {
    if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
  };
  if (raw?.aac) return read(raw.data, true);
  let failed = false;
  if (opus) {
    const data = raw?.data ?? await bytes(file[0], signal).catch((e: unknown) => {
      if ((e as Error)?.name === "AbortError") throw e;
      return null;
    });
    if (data) {
      check();
      try {
        const got = await read(data, false);
        // A prefetch without decoding returns undefined and tells us nothing about the decoder.
        if (got !== undefined) proven = true;
        return got;
      } catch {
        failed = true;
      }
    }
  }
  check();
  const aac = await bytes(file[1], signal);
  check();
  const got = await read(aac, true);
  if (failed && got !== undefined) opus = proven;
  return got;
}

// Reuse one decoder before first touch. Keep the effects at their recorded rate even after the device opens:
// resampling to 44.1 kHz before changing pitch cost up to 2.6 dB in the 12–20 kHz band.
let offline: OfflineAudioContext | undefined;
export const decode = (ctx: AudioContext | null, data: ArrayBuffer, original = false): Promise<AudioBuffer> => {
  const card = ctx && (!original || ctx.sampleRate === RATE) ? ctx : (offline ??= new OfflineAudioContext(2, 1, RATE));
  return card.decodeAudioData(data);
};

/** Where the file's own time 0 is in what the browser decoded: a decoder adds or cuts some silence at the start. */
export function zero(b: AudioBuffer): number {
  const x = b.getChannelData(0);
  let i = 0;
  while (i < b.sampleRate && Math.abs(x[i]) < MARK_LEVEL) i++;
  return i < b.sampleRate ? i / b.sampleRate - MARK : 0;
}
