import { interactive, main } from "./cli.ts";

const args = process.argv.slice(2);
const wantsPrompt =
  args[0] === "init" && !args.includes("--yes") && !args.includes("--agents") && process.stdin.isTTY;
process.exitCode = await main(args, {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
  cwd: process.cwd(),
  ask: wantsPrompt ? await interactive() : undefined,
});
