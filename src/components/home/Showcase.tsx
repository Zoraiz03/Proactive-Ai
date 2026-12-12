"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";

interface Slide {
  id: string;
  tab: string;
  title: string;
  text: string;
  src: string;
  alt: string;
  width: number;
  height: number;
}

const SLIDES: readonly Slide[] = [
  {
    id: "observer",
    tab: "AI Observer",
    title: "Ask about the code in front of you",
    text: "Select code, choose an action and read the answer beside your editor. The response opens next to your code, not in a separate window.",
    src: "/screenshots/hero-explain.webp",
    alt: "Observer's Code Breakdown panel explaining a selected line of JavaScript, with the editor, explorer and terminal visible.",
    width: 2400,
    height: 1500,
  },
  {
    id: "context",
    tab: "Project context",
    title: "See exactly what is sent",
    text: "Context Preview lists every piece of context before a manual request is sent, including a related definition found in another file. You can inspect or remove items.",
    src: "/screenshots/context-preview.webp",
    alt: "Context Preview dialog listing a user instruction, the selected code from app.js and a possible definition of calculateTotal found in utils.js.",
    width: 2400,
    height: 1500,
  },
  {
    id: "review",
    tab: "Review changes",
    title: "Compare, then decide",
    text: "Proposed edits arrive as a side-by-side diff with an explanation and trade-offs. Nothing changes until you choose Accept Change.",
    src: "/screenshots/review-changes.webp",
    alt: "A diff review showing a for loop replaced by Array.reduce, with Copy Proposed Code, Reject Change and Accept Change buttons.",
    width: 2400,
    height: 1500,
  },
  {
    id: "failed-runs",
    tab: "Failed runs",
    title: "Understand an error right after it happens",
    text: "With Auto-explain switched on for a session, a failed run gets a short explanation of what happened and what to try next. It never edits your files.",
    src: "/screenshots/failed-run.webp",
    alt: "The Failed Runs tab with Auto-explain switched on, showing an explanation of a JavaScript TypeError caused by calling calculateTotal without arguments.",
    width: 2400,
    height: 1500,
  },
];

export default function Showcase() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();

  const move = (to: number) => {
    const next = (to + SLIDES.length) % SLIDES.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  const onKey = (event: React.KeyboardEvent, index: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      move(index + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      move(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      move(0);
    } else if (event.key === "End") {
      event.preventDefault();
      move(SLIDES.length - 1);
    }
  };

  const slide = SLIDES[active];

  return (
    <div className="mt-12">
      <div
        role="tablist"
        aria-label="Product tour"
        className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0"
      >
        {SLIDES.map((item, index) => {
          const selected = index === active;
          return (
            <button
              key={item.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              id={`${uid}-tab-${item.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${uid}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={(event) => onKey(event, index)}
              className={`min-h-11 shrink-0 rounded-lg border px-4 text-sm font-medium transition-colors ${
                selected
                  ? "border-accent-line bg-[var(--accent-soft)] text-fg"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-fg"
              }`}
            >
              {item.tab}
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10" aria-live="polite">
        <h3 className="text-xl font-semibold tracking-tight text-fg">{slide.title}</h3>
        <p className="text-base leading-relaxed text-muted">{slide.text}</p>
      </div>

      {/* Every picture sits in the same fixed-ratio box, so switching tabs never moves the page.
          On phones the box keeps a readable width and pans sideways. */}
      <div className="mt-8 overflow-x-auto rounded-xl border border-line-strong bg-surface shadow-[var(--shadow-window)] sm:overflow-hidden">
      <div className="relative aspect-[2400/1500] w-full min-w-[820px] sm:min-w-0">
        {SLIDES.map((item, index) => {
          const selected = index === active;
          return (
            <div
              key={item.id}
              id={`${uid}-panel-${item.id}`}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-${item.id}`}
              aria-hidden={!selected}
              className={`absolute inset-0 flex items-start transition-opacity duration-300 ${
                selected ? "visible opacity-100" : "invisible opacity-0"
              }`}
            >
              <Image
                src={item.src}
                alt={item.alt}
                width={item.width}
                height={item.height}
                sizes="(min-width: 1152px) 1088px, 100vw"
                loading={index === 0 ? "eager" : "lazy"}
                className="block h-auto w-full"
              />
            </div>
          );
        })}
      </div>
      </div>
      <p className="mt-2 text-xs text-subtle sm:hidden">Swipe sideways to see the whole window.</p>
    </div>
  );
}
