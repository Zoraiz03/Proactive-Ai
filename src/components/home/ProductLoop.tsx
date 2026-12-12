"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlignLeft, Check, Files, GitBranch, Lock, Search } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { FINAL_STEP, PHASES, RESTART_MS, TIMELINE, isBusy, phaseFor, statusFor } from "@/lib/product-loop";

/**
 * An illustrated, looping walkthrough of the desktop app (select, preview, explain, review). It is not a recording
 * and makes no network requests. Everything animates with opacity and transform only, inside a fixed 620px window, so
 * nothing moves the page. Colours are the site's theme tokens, so it follows the light/dark switch.
 *
 * The loop runs only while the window is on screen and the tab is visible, and it renders its final state without
 * motion when the visitor prefers reduced motion. Below 768px the parent shows a screenshot instead.
 */

const fx = "transition-[opacity,transform] duration-[280ms] ease-[cubic-bezier(.2,.7,.2,1)]";

function Reveal({ show, children, className = "" }: { show: boolean; children: ReactNode; className?: string }) {
  return <div className={`${fx} ${show ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"} ${className}`}>{children}</div>;
}

const K = ({ children }: { children: ReactNode }) => <span className="text-[color:var(--keyword)]">{children}</span>;
const F = ({ children }: { children: ReactNode }) => <span className="text-info">{children}</span>;
const S = ({ children }: { children: ReactNode }) => <span className="text-success">{children}</span>;
const N = ({ children }: { children: ReactNode }) => <span className="text-accent">{children}</span>;

function Line({ n, children, tint = false }: { n: number; children?: ReactNode; tint?: boolean }) {
  return (
    <div
      className={`flex h-[22px] items-center whitespace-pre transition-colors duration-[280ms] ${
        tint ? "bg-[color-mix(in_srgb,var(--success)_14%,transparent)]" : "bg-transparent"
      }`}
    >
      <span className="w-10 shrink-0 select-none pr-3 text-right text-subtle">{n}</span>
      <span>{children}</span>
    </div>
  );
}

const ROWS: { at: number; label: string; detail: string }[] = [
  { at: 4, label: "Selection · app.js:4", detail: "21 chars" },
  { at: 5, label: "Likely definition · utils.js:1–7", detail: "7 lines" },
  { at: 6, label: "Active file · app.js", detail: "5 lines" },
];

function useLoop() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const update = () => setTabVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (reduced) {
      setT(FINAL_STEP);
      return;
    }
    if (!inView || !tabVisible) return; // paused: the cleanup below has already cleared every timer
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    const cycle = () => {
      for (const [at, step] of TIMELINE) later(() => setT(step), at);
      later(cycle, RESTART_MS);
    };
    cycle();
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [reduced, inView, tabVisible]);

  return { rootRef, t, reduced };
}

