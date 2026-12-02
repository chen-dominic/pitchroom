export interface Example {
  label: string;
  groups: number[][];
}
export interface Lesson {
  title: string;
  intro: string;
  explore: string;
  song: string;
  examples: Example[];
  question: string;
  choices: string[];
  answer: number;
  why: string;
  shape?: number[];
}
const line = (label: string, notes: number[]): Example => ({
  label,
  groups: notes.map((n) => [n]),
});
export const lessons: Lesson[] = [
  {
    title: "Meet the notes",
    intro:
      "Twelve pitch classes repeat in each octave. C3 and C4 share a letter. C4 vibrates twice as fast. A4 uses the tuning frequency in your settings.",
    explore:
      "Play the two Cs. Then tap neighboring piano keys. One key apart is a semitone, two is a whole tone. Singing a little sharp or flat means landing above or below a pitch.",
    song: "Try humming the same opening note in two octaves. Its color changes, but its relationship to the chords stays familiar.",
    examples: [
      line("C3 and C4", [48, 60]),
      line("Half step, whole step", [60, 61, 60, 62]),
    ],
    question: "What stays the same from C3 to C4?",
    choices: ["Frequency", "Pitch class", "Octave number"],
    answer: 1,
    why: "Both are C. Moving up one octave doubles the frequency.",
  },
  {
    title: "Find the home note",
    intro:
      "A melody often feels settled on the tonic, the home note of its key. Number the scale from that note. Major follows whole, whole, half, whole, whole, whole, half steps.",
    explore:
      "Compare C major and D major. Then hear A minor, which shares C major’s key signature. A key signature lists the usual sharps or flats. Harmonic minor raises degree seven for a stronger pull home.",
    song: "A key describes musical relationships. It can sit in any octave. The melody’s actual pitches determine how high you sing.",
    examples: [
      line("C major", [60, 62, 64, 65, 67, 69, 71, 72]),
      line("D major", [62, 64, 66, 67, 69, 71, 73, 74]),
      line("A natural minor", [57, 59, 60, 62, 64, 65, 67, 69]),
      line("A harmonic minor", [57, 59, 60, 62, 64, 65, 68, 69]),
    ],
    question: "What does transposing the whole melody preserve?",
    choices: ["Starting frequency", "Interval pattern", "Note names"],
    answer: 1,
    why: "Each pitch moves by the same distance, so every interval stays intact.",
  },
  {
    title: "Hear distance and direction",
    intro:
      "An interval measures distance between notes. Melodic intervals unfold in time. Harmonic intervals sound together. A unison repeats a pitch and an octave spans twelve semitones.",
    explore:
      "Listen to a rising fifth, sing it back, then hear the same jump from a new starting note. Try the descending example.",
    song: "Remembering the distance between notes lets you start a familiar tune wherever your voice feels at ease.",
    examples: [
      line("Rising fifth", [55, 62]),
      line("Same leap from C", [60, 67]),
      line("Falling fifth", [62, 55]),
      { label: "Together", groups: [[55, 62]] },
    ],
    question:
      "G down to the C below spans seven semitones. Which interval is it?",
    choices: ["Perfect fifth", "Major third", "Octave"],
    answer: 0,
    why: "Seven semitones make a perfect fifth in either direction.",
  },
  {
    title: "Build a chord",
    intro:
      "Stack alternate scale notes to get a root, third and fifth. C–E–G is C major. Lower E to E♭ for C minor. Another stacked third adds a seventh.",
    explore:
      "Hear C major on the G–C–E–A ukulele shape 0–0–0–3. Compare a minor third and an inversion, where a different chord tone goes in the bass.",
    song: "Roman numerals describe chords by degree. In C major, I–vi–IV–V means C–Am–F–G. The same numerals work when you change key.",
    examples: [
      { label: "C major", groups: [[67, 60, 64, 72]] },
      { label: "C minor", groups: [[60, 63, 67]] },
      { label: "C/E inversion", groups: [[64, 67, 72]] },
      { label: "C major seventh", groups: [[60, 64, 67, 71]] },
    ],
    shape: [0, 0, 0, 3],
    question: "Which note changes C major to C minor?",
    choices: ["G to G♭", "C to B", "E to E♭"],
    answer: 2,
    why: "The third determines major or minor in these triads.",
  },
  {
    title: "Hear tension resolve",
    intro:
      "A melody can rest on a chord tone or travel between chord tones. A passing tone joins two different notes by step. A neighbor tone steps away and comes back.",
    explore:
      "Listen to F settle onto E above C major. On the keyboard try C–D–E, then E–F–E. Sing the moving voice after listening.",
    song: "Scale tones and chromatic notes can both add expression. A held melody note can take on a new role when the chord underneath changes.",
    examples: [
      {
        label: "F resolves to E",
        groups: [
          [48, 55, 64, 65],
          [48, 55, 64],
        ],
      },
      {
        label: "Hold C over C, Am and F",
        groups: [
          [48, 52, 55, 72],
          [45, 52, 57, 72],
          [41, 53, 57, 72],
        ],
      },
    ],
    question: "Over C major, what can D do between C and E?",
    choices: [
      "Act as a passing tone",
      "Become the chord root",
      "Change the song key automatically",
    ],
    answer: 0,
    why: "D connects two chord tones by step.",
  },
  {
    title: "Place a melody in your voice",
    intro:
      "A melody has particular notes, a contour and a range. Tessitura describes where it spends most of its time. Two songs with the same extremes can feel very different.",
    explore:
      "Compare this original phrase in five versions. Listen for a changed interval when just one note moves. A parallel harmony line can fit the key while differing from the melody.",
    song: "Try a whole-phrase octave change or transpose the accompaniment with the melody. Either can help you keep a continuous line.",
    examples: [
      line("Original", [60, 64, 67, 64]),
      line("Octave lower", [48, 52, 55, 52]),
      line("Transpose up two", [62, 66, 69, 66]),
      line("Octave switch", [60, 64, 55, 52]),
      line("One different note", [60, 65, 67, 64]),
    ],
    question: "Which version changes the contour?",
    choices: [
      "All notes down an octave",
      "All notes up two semitones",
      "Only the top note drops an octave",
    ],
    answer: 2,
    why: "Moving one note can turn a rising interval into a fall.",
  },
  {
    title: "Connect the ukulele and voice",
    intro:
      "The strings run G–C–E–A. In high-G tuning the G string sounds above the C and E strings. A fret raises a string by one semitone. A capo moves the open-string starting point.",
    explore:
      "Compare an open C shape with that same shape at capo 2. Listen to its new sounding root, then hum that root in a comfortable octave.",
    song: "Find the first vocal note separately from the chord shape. You can sing a melody an octave lower while the capo raises the accompaniment.",
    examples: [
      { label: "Open C shape", groups: [[67, 60, 64, 72]] },
      { label: "C shape, capo 2", groups: [[69, 62, 66, 74]] },
      line("D starting notes", [62, 50]),
    ],
    shape: [0, 0, 0, 3],
    question: "What sounds when you play a C shape at capo 2?",
    choices: ["B♭ major", "D major", "C minor"],
    answer: 1,
    why: "Every string rises two semitones. C shapes now sound in D.",
  },
];
