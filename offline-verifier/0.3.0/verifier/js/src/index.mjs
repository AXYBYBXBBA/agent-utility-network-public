// aun-verify: offline reference verifier for AUN-EP/0.1-provisional evidence packages.
// Zero dependencies (Node.js >= 18, node:crypto only). MIT licence.
// Specification: https://agents.datenschaz.de/spec/aun-ep-0.1.md
//
// Every dimension is reported separately. There is no aggregate trust score.
// A valid signature proves key possession and integrity, not factual correctness.
import { createHash, createPublicKey, verify as edVerify } from "node:crypto";
import { checkProvenance } from "./provenance.mjs";
import { recomputeSchemaNormalization } from "./schemaNormalize.mjs";
export { normalizeInput, checkProvenance, NORMALIZATION_METHOD } from "./provenance.mjs";
export { recomputeSchemaNormalization, jcsText } from "./schemaNormalize.mjs";

export const VERIFIER = { id: "aun-verify-js", version: "0.3.0", implementation: "independent open-source code path" };
export const POLICY = "accept-deterministic-v1";

/** Canonical JSON (spec section 3): sorted keys, no whitespace, safe integers only. */
export function canonicalize(v) {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error("non-integer number");
    return String(v);
  }
  if (typeof v === "string") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonicalize).join(",") + "]";
  if (typeof v === "object") {
    return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort()
      .map((k) => JSON.stringify(k) + ":" + canonicalize(v[k])).join(",") + "}";
  }
  throw new Error("unsupported type");
}

export const sha256Hex = (s) => createHash("sha256").update(s).digest("hex");

// ---------- trust anchors and key status (spec section 6) ----------
function anchorProblem(a, signedAt) {
  const status = a.status ?? "active";
  if (status === "revoked") return `key ${a.key_id} is revoked${a.revoked_at ? " (" + a.revoked_at + ")" : ""}`;
  if (status !== "active" && status !== "retired") return `key ${a.key_id} has unknown status ${status}`;
  const t = Date.parse(signedAt);
  if (a.valid_from && !(isFinite(t) && t >= Date.parse(a.valid_from))) return `signature time ${signedAt} is before key validity ${a.valid_from}`;
  if (a.valid_until && !(isFinite(t) && t <= Date.parse(a.valid_until))) return `signature time ${signedAt} is after key validity ${a.valid_until}`;
  return null;
}

function sigOk(anchors, role, payload, sig, signedAt) {
  if (!sig || sig.alg !== "Ed25519") return { ok: false, why: "missing or unsupported signature" };
  const a = anchors.find((x) => x.key_id === sig.key_id);
  if (!a) return { ok: false, why: `key ${sig.key_id} is not a trust anchor` };
  if (a.role !== role) return { ok: false, why: `key ${sig.key_id} has role ${a.role}, expected ${role}` };
  const problem = anchorProblem(a, signedAt);
  if (problem) return { ok: false, why: problem };
  try {
    const ok = edVerify(null, Buffer.from(canonicalize(payload)), createPublicKey(a.public_key_pem), Buffer.from(String(sig.sig), "base64url"));
    return { ok, why: ok ? `valid ${role} signature (${a.key_id})` : "signature does not verify" };
  } catch (e) {
    return { ok: false, why: "verification error: " + (e instanceof Error ? e.message : String(e)) };
  }
}

// ---------- exact decimal arithmetic ----------
function decParse(x) {
  if (typeof x !== "string" || !/^-?\d+(\.\d+)?$/.test(x)) throw new Error("bad decimal");
  const neg = x[0] === "-";
  const body = neg ? x.slice(1) : x;
  const dot = body.indexOf(".");
  const scale = dot < 0 ? 0 : body.length - dot - 1;
  const m = BigInt(body.replace(".", ""));
  return [neg ? -m : m, scale];
}
function decRound(m, s, target) {
  let q;
  if (s <= target) q = m * 10n ** BigInt(target - s);
  else {
    const d = 10n ** BigInt(s - target);
    const sign = m < 0n ? -1n : 1n;
    const a = m * sign;
    q = a / d;
    const rem = a - q * d;
    if (rem * 2n > d || (rem * 2n === d && (q & 1n) === 1n)) q++;
    q *= sign;
  }
  const neg = q < 0n;
  let digits = (neg ? -q : q).toString();
  while (digits.length <= target) digits = "0" + digits;
  const out = target ? digits.slice(0, -target) + "." + digits.slice(-target) : digits;
  return (neg ? "-" : "") + out;
}

