import { execFile } from "node:child_process";
import { access, readdir, readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

export interface JdkInfo {
  home: string;
  major: number;
  version: string;
  java: string;
  javac: string;
}

export interface JdkSelection {
  /** Compiles and runs the user's project. */
  project: JdkInfo | null;
  /** Runs the language server. */
  server: JdkInfo | null;
}

export const JDK_INSTALL_HINT = "Install a JDK (not only a JRE) or set JAVA_HOME, then restart the IDE.";

export function javaMajorVersion(version: string): number {
  const parts = version.split(/[._+-]/).map((part) => Number.parseInt(part, 10));
  return (parts[0] === 1 ? parts[1] : parts[0]) || 0;
}

export async function inspectJdk(home: string, platform: NodeJS.Platform = process.platform): Promise<JdkInfo | null> {
  const suffix = platform === "win32" ? ".exe" : "";
  const java = join(home, "bin", `java${suffix}`);
  const javac = join(home, "bin", `javac${suffix}`);
  try {
    await Promise.all([access(java), access(javac)]);
    const release = await readFile(join(home, "release"), "utf8");
    const version = /^JAVA_VERSION="([^"]+)"/m.exec(release)?.[1];
    if (!version) return null;
    return { home, major: javaMajorVersion(version), version, java, javac };
  } catch {
    return null;
  }
}

async function children(directory: string, ...tail: string[]): Promise<string[]> {
  try {
    return (await readdir(directory)).map((name) => join(directory, name, ...tail));
  } catch {
    return [];
  }
}

function macDefaultHome(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("/usr/libexec/java_home", { timeout: 5_000 }, (error, stdout) => resolve(error ? null : stdout.trim() || null));
  });
}

/** Candidate homes in preference order: explicit settings first, then the platform default, then installed JDKs. */
async function candidateHomes(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): Promise<{ preferred: string[]; installed: string[] }> {
  const preferred: string[] = [];
  if (env.JAVA_HOME) preferred.push(env.JAVA_HOME);
  const javac = platform === "win32" ? "javac.exe" : "javac";
  for (const directory of (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)) {
    try {
      preferred.push(dirname(dirname(await realpath(join(directory, javac)))));
      break;
    } catch { /* Not on this PATH entry. */ }
  }
  const installed: string[] = [];
  if (platform === "darwin") {
    const fallback = await macDefaultHome();
    if (fallback) preferred.push(fallback);
    for (const base of ["/Library/Java/JavaVirtualMachines", join(homedir(), "Library/Java/JavaVirtualMachines")]) {
      installed.push(...await children(base, "Contents", "Home"));
    }
    for (const prefix of ["/opt/homebrew/opt", "/usr/local/opt"]) {
      installed.push(join(prefix, "openjdk", "libexec", "openjdk.jdk", "Contents", "Home"));
    }
  } else if (platform === "win32") {
    const vendors = ["Java", "Eclipse Adoptium", "Microsoft", "Zulu", "Amazon Corretto", "BellSoft"];
    for (const base of [env.ProgramFiles ?? "C:\\Program Files", env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")]) {
      if (!base) continue;
      for (const vendor of vendors) installed.push(...await children(join(base, vendor)));
    }
  } else {
    installed.push(...await children("/usr/lib/jvm"));
  }
  return { preferred, installed };
}

export async function detectJdks(
  minimumServerJava: number,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): Promise<JdkSelection> {
  const { preferred, installed } = await candidateHomes(platform, env);
  const inspect = async (homes: string[]) =>
    (await Promise.all([...new Set(homes)].map((home) => inspectJdk(home, platform)))).filter((jdk): jdk is JdkInfo => jdk !== null);
  const explicit = await inspect(preferred);
  const others = (await inspect(installed)).sort((a, b) => b.major - a.major);
  const override = async (name: string) => (env[name] ? inspectJdk(env[name]!, platform) : null);
  const projectOverride = await override("PROACTIVE_JAVA_HOME");
  const serverOverride = await override("PROACTIVE_LS_JAVA_HOME");
  const all = [...(projectOverride ? [projectOverride] : []), ...explicit, ...others];
  const server = serverOverride ?? all.find((jdk) => jdk.major >= minimumServerJava) ?? null;
  return { project: all[0] ?? null, server: server && server.major >= minimumServerJava ? server : null };
}
