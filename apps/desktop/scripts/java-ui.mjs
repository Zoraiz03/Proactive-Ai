// End-to-end check of Java support in the real desktop app: real main process, preload, renderer,
// JDK and language server, driven by synthetic mouse and keyboard input over the DevTools protocol.
// Only Supabase sign-in is replaced (by a local stand-in) and the profile is a throwaway folder.
// Run with `npm run test:java-ui` (needs `npm run fetch:jdtls` and JDK 25+).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const desktop = resolve(import.meta.dirname, "..");
const outDir = join(desktop, "out-e2e");
const temporary = await realpath(await mkdtemp(join(tmpdir(), "java-ui-")));
const shots = process.env.JAVA_UI_SHOTS ?? join(temporary, "shots");
await mkdir(shots, { recursive: true });
const profile = join(temporary, "profile");
const project = join(temporary, "pen demo project");
const mavenProject = join(temporary, "maven app");

const user = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "tester@example.test", user_metadata: { name: "Tester" }, app_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expires = Math.floor(Date.now() / 1000) + 3600;
const accessToken = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp: expires, role: "authenticated" })}.c2lnbmF0dXJl`;
const auth = createServer((request, response) => {
  response.setHeader("content-type", "application/json");
  response.setHeader("access-control-allow-origin", "*");
  if (request.url.startsWith("/auth/v1/token")) return response.end(JSON.stringify({ access_token: accessToken, refresh_token: "refresh", token_type: "bearer", expires_in: 3600, expires_at: expires, user }));
  if (request.url.startsWith("/auth/v1/user")) return response.end(JSON.stringify(user));
  response.end("[]");
});
await new Promise((done) => auth.listen(0, "127.0.0.1", done));

const put = async (root, path, content) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), content); };
await put(project, "src/demo/Pen.java", 'package demo;\n\npublic class Pen {\n    public String color() {\n        return "blue";\n    }\n}\n');
await put(project, "src/demo/App.java", 'package demo;\n\npublic class App {\n    public static void main(String[] args) {\n        Pen pen = new Pen();\n        System.out.println("ink=" + pen.color());\n    }\n}\n');
await put(project, "src/demo/Ask.java", 'package demo;\n\npublic class Ask {\n    public static void main(String[] args) {\n        System.out.print("name? ");\n        System.out.println("hello " + new java.util.Scanner(System.in).nextLine());\n    }\n}\n');
await put(mavenProject, "pom.xml", "<project/>\n");
await put(mavenProject, "src/main/java/demo/App.java", "package demo;\n\npublic class App { public static void main(String[] a) {} }\n");
await mkdir(profile, { recursive: true });
await writeFile(join(profile, "recent-projects.json"), JSON.stringify({ version: 1, projects: [
  { path: project, displayName: "pen demo project", lastOpenedAt: Date.now() },
  { path: mavenProject, displayName: "maven app", lastOpenedAt: Date.now() - 1000 },
] }));

execFileSync(join(desktop, "node_modules/.bin/electron-vite"), ["build", "--outDir", outDir], {
  cwd: desktop, stdio: "ignore", shell: process.platform === "win32",
  env: { ...process.env, DESKTOP_SUPABASE_URL: `http://127.0.0.1:${auth.address().port}`, DESKTOP_SUPABASE_PUBLISHABLE_KEY: "local-test-publishable-key-0000", DESKTOP_API_BASE_URL: "http://127.0.0.1:9" },
});

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const app = spawn(require("electron"), [join(outDir, "main/index.js"), `--user-data-dir=${profile}`, "--remote-debugging-port=0",
  // Keep painting while the window is behind others, or text assertions read stale frames.
  "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling"], { cwd: desktop, stdio: ["ignore", "pipe", "pipe"] });
let appLog = "";
let browserUrl = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", (chunk) => { appLog += chunk; browserUrl ||= /DevTools listening on (ws:\/\/\S+)/.exec(appLog)?.[1] ?? ""; });
const languageServers = () => execFileSync("ps", ["-axo", "pid=,command="]).toString().split("\n").filter((line) => line.includes("org.eclipse.jdt.ls") && line.includes(profile));

