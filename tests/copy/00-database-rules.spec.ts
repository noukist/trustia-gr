// =============================================================
// tests/copy/00-database-rules.spec.ts: the rules inside the database
// =============================================================
// Every file of tests/db runs here, so that none of them grows old unseen.
// Each one works inside a transaction and takes everything back at the end.
// First of all the stories: some of these files count what the others leave.
// =============================================================

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test, expect, root, must } from "./lib";

const people = async () => (await must(root.from("professionals").select("id"))).length;

for (const file of readdirSync("tests/db").filter((f) => f.endsWith(".sql")).sort()) {
  test(`Β1 ${file}`, async () => {
    const before = await people();
    const said = execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-At"],
      { input: readFileSync(`tests/db/${file}`), encoding: "utf8" });
    expect(said.split("\n").filter((line) => /^(FAIL|✗)/.test(line))).toEqual([]);
    const [, passed, all] = said.match(/(\d+) of (\d+)( passed)?$/m) ?? [];
    expect(Number(all), "the file says how many it checked").toBeGreaterThan(0);
    expect(passed).toBe(all);
    expect(await people(), "nothing is left behind").toBe(before);
  });
}
