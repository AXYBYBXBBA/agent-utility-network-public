"""Input provenance (aun-input-normalization/1), independently re-implemented from the published rules:
https://agents.datenschaz.de/spec/input-normalization-1.md

Checks that the executed input is the deterministic result of the published rules applied to the raw
input bound in the orchestrator-signed task. JSON numbers follow ECMAScript Number-to-String semantics,
as the rules require. MIT licence.
"""
import hashlib
import json
import re
from decimal import Decimal

NORMALIZATION_METHOD = "aun-input-normalization/1"
_DECIMAL = re.compile(r"-?[0-9]{1,60}(\.[0-9]{1,60})?")
_OP = {
    "sum": "sum", "add": "sum", "addition": "sum", "plus": "sum", "total": "sum", "+": "sum",
    "product": "product", "multiply": "product", "mul": "product", "times": "product", "multiplication": "product", "*": "product", "×": "product",
}
# ECMAScript String.prototype.trim / \s whitespace set
_JS_WS = "\t\n\v\f\r                  　﻿"


def _sha(s):
    return hashlib.sha256(s.encode("utf-8", "surrogatepass")).hexdigest()


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _js_parse(text):
    def bad(_):
        raise ValueError("non-standard JSON constant")
    return json.loads(text, parse_constant=bad)


def _parse_object(s):
    t = s.strip(_JS_WS)
    if not t.startswith("{"):
        return None
    try:
        v = _js_parse(t)
    except ValueError:
        return None
    return v if isinstance(v, dict) else None


def _js_number_string(n):
    """ECMAScript Number::toString for the plain-decimal range; None where JS would use an exponent."""
    if isinstance(n, int):
        f = float(n)
        if f != n:  # beyond double precision: JS would have rounded the value
            return None
        n = f
    if n != n or n in (float("inf"), float("-inf")):
        return None
    if n == 0:
        return "0"
    if abs(n) < 1e-6 or abs(n) >= 1e21:
        return None
    s = format(Decimal(repr(n)).normalize(), "f")
    return s


def _number_to_decimal(n):
    s = _js_number_string(n)
    if s is None or not _DECIMAL.fullmatch(s):
        return None
    return s if len(s.replace("-", "").replace(".", "").lstrip("0")) <= 15 else None


def _fraction(s):
    return len(s.split(".")[1]) if "." in s else 0


