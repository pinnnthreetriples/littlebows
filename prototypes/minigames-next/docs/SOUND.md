# The game's sound

Code: `src/audio/` (the player), `src/core/sound.ts` (what the game calls), `src/design/parts/sound.ts` (scene cues).
Only the deferred engine imports `src/design/parts/audioGraph.ts` (playback, bus levels, motion and recovery times).
The whole files are made by `tools/build-sound.py` from the packs and tunes below; the sources are not in the repository. `tools/cut-sound.py`
cuts them, without encoding again, into what the game loads (`src/audio/files/`). What is held in memory and when: `docs/AUDIO-PERFORMANCE.md`;
how two versions are compared: `docs/AUDIO-BENCHMARK.md`.

Each piece is there twice: Opus in `.ogg`, and AAC in `.m4a` for what cannot decode the first (iPhones before iOS 18.4).

## Music

Clockwork Fortune (OpenAI Sound, LittleBows master 04) opens the first round. Shuffle the other six,
then shuffle all seven for each new round, avoiding an immediate repeat. After a two-second visit,
a screen can bring a track forward once in that round. Other screens leave the music alone. A late
response after leaving the screen can wait in the queue for a normal transition.

| Track | Preferred screen | Source or edit | Seconds |
| --- | --- | --- | ---: |
| Clockwork Fortune | Opening and reels | 04.wav | 95.47 |
| The Black Waltz | Rotation | From 0:43 | 19 |
| The Show Must Be Go | Rotation | First 40 s, fade last 780 ms | 40 |
| One-eyed Maestro | Rotation | Existing game excerpt | 97.9 |
| Magic Escape Room | Secret room | Existing game excerpt | 80.95 |
| The Snow Queen | Rotation | Existing game excerpt | 51.9 |
| Carnivale Intrigue | Wheel | From 0:30 | 46.136 |

`tools/soundtrack.json` refers to the old game excerpts, before segmentation. In the music source folder
put 04.wav from the external masters alongside the six legacy .m4a and .ogg pairs from
`4d641490a:prototypes/minigames-next/src/audio/files/`. Reuse unchanged pairs directly. For the three
edits decode AAC once, cut and fade at 48 kHz, then level and encode both formats.

- Target -20 LUFS before encoding, with gain capped at -2 dBTP on new encodes. Check the whole encodes
  with FFmpeg `ebur128=peak=true`. Apply -5 dB to the older -15 LUFS room mix at playback.
  Lower the entire background playlist by 4 dB relative to the previous 0.85 gain. Effects and stingers keep their levels.
- Sine/cosine crossfades use a common audio clock. Scene changes take 2.25 s. At natural joins start
  2.25 s before the end (3.15 s for Maestro), reaching full level in 1.65 s (1.1 s for Maestro and Clockwork).
  Shorten both envelopes together if decoding finishes late.
- Prefetch 18 s before the transition and normally schedule it 3 s ahead. If the next recording is missing 1.1 s before the join,
  repeat the current tune. A failed file moves to the end of the queue.
- A tune is decoded in pieces of 8 s, each about 6 s before it is heard (`src/audio/tunes.ts`), and joined by 10 ms of the same samples on
  both sides. A piece is let go when it has sounded. The outgoing tune keeps only what is left of it.
- For Clockwork Fortune lift quiet passages with `RIDE`. Ease the boost around isolated accents so that a single peak does not lower the whole track.
- Under a show the music steps back (`music.under`), to half at the least, and no step is quicker than `music.move`. No silence before a blow.
- The page left and come back to: all the sound goes and comes softly (`sleep`, `wake`).

### Credits for the six returning tracks

All under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: an excerpt of each, levelled.

- 'The Black Waltz' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
- "The Show Must Be Go", "One-eyed Maestro", "Magic Escape Room", "The Snow Queen", "Carnivale Intrigue" Kevin MacLeod (incompetech.com),
  Licensed under Creative Commons: By Attribution 4.0 License, http://creativecommons.org/licenses/by/4.0/

## Effects

The effects combine original foley and musical cues with BOOM Library's «Magic Wisp» and «Casual UI»: cut, levelled and packed into nine files (`src/audio/parts.json`). The
BOOM licence allows sounds inside a game and forbids handing them out as sounds: never commit the packs' own files or a sound on its own.

`uv run --no-project --with numpy python tools/build-sound.py --packs <folder of the packs> --studio <folder of original takes> --music <music-sources> --whole <empty folder>` makes every file again
and cuts it (`--only effects`: the effects alone). Keep the whole files: a new cut starts from them. Each sound's recipe (which take, from where, how loud, in how many layers) is in it.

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

The four shafts share five layers (air, ribbon, axle, gear and motor). Each layer runs at its own rate. The gear and ribbon sit on opposite sides of the stereo field.
The mix follows the actual speed in cells per second. It recedes as each shaft locks and fades at the last impact or on exit.
The last slow symbols and the pulse come from the picture itself. A hand stop plays one common impact for the grouped shafts. The embedded return stroke is later on the heavier latches.

- Edit the recordings and timings in `REELS`, `cylinders` and `studio_cuts` in `tools/build-sound.py`. Both original packs are required to rebuild effects.
- Set gain, pitch, stereo position and repeat limits in `src/design/parts/reelsSound.ts`. The invisible rehearsal uses `silently` and must never consume an audible cue.
- Listen with music off first, then with the normal soundtrack. Check a full wind, a hand stop, an automatic row, a win skipped during the count, and leaving during a spin.


## Studio sources and mix

