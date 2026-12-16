import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Stack {
  commands: { label: string; command: string }[];
  conventions: string[];
  ecosystems: string[];
}

const read = (f: string): string | null => (existsSync(f) ? readFileSync(f, "utf8") : null);

/** Commands and conventions from the project's own manifests. Nothing is guessed that the repo does not show. */
export function detectStack(root: string): Stack {
  const commands: Stack["commands"] = [];
  const conventions: string[] = [];
  const ecosystems: string[] = [];
  const pkgText = read(join(root, "package.json"));
  if (pkgText) {
    ecosystems.push("node");
    try {
      const pkg = JSON.parse(pkgText) as { scripts?: Record<string, string> };
      const runner = existsSync(join(root, "pnpm-lock.yaml"))
        ? "pnpm"
        : existsSync(join(root, "yarn.lock"))
          ? "yarn"
          : "npm";
      const run = (s: string): string =>
        s === "test" ? `${runner} test` : runner === "yarn" ? `yarn ${s}` : `${runner} run ${s}`;
      const names = Object.keys(pkg.scripts ?? {});
      const pick = (label: string, ...options: string[]): void => {
        const hit = options.find((o) => names.includes(o));
        if (hit) commands.push({ label, command: run(hit) });
      };
      pick("Test", "test");
      pick("Lint", "lint", "check");
      pick("Typecheck", "typecheck", "tsc");
      pick("Build", "build");
      pick("Format", "format", "fmt");
      pick("Dev", "dev", "start");
    } catch {
      // unreadable package.json: no commands from it
    }
    if (existsSync(join(root, "biome.json"))) conventions.push("Formatter and linter: Biome (`biome.json`).");
    else if (existsSync(join(root, ".prettierrc")) || existsSync(join(root, "prettier.config.js")))
      conventions.push("Formatter: Prettier.");
    if (
      existsSync(join(root, ".eslintrc.json")) ||
      existsSync(join(root, "eslint.config.js")) ||
      existsSync(join(root, "eslint.config.mjs"))
    )
      conventions.push("Linter: ESLint.");
    const ts = read(join(root, "tsconfig.json"));
    if (ts)
      conventions.push(
        /"strict"\s*:\s*true/.test(ts) ? "TypeScript with `strict` on." : "TypeScript (`tsconfig.json`).",
      );
  }
  const py = read(join(root, "pyproject.toml"));
  if (py) {
    ecosystems.push("python");
    const uv = existsSync(join(root, "uv.lock"));
    commands.push({ label: "Test", command: uv ? "uv run pytest" : "python -m pytest" });
    if (/\[tool\.ruff/.test(py)) {
      commands.push({ label: "Lint", command: uv ? "uv run ruff check ." : "ruff check ." });
      conventions.push("Linter and formatter: Ruff (`[tool.ruff]`).");
    }
    if (/\[tool\.mypy/.test(py)) {
      commands.push({ label: "Typecheck", command: uv ? "uv run mypy" : "mypy" });
      conventions.push(/strict\s*=\s*true/.test(py) ? "mypy strict." : "mypy is configured.");
    }
  }
  if (existsSync(join(root, "Cargo.toml"))) {
    ecosystems.push("rust");
    commands.push(
      { label: "Test", command: "cargo test" },
      { label: "Lint", command: "cargo clippy" },
      { label: "Format", command: "cargo fmt" },
      { label: "Build", command: "cargo build" },
    );
  }
  if (existsSync(join(root, "go.mod"))) {
    ecosystems.push("go");
    commands.push(
      { label: "Test", command: "go test ./..." },
      { label: "Lint", command: "go vet ./..." },
      { label: "Build", command: "go build ./..." },
    );
  }
  const mk = read(join(root, "Makefile"));
  if (mk) {
    ecosystems.push("make");
    for (const [t, label] of [
      ["test", "Test"],
      ["lint", "Lint"],
      ["build", "Build"],
      ["check", "Check"],
    ] as const) {
      if (new RegExp(`^${t}\\s*:`, "m").test(mk) && !commands.some((c) => c.command === `make ${t}`))
        commands.push({ label: `${label} (make)`, command: `make ${t}` });
    }
  }
  return { commands, conventions, ecosystems };
}
