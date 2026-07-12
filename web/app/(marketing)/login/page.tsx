import Link from "next/link";
import { LoginForm } from "./login-form";
import { GoogleButton } from "@/components/auth/google-button";
import { googleEnabled } from "@/auth.config";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const safeFrom = typeof from === "string" && from.startsWith("/") ? from : undefined;

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <div className="glass-panel rounded-2xl p-8">
        <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
        <p className="mt-2 text-sm text-foreground/70">
          Sign in to continue to your library.
        </p>

        {googleEnabled && (
          <>
            <div className="mt-6 space-y-3">
              <GoogleButton from={safeFrom} />
            </div>

            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
              <div className="h-px flex-1 bg-border" />
              or
              <div className="h-px flex-1 bg-border" />
            </div>
          </>
        )}

        <div className={googleEnabled ? "" : "mt-6"}>
          <LoginForm from={safeFrom} />
        </div>

        <p className="mt-6 text-center text-sm text-foreground/70">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="font-semibold text-accent hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
