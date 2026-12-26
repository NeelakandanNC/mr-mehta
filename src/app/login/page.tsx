import { APP_NAME } from "@/config";
import { LoginForm } from "@/components/login-form";
import { nextPath } from "@/lib/next-path";
import { signInOptions } from "@/server/sign-in-options";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col md:flex-row">
      <div className="stitch-bottom md:stitch-right flex flex-col justify-between gap-6 bg-cloth px-7 pt-6 pb-8 text-white md:w-[46%] md:px-10 md:pt-10 md:pb-12">
        {/* Sized so the name runs the full width of the cover. */}
        <h1 className="text-[25vw] leading-[0.86] font-bold tracking-[-0.02em] [font-stretch:120%] md:text-[11.6vw]">
          {APP_NAME}
        </h1>
        <p className="max-w-md text-xl text-balance md:text-2xl">
          Keeps your accounts, works only for you, and never earns a commission.
        </p>
      </div>
      <div className="flex flex-1 items-center px-7 py-8 md:px-16 md:py-12">
        <LoginForm
          next={nextPath(next)}
          options={await signInOptions()}
          initialError={error === "signin" ? "Sign-in didn't finish. Try again." : null}
        />
      </div>
    </main>
  );
}
