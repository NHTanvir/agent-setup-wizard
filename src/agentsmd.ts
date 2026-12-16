import type { Layout } from "./detect/layout.ts";
import type { Stack } from "./detect/stack.ts";

export const TARGET_TOKENS = 2000;
export const tokens = (s: string): number => Math.ceil(s.length / 4);

export function render(name: string, stack: Stack, layout: Layout): string {
  const out = [`# ${name}`, ""];
  out.push("## Commands", "");
  if (stack.commands.length) for (const c of stack.commands) out.push(`- ${c.label}: \`${c.command}\``);
  else out.push("- (none detected: add the exact test, lint and build commands here)");
  out.push("", "## Layout", "");
  for (const d of layout.dirs) out.push(`- \`${d.name}/\`${d.hint ? `: ${d.hint}` : ""}`);
  if (layout.workspaces.length)
    out.push(`- Workspaces: ${layout.workspaces.map((w) => `\`${w}\``).join(", ")}`);
  if (layout.dirs.length === 0 && layout.workspaces.length === 0) out.push("- (flat repository)");
  out.push("", "## Conventions", "");
  if (stack.conventions.length) for (const c of stack.conventions) out.push(`- ${c}`);
  else out.push("- Follow the existing code style; run the lint and test commands above before finishing.");
  out.push("", "## Don't", "");
  if (layout.generated.length)
    out.push(
      `- Do not edit generated or vendored folders: ${layout.generated.map((g) => `\`${g}/\``).join(", ")}.`,
    );
  if (layout.lockfiles.length)
    out.push(
      `- Change lockfiles (${layout.lockfiles.map((l) => `\`${l}\``).join(", ")}) only through the package manager.`,
    );
  out.push(
    layout.secrets.length
      ? `- Never read or print secrets files (${layout.secrets.map((s) => `\`${s}\``).join(", ")}).`
      : "- Never commit secrets or `.env` files.",
  );
  const text = `${out.join("\n")}\n`;
  while (tokens(text) > TARGET_TOKENS && layout.dirs.length > 0) {
    layout = { ...layout, dirs: layout.dirs.slice(0, -1) };
    return render(name, stack, layout);
  }
  return text;
}
