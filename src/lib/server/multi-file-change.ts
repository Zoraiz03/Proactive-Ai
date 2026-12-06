import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";

const SafePath = z.string().min(1).max(4096).regex(/^(?!\/)(?![A-Za-z]:[\\/])(?!.*\\)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*(?:^|\/)\.git(?:\/|$)).+\.(?:js|mjs|jsx|ts|tsx|py|java|c|cpp|h|html|css|json|md|mdx|txt|yml|yaml)$/i).refine((path) => {
  if (path.split("/").some((segment) => !segment || segment === "." || segment === "..")) return false;
  const name = path.split("/").at(-1)?.toLowerCase() ?? "";
  return !/^\.env(?:\.|$)/.test(name) && ![".npmrc", ".pypirc", ".netrc", "credentials", "id_rsa", "id_ed25519"].includes(name) && !/\.(?:pem|key|p12|pfx)$/.test(name);
}, "Secret files are not allowed.");

export const MultiFileLimitsSchema = z.object({
  maximumFiles: z.number().int().min(1).max(10),
  maximumChangedLines: z.number().int().min(25).max(5000),
  maximumGeneratedBytes: z.number().int().min(10_000).max(1_000_000),
}).strict();

const PlannedFile = z.object({ operation: z.enum(["update", "create"]), relativePath: SafePath, reason: z.string().min(1).max(1000) }).strict();
export const ModelPlanSchema = z.object({ summary: z.string().min(1).max(2000), files: z.array(PlannedFile).min(1).max(10), risks: z.array(z.string().min(1).max(500)).max(20), verificationSuggestions: z.array(z.string().min(1).max(500)).max(20) }).strict();
export const MultiFilePlanSchema = ModelPlanSchema.extend({ planId: z.string().uuid() }).strict();

const UpdateBase = z.object({ operation: z.literal("update"), relativePath: SafePath, originalContentHash: z.string().regex(/^[a-f0-9]{64}$/), originalContent: z.string().max(2 * 1024 * 1024) }).strict();
const CreateBase = z.object({ operation: z.literal("create"), relativePath: SafePath, expectedAbsent: z.literal(true) }).strict();
export const MultiFileBaseSchema = z.discriminatedUnion("operation", [UpdateBase, CreateBase]);

// What the PROVIDER returns. An update carries only the path, operation, complete proposed content and explanation.
// Providers are not asked to reproduce the approved original or its hash; if one echoes them anyway the echo is
// accepted and ignored (never trusted), so a one-character slip in a copy can no longer reject a valid proposal.
const ModelUpdate = z.object({ operation: z.literal("update"), relativePath: SafePath, proposedContent: z.string().max(2 * 1024 * 1024), explanation: z.string().min(1).max(2000),
  originalContent: z.string().max(2 * 1024 * 1024).optional(), originalContentHash: z.string().max(128).optional() }).strict();
const ModelCreate = CreateBase.extend({ proposedContent: z.string().min(1).max(2 * 1024 * 1024), explanation: z.string().min(1).max(2000) }).strict();
const ChangeSetFields = { summary: z.string().min(1).max(2000), explanation: z.string().min(1).max(10_000), warnings: z.array(z.string().min(1).max(500)).max(20), verificationSuggestions: z.array(z.string().min(1).max(500)).max(20) };
export const ModelChangeSetSchema = z.object({ ...ChangeSetFields, changes: z.array(z.discriminatedUnion("operation", [ModelUpdate, ModelCreate])).min(1).max(10) }).strict();

// The TRUSTED change set handed to the desktop: updates always carry the approved base's original content and hash.
const TrustedUpdate = UpdateBase.extend({ proposedContent: z.string().max(2 * 1024 * 1024), explanation: z.string().min(1).max(2000) }).strict();
export const MultiFileChangeSetSchema = z.object({ ...ChangeSetFields, changes: z.array(z.discriminatedUnion("operation", [TrustedUpdate, ModelCreate])).min(1).max(10), changeSetId: z.string().uuid(), planId: z.string().uuid() }).strict();

export type ServerMultiFileLimits = z.infer<typeof MultiFileLimitsSchema>;
export type ServerMultiFilePlan = z.infer<typeof MultiFilePlanSchema>;
export type ServerMultiFileBase = z.infer<typeof MultiFileBaseSchema>;
export type ServerMultiFileChangeSet = z.infer<typeof MultiFileChangeSetSchema>;

const uniquePaths = (items: readonly { relativePath: string }[]) => new Set(items.map((item) => item.relativePath)).size === items.length;

export function createTrustedPlan(value: unknown, limits: ServerMultiFileLimits): ServerMultiFilePlan | null {
  const parsed = ModelPlanSchema.safeParse(value);
  if (!parsed.success || parsed.data.files.length > limits.maximumFiles || !uniquePaths(parsed.data.files)) return null;
  return { planId: randomUUID(), ...parsed.data };
}

function lineChanges(before: string, after: string) {
  const left = before.split("\n"); const right = after.split("\n"); let prefix = 0; let suffix = 0;
  while (prefix < left.length && prefix < right.length && left[prefix] === right[prefix]) prefix += 1;
  while (suffix < left.length - prefix && suffix < right.length - prefix && left[left.length - 1 - suffix] === right[right.length - 1 - suffix]) suffix += 1;
  return left.length + right.length - prefix * 2 - suffix * 2;
}

