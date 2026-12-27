import Link from "next/link";
import { JoinForm } from "@/components/join-form";
import { APP_NAME } from "@/config";
import { previewInvite } from "@/server/family";

export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const invite = await previewInvite(token);
  return (
    <main className="min-h-dvh">
      <div className="stitch-bottom bg-cloth px-6 pt-4 pb-6 text-2xl font-bold text-white [font-stretch:120%]">{APP_NAME}</div>
      <div className="mx-auto max-w-md px-6 py-12">
        {invite ? (
          <>
            <h1 className="text-3xl leading-tight font-bold">Join {invite.familyName}?</h1>
            <p className="mt-3 text-ink-soft">
              {invite.from && `${invite.from} invited you. `}Your numbers will be added to the family totals. Nobody can change your entries, and you can leave at any time.
            </p>
            <JoinForm token={token} />
          </>
        ) : (
          <>
            <h1 className="text-3xl leading-tight font-bold">This invite no longer works</h1>
            <p className="mt-3 text-ink-soft">Invites work once and last 7 days. Ask for a new link.</p>
            <Link href="/" className="button button-cloth mt-6 inline-block">Open your book</Link>
          </>
        )}
      </div>
    </main>
  );
}
