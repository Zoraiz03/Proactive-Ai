import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { spawn } from "node-pty";
import { RUNNER_CHANNELS, type RunStartRequest, type RunStopRequest } from "../shared/runner";
import { RunSessionController } from "./run-session";
import type { AutomaticRunController } from "./automatic-run";

function isTrustedSender(event: IpcMainInvokeEvent, getMainWindow: () => BrowserWindow | null): boolean {
  const window = getMainWindow();
  return Boolean(window && !window.isDestroyed() && BrowserWindow.fromWebContents(event.sender) === window);
}

export function registerRunIpc(getMainWindow: () => BrowserWindow | null, automaticRun?: AutomaticRunController): {
  controller: RunSessionController;
  cleanup: () => void;
} {
  const send = (channel: string, webContentsId: number, value: unknown) => {
    const window = getMainWindow();
    if (window?.webContents.id === webContentsId && !window.isDestroyed()) {
      window.webContents.send(channel, value);
    }
  };
  const controller = new RunSessionController({
    startedEvidence: (_id, snapshot) => automaticRun?.runStarted(snapshot),
    completedEvidence: (_id, event, stderr, java) => automaticRun?.runCompleted(event, stderr, java),
    output: (id, event) => send(RUNNER_CHANNELS.output, id, event),
    complete: (id, event) => send(RUNNER_CHANNELS.complete, id, event),
  }, {
    spawnProgram: ({ command, args, cwd, env }) => spawn(command, args, { name: "xterm-256color", cols: 100, rows: 24, cwd, env }),
  });

  for (const [channel, action] of [
    [RUNNER_CHANNELS.input, (id: number, request: unknown) => controller.input(id, request)],
    [RUNNER_CHANNELS.resize, (id: number, request: unknown) => controller.resize(id, request)],
  ] as const) {
    ipcMain.handle(channel, (event, request: unknown) =>
      isTrustedSender(event, getMainWindow) ? action(event.sender.id, request) : { ok: false, error: "Run request was rejected." });
  }

  ipcMain.handle(RUNNER_CHANNELS.start, (event, request: RunStartRequest) =>
    isTrustedSender(event, getMainWindow)
      ? controller.start(event.sender.id, request)
      : { ok: false, error: "Run request was rejected." }
  );
  ipcMain.handle(RUNNER_CHANNELS.stop, (event, request: RunStopRequest) =>
    isTrustedSender(event, getMainWindow)
      ? controller.stop(event.sender.id, request)
      : { ok: false, error: "Stop request was rejected." }
  );

  return {
    controller,
    cleanup: () => {
      controller.dispose();
      ipcMain.removeHandler(RUNNER_CHANNELS.start);
      ipcMain.removeHandler(RUNNER_CHANNELS.stop);
      ipcMain.removeHandler(RUNNER_CHANNELS.input);
      ipcMain.removeHandler(RUNNER_CHANNELS.resize);
    },
  };
}
