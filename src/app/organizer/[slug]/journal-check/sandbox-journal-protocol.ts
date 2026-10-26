export const SANDBOX_TITLE = "Sandbox workflow check";
export const SANDBOX_SUMMARY = "Checking that this private draft persists after reloading.";
export const API = "/api/organizer/connect-atx-elite/dispatch";
export const PREVIEW = "/c/connect-atx-elite?studio=journal";
export const STORAGE = "ff-sandbox-journal-workflow-v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type Entry = { id: string; title: string; summary: string; category: string; status: "draft" | "published"; version: number };
export type Checkpoint = { version: 1; run: string; id: string; originalVersion: number; phase: "publish_requested" | "published" | "unpublish_requested" | "complete"; previewVerified: boolean; publicHidden: boolean; anonymousHidden: boolean };
export function requireCheck(value: unknown, code: string): asserts value { if (!value) throw new Error(code); }
export function sandboxEntry(body: unknown): Entry {
  const data = body as { entries?: unknown[]; role?: string };
  requireCheck(data && Array.isArray(data.entries) && ["owner", "publisher"].includes(data.role ?? ""), "PUBLISHER_SESSION_REQUIRED");
  const matches = data.entries.filter(value => value && (value as Entry).title === SANDBOX_TITLE) as Entry[];
  requireCheck(matches.length === 1, "EXACTLY_ONE_SANDBOX_NOTE_REQUIRED");
  const row = matches[0];
  requireCheck(typeof row.id === "string" && UUID.test(row.id) && row.summary === SANDBOX_SUMMARY && row.category === "practice" &&
    ["draft", "published"].includes(row.status) && Number.isSafeInteger(row.version) && row.version > 0 && row.version < Number.MAX_SAFE_INTEGER - 2, "SANDBOX_NOTE_CHANGED_OR_INVALID");
  return { id: row.id, title: row.title, summary: row.summary, category: row.category, status: row.status, version: row.version };
}
export function readCheckpoint(raw: string | null): Checkpoint | null {
  if (!raw) return null;
  const value = JSON.parse(raw) as Checkpoint;
  requireCheck(value && value.version === 1 && typeof value.run === "string" && typeof value.id === "string" && UUID.test(value.run) && UUID.test(value.id) && Number.isSafeInteger(value.originalVersion) && value.originalVersion > 0 && value.originalVersion < Number.MAX_SAFE_INTEGER - 2 &&
    ["publish_requested", "published", "unpublish_requested", "complete"].includes(value.phase) &&
    typeof value.previewVerified === "boolean" && typeof value.publicHidden === "boolean" && typeof value.anonymousHidden === "boolean", "INVALID_SAVED_CHECKPOINT");
  requireCheck(value.phase !== "complete" || value.previewVerified && value.publicHidden && value.anonymousHidden, "INCOMPLETE_PASS_REFUSED");
  return value;
}
export function persisted(entry: Entry, phase: Checkpoint["phase"] = "publish_requested"): Checkpoint {
  requireCheck(entry.status === "draft", "SANDBOX_NOTE_ALREADY_PUBLISHED");
  return {version:1,run:crypto.randomUUID(),id:entry.id,originalVersion:entry.version,phase,previewVerified:false,publicHidden:false,anonymousHidden:false};
}
export function canMutate(url: string, action: unknown, version: unknown, checkpoint: Checkpoint): boolean {
  return url === `${API}/${checkpoint.id}` &&
    (action === "publish" && version === checkpoint.originalVersion && checkpoint.phase === "publish_requested" ||
     action === "unpublish" && version === checkpoint.originalVersion + 1 && checkpoint.phase === "unpublish_requested");
}
export function assertOwned(entry: Entry, checkpoint: Checkpoint) {
  requireCheck(entry.id === checkpoint.id && entry.version >= checkpoint.originalVersion && entry.version <= checkpoint.originalVersion + 2, "NOTE_CHANGED_DURING_CHECK");
}
