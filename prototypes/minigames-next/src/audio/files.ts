// The sound's files: fetched, decoded, and where the time a file counts from is in what came out (tools/cut-sound.py wrote them).
import { playback as K } from "../design/parts/audioGraph";

/** the same sound as Opus and, for what cannot decode it (iPhones before iOS 18.4), as AAC */
export type File = readonly [ogg: string, m4a: string];
/** where the mark a file starts with was put, s; how loud a sample of it is at least */
const MARK = 0.05, MARK_LEVEL = 0.3; // not-look: written by tools/build-sound.py
const RATE = 48000; // not-look: the files' own rate
/** taken back once a phone that promised to decode Opus has failed to: it would download both files of every sound */
let opus = !!document.createElement("audio").canPlayType('audio/ogg; codecs="opus"');

async function bytes(url: string): Promise<ArrayBuffer> {
  const gone = new AbortController(), late = setTimeout(() => gone.abort(), K.patience);
  try {
    const r = await fetch(url, { signal: gone.signal });
    if (!r.ok) throw new Error(`sound ${r.status}`);
    return await r.arrayBuffer();
  } finally {
    clearTimeout(late);
  }
}

/** Fetches a file and gives it to `read`; one that did not come or could not be read has its AAC instead. */
export async function load<T>(file: File, read: (data: ArrayBuffer, aac: boolean) => Promise<T>): Promise<T> {
  if (opus) {
    const data = await bytes(file[0]).catch(() => null);
    if (data) {
      try {
        return await read(data, false);
      } catch {
        const got = await read(await bytes(file[1]), true);
        opus = false;
        return got;
      }
    }
  }
  return read(await bytes(file[1]), true);
}

/** (not by the context that plays: there is none before the first touch) */
export const decode = (ctx: AudioContext | null, data: ArrayBuffer): Promise<AudioBuffer> =>
  (ctx ?? new OfflineAudioContext(2, 1, RATE)).decodeAudioData(data);

/** Where the file's own time 0 is in what the browser decoded: a decoder adds or cuts some silence at the start. */
export function zero(b: AudioBuffer): number {
  const x = b.getChannelData(0);
  let i = 0;
  while (i < b.sampleRate && Math.abs(x[i]) < MARK_LEVEL) i++;
  return i < b.sampleRate ? i / b.sampleRate - MARK : 0;
}
