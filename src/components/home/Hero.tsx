import { Container } from "@/components/site/ui";
import DownloadCta from "@/components/site/DownloadCta";
import Screenshot from "@/components/site/Screenshot";
import ProductLoop from "./ProductLoop";

const PROMISES = [
  ["See it", "The Context Preview lists every file and excerpt before a manual request is sent."],
  ["Bound it", "Live Observer waits for a pause, cools down, and stops at an hourly cap."],
  ["Undo it", "Edits are reviewed as a diff, checked against the file, and reversible."],
] as const;

export default function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pb-4 pt-14 sm:pt-20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(242_166_90/0.08),transparent_70%)]"
      />
      <Container className="relative">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.25fr_1fr] lg:items-end lg:gap-16">
          <div className="min-w-0">
            <p className="rise font-mono text-xs font-medium uppercase tracking-[0.14em] text-muted">Desktop IDE · Local-first</p>
            <h1
              id="hero-title"
              className="rise mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-fg [animation-delay:60ms] sm:text-6xl"
            >
              AI help that shows its work.
              <span aria-hidden="true" className="caret ml-2 inline-block h-[0.82em] w-[0.46em] translate-y-[0.06em] bg-accent" />
            </h1>
            <p className="rise mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted [animation-delay:120ms] sm:text-lg">
              Proactive·AI is a desktop editor. Before a request you make leaves your machine, you see exactly what will be sent. Every change arrives as a diff you can accept, reject or undo.
            </p>
            <div className="rise mt-9 [animation-delay:180ms]">
              <DownloadCta align="left" />
            </div>
          </div>

          <ol className="rise divide-y divide-line border-y border-line [animation-delay:240ms]">
            {PROMISES.map(([title, text], index) => (
              <li key={title} className="grid grid-cols-[2.75rem_1fr] items-baseline py-4">
                <span className="font-mono text-xs text-accent">0{index + 1}</span>
                <p className="text-sm leading-relaxed text-muted">
                  <strong className="font-semibold text-fg">{title}:</strong> {text}
                </p>
              </li>
            ))}
          </ol>
        </div>

        <div className="rise mx-auto mt-14 max-w-[1100px] [animation-delay:300ms]">
          {/* From 768px up: the illustrated walkthrough. Below that: the real screenshot, which can be panned. */}
          <div className="hidden md:block">
            <ProductLoop />
          </div>
          <figure className="md:hidden">
            <Screenshot
              src="/screenshots/hero-explain.webp"
              alt="The Proactive AI desktop app: a file explorer, a JavaScript file in the editor, an Observer explanation of the selected calculateTotal call, and an integrated terminal showing the program's output."
              width={2400}
              height={1500}
              sizes="100vw"
            />
            <figcaption className="mt-3 text-center text-xs text-subtle">
              The desktop app on a sample project. The Observer response is an example.
            </figcaption>
          </figure>
        </div>
      </Container>
    </section>
  );
}
