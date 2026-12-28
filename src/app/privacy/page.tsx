import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/config";

export const metadata: Metadata = { title: `Privacy, ${APP_NAME}` };

const SECTIONS: [string, string[]][] = [
  ["What is saved", [
    "The entries, investments, goals, loans and tax details you add, and your chat messages, including the text of what you say.",
    "Files and voice recordings are not saved. From a file, only the rows you approve are saved.",
    "If you sign in with Google or email, your email address. Google also shares your name and profile picture link. They are used only to sign you in. A guest book has none of these.",
  ]],
  ["Who else handles it", [
    "Sarvam AI turns speech into text, reads files and writes the answers, so your messages, recordings and files are sent to it, along with the entries needed to answer you. It may keep files for up to 45 days.",
    "Supabase stores the book and handles sign-in, in Ireland. Vercel runs the site and counts page visits.",
    "Your data is not sold, and it is not used for advertising.",
  ]],
  ["Calls", [
    "When you start a call, Sarvam's voice agent is given the name and the questions on the card, and hears your microphone until the call ends. Sarvam records the call and writes it up. What was said is not saved in your book, only the notes you ask for.",
  ]],
  ["Apps you connect", [
    `You sign in on the app's own page, so ${APP_NAME} never sees that password. The permission it gives back is stored encrypted, and is removed when you disconnect the app.`,
    "What the app returns is sent to Sarvam to answer you. It is not copied into your book. An action you were asked to approve is saved with the app's answer.",
    "Anything the app doesn't mark as only reading waits for your approval, every time.",
  ]],
  ["Family", [
    "If you join a family, its members see only your totals unless you choose to share details. You can change that or leave at any time.",
  ]],
  ["Your public page", [
    "Nothing is public unless you turn on a page to share. It then shows the name you choose, your growth, your investment mix and achievements to anyone with the link, in percentages unless you choose amounts. It never shows which shares or funds you hold. Turning it off stops the link for good.",
  ]],
  ["What not to share", [
    `${APP_NAME} never needs your full card number, CVV, PIN, OTP or bank password. Please don't type or say them.`,
  ]],
  ["Deleting it", [
    "Choose “Delete my account and data” inside your book. That removes your account and everything saved in it straight away.",
  ]],
];

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-paper">
      <header className="bg-cloth px-7 py-5 text-white md:px-16">
        <Link href="/" className="text-2xl font-bold [font-stretch:120%] hover:underline">{APP_NAME}</Link>
      </header>
      <article className="max-w-[68ch] px-7 py-10 md:px-16 md:py-14">
        <h1 className="text-4xl leading-tight font-bold [font-stretch:112%]">Your privacy</h1>
        <p className="mt-4 text-lg">{APP_NAME} is a free prototype that keeps your money book. This is what happens to what you put in it.</p>
        {SECTIONS.map(([title, lines]) => (
          <section key={title} className="mt-9">
            <h2 className="text-xl font-bold">{title}</h2>
            {lines.map((line) => <p key={line} className="mt-2">{line}</p>)}
          </section>
        ))}
        <section className="mt-9">
          <h2 className="text-xl font-bold">Questions</h2>
          <p className="mt-2">
            Ask on the <a className="underline" href="https://github.com/NeelakandanNC/mr-mehta/issues">project&apos;s GitHub page</a>. It is public, so leave out personal details.
          </p>
        </section>
        <p className="mt-9 text-[15px] text-ink-soft">Last changed 28 December 2026.</p>
      </article>
    </main>
  );
}
