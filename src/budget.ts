import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { tokens } from "./agentsmd.ts";
import type { Agent } from "./detect/agents.ts";

export interface FileCost {
  file: string;
  label: string;
  tokens: number;
}

export interface Section {
  file: string;
  heading: string;
  tokens: number;
}

export interface AgentBudget {
  agent: Agent;
  total: number;
  files: FileCost[];
  sections: Section[];
}

/** Read a file and every file it imports with `@path`, guarding against cycles and deep chains. */
function resolveImports(
  file: string,
  seen: Set<string>,
  depth: number,
  out: { file: string; text: string }[],
): void {
  const abs = resolve(file);
  if (seen.has(abs) || depth > 5 || !existsSync(abs)) return;
  seen.add(abs);
  const text = readFileSync(abs, "utf8");
  out.push({ file: abs, text });
  for (const m of text.matchAll(/^@(\S+)\s*$/gm)) {
    const target = (m[1] as string).replace(/^~/, homedir());
    resolveImports(target.startsWith("/") ? target : join(dirname(abs), target), seen, depth + 1, out);
  }
}

function gemini(root: string): string[] {
  try {
    const s = JSON.parse(readFileSync(join(root, ".gemini/settings.json"), "utf8")) as {
      context?: { fileName?: string | string[] };
    };
    const n = s.context?.fileName;
    return n ? (Array.isArray(n) ? n : [n]) : ["GEMINI.md"];
  } catch {
    return ["GEMINI.md"];
  }
}

export function budget(root: string, agents: Agent[], home = homedir()): AgentBudget[] {
  const starts: Record<Agent, string[]> = {
    claude: [join(root, "CLAUDE.md"), join(root, "CLAUDE.local.md"), join(home, ".claude/CLAUDE.md")],
    codex: [join(root, "AGENTS.md"), join(home, ".codex/AGENTS.md")],
    gemini: [...gemini(root).map((n) => join(root, n)), join(home, ".gemini/GEMINI.md")],
  };
  return agents.map((agent) => {
    const loaded: { file: string; text: string }[] = [];
    const seen = new Set<string>();
    for (const f of starts[agent]) resolveImports(f, seen, 0, loaded);
    const files = loaded.map((l) => ({
      file: l.file,
      label:
        l.file.startsWith(home) && !l.file.startsWith(root)
          ? l.file.replace(home, "~")
          : l.file.replace(`${root}/`, ""),
      tokens: tokens(l.text),
    }));
    const sections: Section[] = [];
    for (const l of loaded) {
      let heading = "(top)";
      let buf: string[] = [];
      const flush = () => {
        if (buf.join("\n").trim())
          sections.push({ file: l.file.replace(`${root}/`, ""), heading, tokens: tokens(buf.join("\n")) });
      };
      for (const line of l.text.split("\n")) {
        const m = /^#{1,3}\s+(.*)/.exec(line);
        if (m) {
          flush();
          heading = m[1] as string;
          buf = [line];
        } else buf.push(line);
      }
      flush();
    }
    return {
      agent,
      total: files.reduce((n, f) => n + f.tokens, 0),
      files,
      sections: sections.sort((a, b) => b.tokens - a.tokens).slice(0, 5),
    };
  });
}

export const fmt = (n: number): string => n.toLocaleString("en-US");
export const line = (b: AgentBudget): string =>
  `${b.agent} ${fmt(b.total)} tok (${b.files.map((f) => `${f.label} ${fmt(f.tokens)}`).join(" · ") || "no instruction files"})`;
