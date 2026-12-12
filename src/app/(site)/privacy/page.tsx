import type { Metadata } from "next";
import Link from "next/link";
import { Container, SectionHeading } from "@/components/site/ui";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What stays on your computer, what is sent to AI providers, and the controls you have in Proactive AI.",
  alternates: { canonical: "/privacy" },
};

function Block({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id ?? title}-h`} className="border-t border-line pt-10">
      <h2 id={`${id ?? title}-h`} className="text-xl font-semibold tracking-tight text-fg">
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-fg-2 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <Container className="max-w-3xl py-16 sm:py-20">
      <SectionHeading as="h1" eyebrow="Privacy" title="Your project. Your control.">
        This page describes how the current desktop app handles your code and data. It is a plain description of behaviour, not a legal agreement or a certification.
      </SectionHeading>

      <div className="mt-12 space-y-10">
        <Block title="What stays on your computer">
          <ul>
            <li>Your project files stay in their folder on your computer. The app does not upload or sync a project.</li>
            <li>Optional <strong>local project indexing</strong> and <strong>edit history</strong> are off until you turn them on in Settings → Privacy. They are stored in a local database on your computer, can be paused, and can be removed from the same place.</li>
            <li>Sign-in tokens on the desktop are encrypted with your operating system&apos;s secure storage.</li>
          </ul>
        </Block>

        <Block id="ai-data" title="What is sent to AI providers">
          <p>
            AI assistance is provided by cloud AI services. <strong>It is not processed on your computer</strong>, and your code does leave your computer when you use it. Requests go from the desktop app to the Proactive AI backend, which forwards them to the AI provider you selected. The app lists Gemini, Groq, OpenAI, Anthropic and DeepSeek as options; which are available depends on how the service is configured.
          </p>
          <ul>
            <li><strong>Manual requests.</strong> You choose an action and Context Preview shows what will be sent: your instruction, the selected code or function, and any related code or project settings it found. You can inspect and remove items, then approve the request. Only that context is sent.</li>
            <li><strong>Related code.</strong> Observer may find a function definition in another file of your project and offer it in Context Preview. It is included only if you leave it in and send.</li>
            <li><strong>Terminal and run output.</strong> Run errors are included only in the cases described below or when you add them to the context yourself.</li>
          </ul>
        </Block>

        <Block title="Automatic features (experimental)">
          <ul>
            <li><strong>Failed-run explanations</strong> are off by default. If you switch them on for a session and confirm the dialog, then after a failed Python, JavaScript or Java run the app sends a limited code excerpt and error text without an individual preview. Requests are capped (up to 6 per hour) and the setting turns off when the project or session changes. They only explain; they never edit files or run commands.</li>
            <li><strong>Live assistance</strong> and proactive suggestions are separate, optional features with their own switches in the Observer panel and Settings.</li>
          </ul>
        </Block>

        <Block title="Changes to your files">
          <ul>
            <li>AI never changes your files on its own. Proposed edits are shown as a diff and applied only after you accept them.</li>
            <li>Accepted changes are checkpointed, and supported changes can be undone.</li>
          </ul>
        </Block>

        <Block title="What the service stores">
          <ul>
            <li><strong>Your account</strong> (name, email and sign-in) is handled by Supabase authentication.</li>
            <li><strong>Settings</strong> you sync, such as your preferred provider, are stored with your account.</li>
            <li><strong>Suggestion history.</strong> For some actions, the AI&apos;s explanation, the file name and request details (not your replacement code) can be saved to your account. This follows the &ldquo;store suggestion history&rdquo; setting. Explain, Fix Code, Improve Code and automatic failed-run explanations are sent with history disabled.</li>
            <li><strong>Provider API keys</strong> that you choose to save are stored encrypted on the server and are never returned to the app.</li>
          </ul>
        </Block>

        <Block title="Controls you have">
          <ul>
            <li>Context Preview before every manual request.</li>
            <li>Settings → Privacy for local indexing, edit history, and what extra context may be included.</li>
            <li>Switches for automatic failed-run explanations, live assistance and proactive suggestions.</li>
            <li>Pause or remove stored local records.</li>
          </ul>
        </Block>

        <Block title="What we do not claim">
          <p>
            We do not claim that all processing is local, that your code never leaves your computer, or that the app holds any security certification. If you are working with code you are not allowed to share with an AI provider, do not send it.
          </p>
        </Block>
      </div>

      <p className="mt-12 text-sm text-muted">
        Questions about the product? See the <Link href="/#faq" className="text-accent underline-offset-4 hover:underline">FAQ</Link>.
      </p>
    </Container>
  );
}
