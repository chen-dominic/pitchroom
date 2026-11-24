# Pitchroom

A local singing studio with a live tuner, reference keyboard, guided practice, and blind single-note ear training. All microphone processing runs in the browser. The app stores exercise measurements, preferences, and completed exercise recordings locally in this browser and origin.

## Run locally

Use Node.js 22.12 or later and npm. From the project folder, run:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Microphone access requires localhost or HTTPS. A plain HTTP LAN address on a phone will not provide microphone access. Run `npm run build` and `npm run preview` to serve the production build locally.

## Practice

- **Live pitch** shows an explicitly labeled example trace before activation. Enable the microphone and sing a single steady note. The graph covers twelve seconds. Auto-follow recenters when your pitch approaches its edge. Lock it to keep the current vertical range.
- **Reference keyboard** plays a note from press to release and sets the chart target. Hold a key with a mouse, touch, or the Space or Enter key on a focused piano key. Choose a starting octave to move the two-octave keyboard. The default tuning is A4 = 440 Hz.
- **Practice** plays a random reference in the configured range. Hold the note inside the selected tolerance for the requested duration. The default is C3–B3, ±25 cents, and 0.7 seconds. Automatic progression applies to guided practice.
- **Ear training** keeps the note and frequency hidden until your first stable attempt. In both exercise modes, **Listen again** sustains the reference until you select **Stop reference**. Scoring resumes after the release tail. Beginner uses the lowest seven chromatic notes of the configured range, or fewer for a smaller range. Intermediate uses the full range. A guided retry targets the original note. This version focuses on individual notes.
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