let socket;
let captureFailure = async () => {};
let failed = false;
try {
  for (let i = 0; i < 200 && !browserUrl; i += 1) await sleep(100);
  const port = new URL(browserUrl).port;
  let page;
  for (let i = 0; i < 100 && !page; i += 1) { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((target) => target.type === "page"); await sleep(100); }
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (event) => { const message = JSON.parse(event.data); waiting.get(message.id)?.(message); waiting.delete(message.id); };
  const cdp = (method, params = {}) => new Promise((done, fail) => { const call = ++id; waiting.set(call, (message) => message.error ? fail(new Error(message.error.message)) : done(message.result)); socket.send(JSON.stringify({ id: call, method, params })); });
  const js = async (expression) => (await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async (expression, what, timeout = 60_000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) { if (await js(`Boolean(${expression})`)) return; await sleep(100); }
    throw new Error(`Timed out: ${what}\n${await js("document.body.innerText.slice(0, 3000)")}`);
  };
  const shot = async (name) => writeFile(join(shots, `${name}.png`), Buffer.from((await cdp("Page.captureScreenshot")).data, "base64"));

  const mouse = async (x, y) => {
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await sleep(120);
  };
  /** Clicks the element returned by an expression, with a real mouse event. */
  const click = async (expression, what) => {
    await wait(`Boolean(${expression})`, what);
    const point = await js(`(()=>{const e=${expression};e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await mouse(point.x, point.y);
  };
  const button = (text, scope = "document") => `[...${scope}.querySelectorAll("button")].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled&&b.offsetParent)`;
  const KEYS = { Enter: 13, End: 35, Home: 36, F12: 123, Escape: 27 };
  const press = async (key, { meta = false, shift = false } = {}) => {
    const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
    const modifiers = (meta ? 4 : 0) | (shift ? 8 : 0);
    const event = { key, code: KEYS[key] ? key : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers };
    await cdp("Input.dispatchKeyEvent", { ...event, type: key === "Enter" ? "keyDown" : "rawKeyDown", ...(key === "Enter" ? { text: "\r" } : {}) });
    await cdp("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
    await sleep(120);
  };
  const type = async (text) => { for (const character of text) { await cdp("Input.insertText", { text: character }); await sleep(15); } await sleep(150); };
  const editorText = () => js(`[...document.querySelectorAll(".monaco-editor .view-line")].sort((a,b)=>parseFloat(a.style.top)-parseFloat(b.style.top)).map(l=>l.textContent.replaceAll("\\u00a0"," ")).join("\\n")`);
  const lineWith = (text) => `[...document.querySelectorAll(".monaco-editor .view-line")].find(l=>l.textContent.replaceAll("\\u00a0"," ").includes(${JSON.stringify(text)}))`;
  const clickLine = async (text) => { await click(lineWith(text), `editor line ${text}`); await press("End"); };
  /** Replaces the code on a line (keeping indentation) with typed text. */
  const rewriteLine = async (match, replacement) => { await clickLine(match); await press("Home"); await press("End", { shift: true }); await type(replacement); };
  const openFile = (name) => click(`[...document.querySelectorAll(".editor-tab-main,.explorer-content button")].find(b=>b.textContent.includes(${JSON.stringify(name)})&&b.offsetParent)`, `open ${name}`);
  const activeFile = () => js(`document.querySelector(".active-file-name")?.textContent`);
  const saveStatus = () => js(`document.querySelector(".save-status")?.textContent`);
  const disk = (name) => readFile(join(project, "src/demo", name), "utf8");
  const programScreen = () => js(`document.querySelector('[aria-label="Java program terminal"] .xterm-rows')?.innerText.replaceAll("\\u00a0"," ")`);
  const outputText = () => js(`document.querySelector(".run-result")?.innerText`);
  const run = () => click(`document.querySelector(".run-button:not(.stop):not([disabled])")`, "Run button");
  const programExited = (pattern) => wait(`(()=>{const t=document.querySelector('[aria-label="Java program terminal"] .xterm-rows')?.innerText.replaceAll("\\u00a0"," ")??"";return ${pattern}.test(t)&&/Program exited/.test(t)})()`, `program output ${pattern}`);
  const step = (message) => console.log(`✔ ${message}`);

  captureFailure = () => shot("failure");
  await cdp("Page.enable");
  // Sign in against the stand-in server.
  await click(`document.querySelector('input[type=email]')`, "email field");
  await type("tester@example.test");
  await click(`document.querySelector('input[type=password]')`, "password field");
  await type("password-123");
  await click(`document.querySelector('form button[type=submit]')`, "sign in");
  await click(`[...document.querySelectorAll(".recent-project-open")].find(b=>b.textContent.includes("pen demo project"))`, "recent project");
  assert.deepEqual(languageServers(), [], "no language server before a Java file is opened");
  await click(`[...document.querySelectorAll(".explorer-content button")].find(b=>b.textContent.includes("src"))`, "src folder");
  await click(`[...document.querySelectorAll(".explorer-content button")].find(b=>b.textContent.trim().endsWith("demo"))`, "demo folder");
  await openFile("App.java");
  await wait(`document.querySelector(".java-status.ready")`, "Java ready", 120_000);
  await sleep(1_000);
  assert.equal(languageServers().length, 1);
  step("opened App.java; one language server started and became ready");

  await clickLine("new Pen();");
  await press("Enter");
  await type("pen.");
  await wait(`[...document.querySelectorAll(".suggest-widget .monaco-list-row")].some(r=>r.textContent.includes("color()"))`, "completion offers color()");
  await shot("1-completion");
  const codeShows = (text) => wait(`[...document.querySelectorAll(".monaco-editor .view-line")].some(l=>l.textContent.replaceAll("\\u00a0"," ").includes(${JSON.stringify(text)}))`, `editor shows ${text}`, 15_000);
  await press("Enter");
  await codeShows("pen.color()");
  await type(";");
  await codeShows("pen.color();");
  step("completion on unsaved text offered Pen.color() and inserted it");

  await rewriteLine("pen.color();", "int size = pen.color();");
  await wait(`document.querySelector(".monaco-editor .squiggly-error")`, "error squiggle");
  const squiggle = await js(`(()=>{const r=document.querySelector(".monaco-editor .squiggly-error").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: squiggle.x, y: squiggle.y });
  await wait(`[...document.querySelectorAll(".monaco-hover")].some(h=>h.textContent.includes("cannot convert from String to int"))`, "type error hover");
  await shot("2-type-error");
  step("type error appeared while unsaved, with the compiler's message on hover");
  await press("Escape");
  await rewriteLine("int size = pen.color();", "String size = pen.color();");
  await wait(`!document.querySelector(".monaco-editor .squiggly-error")`, "error cleared");
  step("fixing the line cleared the error");

  const color = await js(`(()=>{const line=${lineWith('"ink="')};const span=[...line.querySelectorAll("span")].find(s=>!s.children.length&&s.textContent.includes("color"));const r=span.getBoundingClientRect();const i=span.textContent.indexOf("color");const w=r.width/span.textContent.length;return {x:r.x+w*(i+2),y:r.y+r.height/2}})()`);
  await mouse(color.x, color.y);
  await press("F12");
  await wait(`document.querySelector(".active-file-name")?.textContent.startsWith("src/demo/Pen.java")`, "definition opens Pen.java");
  await wait(`document.querySelector(".monaco-editor .line-numbers.active-line-number")?.textContent === "4"`, "cursor on color()");
  await shot("3-definition");
  step("go to definition opened Pen.java at color()");

  await rewriteLine('return "blue";', 'return "red";');
  assert.match(await disk("Pen.java"), /"blue"/, "not saved yet");
  await openFile("App.java");
  await wait(`document.querySelector(".run-button")?.textContent.includes("Save & Run")`, "Save & Run label");
  await run();
  await wait(`document.querySelector(".unsaved-dialog")?.textContent.includes("src/demo/Pen.java")`, "save prompt lists files");
  assert.match(await js(`document.querySelector(".unsaved-dialog").textContent`), /src\/demo\/App\.java/);
  await shot("4-save-prompt");
  await click(button("Save and Run", `document.querySelector(".unsaved-dialog")`), "Save and Run");
  await programExited("/ink=red/");
  assert.match(await disk("Pen.java"), /"red"/);
  assert.match(await disk("App.java"), /String size = pen\.color\(\);/);
  await shot("5-run");
  step("Save and Run saved both listed files and ran demo.App (ink=red)");

  await openFile("Pen.java");
  await rewriteLine('return "red";', 'return "green";');
  await click(button("Save"), "Save button");
  await wait(`document.querySelector(".save-status")?.textContent==="Saved"`, "Saved");
  assert.match(await disk("Pen.java"), /"green"/);
  step("Save button wrote the file");
  await rewriteLine('return "green";', 'return "gold";');
  await press("s", { meta: true });
  await wait(`document.querySelector(".save-status")?.textContent==="Saved"&&!document.querySelector(".dirty-mark")`, "Saved via shortcut");
  assert.match(await disk("Pen.java"), /"gold"/);
  await press("s", { meta: true });
  assert.equal(await saveStatus(), "No unsaved changes");
  step("Cmd+S wrote the file, and answers when there is nothing to save");
  await openFile("App.java");
  await run();
  await programExited("/ink=gold/");
  step("the changed value appeared on the next run");

  await openFile("Pen.java");
  await rewriteLine('return "gold";', "return 42;");
  await press("s", { meta: true });
  await wait(`!document.querySelector(".dirty-mark")`, "saved");
  await openFile("App.java");
  await run();
  await wait(`document.querySelector(".run-result")?.innerText.includes("Compilation failed. Nothing was run.")`, "compile failure");
  assert.doesNotMatch(await outputText(), /ink=/);
  assert.match(await outputText(), /src\/demo\/Pen\.java:5/);
  assert.equal(await js(`document.querySelector('.bottom-tabs [aria-selected=true]').textContent`), "Output");
  await shot("6-compile-error");
  step("compile error shown in Output with its location; nothing stale ran");

  await openFile("Pen.java");
  await rewriteLine("return 42;", 'return "teal";');
  await chmod(join(project, "src/demo/Pen.java"), 0o444);
  await openFile("App.java");
  const before = await outputText();
  await run();
  await click(button("Save and Run", `document.querySelector(".unsaved-dialog")`), "Save and Run");
  await wait(`document.querySelector(".output-messages")?.innerText.includes("Not run: src/demo/Pen.java")`, "save failure blocks run");
  assert.equal(await outputText(), before, "no new run started");
  await shot("7-save-failed");
  await chmod(join(project, "src/demo/Pen.java"), 0o644);
  step("a failed save did not launch anything");
  await openFile("Pen.java");
  await press("s", { meta: true });
  await wait(`!document.querySelector(".dirty-mark")`, "saved after permissions restored");

  await openFile("Ask.java");
  await run();
  await wait(`document.querySelector('[aria-label="Java program terminal"] .xterm-rows')?.innerText.replaceAll("\\u00a0"," ").includes("name? ")`, "prompt");
  await click(`document.querySelector('[aria-label="Java program terminal"] .xterm-screen')`, "program terminal");
  await type("Ada");
  await press("Enter");
  await programExited("/hello Ada/");
  await shot("8-terminal-input");
  assert.match(await programScreen(), /hello Ada/);
  step("the program read input typed in the Run tab");

  assert.deepEqual((await readdir(project)).sort(), ["src"], "no IDE metadata written into the project");

  const closeWorkspace = async () => {
    await press("p", { meta: true, shift: true });
    await wait(`document.querySelector('[role=dialog] input')`, "command palette");
    await type("Close Workspace");
    await press("Enter");
    await wait(`document.querySelector(".welcome-screen")`, "welcome screen");
  };
  await closeWorkspace();
  for (let i = 0; i < 100 && languageServers().length; i += 1) await sleep(100);
  assert.deepEqual(languageServers(), []);
  step("closing the workspace terminated the language server");

  await click(`[...document.querySelectorAll(".recent-project-open")].find(b=>b.textContent.includes("maven app"))`, "maven project");
  for (const folder of ["src", "main", "java", "demo"]) await click(`[...document.querySelectorAll(".explorer-content button")].find(b=>b.textContent.trim().endsWith(${JSON.stringify(folder)}))`, folder);
  await openFile("App.java");
  await wait(`document.querySelector(".java-banner")?.textContent.includes("Maven project detected")`, "Maven status");
  assert.equal(await js(`document.querySelector(".run-button").disabled`), true);
  assert.deepEqual(languageServers(), []);
  await shot("9-maven");
  step("Maven project reported as not supported; Run disabled and no server started");

  await closeWorkspace();
  await click(`[...document.querySelectorAll(".recent-project-open")].find(b=>b.textContent.includes("pen demo project"))`, "reopen demo");
  await wait(`document.querySelector(".explorer-content")?.textContent.includes("src")`, "explorer");
  if (!(await js(`Boolean(document.querySelector(".editor-tab"))`))) {
    for (const folder of ["src", "demo"]) await click(`[...document.querySelectorAll(".explorer-content button")].find(b=>b.textContent.trim().endsWith(${JSON.stringify(folder)}))`, folder);
    await openFile("Pen.java");
  } else await openFile("Pen.java");
  await wait(`document.querySelector(".java-status.ready")`, "Java ready again", 120_000);
  assert.equal(languageServers().length, 1);
  assert.match(await editorText(), /"teal"/);
  assert.match(await activeFile(), /Pen\.java/);
  step("switching back started one fresh server with current file contents");
  console.log(`Screenshots: ${shots}`);
} catch (error) {
  failed = true;
  await captureFailure().catch(() => {});
  console.error(error);
  console.error(appLog.slice(-3000));
} finally {
  socket?.close();
  const exited = new Promise((done) => app.exitCode !== null || app.signalCode ? done(true) : app.once("exit", () => done(true)));
  app.kill();
  if (!(await Promise.race([exited, sleep(10_000).then(() => false)]))) {
    console.log("! the app did not exit within 10 s of SIGTERM; forcing it");
    app.kill("SIGKILL");
    await exited;
  }
  await sleep(1_500);
  if (languageServers().length) { failed = true; console.error(`Language server left running:\n${languageServers().join("\n")}`); }
  else console.log("✔ no language server left after the app exited");
  auth.close();
  await chmod(join(project, "src/demo/Pen.java"), 0o644).catch(() => {});
  await rm(outDir, { recursive: true, force: true });
  if (!failed && !process.env.JAVA_UI_SHOTS) await rm(temporary, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}
