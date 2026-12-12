// Website checks that need no browser: download configuration, platform detection, legacy-file export and the ZIP writer.
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DOWNLOADS,
  PLATFORMS,
  anyDownloadAvailable,
  availableAssetsFor,
  configurationProblems,
  formatBytes,
  isDownloadable,
  type DownloadAsset,
} from "../src/config/downloads.ts";
import { detectVisitor } from "../src/lib/platform.ts";
import { exportNames, parseLegacyFiles, LEGACY_STORAGE_KEY } from "../src/lib/legacy-workspace.ts";
import { crc32, createZip } from "../src/lib/zip.ts";
import { FAQ } from "../src/content/faq.ts";

test("the shipped download configuration is valid and links only to real https files", () => {
  assert.deepEqual(configurationProblems(), []);
  for (const asset of DOWNLOADS) if (asset.availability === "coming-soon") assert.equal(asset.url, undefined);
  assert.deepEqual(new Set(DOWNLOADS.map((a) => a.platform)).size > 0, true);
  for (const asset of DOWNLOADS) assert.ok(PLATFORMS.some((p) => p.id === asset.platform));
});

test("a download is offered only when it is available, versioned and https", () => {
  const ok: DownloadAsset = { platform: "macos", architecture: "arm64", format: "dmg", availability: "available", url: "https://example.com/app.dmg", version: "1.0.0" };
  assert.equal(isDownloadable(ok), true);
  assert.equal(isDownloadable({ ...ok, url: "http://example.com/app.dmg" }), false);
  assert.equal(isDownloadable({ ...ok, url: undefined }), false);
  assert.equal(isDownloadable({ ...ok, version: undefined }), false);
  assert.equal(isDownloadable({ ...ok, url: "javascript:alert(1)" }), false);
  assert.equal(isDownloadable({ ...ok, availability: "coming-soon" }), false);
  assert.deepEqual(availableAssetsFor("macos", [ok]), [ok]);
  assert.deepEqual(availableAssetsFor("windows", [ok]), []);
  assert.equal(anyDownloadAvailable([ok]), true);
  assert.equal(anyDownloadAvailable([{ ...ok, availability: "coming-soon" }]), false);
});

test("configurationProblems catches incomplete or contradictory entries", () => {
  const base: DownloadAsset = { platform: "linux", architecture: "x64", format: "appimage", availability: "available" };
  assert.match(configurationProblems([base]).join(), /no url/);
  assert.match(configurationProblems([{ ...base, url: "http://x.test/a", version: "1" }]).join(), /https/);
  assert.match(configurationProblems([{ ...base, availability: "coming-soon", url: "https://x.test/a" }]).join(), /coming-soon/);
  assert.match(configurationProblems([{ ...base, url: "https://x.test/a", version: "1", sha256: "xyz" }]).join(), /sha256/);
  assert.match(configurationProblems([base, base]).join(), /twice/);
  assert.equal(formatBytes(1536 * 1024), "1.5 MB");
});