export default function ProductLoop() {
  const { rootRef, t, reduced } = useLoop();
  const status = statusFor(t);
  const busy = isBusy(t);
  const phase = phaseFor(t);
  const onUtils = t >= 12;
  const reviewing = t >= 12 && t < 14;
  const dotClass = status === "Ready" || status === "Applied" ? "bg-success" : "bg-accent";

  return (
    <figure className="min-w-0">
      <div
        ref={rootRef}
        role="img"
        aria-label="Illustrated walkthrough of the Proactive AI desktop app. The developer selects a call to calculateTotal, previews the context that will be sent, reads an explanation that the sum starts as an empty string, then reviews and applies a one-line fix as a diff."
        data-step={t}
        data-reduced={reduced ? "true" : undefined}
        className="select-none"
      >
        <div aria-hidden="true">
          <div
            className={`flex h-[620px] flex-col overflow-hidden rounded-xl border border-line-strong bg-bg text-fg shadow-[var(--shadow-window)] transition-opacity duration-[280ms] ${
              t >= 14 ? "opacity-0" : "opacity-100"
            }`}
          >
            {/* Title bar */}
            <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-line bg-surface px-3.5">
              <span className="flex items-center gap-2 text-xs font-semibold">
                <LogoMark size={16} />
                Proactive·AI
              </span>
              <span className="hidden h-6 w-[280px] items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 text-[11px] text-subtle md:flex">
                <Search size={12} />
                shop-cart — search commands
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-raised text-[10px] font-semibold">D</span>
            </div>

            <div className="flex min-h-0 flex-1">
              {/* Icon rail */}
              <div className="flex w-11 shrink-0 flex-col items-center gap-3.5 border-r border-line bg-surface pt-3 text-subtle">
                <span className="relative flex h-7 w-7 items-center justify-center rounded-md bg-raised text-fg">
                  <span className="absolute -left-[7px] h-4 w-0.5 rounded bg-accent" />
                  <Files size={15} />
                </span>
                <Search size={15} />
                <GitBranch size={15} />
                <AlignLeft size={15} />
              </div>

              {/* Explorer */}
              <div className="hidden w-[188px] shrink-0 flex-col border-r border-line bg-surface lg:flex">
                <p className="px-3.5 pb-2 pt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-subtle">Explorer</p>
                <p className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">shop-cart</p>
                {[
                  { name: "index.html", badge: "HT" },
                  { name: "app.js", badge: "JS" },
                  { name: "utils.js", badge: "JS" },
                ].map((file) => {
                  const active = (file.name === "utils.js") === onUtils && file.name !== "index.html";
                  return (
                    <div
                      key={file.name}
                      className={`mx-1.5 flex h-[26px] items-center gap-2 rounded px-2 text-xs transition-colors duration-200 ${
                        active ? "bg-raised text-fg" : "text-muted"
                      }`}
                    >
                      <span className="w-4 font-mono text-[9px] font-semibold text-accent">{file.badge}</span>
                      {file.name}
                    </div>
                  );
                })}
              </div>

              {/* Editor */}
              <div className="relative flex min-w-0 flex-1 flex-col bg-bg">
                <div className="flex h-9 shrink-0 items-end border-b border-line bg-surface">
                  {["app.js", "utils.js"].map((name) => {
                    const active = (name === "utils.js") === onUtils;
                    return (
                      <span
                        key={name}
                        className={`flex h-9 items-center gap-2 border-r border-line px-3.5 text-xs transition-colors duration-200 ${
                          active ? "bg-bg text-fg shadow-[inset_0_2px_0_var(--accent)]" : "text-muted"
                        }`}
                      >
                        <span className="font-mono text-[9px] font-semibold text-accent">JS</span>
                        {name}
                      </span>
                    );
                  })}
                </div>

                <div className="relative min-h-0 flex-1 overflow-hidden font-mono text-[12px] text-fg-2">
                  {/* app.js */}
                  <div className={`absolute inset-0 pt-3 transition-opacity duration-200 ${onUtils ? "opacity-0" : "opacity-100"}`}>
                    <Line n={1}>
                      <K>const</K> {"{ "}
                      <F>calculateTotal</F>
                      {" }"} = <F>require</F>(<S>&quot;./utils&quot;</S>);
                    </Line>
                    <Line n={2} />
                    <Line n={3}>
                      <K>const</K> prices = [<N>100</N>, <N>250</N>];
                    </Line>
                    <Line n={4}>
                      <K>const</K> total = <F>calculateTotal</F>(prices);
                    </Line>
                    <Line n={5}>
                      console.<F>log</F>(total);
                    </Line>
                    {/* Selection grows left to right over `calculateTotal(prices)` */}
                    <span
                      className={`absolute left-[calc(40px+14ch)] top-[78px] h-[22px] w-[21ch] origin-left bg-[color-mix(in_srgb,var(--info)_26%,transparent)] transition-transform duration-[420ms] ease-[cubic-bezier(.2,.7,.2,1)] ${
                        t >= 1 ? "scale-x-100" : "scale-x-0"
                      }`}
                    />
                  </div>

                  {/* utils.js */}
                  <div className={`absolute inset-0 pt-3 transition-opacity duration-200 ${onUtils ? "opacity-100" : "opacity-0"}`}>
                    <Line n={1}>
                      <K>function</K> <F>calculateTotal</F>(prices) {"{"}
                    </Line>
                    <Line n={2} tint={t >= 13}>
                      {"  "}
                      <K>let</K> sum = {t >= 13 ? <N>0</N> : <S>&quot;&quot;</S>};
                    </Line>
                    <Line n={3}>
                      {"  "}
                      <K>for</K> (<K>const</K> price <K>of</K> prices) {"{"}
                    </Line>
                    <Line n={4}>{"    "}sum += price;</Line>
                    <Line n={5}>{"  }"}</Line>
                    <Line n={6}>
                      {"  "}
                      <K>return</K> sum;
                    </Line>
                    <Line n={7}>{"}"}</Line>
                  </div>

                  {/* Diff sheet rises over the bottom of the editor */}
                  <div
                    className={`absolute inset-x-3 bottom-3 rounded-lg border border-line-strong bg-surface shadow-[var(--shadow-window)] transition-[opacity,transform] duration-300 ease-[cubic-bezier(.2,.7,.2,1)] ${
                      reviewing ? "translate-y-0 opacity-100 delay-300" : "translate-y-6 opacity-0"
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[11px]">
                      <span className="font-sans font-semibold text-fg">Review change · utils.js</span>
                      <span className="relative h-4 w-[7.5rem] text-right font-sans text-subtle">
                        <span className={`absolute inset-0 transition-opacity duration-200 ${t >= 13 ? "opacity-0" : "opacity-100"}`}>Proposed, not applied</span>
                        <span className={`absolute inset-0 transition-opacity duration-200 ${t >= 13 ? "opacity-100" : "opacity-0"}`}>Applied</span>
                      </span>
                    </div>
                    <div className="py-1 text-[12px] leading-[22px]">
                      <div className="whitespace-pre bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] px-3 text-danger">
                        - {"  "}let sum = &quot;&quot;;
                      </div>
                      <div className="whitespace-pre bg-[color-mix(in_srgb,var(--success)_14%,transparent)] px-3 text-success">
                        + {"  "}let sum = 0;
                      </div>
                    </div>
                    <div className="grid border-t border-line px-3 py-2 font-sans text-[11px]">
                      <div className={`col-start-1 row-start-1 flex items-center gap-2 transition-opacity duration-200 ${t >= 13 ? "opacity-0" : "opacity-100"}`}>
                        <span className="rounded-md bg-accent px-3 py-1.5 font-medium text-accent-fg">Accept</span>
                        <span className="rounded-md border border-line-strong px-3 py-1.5 text-fg-2">Reject</span>
                        <span className="rounded-md border border-line-strong px-3 py-1.5 text-fg-2">Regenerate</span>
                      </div>
                      <div className={`col-start-1 row-start-1 flex items-center gap-2 transition-opacity duration-200 ${t >= 13 ? "opacity-100" : "opacity-0"}`}>
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success text-bg">
                          <Check size={12} strokeWidth={3} />
                        </span>
                        <span className="font-medium text-success">Applied</span>
                        <span className="ml-auto rounded-md border border-line-strong px-3 py-1.5 text-fg-2">Undo</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Observer panel */}
              <aside className="flex w-[340px] shrink-0 flex-col border-l border-line bg-surface font-sans">
                <div className="flex h-11 shrink-0 items-center justify-between px-4">
                  <span className="text-[13px] font-semibold">Observer</span>
                  <span className="inline-flex min-w-[8.75rem] items-center gap-2 rounded-full border border-line-strong bg-bg px-2.5 py-1 font-mono text-[11px] text-fg-2">
                    <span className="relative flex h-1.5 w-1.5 shrink-0">
                      {busy && <span className="pl-ring absolute inset-0 rounded-full bg-accent" />}
                      <span className={`relative h-1.5 w-1.5 rounded-full transition-colors duration-200 ${dotClass}`} />
                    </span>
                    {status}
                  </span>
                </div>
                <div className="flex h-8 shrink-0 items-center gap-4 border-b border-line px-4 text-[11px] text-subtle">
                  <span className="border-b-2 border-accent py-1.5 font-medium text-fg">Ask</span>
                  <span>Live</span>
                  <span>Failed Runs</span>
                  <span>Context</span>
                </div>

                <div className="min-h-0 flex-1 space-y-2.5 overflow-hidden p-3">
                  {/* Composer */}
                  <div className="rounded-lg border border-line bg-bg p-2.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-subtle">Ask Observer · Explain</p>
                    <div className="relative mt-1.5 h-9 rounded-md border border-line bg-surface-2 px-2.5">
                      <span className={`absolute inset-x-2.5 top-2 text-[12px] text-subtle ${fx} ${t >= 1 ? "-translate-y-1 opacity-0" : "opacity-100"}`}>Select code to ask about it</span>
                      <span className={`absolute inset-x-2.5 top-2 text-[12px] text-fg ${fx} ${t >= 1 ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}>Explain this selection</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className={`rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] text-muted ${fx} ${t >= 1 ? "opacity-100" : "opacity-0"}`}>app.js:4</span>
                      <span
                        className={`rounded-md bg-accent px-3 py-1 text-[11px] font-medium text-accent-fg transition-transform duration-[120ms] ${t === 2 ? "scale-95" : "scale-100"}`}
                      >
                        Explain
                      </span>
                    </div>
                  </div>

                  {/* Context preview */}
                  <Reveal show={t >= 3}>
                    <div className="rounded-lg border border-line bg-bg p-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[12px] font-semibold">Context preview</p>
                        <p className="font-mono text-[10px] text-muted">3 included · 1 left out</p>
                      </div>
                      <div className="mt-2 space-y-1">
                        {ROWS.map((row) => (
                          <Reveal key={row.label} show={t >= row.at}>
                            <div className="flex h-7 items-center justify-between rounded-md bg-surface-2 px-2.5 text-[11px]">
                              <span className="flex items-center gap-1.5 text-fg">
                                <Check size={11} className="text-success" strokeWidth={3} />
                                {row.label}
                              </span>
                              <span className="font-mono text-[10px] text-subtle">{row.detail}</span>
                            </div>
                          </Reveal>
                        ))}
                        <Reveal show={t >= 7}>
                          <div className="flex h-7 items-center gap-1.5 rounded-md border border-dashed border-line-strong px-2.5 text-[11px] text-muted">
                            <Lock size={11} />
                            .env · secret file · never sent
                          </div>
                        </Reveal>
                      </div>
                      <div
                        className={`relative mt-2 h-7 rounded-md text-center text-[11px] font-medium transition-transform duration-[120ms] ${
                          t === 8 ? "scale-95" : "scale-100"
                        } ${t >= 8 ? "bg-raised text-fg-2" : "bg-accent text-accent-fg"}`}
                      >
                        <span className={`absolute inset-0 flex items-center justify-center ${fx} ${t >= 8 ? "opacity-0" : "opacity-100"}`}>Send 3 items</span>
                        <span className={`absolute inset-0 flex items-center justify-center gap-1.5 ${fx} ${t >= 8 ? "opacity-100" : "opacity-0"}`}>
                          <Check size={11} strokeWidth={3} />
                          Sent · 3 items
                        </span>
                      </div>
                    </div>
                  </Reveal>

                  {/* Explanation */}
                  <div className="rounded-lg border border-line bg-bg p-2.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-subtle">Observer</p>
                    <div className="mt-1.5 space-y-1.5 text-[11.5px] leading-[1.45] text-fg-2">
                      <Reveal show={t >= 9}>
                        <span className="font-mono text-[11px] text-fg">calculateTotal(prices)</span> is defined in utils.js.
                      </Reveal>
                      <Reveal show={t >= 10}>Its accumulator starts as an empty string, so + joins the numbers instead of adding them.</Reveal>
                      <Reveal show={t >= 11}>
                        <span className="font-mono text-[11px] text-fg">[100, 250]</span> gives <span className="font-mono text-[11px] text-fg">&quot;100250&quot;</span>, not 350.
                      </Reveal>
                    </div>
                  </div>
                </div>
              </aside>
            </div>

            {/* Status bar */}
            <div className="flex h-6 shrink-0 items-center justify-between border-t border-line bg-surface px-3 text-[11px] text-subtle">
              <span>⊗ 0 &nbsp; Local-first workspace</span>
              <span className="hidden sm:inline">Ln 4, Col 14 &nbsp; UTF-8 &nbsp; JavaScript</span>
            </div>
          </div>

          {/* Progress */}
          <div className="mt-4 grid grid-cols-4 gap-3">
            {PHASES.map((label, index) => (
              <div key={label}>
                <span className={`block h-0.5 rounded transition-colors duration-[280ms] ${index === phase ? "bg-accent" : index < phase ? "bg-line-strong" : "bg-line"}`} />
                <span
                  className={`mt-2 block font-mono text-[11px] uppercase tracking-[0.1em] transition-colors duration-[280ms] ${
                    index === phase ? "text-accent" : "text-subtle"
                  }`}
                >
                  0{index + 1} {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="mt-5 text-center text-xs text-subtle">
        An illustrated walkthrough of the desktop app on a sample project. The Observer response is an example.
      </figcaption>
    </figure>
  );
}
