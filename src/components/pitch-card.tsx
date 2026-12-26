import type { PitchView } from "@/lib/cards";

/** What a caller said on the left, and what to ask them back. */
export function PitchCard({ pitch }: { pitch: PitchView }) {
  return (
    <section lang={pitch.language} className="overflow-hidden rounded-md border border-rule bg-sheet text-ink" aria-label={pitch.title}>
      <h3 className="border-b border-rule px-4 py-2.5 font-semibold">{pitch.title}</h3>
      {pitch.alarm && <p className="bg-cloth px-4 py-3 font-medium text-white">{pitch.alarm}</p>}
      <ul className="divide-y divide-rule">
        {pitch.signs.map((sign) => (
          <li key={sign.finding} className="px-4 py-3">
            <p className="text-[15px] text-ink-soft">{sign.finding}</p>
            <p className="mt-0.5 text-lg leading-snug font-medium">{sign.question}</p>
          </li>
        ))}
      </ul>
      <p className="border-t border-rule px-4 py-2.5 text-[15px]">{pitch.footer}</p>
    </section>
  );
}
