import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { render, tokens } from "./agentsmd.ts";
import { type AgentBudget, budget, line } from "./budget.ts";
import { collisions } from "./collide.ts";
import { AGENTS, type Agent, detectAgents } from "./detect/agents.ts";
import { detectLayout } from "./detect/layout.ts";
import { detectStack } from "./detect/stack.ts";
import { doctor } from "./doctor.ts";
import { type Entry, load, revert, save, sha } from "./manifest.ts";
import { wire } from "./wire.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  cwd: string;
  home?: string;
  /** Ask a yes/no question; absent means non-interactive. */
  ask?: (question: string) => Promise<string>;
}

export const COMMANDS: [string, string][] = [
  ["init [--yes] [--agents claude,codex,gemini]", "Write AGENTS.md from the repo and wire each agent to it"],
  ["budget [--max N] [--json]", "Always-loaded context tokens per agent, and the biggest sections"],
  ["doctor [--ci] [--max N]", "Check AGENTS.md, the wiring, the documented commands and the budget"],
  ["uninstall [--force]", "Revert exactly what init wrote (refuses edited files unless --force)"],
  ["skills-check <name...>", "Look for skill-name collisions across every agent's skill folders"],
];

const OPTIONS = {
  yes: { type: "boolean" },
  agents: { type: "string" },
  max: { type: "string" },
  json: { type: "boolean" },
  ci: { type: "boolean" },
  force: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

class UsageError extends Error {}

export const help = (): string =>
  [
    "Usage: agent-setup-wizard <command>",
    "",
    ...COMMANDS.map(([u, d]) => `  ${u.padEnd(48)} ${d}`),
    "",
    "Exit codes: 0 ok, 1 doctor or budget failure, 2 usage, 3 refused (file edited since init)",
  ].join("\n");

export async function main(argv: string[], io: Io): Promise<number> {
  try {
    return await run(argv, io);
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return 2;
  }
}

function chosen(value: string | undefined, fallback: Agent[]): Agent[] {
  if (!value) return fallback;
  const list = value.split(",").map((s) => s.trim()) as Agent[];
  const bad = list.filter((a) => !AGENTS.includes(a));
  if (bad.length) throw new UsageError(`unknown agent: ${bad.join(", ")} (use claude, codex, gemini)`);
  return list;
}

function limit(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new UsageError("--max must be a whole number of tokens");
  return n;
}

async function run(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    options: OPTIONS,
    allowPositionals: true,
    strict: true,
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    io.out(help());
    return command || values.help ? 0 : 2;
  }
  const root = resolve(io.cwd);
  const home = io.home ?? homedir();

  switch (command) {
    case "init": {
      const found = detectAgents(home);
      let agents = chosen(values.agents, found.length ? found : [...AGENTS]);
      if (!values.yes && !values.agents && io.ask) {
        const answer = await io.ask(
          `Set up for which agents? (found: ${found.join(", ") || "none"}) [${agents.join(",")}] `,
        );
        if (answer.trim()) agents = chosen(answer.trim(), agents);
      }
      const entries: Entry[] = load(root);
      const file = join(root, "AGENTS.md");
      if (existsSync(file)) io.out("AGENTS.md exists: left as it is.");
      else {
        const text = render(basename(root), detectStack(root), detectLayout(root));
        writeFileSync(file, text);
        entries.push({ path: "AGENTS.md", op: "create", sha256After: sha(text) });
        io.out(`wrote AGENTS.md (${tokens(text)} tokens)`);
      }
      const wired = wire(root, agents);
      entries.push(...wired.entries);
      for (const n of wired.notes) io.out(n);
      for (const e of wired.entries) io.out(`wired ${e.path}`);
      save(root, entries);
      return 0;
    }
    case "budget": {
      const found = detectAgents(home);
      const result: AgentBudget[] = budget(root, found.length ? found : [...AGENTS], home);
      const max = limit(values.max);
      if (values.json) io.out(JSON.stringify(result, null, 2));
      else {
        for (const b of result) io.out(line(b));
        const top = result
          .flatMap((b) => b.sections)
          .sort((a, b) => b.tokens - a.tokens)
          .slice(0, 5);
        if (top.length)
          io.out(
            `\nBiggest sections:\n${top.map((s) => `  ${s.tokens.toLocaleString("en-US")} tok  ${s.file} > ${s.heading}`).join("\n")}`,
          );
      }
      const over = max === undefined ? [] : result.filter((b) => b.total > max);
      for (const b of over) io.err(`${b.agent} is over the limit: ${b.total} > ${max} tokens`);
      return over.length ? 1 : 0;
    }
    case "doctor": {
      const found = detectAgents(home);
      const agents = found.length ? found : [...AGENTS];
      const problems = doctor(root, agents);
      const max = limit(values.max);
      if (max !== undefined)
        for (const b of budget(root, agents, home))
          if (b.total > max)
            problems.push({ message: `${b.agent} loads ${b.total} tokens, over the limit of ${max}` });
      for (const p of problems) io.out(`FAIL ${p.message}`);
      if (!problems.length) io.out("ok: AGENTS.md exists, agents are wired, documented commands exist");
      return problems.length ? 1 : 0;
    }
    case "uninstall": {
      const entries = load(root);
      if (entries.length === 0) {
        io.out("nothing to uninstall (no manifest)");
        return 0;
      }
      const results = revert(root, entries, values.force ?? false);
      for (const r of results) io.out(`${r.status.padEnd(8)} ${r.path}`);
      if (results.some((r) => r.status === "refused")) {
        io.err("refused: some files changed since init. Review them, or run again with --force.");
        save(
          root,
          entries.filter((e) => results.find((r) => r.path === e.path)?.status === "refused"),
        );
        return 3;
      }
      save(root, []);
      return 0;
    }
    case "skills-check": {
      if (rest.length === 0) throw new UsageError("usage: agent-setup-wizard skills-check <name...>");
      let code = 0;
      for (const name of rest) {
        const hits = collisions(root, name, home);
        io.out(hits.length ? `${name}: already exists in ${hits.join(", ")}` : `${name}: no collision`);
        if (hits.length) code = 1;
      }
      return code;
    }
    default:
      throw new UsageError(`unknown command "${command}". Run agent-setup-wizard --help`);
  }
}

export async function interactive(): Promise<(q: string) => Promise<string>> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return async (q) => {
    const a = await rl.question(q);
    rl.close();
    return a;
  };
}
