import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const SKILL_DIRS = [
  ".claude/skills",
  ".agents/skills",
  ".codex/skills",
  ".gemini/skills",
  ".github/skills",
];

/** Which skill folders, project or home, already contain a skill with this name? */
export function collisions(root: string, name: string, home = homedir()): string[] {
  const hits: string[] = [];
  for (const base of [root, home]) {
    for (const d of SKILL_DIRS) {
      const dir = join(base, d);
      if (existsSync(dir) && readdirSync(dir).some((n) => n.toLowerCase() === name.toLowerCase()))
        hits.push(join(dir, name).replace(home, "~"));
    }
  }
  return hits;
}