Keep the nine original WAV takes together outside git. The effects-only command is
`python tools/build-sound.py --packs <packs> --studio <takes> --whole <folder of the whole files> --only effects` with NumPy and FFmpeg installed.
For music alone use `--only music --music <music-sources> --whole <folder>`. The cutter reads timing marks from the shipped core bank.
Add `--only music` to the check below if the folder contains only music.
Run `python tools/cut-sound.py <folder> --check` to verify both formats without overwriting the game files.
The studio folder holds pawl, latch, reel, glass, paper, tiny, gift and large, plus LittleBows Playful C
(`01C.wav` from Masters). Award3 uses the opening 2.8 s through the first cadence. Award4 uses the
full 5.95 s, including the delayed answer at 3.3 s.
The current prize bank retains the previous encoded packets through award2. A fresh full build can change
packet offsets, so always ship both formats with their matching `places.json`.
The builder writes both codecs and a timing index. All nine parts decoded take about 31 MiB; the home holds 3.5 of them.

`src/audio/mix.ts` routes every sample to UI, mechanics, ambience, rewards, cinema or stingers.
Music retains its scene fader. Four separate gain nodes dip music, mechanics, ambience and reward impacts under a stinger.
Adjust the depth, recovery and prize thresholds in `src/design/parts/audioGraph.ts`. Keep UI materials in `src/design/parts/studio.ts`.
Both profile switches must be on to hear a musical reward. Ordinary win impacts still play with music off.
Call `award` once at the visible reveal. For stars the thresholds are 10, 50, 100 and 500.
Other prizes use their rarity, with ten or more videos taking the top tier.
Quick spins shorten the lower tiers and suppress repeats for 1.35–2.7 seconds. The two largest tiers bypass that suppression.

Run `npm test` for the mock audio clock, release of reel layers, accelerated reveals, profile switches and repeated taps.
For a listening pass, compare the same spin in stereo and mono, including the last two latches and the prize attack.
Check both codecs, a skipped result and a return to the lobby before the decay finishes.

## Dynamics and lifetime

The 76 effects lie in nine parts. `places.json` holds, for each: its start in the part's `.ogg`, its length, its blow, its start in the `.m4a`,
all in seconds from the marker, which every part has at 50 ms of the first channel. The 60 ms packing gap is outside the indexed regions.
Loop cuts include 100 ms of wrapped audio on either side before encoding. Keep both codecs and the three JSON files from the same run.
A new sound goes into a part of `parts.json` that its screen holds (`NEEDS` in `src/audio/bank.ts`): `tests/unit/sound-memory.test.ts` fails otherwise.
Always verify that the effects-only build leaves the six songs unchanged.

| Action | Source | Control |
| --- | --- | --- |
| Crystal down and wind | Four layered glass, pawl and latch takes | ReelSound.touch and tap, dense strikes ease below 160 ms |
| First turn to peak | Five continuous layers, shared across the four shafts | reelMix.roll maps 25 to unity and 58 to 1.76. The airflow rises quadratically. Gear detail recedes as the motor takes over. |
| Brake and stand | brake or frame with latch | Stereo by column, common slam in the centre. The last shaft ends the bed. |
| Wheel | Rotating wind, axle, five pawls | The shaft carries through taps. The forward predictor selects a different recording at the next divider. Keep the separate pointer tremble locked to the visual cycle. |
| Chest | stamp, hinge, chest | A latch and folded paper move at the lock marker. Reduce later lids in a group. |
| Hat | felt, wand, hat | First two follow the column even before the result arrives. The reveal and bomb still follow the server outcome. |
| Room | glow | A single reflection on selection, at least 14 seconds apart. No ambient timer or new idle loop. |
| Sale | debit, coin | The shared sale plays debit only on a bought response. Skipping its entrance skips price accents. Keep errors, pending states and previews outside this path. |

The 16 one-shot slots exclude music, continuous sources and short release tails. Three slots are reserved against detail floods.
When full, critical sounds may displace a non-critical voice. The cost is proportional to its gain and remaining time, with extra weight
on regular voices. A show and its musical phrase are protected. Retiring a voice removes it from the schedule before fading its source.
The source still counts in browser node telemetry until ended. Master peak rounding now approaches 0.82.

The rotation history builds to full effect across 50 spins. After 24 seconds at rest it decays exponentially.
Only details, the paper and air, busy clicks and the frequency of minor auto awards soften. At full adaptation the detail trim is 27%.
The counter rejects marks closer than 46 ms. The award duck holds for 64% of the scheduled interval, including lead, and is recalculated
on a speed change. Closing the result releases it. Each layer has separate smoothing and release constants in mixer.reels.
The next use of a layer retires its previous tail quickly. A muted loop releases its source even if the animation keeps moving.
If re-enabled during release it resumes after the old source ends, provided the controller still belongs to the scene.
Page hiding drops pending and active hits. The suspended music and retained controllers can resume with the scene.

### Release checks

Run npm test, npm run build:bot, npm run perf and the bot Playwright cases for reels-live, spin, after-spin, sale-tries,
chest-back, sapper and sapper-return. Keep dist-bot unchanged while a browser is reading its hashed chunks.
Force an Opus network failure to exercise AAC. Count distinct ended sources after the last fade. Compare whole recordings through the
WaveShaper output at the same loudness, then check a mono fold and a simulated small speaker. Keep raw library files out of git.
For the future soundtrack, first map bars, keys and phrase endings of original stems. Give the reveal an immediate unpitched impact
and align only its harmonic continuation to the score. Preserve the fallback join and both switches.
