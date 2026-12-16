import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Agent } from "./detect/agents.ts";
import { type Entry, isSymlink, sha } from "./manifest.ts";

export interface WireResult {
  entries: Entry[];
  notes: string[];
}

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** Make each chosen agent read AGENTS.md without symlinks. Symlinked files are left alone. */
export function wire(root: string, agents: Agent[]): WireResult {
  const entries: Entry[] = [];
  const notes: string[] = [];
  if (agents.includes("claude")) {
    const file = join(root, "CLAUDE.md");
    if (isSymlink(file))
      notes.push("CLAUDE.md is a symlink: left untouched. Add `@AGENTS.md` to its target if you want it.");
    else if (!existsSync(file)) {
      write(file, "@AGENTS.md\n");
      entries.push({
        path: "CLAUDE.md",
        op: "append-line",
        line: "@AGENTS.md",
        created: true,
        sha256After: sha("@AGENTS.md\n"),
      });
    } else {
      const text = readFileSync(file, "utf8");
      if (text.split("\n").some((l) => l.trim() === "@AGENTS.md"))
        notes.push("CLAUDE.md already imports AGENTS.md");
      else {
        const next = `${text}${text.endsWith("\n") || text === "" ? "" : "\n"}@AGENTS.md\n`;
        write(file, next);
        entries.push({
          path: "CLAUDE.md",
          op: "append-line",
          line: "@AGENTS.md",
          created: false,
          sha256After: sha(next),
        });
      }
    }
  }
  if (agents.includes("gemini")) {
    const file = join(root, ".gemini/settings.json");
    if (isSymlink(file)) notes.push(".gemini/settings.json is a symlink: left untouched.");
    else {
      const before = existsSync(file) ? readFileSync(file, "utf8") : null;
      let data: Record<string, unknown> = {};
      if (before?.trim()) {
        try {
          data = JSON.parse(before) as Record<string, unknown>;
        } catch {
          notes.push(
            '.gemini/settings.json is not plain JSON: left untouched. Set context.fileName to ["AGENTS.md", "GEMINI.md"] by hand.',
          );
          return { entries, notes };
        }
      }
      const context = (
        typeof data.context === "object" && data.context !== null ? data.context : {}
      ) as Record<string, unknown>;
      const names = Array.isArray(context.fileName)
        ? (context.fileName as string[])
        : typeof context.fileName === "string"
          ? [context.fileName]
          : ["GEMINI.md"];
      if (names.includes("AGENTS.md")) notes.push("Gemini already reads AGENTS.md");
      else {
        const hadKey = "fileName" in context;
        const previous = context.fileName;
        context.fileName = ["AGENTS.md", ...names];
        data.context = context;
        const next = `${JSON.stringify(data, null, 2)}\n`;
        write(file, next);
        entries.push({
          path: ".gemini/settings.json",
          op: "json-set",
          key: "context.fileName",
          previous,
          hadKey,
          sha256After: sha(next),
        });
      }
    }
  }
  if (agents.includes("codex")) notes.push("Codex reads AGENTS.md natively: nothing to wire.");
  return { entries, notes };
}
