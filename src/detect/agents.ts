import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

export type Agent = "claude" | "codex" | "gemini";
export const AGENTS: Agent[] = ["claude", "codex", "gemini"];

export function onPath(binary: string, env = process.env): boolean {
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  return (env.PATH ?? "")
    .split(delimiter)
    .some((dir) => dir && exts.some((e) => existsSync(join(dir, binary + e))));
}

/** Agents found on PATH or with a config folder in the home directory. */
export function detectAgents(home = homedir(), env = process.env): Agent[] {
  const dirs: Record<Agent, string> = { claude: ".claude", codex: ".codex", gemini: ".gemini" };
  return AGENTS.filter((a) => onPath(a, env) || existsSync(join(home, dirs[a])));
}
