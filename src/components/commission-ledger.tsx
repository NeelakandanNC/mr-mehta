"use client";

import { useState } from "react";
import { COMMISSION, commissionCost } from "@/lib/money/commission";
import { formatINR } from "@/lib/money/format";

const GROWTH_BPS = 1000;
const AMOUNTS = [100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000];

const rupees = (paise: bigint) => formatINR((paise / 100n) * 100n);

/** Double entry: what leaves your side of the book turns up on the seller's. */
export function CommissionLedger() {
  const [step, setStep] = useState(3);
  const [years, setYears] = useState(15);
  const principal = BigInt(AMOUNTS[step]) * 100n;
  const { without, after, lost, paid } = commissionCost(principal, years, GROWTH_BPS, COMMISSION.bps);

  return (
    <div>
      <div className="grid gap-x-12 gap-y-5 sm:grid-cols-2">
        <label>
          <span className="flex items-baseline justify-between">
            You invest once <span className="amount text-xl">{formatINR(principal)}</span>
          </span>
          <input
            type="range"
            className="mt-1 w-full accent-cloth"
            min={0}
            max={AMOUNTS.length - 1}
            value={step}
            aria-valuetext={formatINR(principal)}
            onChange={(e) => setStep(Number(e.target.value))}
          />
        </label>
        <label>
          <span className="flex items-baseline justify-between">
            You leave it for <span className="amount text-xl">{years} years</span>
          </span>
          <input
            type="range"
            className="mt-1 w-full accent-cloth"
            min={1}
            max={30}
            value={years}
            aria-valuetext={`${years} years`}
            onChange={(e) => setYears(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="mt-8 grid overflow-hidden rounded-md border border-rule bg-sheet md:grid-cols-[1fr_1.75rem_1fr]" aria-live="polite">
        <div className="px-5 py-6 sm:px-8">
          <h3 className="text-xl font-semibold">Your side</h3>
          <dl className="mt-4 divide-y divide-rule border-y border-rule">
            <Line name="Bought directly" amount={rupees(without)} />
            <Line name="Bought through a seller" amount={rupees(after)} />
          </dl>
          <p className="mt-5">You end up with less by</p>
          <p className="amount text-4xl text-cloth sm:text-5xl">{rupees(lost)}</p>
        </div>
        <div aria-hidden className="spine hidden md:block" />
        <div className="border-t border-rule px-5 py-6 sm:px-8 md:border-t-0">
          <h3 className="text-xl font-semibold">The seller&apos;s side</h3>
          <dl className="mt-4 divide-y divide-rule border-y border-rule">
            <Line name="Every year, on what you hold" amount={`${(COMMISSION.bps / 100).toFixed(2)}%`} />
            <Line name="For as long as you hold it" amount={`${years} years`} />
          </dl>
          <p className="mt-5">They are paid about</p>
          <p className="amount text-4xl sm:text-5xl">{rupees(paid)}</p>
        </div>
      </div>
      <p className="mt-4 max-w-[75ch] text-[15px] text-ink-soft">
        An example, not a forecast. It assumes the same mutual fund grows 10% a year either way, and that the seller&apos;s
        commission is the only difference. The rate is the 2025-26 average across 44 fund houses,{" "}
        <a className="underline underline-offset-2 hover:text-ink" href={COMMISSION.sourceUrl}>
          from Cafemutual&apos;s study of their disclosures
        </a>
        . Your fund&apos;s rate may differ.
      </p>
    </div>
  );
}

function Line({ name, amount }: { name: string; amount: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt>{name}</dt>
      <dd className="amount text-lg">{amount}</dd>
    </div>
  );
}
