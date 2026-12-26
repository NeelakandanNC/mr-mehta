import Link from "next/link";
import { APP_NAME } from "@/config";
import { COMMISSION } from "@/lib/money/commission";
import { SAMPLES } from "@/lib/samples";
import { CommissionLedger } from "./commission-ledger";
import { GuestButton } from "./guest-button";
import { PitchCard } from "./pitch-card";

const SEBI_REGISTER = "https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=13";

/** The real card for this call, as the app shows it. */
const CALL = {
  title: "Questions to ask before saying yes",
  alarm: null,
  language: "en-IN",
  footer: "There is no need to agree today. Please read everything first, then call back.",
  signs: [
    { finding: "There is a push to decide quickly.", question: "Please email the full document, so there is a week to read it.", sure: 98 },
    { finding: "The seller promised a profit.", question: "Please write down this profit as guaranteed, and sign it.", sure: 96 },
    { finding: "The money gets locked in.", question: "If this is stopped after one year, how many rupees come back?", sure: 95 },
  ],
};

const JOBS = [
  ["Send a bank statement, a bill or a payment screenshot", "Every line is read and sorted into spending, income, transfers and investments. You check it before anything is saved."],
  ["Retell a sales call", "You get the questions the caller hoped you wouldn't ask, in your language."],
  ["Ask how to pay less tax", "Both tax regimes, worked out from your own numbers, with the section of the law behind each figure."],
  ["Invite your family", "One view of what you have together. Each person decides how much to show."],
];

/** The first page a visitor sees. */
export function Landing() {
  return (
    <main className="overflow-x-clip">
      <div className="stitch-bottom bg-cloth px-5 pt-5 pb-14 text-white sm:px-10 lg:pb-20">
        <header className="mx-auto flex max-w-6xl items-center justify-between">
          <span className="text-2xl font-bold [font-stretch:120%]">{APP_NAME}</span>
          <Link href="/login" className="rounded px-2 py-1 hover:underline">
            Sign in
          </Link>
        </header>
        <div className="mx-auto mt-12 grid max-w-6xl items-end gap-12 lg:mt-16 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <h1 className="text-[13vw] leading-[0.92] font-bold tracking-[-0.02em] text-balance [font-stretch:112%] sm:text-7xl xl:text-[5.5rem]">
              Your money lands. Then the bank calls.
            </h1>
            <p className="mt-7 max-w-[52ch] text-xl leading-snug">
              The bank earns a commission when you say yes. {APP_NAME} earns nothing from what you do with your money. Talk to it
              in your own language: it keeps your accounts and helps you question the call.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <GuestButton className="rounded-md bg-white px-6 py-3 text-lg font-semibold text-cloth hover:bg-paper disabled:opacity-70">
                Try it with sample data
              </GuestButton>
              <span>Free, and no sign-up needed.</span>
            </div>
          </div>
          <div>
            <blockquote className="text-xl leading-snug">
              &ldquo;Sir, this plan gives a guaranteed 12%. Only a five-year lock-in, and the offer closes today.&rdquo;
            </blockquote>
            <div className="mt-5">
              <PitchCard pitch={CALL} />
            </div>
          </div>
        </div>
      </div>

      <section className="px-5 py-16 sm:px-10 lg:py-24">
        <div className="mx-auto max-w-6xl">
          <h2 className="max-w-[20ch] text-4xl leading-tight font-bold text-balance [font-stretch:112%] sm:text-5xl">
            A commission is small every year. It is not small in the end.
          </h2>
          <p className="mt-5 mb-10 max-w-[65ch] text-lg">
            Most mutual funds come in two versions of the same fund. One is sold through a bank or agent and pays them every
            year. The other you buy directly, and it doesn&apos;t. Fund houses paid sellers ₹{COMMISSION.totalCrore} crore in
            2025-26, out of investors&apos; money.
          </p>
          <CommissionLedger />
        </div>
      </section>

      <section className="border-y border-rule bg-sheet px-5 py-16 sm:px-10 lg:py-20">
        <div className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-6 md:grid-cols-[auto_1fr]">
          <p className="amount text-8xl leading-none text-cloth sm:text-9xl">1,120</p>
          <p className="max-w-[48ch] text-xl leading-snug">
            That is how many investment advisers{" "}
            <a className="underline underline-offset-2 hover:text-cloth" href={SEBI_REGISTER}>
              SEBI&apos;s register
            </a>{" "}
            listed for all of India on 26 December 2026. They are paid by you, not by the product. If you can reach one, do. Most
            people only ever hear from the seller.
          </p>
        </div>
      </section>

      <section className="px-5 py-16 sm:px-10 lg:py-24">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-12 lg:grid-cols-2">
          <div>
            <h2 className="text-4xl leading-tight font-bold text-balance [font-stretch:112%]">Say it, and it is in the book.</h2>
            <ul className="mt-7 flex flex-col gap-6">
              {SAMPLES.map((s) => (
                <li key={s.lang}>
                  <p lang={s.lang} className="text-xl leading-snug">
                    &ldquo;{s.text}&rdquo;
                  </p>
                  <div className="mt-2 flex items-stretch rounded-md border border-rule bg-sheet">
                    <p className="flex-1 px-4 py-2">
                      {s.entry} <span className="ml-1 text-[15px] text-ink-soft">{s.detail}</span>
                    </p>
                    <span className="amount-rule amount flex w-32 items-center justify-end px-4 text-lg">{s.amount}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-ink-soft">It listens in 22 Indian languages and English, and answers aloud in 11.</p>
          </div>
          <dl className="divide-y divide-rule border-y border-rule lg:mt-2">
            {JOBS.map(([you, it]) => (
              <div key={you} className="py-5">
                <dt className="text-xl font-semibold">{you}</dt>
                <dd className="mt-1 max-w-[60ch] text-ink-soft">{it}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <footer className="bg-cloth px-5 py-14 text-white sm:px-10 lg:py-16">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-10 lg:grid-cols-2">
          <div>
            <h2 className="text-4xl leading-tight font-bold [font-stretch:112%]">What it will never do</h2>
            <p className="mt-4 max-w-[55ch] text-lg">
              Name a stock, fund or bond to buy. Promise you a return. Move your money. Ask for an OTP, a PIN or your bank password.
            </p>
          </div>
          <div className="lg:pt-2">
            <p className="max-w-[60ch]">
              {APP_NAME} is a free prototype. It gives information, not professional advice, and is not a SEBI-registered
              adviser. Voice, reading and answers run on Sarvam&apos;s Indian language models.{" "}
              <Link href="/privacy" className="underline">Privacy</Link>
            </p>
            <div className="mt-6">
              <GuestButton className="rounded-md bg-white px-6 py-3 text-lg font-semibold text-cloth hover:bg-paper disabled:opacity-70">
                Open a guest book
              </GuestButton>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
