# Pitchroom

A local singing studio with a live tuner, reference keyboard, guided practice, and blind single-note ear training. All microphone processing runs in the browser. The app stores exercise measurements, preferences, and completed exercise recordings locally in this browser and origin.

## Run locally

Use Node.js 22.12 or later and npm. From the project folder, run:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Microphone access requires localhost or HTTPS. A plain HTTP LAN address on a phone will not provide microphone access. Run `npm run build` and `npm run preview` to serve the production build locally.

## Musicianship

Open **Musicianship → Harmony Lab** for a first experiment. Leave the key on C major and select C. Hear the chord, enable the microphone, then sing E after the sound fades. The lab identifies E as scale degree three and the chord’s major third. Sing D and resolve to E to hear how a passing tone feels. **Sing with headphones** gives provisional input readings during accompaniment. The shared detector hears the strongest periodic sound, so speaker bleed and acoustic strings can affect those readings.

| Workspace | What to try |
| --- | --- |
| Learn | Seven short lessons connect notes, scales, intervals, chords, harmony, melody placement and the ukulele. Play the examples and keyboard, explore the circle of fifths, then try each knowledge check. All lessons and tools open immediately. |
| Harmony Lab | Choose the tonic, scale and chord. Compare inversions, arpeggios, a tonic drone and a repeating progression. Change the chord duration and metronome in playback settings. |
| Ukulele Studio | Select high-G or low-G tuning. Tap frets, compare voicings or tune an individual open string. Diagrams show G–C–E–A in physical string order. Suggested finger numbers start at the index finger. |
| Song Workshop | Choose a snippet from the existing song library, or open its arrangement comparison from Songs. Compare the original, estimated vocal fit, easier ukulele shapes and a lower octave when available. Hear or practice a placement, then save it to Progress. |

**Chord sheets and Sing & play.** Open the chord sheet in Ukulele Studio. Enter a progression such as `C:4 Am:4 F:2 G7:2`, embed chords like `[Am]` in your own text, and put `Verse x2` on its own line for a repeated section. Durations use beats. The editor preserves formatting when showing transposed shapes. A suggested tonal center is a hypothesis based on chord compatibility, tonic appearances and cadences. Select the original key manually or leave it unknown. A shape shift of +2 with a capo at fret 3 raises the sounding accompaniment five semitones. A G3–G4 melody then fits C3–C4 if you sing it one octave lower.

Open **Sing & play** from the sheet for alternating practice, headphone accompaniment or a mixed acoustic take. Select an optional matching snippet to supply the starting note. Mixed recording captures the whole performance. Reopen a take under **Progress → Recordings** to seek, loop, or add timestamped observations. A matching reference melody, when saved with the take, can be played alongside it. Current takes support up to two minutes. Chord-only sheets have no melody-range estimate.

**Musical ear and training.** Under **Ear training → Musical ear**, try interval direction, steps and leaps, interval names, chord quality and scale degrees without a microphone. Singing rounds include interval reproduction, root/third/fifth targets, changing chords, tonic resolution, arpeggios and short scale-degree melodies. Choose the target assistance and optionally judge your answer before revealing the result. Listen first in vocal rounds. Finish a multi-note phrase when you are ready. Single-note answers use a 400 ms stable observation. Chord-tone targets accept any octave. Training includes musicianship and listening-only focuses, with pause, skip and early finish. Opening an exercise suggests a level from comparable first attempts. Seven matches in eight varied rounds can raise it by one level. Repeatedly missed topics appear more often, and reported effort can lower the suggested level. You can always choose a different difficulty.

### Evidence and reporting

