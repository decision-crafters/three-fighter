import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { command } from "../scripts/benchmark.mjs";

test("resolve caller paths and pass exactly one profile to the shared runner", (t) => {
  const engine = mkdtempSync(join(tmpdir(), "engine test "));
  t.after(() => rmSync(engine, { recursive: true, force: true }));
  mkdirSync(join(engine, "benchmark"));
  writeFileSync(join(engine, "benchmark/__main__.py"), "");
  const base = [
    "--engine",
    engine,
    "--game",
    "local kit",
    "--profile",
    "examples/bennu/benchmark.json",
    "--fighter",
    "out/chars/bennu",
  ];
  const check = command(["check", ...base]);
  assert.equal(check.cwd, engine);
  assert.deepEqual(check.args, [
    "-m",
    "benchmark",
    "check",
    "--game",
    resolve("local kit"),
    "--profile",
    resolve("examples/bennu/benchmark.json"),
    "--fighter",
    resolve("out/chars/bennu"),
  ]);
  assert.throws(() => command(["run", ...base]), /--out/);
  assert.throws(() => command(["check", ...base, "--record"]), /run only/);
  assert.throws(() => command(["run", ...base, "--ai", "1"]), /Unknown option/);
  const smoke = command(["smoke", ...base, "--out", "runs/first", "--record"]);
  assert.deepEqual(smoke.args, [
    "-m",
    "benchmark",
    "smoke",
    ...check.args.slice(3),
    "--out",
    resolve("runs/first"),
    "--record",
  ]);
  assert.throws(() => command(["smoke", ...base]), /--out/);
  for (const flag of ["--opponent", "--p2", "--ai", "--jobs"]) {
    assert.throws(() =>
      command(["smoke", ...base, "--out", "runs/first", flag, "2"]),
    );
  }
  const run = command(["run", ...base, "--out", "runs/test", "--record"]);
  assert.deepEqual(run.args.slice(-5), [
    "--out",
    resolve("runs/test"),
    "--jobs",
    "1",
    "--record",
  ]);
});