test("platform detection recognises desktops, mobile devices and unknowns", () => {
  assert.equal(detectVisitor("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", "MacIntel"), "macos");
  assert.equal(detectVisitor("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120", "Win32"), "windows");
  assert.equal(detectVisitor("Mozilla/5.0 (X11; Linux x86_64) Firefox/120", "Linux x86_64"), "linux");
  assert.equal(detectVisitor("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "iPhone"), "mobile");
  assert.equal(detectVisitor("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", "Linux armv8l"), "mobile");
  assert.equal(detectVisitor("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "iPadOS"), "mobile");
  assert.equal(detectVisitor("", ""), "unknown");
});

test("legacy browser files: seeds are ignored, user files survive, names are safe and unique", () => {
  const raw = JSON.stringify({
    state: {
      files: [
        { id: "seed-welcome", name: "welcome.md", content: "<h1>hi</h1>", updatedAt: 0 },
        { id: "seed-fib", name: "fibonacci.py", content: "x", updatedAt: 0 },
        { id: "a", name: "notes.md", content: "<p>mine</p>", updatedAt: 5 },
        { id: "b", name: "main.py", content: "print(1)", updatedAt: 6 },
        { id: "c", name: "main.py", content: "print(2)", updatedAt: 7 },
        { id: "d", name: "../evil/name.js", content: "1", updatedAt: 8 },
        { id: "seed-fib", name: "fibonacci.py", content: "edited", updatedAt: 9 },
        { nope: true },
      ],
    },
    version: 0,
  });
  const files = parseLegacyFiles(raw);
  assert.deepEqual(files.map((f) => f.id), ["a", "b", "c", "d", "seed-fib"]);
  assert.deepEqual(exportNames(files), ["notes.md.html", "main.py", "main (2).py", ".._evil_name.js", "fibonacci.py"]);
  assert.deepEqual(parseLegacyFiles(null), []);
  assert.deepEqual(parseLegacyFiles("not json"), []);
  assert.deepEqual(parseLegacyFiles('{"state":{"files":"x"}}'), []);
  assert.equal(LEGACY_STORAGE_KEY, "proactive-ai-workspace");
});

test("the ZIP writer produces an archive that standard tools can read", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const encoder = new TextEncoder();
  const zip = createZip([
    { name: "a.py", data: encoder.encode("print('é')\n") },
    { name: "dir name/b.txt", data: encoder.encode("hello") },
  ]);
  const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
  writeFileSync(join(dir, "x.zip"), zip);
  const listing = execFileSync("unzip", ["-l", join(dir, "x.zip")]).toString();
  assert.match(listing, /a\.py/);
  assert.match(listing, /dir name\/b\.txt/);
  assert.equal(execFileSync("unzip", ["-p", join(dir, "x.zip"), "a.py"]).toString(), "print('é')\n");
  execFileSync("unzip", ["-t", join(dir, "x.zip")]);
  assert.ok(readFileSync(join(dir, "x.zip")).length > 100);
});

test("FAQ entries are complete and never promise pricing, offline use or unlimited AI", () => {
  assert.ok(FAQ.length >= 12);
  for (const item of FAQ) {
    assert.ok(item.question.endsWith("?") && item.answer.length > 20);
    assert.doesNotMatch(item.answer, /\bfree\b|unlimited|\$\d|per month/i);
  }
  assert.match(FAQ.find((f) => /browser/.test(f.question))!.answer, /^No\./);
});

import { FINAL_STEP, PHASES, RESTART_MS, TIMELINE, isBusy, phaseFor, statusFor } from "../src/lib/product-loop.ts";

test("hero walkthrough: timeline covers steps 0 to 14 in order and restarts after the last one", () => {
  assert.deepEqual(TIMELINE.map(([, step]) => step), Array.from({ length: 15 }, (_, i) => i));
  for (let i = 1; i < TIMELINE.length; i++) assert.ok(TIMELINE[i][0] > TIMELINE[i - 1][0]);
  assert.equal(TIMELINE[0][0], 0);
  assert.equal(TIMELINE.at(-1)![0], 13800);
  assert.equal(RESTART_MS, 15200);
  assert.ok(RESTART_MS > TIMELINE.at(-1)![0]);
  assert.equal(FINAL_STEP, 13);
});

test("hero walkthrough: status labels, busy ring and progress items follow the spec", () => {
  const labels = Array.from({ length: 15 }, (_, t) => statusFor(t));
  assert.deepEqual(labels, ["Ready", "Ready", "Building context", "Building context", "Building context", "Building context", "Building context", "Building context", "Explaining", "Explaining", "Explaining", "Ready", "Reviewing diff", "Applied", "Applied"]);
  assert.deepEqual(Array.from({ length: 15 }, (_, t) => isBusy(t)), [false, false, true, true, true, true, true, true, true, true, true, false, false, false, false]);
  assert.deepEqual(PHASES, ["Select", "Preview", "Explain", "Review"]);
  assert.deepEqual(Array.from({ length: 15 }, (_, t) => phaseFor(t)), [0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
});