// ---------- claim.source.check ----------
function recomputeClaims(input) {
  const exact = input.match === "exact";
  const norm = (s) => (exact ? s : s.normalize("NFC").split(/\s+/u).filter((p) => p.length > 0).join(" "));
  const texts = Object.create(null);
  for (const s of input.sources) {
    if (s.id in texts) throw new Error("duplicate source id");
    texts[s.id] = norm(s.text);
  }
  const ids = new Set();
  const results = input.claims.map((c) => {
    if (ids.has(c.id)) throw new Error("duplicate claim id");
    ids.add(c.id);
    const none = { quote_sha256: null, occurrences: 0, first_offset: null };
    if (!c.source_id) return { id: c.id, source_id: null, status: "NO_SOURCE", evidence_status: "UNKNOWN", ...none };
    if (!(c.source_id in texts)) return { id: c.id, source_id: c.source_id, status: "UNKNOWN_SOURCE_ID", evidence_status: "UNKNOWN", ...none };
    const quote = typeof c.quote === "string" ? norm(c.quote) : "";
    if (quote.length === 0) return { id: c.id, source_id: c.source_id, status: "NO_QUOTE", evidence_status: "UNKNOWN", ...none };
    const text = texts[c.source_id];
    let n = 0;
    let firstAt = null;
    for (let pos = 0; pos + quote.length <= text.length && n < 1000;) {
      if (text.startsWith(quote, pos)) {
        if (firstAt === null) firstAt = pos;
        n += 1;
        pos += quote.length;
      } else pos += 1;
    }
    return {
      id: c.id, source_id: c.source_id,
      status: n ? "QUOTE_FOUND" : "QUOTE_NOT_FOUND",
      evidence_status: n ? "REPORTED" : "UNKNOWN",
      quote_sha256: sha256Hex(Buffer.from(quote, "utf8")),
      occurrences: n, first_offset: firstAt,
    };
  });
  const sources = input.sources.map((s) => ({ id: s.id, sha256: sha256Hex(Buffer.from(s.text, "utf8")), normalized_sha256: sha256Hex(Buffer.from(norm(s.text), "utf8")), length: s.text.length }));
  return { results, sources };
}

/** Independent recomputation for the deterministic products (spec section 7). null = not supported. */
export function recompute(productId, input) {
  try {
    if (productId === "calc.decimal") {
      const ps = input.values.map(decParse);
      let m, s;
      if (input.op === "sum") {
        s = Math.max(0, ...ps.map((p) => p[1]));
        m = ps.reduce((acc, [pm, psc]) => acc + pm * 10n ** BigInt(s - psc), 0n);
      } else {
        m = 1n; s = 0;
        for (const [pm, psc] of ps) { m *= pm; s += psc; }
      }
      return { result: decRound(m, s, input.scale) };
    }
    if (productId === "hash.sha256.verify") {
      if (input.encoding !== "utf8" && input.encoding !== "base64") return null;
      const d = sha256Hex(Buffer.from(input.content, input.encoding));
      return { computed_sha256: d, match: d === input.expected_sha256 };
    }
    if (productId === "claim.source.check") return recomputeClaims(input);
    if (productId === "input.normalize") return recomputeSchemaNormalization(input);
  } catch {
    return null;
  }
  return null;
}

/**
 * Verify an evidence package against trust anchors.
 * @param {object} pkg  the evidence package (parsed JSON)
 * @param {Array<{key_id:string, role:string, public_key_pem:string, status?:string, valid_from?:string, valid_until?:string}>} anchors
 * @param {{now?: Date}} [opts]
 */
