import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ProfileSheet } from "@/components/profile-view";
import { APP_NAME } from "@/config";
import { publicProfile } from "@/server/profile";

const load = cache(publicProfile);

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const profile = await load((await params).slug);
  if (!profile) return { title: APP_NAME, robots: { index: false } };
  return {
    title: `${profile.name} on ${APP_NAME}`,
    description: profile.achievements.map((a) => a.title).join(", ") || "Building wealth, one entry at a time.",
    // People share the link themselves. Search engines should not list it.
    robots: { index: false, follow: false },
  };
}

export default async function ProfilePage({ params }: PageProps<"/p/[slug]">) {
  const profile = await load((await params).slug);
  if (!profile) notFound();
  return (
    <main className="min-h-dvh">
      <header className="stitch-bottom bg-cloth pt-5 pb-9 text-white">
        <div className="mx-auto max-w-2xl px-6">
          <p>{APP_NAME}</p>
          <h1 className="mt-2 text-5xl leading-none font-bold break-words [font-stretch:115%] sm:text-6xl">{profile.name}</h1>
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-6 py-9">
        <ProfileSheet profile={profile} />
        <p className="mt-9 text-[15px] text-ink-soft">
          {profile.name} chose what to show here. It comes from their own entries and is not investment advice.
        </p>
        <Link href="/" className="button button-cloth mt-5 inline-block">Start your own book</Link>
      </div>
    </main>
  );
}
