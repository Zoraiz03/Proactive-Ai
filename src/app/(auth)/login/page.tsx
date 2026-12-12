"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthField from "@/components/AuthField";
import { buttonClass } from "@/components/site/ui";
import { signIn } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const message = await signIn(email, password);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    // There is no online workspace any more: send people to the desktop download.
    router.push("/download?signed_in=1");
  };

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-fg">Sign in</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Check your account details. Coding happens in the Proactive AI desktop app, where you sign in with the same email and password.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-5">
        <AuthField label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" />
        <AuthField label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />

        {error && (
          <p role="alert" className="rounded-lg border border-[#ff7a7a]/30 bg-[#ff7a7a]/10 px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className={buttonClass("primary", "lg", "w-full disabled:opacity-60")}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <p className="mt-8 text-sm text-muted">
        No account?{" "}
        <Link href="/signup" className="font-medium text-accent underline-offset-4 hover:underline">
          Create one
        </Link>
      </p>
    </>
  );
}
