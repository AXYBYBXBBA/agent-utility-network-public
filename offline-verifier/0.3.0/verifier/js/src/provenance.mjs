// Input provenance (aun-input-normalization/1), independently re-implemented from the published rules:
// https://agents.datenschaz.de/spec/input-normalization-1.md
// Checks that the executed input is the deterministic result of the published rules applied to the
// raw input bound in the orchestrator-signed task. MIT licence.
import { createHash } from "node:crypto";

export const NORMALIZATION_METHOD = "aun-input-normalization/1";
const sha = (s) => createHash("sha256").update(s).digest("hex");
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const DECIMAL = /^-?[0-9]{1,60}(\.[0-9]{1,60})?$/;
const OP = {
  sum: "sum", add: "sum", addition: "sum", plus: "sum", total: "sum", "+": "sum",
  product: "product", multiply: "product", mul: "product", times: "product", multiplication: "product", "*": "product", "×": "product",
};

function parseObject(s) {
  const t = s.trim();
  if (!t.startsWith("{")) return null;
  try { const v = JSON.parse(t); return isObj(v) ? v : null; } catch { return null; }
}
function numberToDecimal(n) {
  if (!Number.isFinite(n)) return null;
  const s = String(n);
  if (!DECIMAL.test(s)) return null;
  return s.replace("-", "").replace(".", "").replace(/^0+/, "").length <= 15 ? s : null;
}
const fraction = (s) => (s.split(".")[1] ?? "").length;

/** Applies the published rules once. Returns { input, changes } or null when no rule applies. */
export function normalizeInput(productId, raw) {
  const changes = [];
  let input = raw;
  if (typeof input === "string") {
    const parsed = parseObject(input);
    if (!parsed) return null;
    input = parsed; changes.push("input_json_string");
  }
  if (!isObj(input)) return null;
  const o = { ...input };
  if (productId === "calc.decimal") {
    if (typeof o.op === "string") { const m = OP[o.op.trim().toLowerCase()]; if (m && m !== o.op) { o.op = m; changes.push("op_synonym"); } }
    if (Array.isArray(o.values)) {
      let num = false, trim = false, ok = true;
      const vals = o.values.map((v) => {
        if (typeof v === "number") { const s = numberToDecimal(v); if (s === null) { ok = false; return v; } num = true; return s; }
        if (typeof v === "string") { const t = v.trim().replace(/^\+/, ""); if (t !== v && DECIMAL.test(t)) { trim = true; return t; } }
        return v;
      });
      if (ok && (num || trim)) { o.values = vals; if (num) changes.push("values_number_to_string"); if (trim) changes.push("values_trimmed"); }
    }
    if (typeof o.scale === "string" && /^\s*[0-9]{1,2}\s*$/.test(o.scale)) { o.scale = Number(o.scale.trim()); changes.push("scale_string"); }
    if (!has(o, "scale") && (o.op === "sum" || o.op === "product") && Array.isArray(o.values) && o.values.length
      && o.values.every((v) => typeof v === "string" && DECIMAL.test(v))) {
      const f = o.values.map(fraction);
      const exact = o.op === "sum" ? Math.max(...f) : f.reduce((a, b) => a + b, 0);
      if (exact <= 30) { o.scale = exact; changes.push("scale_default_exact"); }
    }
  }
  if (productId === "hash.sha256.verify") {
    if (typeof o.expected_sha256 === "string") {
      let s = o.expected_sha256.trim();
      if (/^sha-?256:/i.test(s)) { s = s.replace(/^sha-?256:/i, ""); changes.push("sha_prefix_removed"); }
      if (/^[0-9a-fA-F]{64}$/.test(s) && s !== s.toLowerCase()) { s = s.toLowerCase(); changes.push("sha_lowercase"); }
      if (s !== o.expected_sha256) o.expected_sha256 = s;
    }
    if (!has(o, "encoding") && typeof o.content === "string") { o.encoding = "utf8"; changes.push("encoding_default_utf8"); }
    else if (typeof o.encoding === "string") {
      const e = o.encoding.trim().toLowerCase();
      const m = e === "utf-8" || e === "utf8" || e === "text" ? "utf8" : e === "base64" || e === "b64" ? "base64" : null;
      if (m && m !== o.encoding) { o.encoding = m; changes.push("encoding_synonym"); }
    }
  }
  if (productId === "json.schema.validate") {
    if (typeof o.schema === "string") { const p = parseObject(o.schema); if (p) { o.schema = p; changes.push("schema_json_string"); } }
    if (!has(o, "instance")) {
      const aliases = ["data", "json", "value", "document"].filter((k) => has(o, k));
      if (aliases.length === 1) { o.instance = o[aliases[0]]; delete o[aliases[0]]; changes.push("instance_alias"); }
    }
  }
  if (productId === "claim.source.check") {
    if (typeof o.match === "string") { const m = o.match.trim().toLowerCase(); if (m !== o.match && (m === "whitespace" || m === "exact")) { o.match = m; changes.push("match_case"); } }
    if (isObj(o.sources) && Object.keys(o.sources).length && Object.values(o.sources).every((v) => typeof v === "string")
      && !Object.keys(o.sources).some((k) => /^(0|[1-9][0-9]*)$/.test(k))) {
      const src = o.sources;
      o.sources = Object.keys(src).sort().map((id) => ({ id, text: src[id] })); changes.push("sources_map");
    }
  }
  return changes.length ? { input: o, changes } : null;
}

/** InputProvenance dimension. canonicalize: the AUN-EP canonical JSON function. */
export function checkProvenance(pkg, canonicalize) {
  const prov = pkg.task.input_provenance;
  if (prov.method !== NORMALIZATION_METHOD) return { result: "UNKNOWN", detail: `unsupported normalization method ${String(prov.method)}` };
  if (typeof pkg.raw_input_jcs !== "string") return { result: "UNKNOWN", detail: "raw input not disclosed: transformation claim stays REPORTED (raw_input_sha256 bound in the signed task)" };
  if (sha(pkg.raw_input_jcs) !== prov.raw_input_sha256) return { result: "FAIL", detail: "raw_input_jcs does not hash to task.input_provenance.raw_input_sha256" };
  let raw;
  try { raw = JSON.parse(pkg.raw_input_jcs); } catch { return { result: "FAIL", detail: "raw_input_jcs is not valid JSON" }; }
  const n = normalizeInput(pkg.task.product_id, raw);
  if (!n) return { result: "FAIL", detail: "published rules change nothing for this raw input" };
  let d = null;
  try { d = sha(canonicalize(n.input)); } catch { /* not canonical */ }
  if (d !== pkg.task.input_sha256) return { result: "FAIL", detail: "re-applied rules do not yield the executed input (task.input_sha256)" };
  const same = Array.isArray(prov.changes) && prov.changes.length === n.changes.length && n.changes.every((c, i) => prov.changes[i] === c);
  if (!same) return { result: "FAIL", detail: `declared changes ${JSON.stringify(prov.changes)} differ from recomputed ${JSON.stringify(n.changes)}` };
  return { result: "PASS", detail: `raw input -> ${n.changes.join(", ")} -> executed input recomputed (${NORMALIZATION_METHOD})` };
}
