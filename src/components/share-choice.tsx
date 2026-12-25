"use client";

const CHOICES = [
  { value: "totals", title: "Totals only", about: "They see how much you earned, spent and invested. Nothing else." },
  { value: "full", title: "Full details", about: "They also see your spending by category and your investment mix." },
] as const;

export function ShareChoice({
  value,
  onChange,
  disabled,
}: {
  value: "totals" | "full";
  onChange: (value: "totals" | "full") => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="font-semibold">What your family can see</legend>
      {CHOICES.map((choice) => (
        <label key={choice.value} className="mt-2 flex cursor-pointer gap-3">
          <input
            type="radio"
            name="share"
            className="mt-1 size-4 accent-cloth"
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
          />
          <span>
            {choice.title}
            <span className="block text-[15px] text-ink-soft">{choice.about}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