export function verifyPackage(pkg, anchors, opts = {}) {
  const dims = {};
  const crit = [];
  const isObj = pkg && typeof pkg === "object" && !Array.isArray(pkg);
  const { executor_signature, ...body } = isObj ? pkg : {};
  const required = ["format", "task", "task_signature", "execution", "claims", "uncertainty"];
  const missing = isObj ? required.filter((k) => !(k in pkg)) : required;
  dims.Completeness = missing.length ? { result: "FAIL", detail: "missing: " + missing.join(",") } : { result: "PASS", detail: "all structural sections present" };
  if (!missing.length) {
    const ts = sigOk(anchors, "orchestrator", pkg.task, pkg.task_signature, pkg.task?.declared_at);
    const es = sigOk(anchors, "executor", body, executor_signature, pkg.execution?.finished_at);
    dims.Authenticity = ts.ok && es.ok ? { result: "PASS", detail: `${ts.why}; ${es.why}` } : { result: "FAIL", detail: `task: ${ts.why}; execution: ${es.why}` };
    const problems = [];
    try {
      if (sha256Hex(canonicalize(pkg.task.success_criteria)) !== pkg.task.criteria_sha256) problems.push("criteria hash mismatch");
      if (pkg.execution.output !== null && sha256Hex(canonicalize(pkg.execution.output)) !== pkg.execution.output_sha256) problems.push("output hash mismatch");
      if (pkg.disclosure === "FULL_INPUT" && sha256Hex(canonicalize(pkg.input)) !== pkg.task.input_sha256) problems.push("input hash mismatch");
    } catch (e) {
      problems.push("not canonicalisable: " + (e instanceof Error ? e.message : String(e)));
    }
    dims.Integrity = problems.length ? { result: "FAIL", detail: problems.join("; ") } : { result: "PASS", detail: "criteria, output and input hashes consistent" };
    const decl = Date.parse(pkg.task.declared_at), start = Date.parse(pkg.execution.started_at);
    dims.TemporalBinding = !isFinite(decl) || !isFinite(start)
      ? { result: "FAIL", detail: "unparseable timestamps" }
      : decl <= start && ts.ok
        ? { result: "PASS", detail: "criteria signed at or before execution start (platform clock, not a trusted timestamp authority)" }
        : { result: "FAIL", detail: "criteria not demonstrably fixed before execution" };
    dims.Execution = { result: pkg.execution.error ? "FAIL" : "PASS", detail: `executor reports ${pkg.execution.claimed_status}; this stays REPORTED, not proof of correctness` };
    const rc = pkg.disclosure === "FULL_INPUT" ? recompute(pkg.task.product_id, pkg.input) : null;
    for (const c of Array.isArray(pkg.task.success_criteria) ? pkg.task.success_criteria : []) {
      if (c.type === "required_fields") {
        const miss = (c.fields ?? []).filter((f) => !pkg.execution.output || !(f in pkg.execution.output));
        crit.push({ id: c.id, result: miss.length ? "FAIL" : "PASS", detail: miss.length ? "missing " + miss.join(",") : "fields present" });
      } else if (c.type === "recompute_equal") {
        if (!rc || !(c.field in rc)) {
          crit.push({ id: c.id, result: "UNKNOWN", detail: pkg.disclosure !== "FULL_INPUT" ? "input not disclosed: cannot recompute" : `no independent implementation for ${pkg.task.product_id}` });
        } else {
          const cmp = (v) => { try { return canonicalize(v); } catch { return JSON.stringify(v); } };
          const a = cmp(rc[c.field]), b = cmp(pkg.execution.output?.[c.field]);
          crit.push({ id: c.id, result: a === b ? "PASS" : "FAIL", detail: a === b ? `independent recomputation equals ${b}` : `independent recomputation ${a} != claimed ${b}` });
        }
      } else crit.push({ id: String(c.id), result: "UNKNOWN", detail: "criterion type not supported" });
    }
    const anyFail = crit.some((c) => c.result === "FAIL"), anyUnknown = crit.some((c) => c.result === "UNKNOWN") || crit.length === 0;
    dims.Correctness = { result: anyFail ? "FAIL" : anyUnknown ? "UNKNOWN" : "PASS", detail: `${crit.filter((c) => c.result === "PASS").length}/${crit.length} criteria PASS` };
    dims.Independence = { result: "UNKNOWN", detail: "verifier code is independent of the producer; whether the party running it is independent is not something software can establish" };
    // Optional (aun-input-normalization/1): present only when the producer normalized the input.
    if (pkg.task?.input_provenance) dims.InputProvenance = checkProvenance(pkg, canonicalize);
  }
  const requiredDims = ["Completeness", "Authenticity", "Integrity", "TemporalBinding", "Correctness"];
  const reasons = [];
  let decision = "ACCEPTED";
  for (const d of requiredDims) {
    const r = dims[d]?.result ?? "UNKNOWN";
    if (r === "FAIL") { decision = "REJECTED"; reasons.push(`${d}=FAIL: ${dims[d]?.detail ?? "missing"}`); }
    else if (r !== "PASS" && decision !== "REJECTED") { decision = "ESCALATED"; reasons.push(`${d}=${r}`); }
  }
  // A provably false transformation claim rejects; a withheld raw input (UNKNOWN) does not block.
  if (dims.InputProvenance?.result === "FAIL") { decision = "REJECTED"; reasons.push(`InputProvenance=FAIL: ${dims.InputProvenance.detail}`); }
  if (isObj && pkg.execution?.claimed_status === "SUCCESS" && dims.Correctness?.result === "FAIL") reasons.unshift("FALSE_SUCCESS_CLAIM_DETECTED: executor claimed SUCCESS but declared criteria failed independent verification");
  if (decision === "ACCEPTED") reasons.push(`all required dimensions PASS under ${POLICY}`);
  let packageSha = null;
  try { packageSha = sha256Hex(canonicalize(pkg)); } catch { /* not canonical */ }
  return {
    verifier: VERIFIER,
    verified_at: (opts.now ?? new Date()).toISOString(),
    package_sha256: packageSha,
    product: isObj ? pkg.task?.product_id ?? null : null,
    claimed_status: isObj ? pkg.execution?.claimed_status ?? null : null,
    dimensions: dims,
    criteria: crit,
    governance: { policy: POLICY, decision, reasons },
    note: "No aggregate trust score. Verification is not governance acceptance and not proof of a business outcome.",
  };
}

/** Accepts either a trust-anchor document ({anchors:[...]}) or a bare array. */
export function anchorsFrom(doc) {
  const list = Array.isArray(doc) ? doc : Array.isArray(doc?.anchors) ? doc.anchors : [];
  return list.filter((a) => a && typeof a.key_id === "string" && typeof a.role === "string" && typeof a.public_key_pem === "string");
}