- The workshop weights pitches by **sung seconds**. Rests contribute no pitch weight. The median and central 80% describe the selected snippet. The range percentage uses the configured bounds. When available, select observations from a single assessment and condition group. Discomfort observations exclude a placement from routine recommendations. Effortful notes and notes without confirmed comfort carry separate penalties. Untested pitches between two observed pitches retain their uncertainty.
- The arrangement ranking minimizes duration-weighted squared semitones outside the range. Within the selected evidence it adds three units per effortful second and 0.35 per second without confirmed comfort, then divides by total pitched seconds. Ties favor smaller vocal shifts. Instrument fit ranks reachable shapes by hand position, fret spread, fretted and muted strings. These are practice heuristics. Global shifts preserve the melodic span.
- **Melodic imitation** and short scored song tests offer retrospective `melody-alignment-v1` evidence. Exact recall checks pitch and octave. Octave-independent recall compares pitch classes and counts octave switches across adjacent matched notes. Relative alignment tests a single global transposition and reports its residual errors. An offset needs at least three supporting notes, two distinct reference pitches, 65% support and an unambiguous alignment. Song comparison is bounded to 64 target notes and 96 detected segments. Timed song percentages retain their existing scoring definition. Connected repetitions, vibrato and detector octave errors can affect the retrospective result.
- **Progress → Musicianship progress** separates tasks, assistance, first attempts and retries. Filter by period, exercise and training session, then export a Markdown summary or detailed `pitchroom-musicianship-v1` JSON with the coaching prompt. The existing general coaching report includes musicianship observations too. Playback, pitch processing and saved audio stay in the browser.

### Implementation

`src/theory/music.ts` handles pitch identity, spelling, keys, structured chord symbols and harmonic relationships. `src/audio/harmony.ts` converts simultaneous pitches into tracks for the existing cancellable Web Audio scheduler. `src/ukulele/` validates actual sounding pitches and implements chord sheets and capo calculations. `src/musicianship/` holds the curriculum, question generation, arrangement ranking, activity validation and reporting. Melody evidence extends the sequence alignment in `src/training/analysis.ts`.

New activities use independent `pitchroom.musicianship.v1.<id>` localStorage records. Chord-sheet text uses `pitchroom.sheet.v1`. Recordings use Pitchroom’s existing IndexedDB store. Historical scores and imported snippets remain readable. No migration of existing recordings or settings is required.

## Practice

- **Live pitch** shows an explicitly labeled example trace before activation. Enable the microphone and sing a single steady note. The graph covers twelve seconds. Auto-follow recenters when your pitch approaches its edge. Lock it to keep the current vertical range.
- **Reference keyboard** plays a note from press to release and sets the chart target. Hold a key with a mouse, touch, or the Space or Enter key on a focused piano key. Choose a starting octave to move the two-octave keyboard. The default tuning is A4 = 440 Hz.
- **Practice** plays a random reference in the configured range. Hold the note inside the selected tolerance for the requested duration. The default is C3–C4, ±25 cents, and 0.7 seconds. Automatic progression applies to guided practice.
- **Ear training** keeps the note and frequency hidden until your first stable attempt. In both exercise modes, **Listen again** sustains the reference until you select **Stop reference**. Scoring resumes after the release tail. Beginner starts at your lowest configured note and includes every semitone through the octave above it, up to your configured high note. Intermediate includes every note from your configured low to high. A guided retry targets the original note. The Musical ear tab adds interval, scale-degree and harmony exercises.
- **Progress** counts completed rounds. A retry updates its original round. First-attempt error is the mean absolute deviation across recorded first attempts. Blind first-attempt accuracy uses all blind rounds. Guided blind retry accuracy uses blind rounds with a completed correction. Each visit to an exercise view groups completed rounds into a session. Miss counts use the original attempt.
- **Settings** controls range, tuning, confidence, tolerance, hold time, playback volume, accidental spelling, theme, progression and input device. Changing devices releases the current input. Enable it again to start listening.

## Architecture