def normalize_input(product_id, raw):
    """Applies the published rules once. Returns (input, changes) or None when no rule applies."""
    changes = []
    inp = raw
    if isinstance(inp, str):
        parsed = _parse_object(inp)
        if parsed is None:
            return None
        inp = parsed
        changes.append("input_json_string")
    if not isinstance(inp, dict):
        return None
    o = dict(inp)
    if product_id == "calc.decimal":
        if isinstance(o.get("op"), str):
            m = _OP.get(o["op"].strip(_JS_WS).lower())
            if m and m != o["op"]:
                o["op"] = m
                changes.append("op_synonym")
        if isinstance(o.get("values"), list):
            num = trim = False
            ok = True
            vals = []
            for v in o["values"]:
                if _is_num(v):
                    s = _number_to_decimal(v)
                    if s is None:
                        ok = False
                        vals.append(v)
                    else:
                        num = True
                        vals.append(s)
                elif isinstance(v, str):
                    t = v.strip(_JS_WS)
                    if t.startswith("+"):
                        t = t[1:]
                    if t != v and _DECIMAL.fullmatch(t):
                        trim = True
                        vals.append(t)
                    else:
                        vals.append(v)
                else:
                    vals.append(v)
            if ok and (num or trim):
                o["values"] = vals
                if num:
                    changes.append("values_number_to_string")
                if trim:
                    changes.append("values_trimmed")
        if isinstance(o.get("scale"), str) and re.fullmatch("[" + _JS_WS + "]*[0-9]{1,2}[" + _JS_WS + "]*", o["scale"]):
            o["scale"] = int(o["scale"].strip(_JS_WS))
            changes.append("scale_string")
        vals = o.get("values")
        if "scale" not in o and o.get("op") in ("sum", "product") and isinstance(vals, list) and vals \
                and all(isinstance(v, str) and _DECIMAL.fullmatch(v) for v in vals):
            f = [_fraction(v) for v in vals]
            exact = max(f) if o["op"] == "sum" else sum(f)
            if exact <= 30:
                o["scale"] = exact
                changes.append("scale_default_exact")
    if product_id == "hash.sha256.verify":
        if isinstance(o.get("expected_sha256"), str):
            s = o["expected_sha256"].strip(_JS_WS)
            if re.match(r"(?i)sha-?256:", s):
                s = re.sub(r"(?i)^sha-?256:", "", s)
                changes.append("sha_prefix_removed")
            if re.fullmatch(r"[0-9a-fA-F]{64}", s) and s != s.lower():
                s = s.lower()
                changes.append("sha_lowercase")
            if s != o["expected_sha256"]:
                o["expected_sha256"] = s
        if "encoding" not in o and isinstance(o.get("content"), str):
            o["encoding"] = "utf8"
            changes.append("encoding_default_utf8")
        elif isinstance(o.get("encoding"), str):
            e = o["encoding"].strip(_JS_WS).lower()
            m = "utf8" if e in ("utf-8", "utf8", "text") else "base64" if e in ("base64", "b64") else None
            if m and m != o["encoding"]:
                o["encoding"] = m
                changes.append("encoding_synonym")
    if product_id == "json.schema.validate":
        if isinstance(o.get("schema"), str):
            p = _parse_object(o["schema"])
            if p is not None:
                o["schema"] = p
                changes.append("schema_json_string")
        if "instance" not in o:
            aliases = [k for k in ("data", "json", "value", "document") if k in o]
            if len(aliases) == 1:
                o["instance"] = o.pop(aliases[0])
                changes.append("instance_alias")
    if product_id == "claim.source.check":
        if isinstance(o.get("match"), str):
            m = o["match"].strip(_JS_WS).lower()
            if m != o["match"] and m in ("whitespace", "exact"):
                o["match"] = m
                changes.append("match_case")
        src = o.get("sources")
        if isinstance(src, dict) and src and all(isinstance(v, str) for v in src.values()) \
                and not any(re.fullmatch(r"0|[1-9][0-9]*", k) for k in src):
            o["sources"] = [{"id": k, "text": src[k]} for k in sorted(src, key=lambda x: x.encode("utf-16-be", "surrogatepass"))]
            changes.append("sources_map")
    return (o, changes) if changes else None


def check_provenance(pkg, canonicalize):
    """InputProvenance dimension. canonicalize: the AUN-EP canonical JSON function."""
    prov = pkg["task"]["input_provenance"]
    if not isinstance(prov, dict) or prov.get("method") != NORMALIZATION_METHOD:
        return {"result": "UNKNOWN", "detail": "unsupported normalization method %s" % (prov.get("method") if isinstance(prov, dict) else None)}
    raw_text = pkg.get("raw_input_jcs")
    if not isinstance(raw_text, str):
        return {"result": "UNKNOWN", "detail": "raw input not disclosed: transformation claim stays REPORTED (raw_input_sha256 bound in the signed task)"}
    if _sha(raw_text) != prov.get("raw_input_sha256"):
        return {"result": "FAIL", "detail": "raw_input_jcs does not hash to task.input_provenance.raw_input_sha256"}
    try:
        raw = _js_parse(raw_text)
    except ValueError:
        return {"result": "FAIL", "detail": "raw_input_jcs is not valid JSON"}
    n = normalize_input(pkg["task"].get("product_id"), raw)
    if n is None:
        return {"result": "FAIL", "detail": "published rules change nothing for this raw input"}
    try:
        d = _sha(canonicalize(n[0]))
    except Exception:  # noqa: BLE001
        d = None
    if d != pkg["task"].get("input_sha256"):
        return {"result": "FAIL", "detail": "re-applied rules do not yield the executed input (task.input_sha256)"}
    if prov.get("changes") != n[1]:
        return {"result": "FAIL", "detail": "declared changes %s differ from recomputed %s" % (json.dumps(prov.get("changes")), json.dumps(n[1]))}
    return {"result": "PASS", "detail": "raw input -> %s -> executed input recomputed (%s)" % (", ".join(n[1]), NORMALIZATION_METHOD)}
