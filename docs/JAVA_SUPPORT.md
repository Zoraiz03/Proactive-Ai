# Java support in the desktop IDE

Status: milestone one is implemented and tested on macOS (Apple silicon) in a development build.
It has **not** been tested on Windows or Linux, or in a packaged app (no packaging setup exists yet).

## Who does what

| Part | Responsibility | Code |
| --- | --- | --- |
| Editor (Monaco) | Text, tabs, saving, showing diagnostics, completion, hover, definitions | `renderer/src/java-support.ts`, `App.tsx` |
| Java language server (Eclipse JDT LS) | Understanding the code, including unsaved text | `main/java/language-server.ts`, `java-ipc.ts` |
| Launcher (`javac` + `java`) | Compile the saved files, run the entry class, terminal input, Stop | `main/run-session.ts`, `main/java/build.ts` |
| Build tool (Maven, Gradle) | Dependencies, classpath, project builds | Milestone two; only detected today |
| Debugger | Breakpoints, stepping, variables | Milestone three |
| Test runner | JUnit discovery and results | Milestone four |

The language server runs in Electron's main process (not the renderer) and speaks the Language Server
Protocol over stdio. The renderer reaches it through a small typed bridge (`window.java`).
`monaco-languageclient` was not used because it requires replacing the `monaco-editor` setup the app
already relies on. Nothing here calls Observer, Groq, Gemini or the hosted backend. (The app as a
whole still requires sign-in before a workspace can be opened.)

## What milestone one supports

- Ordinary source folders with several files and named packages. **Each file's folder must match its
  package**: `package demo;` lives in `…/demo/`. The folder above the package is the source root
  (`src/demo/App.java` → `src`).
- **Run** executes the active file's class by its fully qualified name (`demo.App`). It compiles every
  Java file in that source root into a new temporary folder, so a failed build cannot run old classes.
  Resource files inside the source root are on the classpath. The program's working directory is the
  workspace folder.
- Unsaved Java files are listed and saved before Run. If any save fails, nothing is launched.
- Program input and output are in the **Run** tab. **Output** keeps compiler messages, clickable
  error locations and a plain-text copy of program output.
- The language server starts when the first Java file is opened and stops when the workspace closes.
  Startup and indexing state appear beside the file name; failures offer **Restart Java**.

### Not supported yet

- Maven and Gradle projects. A build file at the workspace root turns Java services off with a message.
  A build file in a subfolder disables Run and code intelligence for the files under it.
- Third-party JARs (including a `lib/` folder), annotation processors and `module-info.java`.
- Debugging, JUnit, refactoring, code actions, rename, find references and signature help.
- Observer's "verify with Run" for Java files.
- Folders named `build` or `dist` are hidden by the Explorer, so avoid them as package names.

## Language server version and provisioning

Pinned in `apps/desktop/java-tooling.json`: **Eclipse JDT LS 1.64.0** (EPL-2.0), downloaded from
`download.eclipse.org` and checked against its published SHA-256. To upgrade, change the version, URL,
checksum and minimum Java together, then run the tests below.

| | Development | Packaged app (planned, untested) |
| --- | --- | --- |
| Getting the server | `npm run fetch:jdtls` in `apps/desktop`, once per checkout | Fetched at build time and shipped inside the app; users download nothing |
| Location | `apps/desktop/vendor/jdtls` (git-ignored) | `<resources>/jdtls` (`process.resourcesPath`) |
| Override | `PROACTIVE_JDTLS_HOME` | Ignored |
| Indexes and server state | `<app user data>/java` | Same |

Packaging still needs to be set up. With electron-builder it needs at least
`extraResources: [{ "from": "vendor/jdtls", "to": "jdtls" }]`, the native modules (`node-pty`,
`better-sqlite3`) unpacked from the archive, and the EPL-2.0 notice included. The server must not be
placed inside `app.asar`, because Java cannot read it there.

## JDK detection

A JDK is not bundled. Two roles are chosen separately:

- **Project JDK** (compiles, runs, and defines the Java version used for analysis):
  `PROACTIVE_JAVA_HOME`, then `JAVA_HOME`, then `javac` on `PATH`, then the macOS default
  (`/usr/libexec/java_home`), then installed JDKs in standard folders (newest first).
- **Language server JDK**: must be **25 or newer**. The first suitable one in the same order;
  `PROACTIVE_LS_JAVA_HOME` overrides it.

So a project can use JDK 17 while JDK 25 is also installed for code intelligence. With only an older
JDK, Run works and the editor explains why code intelligence is unavailable. An app started from the
Dock or Start menu may not see variables set only in a shell profile.

## Windows tester setup (untested)

There is no installer yet, so a tester currently runs from source:

1. Install Git and Node.js 24.
2. Install a **JDK 25 or newer** (for example Eclipse Temurin) and enable the installer's
   "Set JAVA_HOME" option.
3. Install Visual Studio Build Tools ("Desktop development with C++") and Python, which `npm install`
   needs to rebuild the native terminal and database modules.
4. In `apps/desktop`: `npm install`, `npm run fetch:jdtls`, add the Supabase settings described in the
   desktop README, then `npm run dev`.

Once a packaged installer exists, the only Java prerequisite will be the JDK from step 2.

Please check on Windows: paths with spaces, Run tab input (end of input is Ctrl+Z then Enter), Stop,
and that no `java.exe` remains after closing the workspace.

## Tests

In `apps/desktop`:

- `npm run test:java` — layout rules, real `javac`/`java` with terminal input, and the real language
  server. Parts that need a JDK or the server are skipped when these are missing.
- `npm run test:java-ui` — the whole desktop app driven by synthetic mouse and keyboard input with a
  stand-in sign-in server and a throwaway profile. macOS/Linux only; it opens a window.

## Next milestones

2. **Maven and Gradle**: use the project's wrapper, import through JDT LS, build and run with the
   resolved classpath, show download and import progress, and ask before running build scripts from an
   unfamiliar project.
3. **Debugger**: add Microsoft's `java-debug` server plugin to JDT LS and a debug UI (breakpoints,
   stepping, variables, call stack) over the Debug Adapter Protocol.
4. **JUnit**: discover tests through the language server (`vscode-java-test`), run and debug single
   tests or classes, and show results in a test view. Depends on milestones two and three.
5. Packaging, code signing and Windows/Linux verification should happen before wider distribution.
