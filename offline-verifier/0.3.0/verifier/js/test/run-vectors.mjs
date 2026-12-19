// Runs the public test vectors. Usage: node test/run-vectors.mjs [path/to/vectors.json]
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { canonicalize, sha256Hex, verifyPackage, anchorsFrom } from "../src/index.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const path = process.argv[2] ?? join(here, "../../../test-vectors/vectors.json");
const v = JSON.parse(readFileSync(path, "utf8"));
for (const f of ["provenance-vectors.json", "schema-normalization-vectors.json"]) {
  const extra = join(dirname(path), f);
  if (existsSync(extra)) v.packages.push(...JSON.parse(readFileSync(extra, "utf8")).packages);
}
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log("FAIL " + msg); } };

for (const c of v.canonicalization.valid) {
  const s = canonicalize(JSON.parse(c.json));
  check(s === c.canonical && sha256Hex(s) === c.sha256, `canonical: ${c.name}`);
}
for (const c of v.canonicalization.invalid) {
  let threw = false;
  try { canonicalize(JSON.parse(c.json)); } catch { threw = true; }
  check(threw, `canonical must reject: ${c.name}`);
}
for (const t of v.packages) {
  const r = verifyPackage(t.package, anchorsFrom(t.anchors));
  check(r.governance.decision === t.expected.decision, `${t.id}: expected ${t.expected.decision}, got ${r.governance.decision} (${r.governance.reasons.join(" | ")})`);
  if (t.expected.reasons_contain) check(r.governance.reasons.some((x) => x.includes(t.expected.reasons_contain)), `${t.id}: reasons lack ${t.expected.reasons_contain}`);
  console.log(`${r.governance.decision.padEnd(9)} ${t.id}`);
}
console.log(fail ? `\n${fail} check(s) failed` : `\nall ${v.packages.length} package vectors and ${v.canonicalization.valid.length + v.canonicalization.invalid.length} canonicalisation vectors pass`);
process.exit(fail ? 1 : 0);
