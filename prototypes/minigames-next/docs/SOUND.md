# The game's sound

Code: `src/audio/` (the player), `src/core/sound.ts` (what the game calls), `src/design/parts/sound.ts` (levels and times).
The files in `src/audio/files/` are made by `tools/build-sound.py` from the packs and tunes below; the sources are not in the repository.

Each piece is there twice: Opus in `.ogg`, and AAC in `.m4a` for what cannot decode the first (iPhones before iOS 18.4).

## Music

All under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: an excerpt of each, levelled.

- 'The Black Waltz' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
- "The Show Must Be Go", "One-eyed Maestro", "Magic Escape Room", "The Snow Queen", "Carnivale Intrigue" Kevin MacLeod (incompetech.com),
  Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/

How it goes on without a seam (the owner, 2026-12-25: the music must never vanish for a moment, and every change must be smooth):

- Let the last chord decay under the next entrance. Schedule the new source 2.25 s before the old one ends. Its exponential rise reaches
  95% after 1.1 s. Dampen the outgoing tail after 0.85 s, or 0.38 s for Carnivale, which holds its level longer.
- The shipped Magic Escape Room excerpt measures -15 LUFS integrated. The other five are near -20 LUFS.
  The playback trim in `music.magicGain` offsets that difference. Check both formats with FFmpeg `ebur128=peak=true` after replacing any files.
- Prefetch 18 s before the transition and normally schedule it 3 s ahead. If the next recording is missing 1.1 s before the join,
  repeat from the current buffer. A failed file moves to the end of the queue. Release the outgoing buffer when its source ends.
- A tune's own quiet passages are lifted (`RIDE`): on a phone, under the game's sounds, 10 dB down is no music at all.
- Under a show the music steps back (`music.under`), to half at the least, and no step is quicker than `music.move`. No silence before a blow.
- The page left and come back to: all the sound goes and comes softly (`sleep`, `wake`).

The licence asks for these names where players can find them: the last card of the profile (`src/screens/profile/sound.ts`). A tune taken
out or put in changes that line too.

## Effects

Made from BOOM Library's «Magic Wisp» and «Casual UI»: cut, levelled and packed into one file (`effects`). The
BOOM licence allows sounds inside a game and forbids handing them out as sounds: never commit the packs' own files or a sound on its own.

`uv run --no-project --with numpy python tools/build-sound.py --packs <folder of the packs> --music <folder of the tunes>` makes every file again
(`--only effects`: the effects alone); each sound's recipe (which take, from where, how loud, in how many layers) is in it.

The effects bus runs at 0.82 before the shared limiter. Encoded bursts can overshoot full scale on decode.
Keep three of the sixteen voices available when the active sounds are mostly pegs, taps and counters.
For interface motion and the sale use `accent` in `core/sound.ts`. Adjust gain, rate and minimum interval in `soundLook.accents`.
Use the normal `pressable` tap on standard buttons. A sale chest has its own wood sound, a receipt sounds only on confirmation.

## How a sound is put on a moment

- A moment of a GSAP show: `cue(tl, name, at)`. The BLOW of the sound is heard at `at`; the call goes ahead by the sound's own rise and the
  phone's delay, and keeps to the picture when the player hurries the show: whoever speeds its timeline up calls `hurryShow` with it.
- Something that has just happened (a tap): `sfx(name)`. A sound for that has its blow in its first 20 ms (`tests/unit/sound.test.ts`).
- A finger is answered as it comes DOWN (`pressable`, the ruby, the dimmed background), with the haptic: at the lift it is 100 ms late. Only on a page
  that scrolls the lift alone tells a press from a scroll, and the sound waits for it.
- The first tune is read after the effects, or at first touch if that comes sooner: read at the touch, it began 3 s after it.
- The wheel's clicks follow the wheel's own timetable (`src/audio/wheel.ts`), not the frames.
- Buttons need nothing: `pressable` plays `tap` itself (`tone`: its height; 0 when the button has a sound of its own).
- The music: `musicUnder(what)` for a moment of a show, which then has to end with `musicUnder("rest")` or `endShow()`, on the way of a failure
  too (the `catch` of a spin does it). A scene where it is quieter has `softMusic = true`; `core/nav.ts` sets the level as scenes change.
- A show closed or left in the middle ends with `endShow()` (`core/nav.ts` does it for a scene that is left): the music comes back, and a blow
  that was asked for ahead and has not struck yet is not heard any more.

## What the player can turn off

«Музыка» and «Звуки» in the profile, each on its own, kept on the phone (`lbMusicOff`, `lbSoundOff`).

## Reels

The four shafts share one stereo loop. The teeth are staggered in the mix, so their rhythm stays even when the phone misses a frame.
The loop follows the actual speed in cells per second. It recedes as each shaft locks and fades at the last impact or on exit.
The last slow symbols and the pulse come from the picture itself. A hand stop plays one common impact for the grouped shafts.

- Edit the recordings and timings in `REELS` and `cylinders` in `tools/build-sound.py`. Both original packs are required to rebuild effects.
- Set gain, pitch, stereo position and repeat limits in `src/design/parts/reelsSound.ts`. The invisible rehearsal uses `silently` and must never consume an audible cue.
- Listen with music off first, then with the normal soundtrack. Check a full wind, a hand stop, an automatic row, a win skipped during the count, and leaving during a spin.
