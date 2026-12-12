"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, Mail } from "lucide-react";
import AuthField from "@/components/AuthField";
import { ButtonLink, buttonClass } from "@/components/site/ui";
import { signUpAccount } from "@/lib/auth";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { needsEmailConfirmation: boolean }>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signUpAccount(name, email, password);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setDone({ needsEmailConfirmation: result.needsEmailConfirmation });
  };

  if (done) {
    const confirm = done.needsEmailConfirmation;
    return (
      <div role="status" className="rise">
        {confirm ? <Mail size={28} className="text-accent" aria-hidden="true" /> : <CircleCheck size={28} className="text-success" aria-hidden="true" />}
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-fg">{confirm ? "Check your email" : "Your account is ready"}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {confirm
            ? "We sent a message to confirm your email address. Confirm it, then download Proactive AI and sign in from the desktop application."
            : "Download Proactive AI and sign in from the desktop application with the email and password you just used."}
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <ButtonLink href="/download" size="lg">
            Go to downloads
          </ButtonLink>
          <ButtonLink href="/install" variant="secondary" size="lg">
            Installation guide
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-fg">Create your account</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        You will use this account to sign in to the Proactive AI desktop app.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-5">
        <AuthField label="Full name" type="text" value={name} onChange={setName} placeholder="Your name" autoComplete="name" />
        <AuthField label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" />
        <AuthField label="Password" type="password" value={password} onChange={setPassword} placeholder="At least 8 characters" autoComplete="new-password" />

        {error && (
          <p role="alert" className="rounded-lg border border-[#ff7a7a]/30 bg-[#ff7a7a]/10 px-3.5 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className={buttonClass("primary", "lg", "w-full disabled:opacity-60")}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="mt-8 text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
