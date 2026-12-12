import {
  ArrowRight,
  Bug,
  CircleCheck,
  FolderTree,
  GitBranch,
  Keyboard,
  Lock,
  Palette,
  Play,
  ShieldCheck,
  SquareTerminal,
  Code,
  Eye,
  Undo2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { Container, Eyebrow, Pill, SectionHeading } from "@/components/site/ui";
import Screenshot from "@/components/site/Screenshot";
import Showcase from "./Showcase";
import { HOW_IT_WORKS, OBSERVER_ACTIONS, REVIEW_STEPS } from "@/content/features";

const band = "py-20 sm:py-28";

/* ---------------------------------------------------------------- Product showcase */
export function ShowcaseSection() {
  return (
    <section id="showcase" aria-labelledby="showcase-title" className={band}>
      <Container>
        <SectionHeading id="showcase-title" eyebrow="Product tour" title="Your entire development workflow, in one place.">
          Edit, run, ask and review without leaving the editor. These are screenshots of the real desktop app.
        </SectionHeading>
        <Showcase />
        <p className="mt-4 text-xs text-subtle">Screenshots show a sample project. AI responses in them are examples, not live output.</p>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- A. Observer */
export function ObserverSection() {
  return (
    <section id="features" aria-labelledby="observer-title" className="py-20 sm:py-24">
      <Container className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1fr_1fr] lg:gap-16">
        <div>
          <Eyebrow>AI Observer</Eyebrow>
          <h2 id="observer-title" className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Meet Observer.
          </h2>
          <p className="mt-4 text-pretty text-lg leading-relaxed text-muted">
            Get help understanding, improving and debugging your code without leaving your editor.
          </p>
          <ul className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {OBSERVER_ACTIONS.map((action) => (
              <li key={action.name}>
                <p className="text-sm font-semibold text-fg">{action.name}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{action.detail}</p>
              </li>
            ))}
          </ul>
        </div>
        <figure className="min-w-0">
          <Screenshot
            src="/screenshots/observer-explain.webp"
            alt="Observer's Code Breakdown: it explains that calculateTotal adds up the prices array, notes the result for sample input and warns that floating-point prices are not rounded."
            width={1470}
            height={1215}
            sizes="(min-width: 1024px) 540px, 100vw"
          />
          <figcaption className="mt-3 text-xs text-subtle">An example Explain Code result. The response opens beside your code.</figcaption>
        </figure>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- B. Proactive assistance */
export function AssistSection() {
  const points = [
    {
      title: "Failed-run explanations",
      pill: "Experimental",
      text: "After a failed Python, JavaScript or Java run, Observer can explain the error and point to the likely cause. It is off until you switch it on for a session, and it only explains: it never edits files or runs commands.",
    },
    {
      title: "Compiler and runtime errors, told apart",
      text: "A Java compile error is described as a compile error, with the file and line, and an uncaught exception is described as one, with the frame in your code.",
    },
    {
      title: "Live assistance and suggestions",
      pill: "Experimental",
      text: "Optional suggestions appear as small prompts you can act on, mute or dismiss. Live assistance has its own switch.",
    },
    {
      title: "You stay in control",
      text: "Automatic assistance is opt-in, limited in how often it can run, and can be turned off at any time.",
    },
  ];
  return (
    <section aria-labelledby="assist-title" className="py-20 sm:py-24">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <Eyebrow>Proactive assistance</Eyebrow>
            <h2 id="assist-title" className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
              Help when you need it.
            </h2>
            <p className="mt-4 text-pretty text-lg leading-relaxed text-muted">
              When something goes wrong, Observer can meet you there, on your terms.
            </p>
          </div>
          <dl className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
            {points.map((point) => (
              <div key={point.title}>
                <dt className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                  {point.title}
                  {point.pill && <Pill tone="accent">{point.pill}</Pill>}
                </dt>
                <dd className="mt-2 text-sm leading-relaxed text-muted">{point.text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="mt-14">
          <Screenshot
            src="/screenshots/failed-run-crop.webp"
            alt="The editor showing a call to calculateTotal with no arguments, next to the Failed Runs tab with Auto-explain switched on. It explains that prices is undefined on line 5, so prices.length throws."
            width={2000}
            height={1047}
            sizes="(min-width: 1152px) 1088px, 100vw"
          />
          <figcaption className="mt-3 text-xs text-subtle">
            Failed Runs after a JavaScript TypeError. The explanation text is an example.
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- C. Project-aware context */
function CodeBlock({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-lg border border-line-strong bg-surface">
      <figcaption className="border-b border-line bg-surface-2 px-4 py-2 font-mono text-xs text-muted">{label}</figcaption>
      <pre tabIndex={0} className="overflow-x-auto px-4 py-4 font-mono text-[13px] leading-6 text-fg-2">
        <code>{children}</code>
      </pre>
    </figure>
  );
}
const kw = "text-[color:var(--keyword)]";
const fn = "text-info";

export function ContextSection() {
  return (
    <section aria-labelledby="context-title" className="py-20 sm:py-24">
      <Container>
        <SectionHeading id="context-title" eyebrow="Project-aware context" title="Understand how your code connects.">
          When you ask about a call to a function defined in another file, Observer can find that definition and offer it as extra context.
        </SectionHeading>
        <div className="mt-12 grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <CodeBlock label="app.js">
            <span className={kw}>const</span> total = <span className={fn}>calculateTotal</span>(prices);
          </CodeBlock>
          <p className="flex flex-col items-center gap-1 px-2 text-center font-mono text-xs text-accent lg:max-w-[9rem]">
            <ArrowRight size={18} className="rotate-90 lg:rotate-0" aria-hidden="true" />
            calls a function defined elsewhere
          </p>
          <CodeBlock label="utils.js">
            <span className={kw}>function</span> <span className={fn}>calculateTotal</span>(prices) {"{"}
            {"\n"}  <span className={kw}>let</span> total = 0;
            {"\n"}  <span className={kw}>for</span> (…) total = total + prices[i];
            {"\n"}  <span className={kw}>return</span> total;
            {"\n"}
            {"}"}
          </CodeBlock>
        </div>
        <div className="mt-12 grid grid-cols-1 items-start gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-14">
          <ul className="space-y-5 text-sm leading-relaxed text-muted">
            {[
              ["Related-code discovery", "Observer looks for definitions of the functions your selection calls."],
              ["Relevant file excerpts", "Only the relevant definition is offered, not the whole project."],
              ["Context Preview", "Every item is listed before a manual request is sent."],
              ["Your control", "Inspect any item, and remove the ones you don't want to share."],
            ].map(([title, text]) => (
              <li key={title} className="flex gap-3">
                <CircleCheck size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-fg">{title}.</strong> {text}
                </span>
              </li>
            ))}
            <li className="border-t border-line pt-5 text-subtle">
              This works in supported cases and does not claim to understand every file, language or dependency.
            </li>
          </ul>
          <figure className="min-w-0">
            <Screenshot
              src="/screenshots/context-preview.webp"
              alt="Context Preview showing the selected code from app.js together with a possible definition of calculateTotal from utils.js, each with Inspect content and Remove options."
              width={2400}
              height={1500}
              sizes="(min-width: 1024px) 640px, 100vw"
            />
            <figcaption className="mt-3 text-xs text-subtle">Context Preview with a related definition from utils.js.</figcaption>
          </figure>
        </div>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- D. Review changes */
export function ReviewSection() {
  return (
    <section aria-labelledby="review-title" className="py-20 sm:py-24">
      <Container className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
        <div>
          <Eyebrow>Review before applying</Eyebrow>
          <h2 id="review-title" className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Review changes before they become part of your project.
          </h2>
          <ol className="mt-8 space-y-4">
            {REVIEW_STEPS.map((step, index) => (
              <li key={step} className="flex items-start gap-4">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-xs text-accent">
                  {index + 1}
                </span>
                <span className="text-base leading-relaxed text-fg-2">{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <figure className="min-w-0">
          <Screenshot
            src="/screenshots/review-changes.webp"
            alt="A side-by-side diff review in the desktop app: the original for loop on the left and a proposed Array.reduce version on the right, with Copy Proposed Code, Reject Change and Accept Change buttons above."
            width={2400}
            height={1500}
            sizes="(min-width: 1024px) 700px, 100vw"
          />
          <figcaption className="mt-3 text-xs text-subtle">Diff review for an Improve Code suggestion. Nothing is applied until you accept.</figcaption>
        </figure>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- E. Developer tools */
function Tile({
  icon: Icon,
  title,
  children,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-line bg-surface p-6 ${className}`}>
      <Icon size={20} className="text-accent" aria-hidden />
      <h3 className="mt-4 text-base font-semibold text-fg">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
    </div>
  );
}

export function ToolsSection() {
  return (
    <section aria-labelledby="tools-title" className="py-20 sm:py-24">
      <Container>
        <SectionHeading id="tools-title" eyebrow="Developer tools" title="Everything you need to start coding.">
          A focused editor for your local projects, with the tools you reach for every day.
        </SectionHeading>
        <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-6">
          <Tile icon={Play} title="Run Python, JavaScript and Java" className="lg:col-span-3">
            <p>Run the open file from the editor and see its output, with input for programs that ask for it. Python and JavaScript use the interpreters on your computer; Java is compiled with your JDK.</p>
            <p className="mt-3 flex flex-wrap gap-2">
              <Pill>Python</Pill>
              <Pill>JavaScript</Pill>
              <Pill>Java</Pill>
            </p>
          </Tile>
          <Tile icon={Code} title="Java language intelligence" className="lg:col-span-3">
            <p>Code completion, hover information, go to definition and error diagnostics for Java projects, including your unsaved changes.</p>
            <p className="mt-3 text-subtle">Needs JDK 25 or newer. Maven and Gradle projects are not supported yet.</p>
          </Tile>

          <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface lg:col-span-4">
            <div className="p-6">
              <Palette size={20} className="text-accent" aria-hidden />
              <h3 className="mt-4 text-base font-semibold text-fg">Dark and light themes</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">Follow your system setting or pick a theme. The editor, terminal and Observer all switch together.</p>
            </div>
            <Screenshot
              src="/screenshots/hero-explain-light.webp"
              alt="The desktop app in its light theme, showing the same editor, Observer explanation and terminal."
              width={2400}
              height={1500}
              sizes="(min-width: 1024px) 700px, 100vw"
              className="rounded-none border-x-0 border-b-0 shadow-none"
            />
          </div>
          <div className="grid gap-4 lg:col-span-2">
            <Tile icon={SquareTerminal} title="Integrated terminal">
              Open a shell in your project folder next to the editor.
            </Tile>
            <Tile icon={GitBranch} title="Git status and diffs">
              See changed files and view diffs in the app. Viewing only; commits stay in your usual workflow.
            </Tile>
          </div>

          <Tile icon={FolderTree} title="File explorer and editor" className="lg:col-span-2">
            Create, rename and delete files and folders, with syntax highlighting, tabs and unsaved-change protection.
          </Tile>
          <Tile icon={Keyboard} title="Keyboard shortcuts" className="lg:col-span-2">
            A command palette (<kbd className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-xs text-fg-2">⌘⇧P</kbd> on macOS) and shortcuts for saving, searching and asking Observer.
          </Tile>
          <Tile icon={Bug} title="What is not here yet" className="lg:col-span-2">
            There is no debugger, JUnit support, or Maven and Gradle integration yet.
          </Tile>
        </div>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- F. Privacy summary */
export function PrivacySection() {
  const points = [
    { icon: FolderTree, title: "Local project files", text: "Your project stays in a folder on your computer. It is not uploaded or synced." },
    { icon: Eye, title: "Context Preview", text: "Manual requests show exactly what will be sent, and you approve it first." },
    { icon: Lock, title: "Optional local memory", text: "Project indexing and edit history are optional, stay on your computer, and can be paused or removed." },
    { icon: Undo2, title: "Reviewed changes", text: "AI edits are applied only after you accept them, and supported changes can be undone." },
  ];
  return (
    <section aria-labelledby="privacy-title" className="py-20 sm:py-24">
      <Container>
        <div className="rounded-2xl border border-line bg-surface p-8 sm:p-12">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div>
              <Eyebrow>Privacy and control</Eyebrow>
              <h2 id="privacy-title" className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Your project. Your control.
              </h2>
              <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
                Cloud AI assistance sends the code and context you choose to an AI provider through our backend. It is not processed on your computer. Automatic features, once you enable them, can send limited requests without an individual preview.
              </p>
              <Link href="/privacy" className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-accent underline-offset-4 hover:underline">
                <ShieldCheck size={16} aria-hidden="true" />
                Read the privacy details
              </Link>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2">
              {points.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <Icon size={18} className="text-accent" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-fg">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- How it works */
export function HowItWorksSection() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="py-20 sm:py-24">
      <Container>
        <SectionHeading id="how-title" eyebrow="How it works" title="From download to your first fix in three steps." align="center" />
        <ol className="mt-14 grid gap-8 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title} className="relative rounded-xl border border-line bg-surface p-7">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-sm font-medium text-accent">
                {index + 1}
              </span>
              <h3 className="mt-5 text-lg font-semibold text-fg">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-center text-sm text-subtle">
          New to the app? The <Link href="/install" className="text-accent underline-offset-4 hover:underline">installation guide</Link> covers what to install first.
        </p>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------------- Final call to action */
export function FinalCta({ children }: { children: React.ReactNode }) {
  return (
    <section aria-labelledby="cta-title" className="py-20 sm:py-24">
      <Container>
        <div className="rounded-2xl border border-line bg-surface px-6 py-14 text-center sm:px-12">
          <h2 id="cta-title" className="mx-auto max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            Bring Proactive AI to your desktop.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted">
            Create an account, install the app and open your first project.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3">{children}</div>
          <p className="mt-6 text-sm text-subtle">
            Need an account first?{" "}
            <Link href="/signup" className="text-accent underline-offset-4 hover:underline">Create one</Link>.
          </p>
        </div>
      </Container>
    </section>
  );
}
