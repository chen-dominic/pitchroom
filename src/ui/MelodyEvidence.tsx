import type { recallScore } from "../training/analysis";
type Comparison = NonNullable<ReturnType<typeof recallScore>>["comparison"];
export function MelodyEvidence({ value }: { value?: Comparison }) {
  if (!value) return null;
  return (
    <details>
      <summary>Compare the melody by ear</summary>
      <p>
        Pitch classes matched · {value.pitchClassPct}% when octave placement is
        flexible. {value.octaveSwitches} changes of octave placement and{" "}
        {value.contourChanges} changes of direction among adjacent matching
        pitch classes.
      </p>
      <p>
        {value.offset === null
          ? "Too little or ambiguous evidence for a single transposition."
          : value.offset === 0
            ? "The reference placement has the strongest support."
            : "The phrase appears " +
              Math.abs(value.offset) +
              " semitones " +
              (value.offset > 0 ? "above" : "below") +
              " the reference."}{" "}
        {value.support} supporting notes from {value.observations} detected.{" "}
        {value.missing} missing and {value.extra} extra under the relative
        alignment.
      </p>
      <small>
        Flexible timing · detector octave jumps and connected repetitions can
        change these estimates.
      </small>
    </details>
  );
}
