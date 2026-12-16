import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set([
  "node_modules",
  "dist",
  "build",
  "target",
  "vendor",
  "venv",
  ".venv",
  "__pycache__",
  "coverage",
  "out",
  "tmp",
]);
const GENERATED = [
  "node_modules",
  "dist",
  "build",
  "target",
  "vendor",
  ".venv",
  "venv",
  "coverage",
  "__pycache__",
  ".next",
  ".nuxt",
];
const HINTS: Record<string, string> = {
  src: "source code",
  lib: "library code",
  app: "application code",
  tests: "tests",
  test: "tests",
  spec: "tests",
  docs: "documentation",
  scripts: "helper scripts",
  packages: "workspace packages",
  apps: "workspace apps",
  cmd: "entry points",
  internal: "private packages",
  public: "static files",
  migrations: "database migrations",
  examples: "examples",
  infra: "infrastructure",
  deploy: "deployment files",
  config: "configuration",
};

export interface Layout {
  dirs: { name: string; hint: string }[];
  generated: string[];
  lockfiles: string[];
  secrets: string[];
  workspaces: string[];
}

export function detectLayout(root: string): Layout {
  const names = readdirSync(root).sort();
  const dirs = names
    .filter((n) => !n.startsWith(".") && !SKIP.has(n) && statSync(join(root, n)).isDirectory())
    .slice(0, 12)
    .map((name) => ({ name, hint: HINTS[name] ?? "" }));
  const lockfiles = [
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "uv.lock",
    "poetry.lock",
    "Cargo.lock",
    "go.sum",
    "Gemfile.lock",
  ].filter((f) => existsSync(join(root, f)));
  const secrets = names.filter((n) => /^\.env(\..*)?$/.test(n) && n !== ".env.example");
  const workspaces: string[] = [];
  try {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      workspaces?: string[] | { packages?: string[] };
    };
    const w = Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces?.packages ?? []);
    workspaces.push(...w);
  } catch {
    // no package.json
  }
  if (existsSync(join(root, "pnpm-workspace.yaml")))
    workspaces.push(
      ...[
        ...readFileSync(join(root, "pnpm-workspace.yaml"), "utf8").matchAll(
          /^\s*-\s*['"]?([^'"\n]+)['"]?\s*$/gm,
        ),
      ].map((m) => m[1] as string),
    );
  if (
    /\[workspace\]/.test(
      existsSync(join(root, "Cargo.toml")) ? readFileSync(join(root, "Cargo.toml"), "utf8") : "",
    )
  )
    workspaces.push("(Cargo workspace)");
  return { dirs, generated: GENERATED.filter((g) => names.includes(g)), lockfiles, secrets, workspaces };
}