| Location              | Responsibility                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/audio/input.ts`  | Web Audio input lifecycle, Pitchy detection, confidence and level gates, smoothing, reference synthesis and playback isolation |
| `src/core/music.ts`   | Equal temperament, musical types, random targets, stable holds and scoring                                                     |
| `src/core/store.ts`   | Local preferences and history                                                                                                  |
| `src/ui/Chart.tsx`    | High-DPI canvas, note/time axes, history gaps and range tracking                                                               |
| `src/ui/Exercise.tsx` | Listen, sing, reveal and retry transitions                                                                                     |
| `src/ui/`             | Tuner, keyboard, progress and settings views                                                                                   |

Pitchy implements the McLeod Pitch Method. A 4,096-sample window feeds the detector roughly 30 times per second. Amplitude gates quiet frames. Periodicity estimates determine pitch. A short median filter smooths the display and rejects isolated large jumps. Practice holds reset on silence, large timing gaps or instability. The canvas reads a bounded history independently of React's rendering cycle. An oscillator with a gain envelope produces reference tones. The capture stream has no connection to the audio output.

Input is ignored during each reference tone and its short decay interval. Headphones help in reverberant rooms. Stop microphone releases the stream and input context. Closing the page also releases the output context. Cancel a pending permission request in the interface to discard any stream that arrives later.

`NoteEvent` represents a pitch, start time and duration in seconds with optional metadata. `PitchObservation.time` is the browser's monotonic time in milliseconds. Session dates are Unix epoch milliseconds. These types allow future melody comparison to share the current note and scoring utilities.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The Vitest suite covers MIDI octave boundaries, alternative tuning, cents, target selection, steady holds, dropped frames, silence, confidence gates, transient octave errors and synthetic harmonic tones.

## Browser and device considerations

Designed for modern desktop Chrome, Edge, Firefox and Safari with Web Audio and MediaDevices. Mobile Safari and Android Chrome require a secure origin and a user gesture for audio. Input names may only become available after permission is granted.

The detector expects a single fundamental. Chords, backing tracks, strong reflections, breathy attacks and prominent harmonics can cause gaps or octave errors. The input filter accepts approximately 55–1,500 Hz. Bluetooth and browser audio processing can affect latency. Test a real microphone, headphones, permission recovery, mobile audio routing and device switching on your intended hardware. Browser storage is origin-specific and clearing site data removes practice history.

## Sustained notes and coaching reports

In Live pitch, choose a reference key, enable the microphone, click **Measure**, then sing for three seconds. A silent or unreliable frame restarts the continuous hold. Selecting another target or leaving the view cancels a pending take. Each completed take stores summary measurements locally. Start error and end drift use the first and last 250 ms of accepted pitch after measurement begins. Pitch spread covers the middle 80% of estimates and includes any intentional vibrato.

Open **Progress → Coaching report → Preview report** to inspect, copy or download a Markdown report for your own ChatGPT conversation. It includes every saved take, completed rounds, first and corrected results, and counts for two seven-day windows. Older rounds retain their original scores and show “unrecorded” for unavailable settings. Sharing happens when you paste or attach the report yourself.

## Vocal warm-ups

Choose **Warm-ups** for a three-note hum, five-note scale, skipping thirds, or lip trill. **Hear pattern** previews one round. **Start warm-up** gives a four-beat count-in and three rounds with two beats to breathe between them. The starting key sits near the middle of your configured range and rises by a semitone each round where space allows. Narrow ranges use shorter patterns.

Set the tempo and toggle guide notes or metronome clicks before starting. The shaded piano key follows the target and a dot marks the pitch detected by your microphone. Headphones help isolate the guide from the microphone. Completed routines show the percentage of scheduled note time sung within your pitch tolerance, pitch coverage, and individual note scores. The count-in and breaths are excluded. Progress compares successive scored takes at matching settings and the coaching report includes warm-up accuracy. Takes without reliable pitch and older activity remain unscored. Speaker playback can raise guided scores. When recording is enabled you can replay your voice alongside the reference.

## Song exercises

Open **Songs** to browse the cover library. Select a card to practice its phrase. Use **Adjust key** to move up or down one semitone or fit the phrase to your range. The **Your voice** tuner shows the detected note, Hz and tuning offset. Use **Enable tuner** to warm up before a test. The meter pauses during reference playback and the count-in. **Sing with notes** plays the melody in your selected key after three ticks. You can sing along and replay the take when recording is enabled. Headphones help keep the guide out of the microphone. Sing-alongs are unscored so that speaker audio cannot earn pitch credit. Scored singing uses a visual target with the reference melody silent, since a microphone can capture sound from speakers. **Test myself** starts a visual count-in with three audible ticks at your reference volume. After singing, the results screen lets you retry, review the phrase, or return to the library. Each pitched event has its own attack and release. Consecutive events on the same pitch can represent syllables. An optional syllable label provides a visual cue. The score credits scheduled pitched time sung within the selected tolerance. Rests do not count. Missing voice earns no credit, and a fully silent or cancelled test creates no result. Progress and the coaching export include completed sing-throughs. Scoring measures timed pitch and does not distinguish consonants or separate attacks at the same pitch.

The recommended semitone shift minimizes the duration-weighted squared distance of pitches outside your configured range. Ties favor the smallest shift from the written key. The app shows when the whole phrase cannot fit.

The built-in library lives in `src/songs/catalog.json`. **Add a song** generates a copyable AI prompt, checks pasted JSON, and persists each accepted snippet in this browser's local library. Keep a copy of the JSON for reuse on another device. The library combines built-in songs and local imports. Use a card’s pencil button to edit its title, section, or optional HTTP(S) cover image URL. **Advanced JSON** edits the entire snippet. Changes to starter songs are stored as personal overrides, and past takes keep their original titles. To distribute a snippet with the app, add its object to the catalog array. The starter melodies are practice arrangements with simplified timing.

```json
{"version":1,"title":"Repeated-note study","section":"Opening","events":[{"note":"C4","seconds":0.3,"syllable":"da"},{"note":"C4","seconds":0.3,"syllable":"da"},{"note":"C4","seconds":1.2,"syllable":"dum"},{"note":"rest","seconds":0.4}]}
```

Pitch names span A1–F6. Each event lasts 0.1–20 seconds. A snippet can contain up to 256 events and 120 seconds.


## Listen back

Guided practice, ear training, three-second holds, and both song singing modes offer **My take**, **Reference**, and **Together** after a completed attempt. Together plays microphone audio and the target on the same timeline. Songs retain the transposed pitches, reference tuning, rests, and durations from that attempt. The reference is synthesized. Starting a review pauses automatic guided progression.

Find recordings again in **Progress → Recordings**. A retry has its own recording. Scores from before this feature have no microphone audio. Recording is enabled by default and can be turned off under **Settings → Audio input & playback**. Free tuning, reference previews, and cancelled attempts produce no saved clips.

An AudioWorklet captures mono microphone samples during the singing window. Holds retain the scored continuous segment. Songs start at the end of the count-in. Single-note exercises start near the first detected voice, with a maximum of the final two minutes per attempt. IndexedDB stores the PCM samples and reference together in one transaction. Browser storage is origin-specific; clearing site data removes clips. If persistent storage is full or unavailable, a successfully captured take can still be replayed during that visit. The Markdown coaching report contains measurements only.

## Daily Training and listening drills

Training is the opening page. Pick a focus and a 10-, 20-, or 30-minute practice budget. The minutes are suggestions. Complete or skip a block when ready, rest between takes, repeat an exercise, narrow its working range, or finish early. Leaving the page or hiding the tab pauses session time and cancels the active drill. Returning to Training restores the unfinished session paused. A completed session keeps its practiced time, skips, take summaries, and optional comfort and effort check-in.

**Melodic imitation** is also available from Ear training. Hear an original phrase, replay it if desired, then start your take. Sing when the visible three-second countdown ends. Blind takes hide the pitches until review. A guided retry uses the same phrase. Five levels progress from two-note patterns to longer phrases with varied rhythms. Targets always fit the configured range. Very narrow ranges necessarily produce repetitions.

- **Pitch recall** segments confident voiced frames and uses edit-distance alignment to compare note order without requiring the reference tempo. Absolute recall credits aligned pitches within the chosen tolerance. Relative interval accuracy compares successive aligned intervals after allowing a constant transposition, with an interval tolerance of twice the single-note tolerance. Both account for missing and extra notes. One detected note provides no interval evidence.
- **Pitch and rhythm** adds two measurements. The existing song scorer measures the fraction of scheduled note time sung in tune. Rhythm measures detectable note starts within 150 ms of scheduled starts, counting each onset once. The reveal overlays the scheduled and detected pitch segments on the same time and pitch axes. A sustained pitch across repeated targets may contain no detectable re-attack. Very brief slides, breathy voice, and timing gaps can also affect segmentation.
- **Clean note attacks** compares the first reliable pitch window with the last settled window in the first reliable continuous voiced segment. The first estimate uses a median over up to 110 ms. A settled window needs 200 ms of continuous pitch within a 45-cent spread. Time to tolerance needs at least 55 ms in the target band. Unavailable measurements stay blank. A correction is reported when settled absolute error is at least 40 cents smaller than initial error. These are practice heuristics measured from the first reliable frames. They cannot locate physical phonation onset.

The daily plan also uses the existing blind pitch exercise, song library/player, warm-up patterns, and sustained-note analyzer. New recordings use the same AudioWorklet, IndexedDB stores and **My take / Reference / Together** controls. Audio saving is optional. Preview, cancellation, and insufficient voiced evidence do not create scored attempts. Progress and the Markdown report include completed sessions and new drill results.

### Implementation and storage

- `src/training/analysis.ts` contains range-fitting melody generation, confidence-gated note segmentation, sequence alignment, onset matching and attack analysis. Capture timestamps use the monotonic browser clock. Saved detected note timings are relative to the singing cue.
- `src/training/session.ts` defines plans, block transitions, recommendation rules and versioned records. The starting recommendations use recent blind first attempts and comfort/effort check-ins. A three-note suggestion needs accurate blind recall across three distinct comfortable low-effort sessions and explicit approval. Suggestions never change the saved vocal range.
- `src/ui/Training.tsx` orchestrates independent drills and session timing. `ResponseDrill.tsx` owns reference, decay, count-in, microphone, capture, review and cancellation for listen-and-respond drills. The UI samples progress independently of the pitch callback.
- New LocalStorage entries use `pitchroom.training.v1.session.<id>` and `pitchroom.training.v1.attempt.<id>` with explicit schema versions. Older installations start with empty training history. There is no destructive migration or reinterpretation of historical scores. No external service receives recordings or reports.

### Training roadmap

The daily plan includes discrete held vowels and continuous register glides. The assessment lab below adds per-note comfort, history and coaching reports. Longer free-studio recording, looping, and broader adaptive training remain future work.

For real-microphone validation, try quiet voiced vowels, noisy or breathy attacks, natural vibrato, separated and connected repeated notes, and comfortable slides. Compare against a listening review on headphones. Bluetooth latency and room reflections particularly affect onset timing. The application measures detected pitch and timing, and stores comfort as self-report. Stop practicing if singing causes pain, burning, unusual hoarseness, or significant discomfort.

## Register practice and finding your range

**Vocal range → More exercises → Falsetto & transitions** offers a light descending oo, a chest-to-head return glide, and a lip-trill bridge. Pick an easy lower note and slide width. Preview the continuous reference, then follow its contour after the three clicks. A light trace shows detected pitch while singing. The take review compares both contours, including gaps in detection. Register names describe the singer’s intended exercise. The app measures pitch and leaves register identification to the singer. Background on gentle lip trills is available from [Cambridge University Hospitals](https://www.cuh.nhs.uk/patient-information/lip-trills-exercises/).

Listen-and-respond exercises default to **Unhurried**. **Long holds** stretches the reference and response timing together, and **Original** restores the earlier pace. The session clock in the corner measures elapsed active practice across blocks. The three-count within a drill cues the microphone response.

## Vocal Assessment Lab

Open **Vocal range → Find my range**. Hum any comfortable pitch after the countdown. Pitchroom listens for a steady hum and plays that note back. Take as long as you need to find it. The timer adds reliable on-target time until it totals two seconds. A breath, a different pitch, or a reference replay pauses the count. Replay the note or mark it too difficult while listening. Optional recordings and acoustic metrics cover up to the last 30 seconds since first reaching the target. It then explores one semitone at a time, starting downward. Mark a note easy, effortful, or too difficult. A difficult lower note offers a switch to just above the starting pitch. On the upper side it offers the results. Pause or finish whenever you like. Your summary lists the notes you actually held and marked easy. Open the full assessment for measurements, recordings and exports.

**Start quick test** uses the same hum, timer and ratings. It samples in four-semitone steps, then tests midpoints between the last easy target and the first effortful or difficult target on each side. The estimate includes only tested notes.

**More exercises** contains the comfort map, three-note check-in, and falsetto practice. The first two use three-second responses. Their optional customization includes pitch limits, vowel, singing volume, recording and reference settings.

Each take plays a reference, allows its decay, and gives three audible ticks. The microphone response window begins at **Sing now**. Rate effort from 1 (very easy) to 5 (excessive effort), add an optional coordination description, tag or note, and move on when ready. An excessive-effort rating or a discomfort/tension tag offers an end to that direction. Skip, pause or finish at any point. Pausing keeps completed takes and the current target. Finishing early produces a partial assessment. A cancelled response produces no attempt. You can edit observations later in the profile.

**Your results → Vocal profile** opens a chromatic pitch axis. Choose a session, switch the map between effort and objective measurements, and select a pitch to inspect its contributing takes. A raw extreme may appear under a different pitch from its target. Saved recordings provide voice, reference and combined playback. Filters cover instructed vowel, singing volume, direction, perceived coordination and reliability. Select an older session for a same-target comparison. The journal belongs to the selected session. Practice limits change only when you choose the button to apply comfortable endpoints.

### Reading the evidence

| Evidence | Interpretation |
| --- | --- |
| Raw extremes | Lowest and highest in-band raw detector estimates in the response window. The view flags unsupported, low-confidence and possible octave observations. Background sound can produce an estimate. |
| Sustained | An observed rounded note held for 750 continuous ms in a 50-cent band. A suspected octave substitution relative to the target is excluded. Untested pitches between endpoints stay untested. |
| Matched, repeatable and comfortable | A match requires a steady target inside the configured tolerance for 750 continuous ms. Two matching takes on a target under the same recorded conditions support repeatability. Comfort requires a matched take rated 1 or 2 without a discomfort or tension tag. |
| Initial and settled pitch | Initial signed error uses the first 110 ms of the first reliable run. Settled error uses the final stable 200 ms window in the last reliable run. Entry and stability latencies start at the first reliable detection. Physical vocal onset can precede it. |
| Coverage and time in tune | Reliable voiced time sums adjacent accepted frame intervals. Coverage divides that time by the expected response window. In-tolerance time is reported against both reliable voiced time and the whole response window. |
| Spread, drift and confidence | Spread is P90 minus P10, in cents. Drift compares the first and last 200 ms medians in an uninterrupted run of at least 400 ms. Clarity and RMS describe the microphone signal. Vibrato can widen spread. |
| Gaps and uncertainty | Filtered frames must meet the configured confidence, frequency and RMS gates. Gaps over 125 ms or jumps over six semitones split runs. Runs shorter than 100 ms or three frames do not qualify. Missing measurements are null in JSON and shown as a dash in reports. |

Effort and perceived coordination are singer reports. Recordings, pitch and signal level provide limited evidence about what a singer felt. The lab measures acoustic continuity and pitch accuracy. A change in detected range alone does not establish an improvement in singing.

### Sharing results with a coach

Open **Coaching export** from the lab or **Progress**. Select the latest assessment, a seven- or thirty-day window, particular sessions, or all assessments. Add optional context for this export. Copy or download concise or detailed Markdown and copy the coaching prompt into your own conversation. The earlier range check can be included explicitly. Comparisons use the nearest preceding session with matching targets and recorded conditions, with baseline dates shown even when outside the selected period.

The JSON schema identifier is `pitchroom.vocal-assessment/1`. The document includes the app version, export date, relevant preferences, definitions, condition summaries, comparisons, and a `sessions` array. Each session holds the ordered target protocol, cursor, skipped positions, journal, detector rules, conditions, and attempts. Each attempt holds a target, objective metrics, raw extremes with quality flags, subjective observations, and an optional local recording ID. With detailed traces enabled at both capture and export, each trace point includes milliseconds relative to the response cue, raw and filtered pitch, fractional MIDI, target, clarity, RMS and reliability. Missing traces and unavailable marker data use null. CSV contains one row per take. Local recording IDs refer to this browser's audio store. Exports contain no audio or browser device identifiers.

### Storage and implementation

- `src/assessment/measure.ts` computes assessment metrics independently of earlier exercise scores. The shared audio engine supplies both raw and display-filtered observations.
- `src/assessment/session.ts` defines the protocols, progression, session metadata and optional trace persistence. Each assessment has its own versioned localStorage key, `pitchroom.assessment.v1.<id>`. The browser's IndexedDB stores optional traces in `pitchroom-assessment-traces` and existing recording infrastructure stores audio in `pitchroom-recordings`.
- `src/assessment/report.ts` supplies the classification, comparison and report logic used by the profile and exports. Input aliases are local pseudonyms. Unknown processing settings stay unknown. Conditions with differing recorded values are excluded from same-condition comparisons.
- Earlier `pitchroom.range.v1` data remains readable in assessment history with its original comfort confirmations. No frame measurements or recording links are reconstructed. Browser storage is origin-specific and subject to quota and clearing. Export periodically to retain a portable record.

### Remaining assessment work and device validation

This release implements the first priority, plus optional recordings and traces, a three-note check-in and same-condition session comparisons. Future increments cover timestamped transition markers aligned to reliable pitch, synchronized trace playback, WAV and recording-storage controls, a visual protocol builder with validated JSON import, counterbalanced vowel and volume comparisons, a fixed multi-exercise control baseline, and comparisons across date ranges.

Automated and generated-audio tests cover the data model and capture workflow. Real-microphone validation still needs quiet vowels and breathy falsetto, strong room reflections or speaker leakage, natural vibrato, octave ambiguity, Bluetooth latency and device switching on the intended desktop and mobile hardware. Listen to the take alongside its reference before interpreting an unusual result.


## Response timing in scored phrases

Warm-ups, song tests and timed melodic imitation allow a small consistent response delay. Pitchroom evaluates one offset from 0 to 250 ms in 10 ms steps for the whole take. The adjustment needs support from at least two different target pitches, each with at least 50% in-tune time and 100 ms of reliable coverage. It is used when it improves the overall score by at least two percentage points. A single note hold keeps its original response timing. A 250 ms capture tail includes the end of a delayed final note.

The same offset applies to every note and to onset scoring in timed melodic imitation. Changes in speed, missed notes, silence, and pitch errors still affect the result. The result stores the adjusted score, original score, response delay, and scoring version `response-offset-v1`. Earlier takes retain their original scores. Warm-up comparisons require the same scoring version.

For newly recorded timed takes, **Together** aligns the reference with the estimated response. Uncheck **Align reference with my response** to hear the original timing. The microphone audio keeps its captured timing. The offset is an estimate from detected pitch, so it combines response timing with microphone and detector latency. Real-device listening checks are still needed, especially with Bluetooth.

Live pitch, blind note matching, untimed melodic recall, direct attack measurements and assessment-lab response latencies retain their existing measurement definitions. Untimed recall already evaluates note sequence independently of the playback clock.
