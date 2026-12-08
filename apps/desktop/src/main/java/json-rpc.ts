// Minimal JSON-RPC 2.0 over the Language Server Protocol's Content-Length framing.
import type { Readable, Writable } from "node:stream";

type Message = { id?: number | string | null; method?: string; params?: unknown; result?: unknown; error?: { message?: string } };

export class JsonRpcConnection {
  private buffer = Buffer.alloc(0);
  private nextId = 1;
  private closed = false;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private readonly output: Writable;
  private readonly onNotification: (method: string, params: unknown) => void;
  private readonly onRequest: (method: string, params: unknown) => unknown;

  constructor(
    input: Readable,
    output: Writable,
    onNotification: (method: string, params: unknown) => void,
    onRequest: (method: string, params: unknown) => unknown
  ) {
    this.output = output;
    this.onNotification = onNotification;
    this.onRequest = onRequest;
    input.on("data", (chunk: Buffer) => this.receive(chunk));
    output.on("error", () => this.close());
  }

  request(method: string, params: unknown, timeoutMs = 20_000): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error("The Java language server is not running."));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.notify("$/cancelRequest", { id });
        reject(new Error(`The Java language server did not answer ${method} in time.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ id, method, params });
    });
  }

  notify(method: string, params: unknown): void {
    this.send({ method, params });
  }

  close(): void {
    this.closed = true;
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error("The Java language server stopped."));
    }
    this.pending.clear();
  }

  private send(message: Message): void {
    if (this.closed) return;
    const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }), "utf8");
    this.output.write(`Content-Length: ${body.length}\r\n\r\n`);
    this.output.write(body);
  }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) return;
      const length = Number(/Content-Length:\s*(\d+)/i.exec(this.buffer.subarray(0, headerEnd).toString("ascii"))?.[1] ?? Number.NaN);
      const start = headerEnd + 4;
      if (!Number.isFinite(length)) { this.buffer = this.buffer.subarray(start); continue; }
      if (this.buffer.length < start + length) return;
      const body = this.buffer.subarray(start, start + length).toString("utf8");
      this.buffer = this.buffer.subarray(start + length);
      try { this.dispatch(JSON.parse(body) as Message); } catch { /* Ignore a malformed message. */ }
    }
  }

  private dispatch(message: Message): void {
    if (message.method) {
      if (message.id === undefined || message.id === null) this.onNotification(message.method, message.params);
      else this.send({ id: message.id, result: this.onRequest(message.method, message.params) ?? null });
      return;
    }
    const waiting = this.pending.get(message.id as number);
    if (!waiting) return;
    this.pending.delete(message.id as number);
    clearTimeout(waiting.timer);
    if (message.error) waiting.reject(new Error(message.error.message ?? "Language server request failed."));
    else waiting.resolve(message.result);
  }
}
