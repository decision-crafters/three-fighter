// Keep all combat rules and match execution in a trusted Character Engine checkout.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

export function command(argv) {
  const string = { type: "string" };
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      engine: string,
      profile: string,
      game: string,
      fighter: string,
      out: string,
      jobs: string,
      record: { type: "boolean" },
    },
  });
  const mode = positionals[0];
  if (
    !["check", "smoke", "run"].includes(mode) ||
    positionals.length !== 1 ||
    !v.engine ||
    !v.game ||
    !v.fighter ||
    !v.profile ||
    (mode !== "check" && !v.out)
  ) {
    throw Error(
      "Use check|smoke|run --engine DIR --game DIR --fighter DIR --profile FILE [--out DIR --record --jobs N]",
    );
  }
  const cwd = resolve(v.engine);
  if (!existsSync(resolve(cwd, "benchmark/__main__.py")))
    throw Error("Character Engine benchmark missing");
  const profile = JSON.parse(readFileSync(v.profile, "utf8"));
  if (profile.format !== "fighter-profile/1")
    throw Error("Expected fighter-profile/1");
  const args = [
    "-m",
    "benchmark",
    mode,
    "--game",
    resolve(v.game),
    "--profile",
    resolve(v.profile),
    "--fighter",
    resolve(v.fighter),
  ];
  if (mode !== "check") {
    args.push("--out", resolve(v.out));
    if (mode === "run") args.push("--jobs", v.jobs ?? "1");
    else if (v.jobs) throw Error("--jobs applies to run only");
    if (v.record) args.push("--record");
  } else if (v.jobs || v.out || v.record)
    throw Error("Capture settings apply to smoke or run only");
  return { cwd, args };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const { cwd, args } = command(process.argv.slice(2));
    const result = spawnSync("python3", args, { cwd, stdio: "inherit" });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
