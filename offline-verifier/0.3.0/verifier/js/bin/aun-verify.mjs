#!/usr/bin/env node
// Usage: aun-verify <package.json> --anchors <trust-anchors.json> [--json]
// Offline by default. Exit code 0 = ACCEPTED, 1 = REJECTED, 2 = ESCALATED, 3 = usage or input error.
import { readFileSync } from "node:fs";
import { verifyPackage, anchorsFrom } from "../src/index.mjs";

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const asJson = args.includes("--json"); if (asJson) args.splice(args.indexOf("--json"), 1);
const anchorsPath = flag("--anchors");
const pkgPath = args[0];

if (!pkgPath || !anchorsPath) {
  console.error("usage: aun-verify <package.json> --anchors <trust-anchors.json> [--json]\n\n" +
    "Trust anchors are the public keys you decide to trust. Datenschaz publishes its own at\n" +
    "https://agents.datenschaz.de/_api/v1/trust-anchors - download once, check, keep a copy.");
  process.exit(3);
}

let pkg, anchors;
try {
  pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  anchors = anchorsFrom(JSON.parse(readFileSync(anchorsPath, "utf8")));
} catch (e) {
  console.error("cannot read input: " + (e instanceof Error ? e.message : String(e)));
  process.exit(3);
}

const report = verifyPackage(pkg, anchors);
if (asJson) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`decision: ${report.governance.decision} (${report.governance.policy})`);
  console.log(`product:  ${report.product}   package sha256: ${report.package_sha256}`);
  for (const [k, v] of Object.entries(report.dimensions)) console.log(`  ${v.result.padEnd(7)} ${k}: ${v.detail}`);
  for (const c of report.criteria) console.log(`  ${c.result.padEnd(7)} criterion ${c.id}: ${c.detail}`);
  for (const r of report.governance.reasons) console.log(`  - ${r}`);
}
process.exit({ ACCEPTED: 0, REJECTED: 1, ESCALATED: 2 }[report.governance.decision] ?? 3);
