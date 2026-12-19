// aun-schema-normalization/1, independently re-implemented from the published rules:
// https://agents.datenschaz.de/spec/schema-normalization-1.md
// Used to recompute the product input.normalize. Patterns are ECMAScript regular expressions (flag u). MIT licence.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const DECIMAL = /^-?[0-9]{1,60}(\.[0-9]{1,60})?$/;
function numberToDecimal(n) {
  if (!Number.isFinite(n)) return null;
  const s = String(n);
  if (!DECIMAL.test(s)) return null;
  return s.replace("-", "").replace(".", "").replace(/^0+/, "").length <= 15 ? s : null;
}
function parseJson(s, open) {
  const t = s.trim();
  if (!t.startsWith(open)) return undefined;
  try { return JSON.parse(t); } catch { return undefined; }
}
const keyPath = (path, k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`;
const defaultTest = (p, v) => new RegExp(p, "u").test(v);

function node(v, s, path, o, out, depth) {
  if (!isObj(s) || depth > 32) return v;
  const type = typeof s.type === "string" ? s.type : null;
  const pattern = typeof s.pattern === "string" && s.pattern.length <= 200 ? s.pattern : null;
  const test = (x) => { try { return o.patternTest(pattern, x); } catch { return false; } };

  if (type === "object" && typeof v === "string") { const p = parseJson(v, "{"); if (isObj(p)) { v = p; out.push({ path, rule: "json_string_parsed" }); } }
  else if (type === "array" && typeof v === "string") { const p = parseJson(v, "["); if (Array.isArray(p)) { v = p; out.push({ path, rule: "json_string_parsed" }); } }
  else if (type === "integer" && typeof v === "string" && /^\s*-?(0|[1-9][0-9]{0,14})\s*$/.test(v)) { v = Number(v.trim()); out.push({ path, rule: "string_to_integer" }); }
  else if (type === "number" && typeof v === "string" && DECIMAL.test(v.trim()) && numberToDecimal(Number(v.trim())) !== null) { v = Number(v.trim()); out.push({ path, rule: "string_to_number" }); }
  else if (type === "boolean" && typeof v === "string" && /^\s*(true|false)\s*$/i.test(v)) { v = v.trim().toLowerCase() === "true"; out.push({ path, rule: "string_to_boolean" }); }
  else if (type === "string" && typeof v === "number") { const d = numberToDecimal(v); if (d !== null && (!pattern || test(d))) { v = d; out.push({ path, rule: "number_to_string" }); } }

  if (Array.isArray(s.enum) && typeof v === "string" && !s.enum.includes(v)) {
    const syn = o.enumSynonyms?.[path];
    if (syn && has(syn, v) && s.enum.includes(syn[v])) { v = syn[v]; out.push({ path, rule: "enum_synonym" }); }
    else {
      const key = v.trim().toLowerCase();
      const hits = s.enum.filter((e) => typeof e === "string" && e.toLowerCase() === key);
      if (hits.length === 1) { v = hits[0]; out.push({ path, rule: "enum_case" }); }
    }
  } else if (pattern && typeof v === "string" && (type === "string" || type === null) && !test(v)) {
    if (v.toLowerCase() !== v && test(v.toLowerCase())) { v = v.toLowerCase(); out.push({ path, rule: "lowercase" }); }
    else if (v.trim() !== v && test(v.trim())) { v = v.trim(); out.push({ path, rule: "trimmed" }); }
  }

  if (isObj(v) && isObj(s.properties)) {
    const props = s.properties;
    const obj = { ...v };
    if (depth === 0 && o.aliases) {
      for (const alias of Object.keys(o.aliases).sort()) {
        const canonical = o.aliases[alias];
        if (has(obj, alias) && !has(props, alias) && has(props, canonical) && !has(obj, canonical)) {
          obj[canonical] = obj[alias]; delete obj[alias]; out.push({ path: keyPath(path, alias), rule: "alias:" + canonical });
        }
      }
    }
    for (const k of Object.keys(props).sort()) if (has(obj, k)) obj[k] = node(obj[k], props[k], keyPath(path, k), o, out, depth + 1);
    v = obj;
  } else if (Array.isArray(v) && isObj(s.items)) {
    v = v.map((x, i) => node(x, s.items, `${path}[${i}]`, o, out, depth + 1));
  }
  return v;
}

/** RFC 8785 JCS text (numbers allowed). */
export function jcsText(v) {
  if (v === null) return "null";
  if (typeof v === "number") { if (!Number.isFinite(v)) throw new Error("non-finite number"); return JSON.stringify(v); }
  if (typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(jcsText).join(",") + "]";
  if (isObj(v)) return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + jcsText(v[k])).join(",") + "}";
  throw new Error("unsupported type");
}

/** Recomputes canonical_input_json and changes for an input.normalize package input. */
export function recomputeSchemaNormalization(i, patternTest = defaultTest) {
  const schema = JSON.parse(i.schema_json);
  const raw = JSON.parse(i.input_json);
  if (!isObj(schema)) throw new Error("schema_json must be a JSON Schema object");
  const changes = [];
  const out = node(raw, schema, "$", { aliases: i.aliases, enumSynonyms: i.enum_synonyms, patternTest }, changes, 0);
  return { canonical_input_json: jcsText(out), changes };
}
