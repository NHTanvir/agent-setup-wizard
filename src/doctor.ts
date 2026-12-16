import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Agent } from "./detect/agents.ts";
import { onPath } from "./detect/agents.ts";

export interface Problem {
  message: string;
}

const BUILTIN_RUNNERS = new Set(["cd", "echo", "export", "set", "source"]);

/** Does AGENTS.md exist, is each agent wired to it, and do the commands it documents still exist? */
export function doctor(root: string, agents: Agent[]): Problem[] {
  const problems: Problem[] = [];
  const agentsFile = join(root, "AGENTS.md");
  if (!existsSync(agentsFile)) return [{ message: "AGENTS.md does not exist. Run: agent-setup-wizard init" }];
  const text = readFileSync(agentsFile, "utf8");
  if (agents.includes("claude")) {
    const claude = join(root, "CLAUDE.md");
    if (!existsSync(claude) || !/^@AGENTS\.md\s*$/m.test(readFileSync(claude, "utf8")))
      problems.push({ message: "Claude Code is not wired: CLAUDE.md does not contain the line @AGENTS.md" });
  }
  if (agents.includes("gemini")) {
    try {
      const names = (
        JSON.parse(readFileSync(join(root, ".gemini/settings.json"), "utf8")) as {
          context?: { fileName?: string | string[] };
        }
      ).context?.fileName;
      if (![names].flat().includes("AGENTS.md"))
        problems.push({
          message:
            'Gemini CLI is not wired: .gemini/settings.json context.fileName does not include "AGENTS.md"',
        });
    } catch {
      problems.push({ message: "Gemini CLI is not wired: .gemini/settings.json is missing or unreadable" });
    }
  }
  let scripts: string[] = [];
  try {
    scripts = Object.keys(
      (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts?: Record<string, string> })
        .scripts ?? {},
    );
  } catch {
    scripts = [];
  }
  const makefile = existsSync(join(root, "Makefile")) ? readFileSync(join(root, "Makefile"), "utf8") : "";
  const section = /## Commands\n([\s\S]*?)(?:\n## |$)/.exec(text)?.[1] ?? "";
  for (const m of section.matchAll(/`([^`]+)`/g)) {
    const cmd = (m[1] as string).trim();
    const w = cmd.split(/\s+/);
    const first = w[0] as string;
    if (["npm", "pnpm", "yarn"].includes(first) && existsSync(join(root, "package.json"))) {
      const script = first === "yarn" ? w[1] : w[1] === "run" ? w[2] : w[1];
      if (
        script &&
        !["install", "ci", "i", "add", "exec", "dlx"].includes(script) &&
        !scripts.includes(script)
      )
        problems.push({
          message: `AGENTS.md documents \`${cmd}\` but package.json has no "${script}" script`,
        });
    } else if (first === "make" && w[1] && !new RegExp(`^${w[1]}\\s*:`, "m").test(makefile))
      problems.push({ message: `AGENTS.md documents \`${cmd}\` but the Makefile has no "${w[1]}" target` });
    else if (!BUILTIN_RUNNERS.has(first) && !onPath(first))
      problems.push({ message: `AGENTS.md documents \`${cmd}\` but "${first}" is not on PATH` });
  }
  return problems;
}
