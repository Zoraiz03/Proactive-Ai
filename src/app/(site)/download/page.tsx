import type { Metadata } from "next";
import Link from "next/link";
import { Container, SectionHeading } from "@/components/site/ui";
import DownloadCenter from "@/components/site/DownloadCenter";
import TransitionNotices from "@/components/site/TransitionNotices";
import { anyDownloadAvailable } from "@/config/downloads";

export const metadata: Metadata = {
  title: "Download",
  description: "Download Proactive AI, the AI-powered desktop IDE. See which platforms are available and how to install.",
  alternates: { canonical: "/download" },
};

const requirements = [
  ["An account", "You sign in to the desktop app with an email and password. You can create one on this website."],
  ["An internet connection", "Needed to sign in and for AI requests. Offline use has not been tested."],
  ["Python 3, Node.js or a JDK", "Only for the languages you want to run: Python 3 for Python, Node.js for JavaScript, and javac and java for Java."],
  ["JDK 25 or newer", "Only for Java code completion and diagnostics. Running Java uses your installed JDK."],
] as const;

export default function DownloadPage() {
  const available = anyDownloadAvailable();
  return (
    <Container className="py-16 sm:py-20">
      <SectionHeading as="h1" eyebrow="Download" title="Download Proactive AI">
        Bring AI-powered development to your desktop.
      </SectionHeading>

      <div className="mt-10 space-y-6">
        <TransitionNotices />
        {!available && (
          <div role="status" className="rounded-xl border border-line-strong bg-surface p-6">
            <h2 className="text-base font-semibold text-fg">No installer is published yet</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Proactive AI is still in development, so there is nothing to download today. The platforms below show what is planned, and each download button stays disabled until a real installer exists. Nothing starts downloading automatically.
            </p>
          </div>
        )}
        <DownloadCenter />
      </div>

      <section aria-labelledby="req-title" className="mt-16">
        <h2 id="req-title" className="text-2xl font-semibold tracking-tight">
          What you need
        </h2>
        <dl className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {requirements.map(([term, text]) => (
            <div key={term}>
              <dt className="text-sm font-semibold text-fg">{term}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-sm text-muted">
          New here? <Link href="/signup" className="text-accent underline-offset-4 hover:underline">Create an account</Link> or read the{" "}
          <Link href="/install" className="text-accent underline-offset-4 hover:underline">installation guide</Link>.
        </p>
      </section>
    </Container>
  );
}
