// Downloads the pinned Eclipse JDT Language Server into vendor/jdtls (git-ignored).
// Run once per checkout, and before packaging: `npm run fetch:jdtls`.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const desktop = resolve(import.meta.dirname, "..");
const { jdtls } = JSON.parse(await readFile(join(desktop, "java-tooling.json"), "utf8"));
const vendor = join(desktop, "vendor");
const target = join(vendor, "jdtls");
const marker = join(target, "VERSION");

if ((await readFile(marker, "utf8").catch(() => "")).trim() === jdtls.version) {
  console.log(`JDT Language Server ${jdtls.version} is already installed.`);
  process.exit(0);
}

console.log(`Downloading JDT Language Server ${jdtls.version}…`);
const response = await fetch(jdtls.url);
if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
const archive = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(archive).digest("hex");
if (actual !== jdtls.sha256) throw new Error(`Checksum mismatch: expected ${jdtls.sha256}, got ${actual}`);

const staging = join(vendor, "jdtls.partial");
await rm(staging, { recursive: true, force: true });
await mkdir(staging, { recursive: true });
await writeFile(join(vendor, "jdtls.tar.gz"), archive);
// `tar` ships with macOS, Linux and Windows 10+. Relative paths avoid GNU tar reading "C:" as a host.
execFileSync("tar", ["-xzf", "../jdtls.tar.gz"], { cwd: staging, stdio: "inherit" });
await writeFile(join(staging, "VERSION"), `${jdtls.version}\n`);
await rm(target, { recursive: true, force: true });
await rename(staging, target);
await rm(join(vendor, "jdtls.tar.gz"));
console.log(`Installed in ${target}`);
