// Test-only stand-in: lets Node import main-process modules that declare IPC handlers. Nothing is registered.
export const BrowserWindow = { fromWebContents: () => null };
export const clipboard = { writeText: () => {} };
export const dialog = { showMessageBox: async () => ({ response: 1 }) };
export const ipcMain = { handle: () => {}, removeHandler: () => {} };