export type ChangeSetCheck = { ok: true; value: ServerMultiFileChangeSet } | { ok: false; category: "schema" | "plan" | "original" | "size"; reason: string };


/** A diagnostic that can safely be shown and logged: never contains file text, proposed code, provider output or hashes. */
function schemaReason(error: z.ZodError): string {
  const issue = error.issues[0]; if (!issue) return "The response does not match the required change-set format.";
  const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("").replace(/^\./, "") || "(root)";
  const keys = issue.code === "unrecognized_keys" ? ` (unexpected field${issue.keys.length === 1 ? "" : "s"}: ${issue.keys.filter((key) => /^[A-Za-z0-9_]{1,40}$/.test(key)).join(", ") || `${issue.keys.length} unnamed`})` : "";
  const detail = issue.code === "invalid_type" ? `expected ${issue.expected}` : issue.code === "too_small" ? `below the minimum of ${String(issue.minimum)}` : issue.code === "too_big" ? `above the maximum of ${String(issue.maximum)}` : issue.code === "unrecognized_keys" ? "unexpected field" : issue.code === "invalid_union" ? "does not match any allowed shape" : "has an invalid value";
  const where = path.match(/^changes\[(\d+)\]/); const label = where ? `Change ${Number(where[1]) + 1}: ` : "";
  return `${label}schema error at ${path} — ${detail}${keys}.`;
}

/**
 * Validates a provider's change set against the approved plan and file bases, then builds the trusted change set.
 * Updates are matched to their approved base by exact path (response order is irrelevant) and take their original
 * content and hash from that base, after verifying the base is self-consistent. Whatever the provider echoed is ignored.
 * The first failing rule is reported by category, change number or schema field, and counts/limits only.
 */
export function checkTrustedChangeSet(value: unknown, plan: ServerMultiFilePlan, bases: ServerMultiFileBase[], limits: ServerMultiFileLimits): ChangeSetCheck {
  const fail = (category: "schema" | "plan" | "original" | "size", reason: string): ChangeSetCheck => ({ ok: false, category, reason });
  const parsed = ModelChangeSetSchema.safeParse(value);
  if (!parsed.success) return fail("schema", schemaReason(parsed.error));
  const changes = parsed.data.changes;
  if (changes.length !== plan.files.length) return fail("plan", `The response has ${changes.length} change${changes.length === 1 ? "" : "s"} but the approved plan has ${plan.files.length} file${plan.files.length === 1 ? "" : "s"}.`);
  const seen = new Set<string>();
  for (const [index, change] of changes.entries()) { if (seen.has(change.relativePath)) return fail("plan", `Change ${index + 1}: duplicates an earlier change's path.`); seen.add(change.relativePath); }
  const planMap = new Map(plan.files.map((file) => [file.relativePath, file])); const baseMap = new Map(bases.map((base) => [base.relativePath, base]));
  const trusted = new Map<string, ServerMultiFileChangeSet["changes"][number]>();
  let bytes = 0; let changedLines = 0;
  for (const [index, change] of changes.entries()) {
    const label = `Change ${index + 1}`; const planned = planMap.get(change.relativePath); const base = baseMap.get(change.relativePath);
    if (!planned) return fail("plan", `${label}: path is not in the approved plan.`);
    if (!base) return fail("plan", `${label}: path has no approved file base.`);
    if (change.operation !== planned.operation || change.operation !== base.operation) return fail("plan", `${label}: operation differs from the approved plan (expected ${planned.operation}, received ${change.operation}).`);
    bytes += Buffer.byteLength(change.proposedContent, "utf8");
    if (change.operation === "update") {
      if (base.operation !== "update") return fail("plan", `${label}: operation differs from the approved file base.`);
      if (createHash("sha256").update(base.originalContent).digest("hex") !== base.originalContentHash) return fail("original", `${label}: the approved file base is inconsistent (its hash does not match its content).`);
      if (change.proposedContent === base.originalContent) return fail("original", `${label}: proposedContent is identical to the approved original (no change was proposed).`);
      changedLines += lineChanges(base.originalContent, change.proposedContent);
      trusted.set(change.relativePath, { operation: "update", relativePath: base.relativePath, originalContentHash: base.originalContentHash, originalContent: base.originalContent, proposedContent: change.proposedContent, explanation: change.explanation });
    } else {
      changedLines += change.proposedContent.split("\n").length;
      trusted.set(change.relativePath, change);
    }
  }
  if (bytes > limits.maximumGeneratedBytes) return fail("size", `Generated content is ${bytes} bytes; the limit is ${limits.maximumGeneratedBytes}.`);
  if (changedLines > limits.maximumChangedLines) return fail("size", `The change touches ${changedLines} lines; the limit is ${limits.maximumChangedLines}.`);
  // Plan order, so the review lists files the way the approved plan did regardless of the provider's ordering.
  return { ok: true, value: { changeSetId: randomUUID(), planId: plan.planId, summary: parsed.data.summary, explanation: parsed.data.explanation, warnings: parsed.data.warnings, verificationSuggestions: parsed.data.verificationSuggestions, changes: plan.files.map((file) => trusted.get(file.relativePath)!) } };
}

export function createTrustedChangeSet(value: unknown, plan: ServerMultiFilePlan, bases: ServerMultiFileBase[], limits: ServerMultiFileLimits): ServerMultiFileChangeSet | null {
  const checked = checkTrustedChangeSet(value, plan, bases, limits);
  return checked.ok ? checked.value : null;
}
