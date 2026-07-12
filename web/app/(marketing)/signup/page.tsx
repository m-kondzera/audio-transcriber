import Link from "next/link";
import { SignupForm } from "./signup-form";
import { GoogleButton } from "@/components/auth/google-button";
import { googleEnabled } from "@/auth.config";

// googleEnabled depends on runtime env — without this the page would be
// statically prerendered at image build time (which has no env) and bake
// the Google button away. Login is already dynamic via searchParams.
export const dynamic = "force-dynamic";

export default function SignupPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <div className="glass-panel rounded-2xl p-8">
        <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
        <p className="mt-2 text-sm text-foreground/70">
          Start transcribing in under a minute.
        </p>

        {googleEnabled && (
          <>
            <div className="mt-6 space-y-3">
              <GoogleButton />
            </div>

            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-muted">
              <div className="h-px flex-1 bg-border" />
              or
              <div className="h-px flex-1 bg-border" />
            </div>
          </>
        )}

        <div className={googleEnabled ? "" : "mt-6"}>
          <SignupForm />
        </div>

        <p className="mt-6 text-center text-sm text-foreground/70">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
