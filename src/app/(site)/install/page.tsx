import type { Metadata } from "next";
import Link from "next/link";
import { Container, SectionHeading } from "@/components/site/ui";
import { PLATFORMS } from "@/config/downloads";

export const metadata: Metadata = {
  title: "Installation guide",
  description: "How to install Proactive AI, sign in and open your first project, and which tools you need for each language.",
  alternates: { canonical: "/install" },
};

const tools = [
  ["Python", "Python 3 on your PATH (the app runs python3, or python on Windows)."],
  ["JavaScript", "Node.js on your PATH (the app runs node)."],
  ["Java", "A JDK that provides javac and java. Code completion and diagnostics need JDK 25 or newer."],
] as const;

export default function InstallPage() {
  return (
    <Container className="max-w-3xl py-16 sm:py-20">
      <SectionHeading as="h1" eyebrow="Guide" title="Installation guide">
        Install Proactive AI, sign in and open your first project.
      </SectionHeading>

      <div className="mt-6 rounded-xl border border-line-strong bg-surface p-5 text-sm leading-relaxed text-muted">
        No installer has been published yet, so you cannot install the app today. This guide describes the steps for when one is available. Check the{" "}
        <Link href="/download" className="text-accent underline-offset-4 hover:underline">download page</Link> for current availability.
      </div>

      <div className="mt-12 space-y-12">
        <section aria-labelledby="install-title">
          <h2 id="install-title" className="text-xl font-semibold tracking-tight">1. Install the app</h2>
          <div className="mt-5 space-y-6">
            {PLATFORMS.map((platform) => (
              <div key={platform.id}>
                <h3 className="text-sm font-semibold text-fg">{platform.name}</h3>
                <p className="mt-1 text-xs text-subtle">{platform.verification}</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
                  {platform.installSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="signin-title">
          <h2 id="signin-title" className="text-xl font-semibold tracking-tight">2. Sign in</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Use the email and password of your Proactive AI account. If you do not have one,{" "}
            <Link href="/signup" className="text-accent underline-offset-4 hover:underline">create an account</Link> on this website first, then sign in from the desktop app.
          </p>
        </section>

        <section aria-labelledby="open-title">
          <h2 id="open-title" className="text-xl font-semibold tracking-tight">3. Open a project</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Choose Open Folder and pick a project on your computer. Your files stay where they are; the app edits them in place.
          </p>
        </section>

        <section aria-labelledby="tools-title">
          <h2 id="tools-title" className="text-xl font-semibold tracking-tight">4. Install the tools for the languages you run</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Proactive AI runs your code with tools already on your computer. Install the ones you need.
          </p>
          <dl className="mt-5 space-y-4">
            {tools.map(([name, text]) => (
              <div key={name}>
                <dt className="text-sm font-semibold text-fg">{name}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="ask-title">
          <h2 id="ask-title" className="text-xl font-semibold tracking-tight">5. Ask Observer</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Select some code, choose an action such as Explain Code, and review the Context Preview before sending. Proposed edits appear as a diff and are applied only when you accept them.
          </p>
        </section>
      </div>
    </Container>
  );
}
