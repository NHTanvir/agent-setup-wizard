import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const MANIFEST = ".agent-setup/manifest.json";

export type Entry =
  | { path: string; op: "create"; sha256After: string }
  | { path: string; op: "append-line"; line: string; created: boolean; sha256After: string }
  | { path: string; op: "json-set"; key: string; previous: unknown; hadKey: boolean; sha256After: string };

export const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
export const isSymlink = (file: string): boolean => {
  try {
    return lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

export function load(root: string): Entry[] {
  const file = join(root, MANIFEST);
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, "utf8")) as { entries: Entry[] }).entries;
}

export function save(root: string, entries: Entry[]): void {
  const file = join(root, MANIFEST);
  if (entries.length === 0) {
    rmSync(file, { force: true });
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ version: 1, entries }, null, 2)}\n`);
}

export interface Reverted {
  path: string;
  status: "reverted" | "refused" | "missing";
}

/** Undo exactly what the manifest records. A file edited since is refused unless `force`. */
export function revert(root: string, entries: Entry[], force: boolean): Reverted[] {
  const results: Reverted[] = [];
  for (const e of [...entries].reverse()) {
    const file = join(root, e.path);
    if (!existsSync(file)) {
      results.push({ path: e.path, status: "missing" });
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (sha(text) !== e.sha256After && !force) {
      results.push({ path: e.path, status: "refused" });
      continue;
    }
    if (e.op === "create" || (e.op === "append-line" && e.created)) rmSync(file);
    else if (e.op === "append-line")
      writeFileSync(
        file,
        text
          .split("\n")
          .filter((l, i, a) => !(l === e.line && a.indexOf(l) === i))
          .join("\n"),
      );
    else {
      const data = JSON.parse(text) as Record<string, unknown>;
      const parts = e.key.split(".");
      let node = data;
      for (const p of parts.slice(0, -1)) node = (node[p] ?? {}) as Record<string, unknown>;
      const last = parts[parts.length - 1] as string;
      if (e.hadKey) node[last] = e.previous;
      else delete node[last];
      for (let n = parts.length - 1; n > 0; n--) {
        let parent = data;
        for (const p of parts.slice(0, n - 1)) parent = parent[p] as Record<string, unknown>;
        const child = parent[parts[n - 1] as string] as Record<string, unknown>;
        if (child && Object.keys(child).length === 0) delete parent[parts[n - 1] as string];
      }
      const kept = Object.keys(data).length ? `${JSON.stringify(data, null, 2)}\n` : null;
      if (kept === null) rmSync(file);
      else writeFileSync(file, kept);
    }
    results.push({ path: e.path, status: "reverted" });
  }
  return results;
}
