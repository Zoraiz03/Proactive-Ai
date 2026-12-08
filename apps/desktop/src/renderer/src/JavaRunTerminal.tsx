// The interactive terminal for a running Java program. It is separate from the workspace shell,
// so running a program never types into, or closes, the user's terminal session.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useEffect, useRef } from "react";
import { themeColor } from "./theme";
import { followTerminalTheme, terminalTheme } from "./terminal-theme";

export default function JavaRunTerminal({ visible }: { visible: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<(() => void) | null>(null);
  const terminalRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    // Component harnesses render the bottom panel without a runner bridge.
    if (!host || !window.runner) return;
    const terminal = new Terminal({
      cursorBlink: true,
      cursorStyle: "bar",
      fontFamily: themeColor("--font-mono"),
      fontSize: 12,
      lineHeight: 1.2,
      scrollback: 5_000,
      theme: terminalTheme(),
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    const stopFollowingTheme = followTerminalTheme(terminal);
    terminalRef.current = terminal;
    let runId: string | null = null;
    fitRef.current = () => {
      if (!host.offsetParent) return;
      fit.fit();
      if (runId) void window.runner.resize({ runId, cols: terminal.cols, rows: terminal.rows });
    };
    const input = terminal.onData((data) => { if (runId) void window.runner.input({ runId, data }); });
    const output = window.runner.onOutput((event) => {
      if (event.stream !== "terminal") return;
      if (event.runId !== runId) {
        runId = event.runId;
        terminal.reset();
        requestAnimationFrame(() => { fitRef.current?.(); terminal.focus(); });
      }
      terminal.write(event.data);
    });
    const complete = window.runner.onComplete((event) => {
      if (event.runId !== runId) return;
      runId = null;
      const outcome = event.status === "stopped" ? "Program stopped." : `Program exited with code ${event.exitCode ?? "unknown"}.`;
      terminal.write(`\r\n\x1b[90m[${outcome}]\x1b[0m\r\n`);
    });
    const observer = new ResizeObserver(() => fitRef.current?.());
    observer.observe(host);
    return () => { stopFollowingTheme(); observer.disconnect(); input.dispose(); output(); complete(); terminal.dispose(); terminalRef.current = null; };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const frame = requestAnimationFrame(() => { fitRef.current?.(); terminalRef.current?.focus(); });
    return () => cancelAnimationFrame(frame);
  }, [visible]);

  return (
    <div className={`bottom-view terminal-view ${visible ? "active" : ""}`}>
      <div ref={hostRef} className="terminal-host" aria-label="Java program terminal" />
    </div>
  );
}
