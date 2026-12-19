"""aun-verify: offline reference verifier for AUN-EP/0.1-provisional evidence packages.

No required dependencies (uses `cryptography` for Ed25519 when installed, otherwise a
pure-Python RFC 8032 implementation). MIT licence.
Specification: https://agents.datenschaz.de/spec/aun-ep-0.1.md

Every dimension is reported separately. There is no aggregate trust score.
A valid signature proves key possession and integrity, not factual correctness.
"""
import base64
import hashlib
import json
import re
import unicodedata
from datetime import datetime, timezone

from .provenance import check_provenance, normalize_input, NORMALIZATION_METHOD  # noqa: F401
from .schema_normalize import recompute_schema_normalization, jcs_text  # noqa: F401

__all__ = ["verify_package", "canonicalize", "anchors_from", "recompute", "normalize_input", "VERIFIER", "POLICY"]
__version__ = "0.3.0"

VERIFIER = {"id": "aun-verify-py", "version": __version__, "implementation": "independent open-source code path"}
POLICY = "accept-deterministic-v1"
_MAX_SAFE = 2**53 - 1


# ---------- canonical JSON (spec section 3) ----------
def _js_string(s):
    out = ['"']
    for ch in s:
        o = ord(ch)
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif ch == "\b":
            out.append("\\b")
        elif ch == "\f":
            out.append("\\f")
        elif ch == "\n":
            out.append("\\n")
        elif ch == "\r":
            out.append("\\r")
        elif ch == "\t":
            out.append("\\t")
        elif o < 0x20 or 0xD800 <= o <= 0xDFFF:
            out.append("\\u%04x" % o)
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def _utf16_key(k):
    return k.encode("utf-16-be", "surrogatepass")


def canonicalize(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, int):
        if abs(v) > _MAX_SAFE:
            raise ValueError("non-integer number")
        return str(v)
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")) or not v.is_integer() or abs(v) > _MAX_SAFE:
            raise ValueError("non-integer number")
        return str(int(v))
    if isinstance(v, str):
        return _js_string(v)
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(canonicalize(x) for x in v) + "]"
    if isinstance(v, dict):
        keys = sorted(v.keys(), key=_utf16_key)
        return "{" + ",".join(_js_string(k) + ":" + canonicalize(v[k]) for k in keys) + "}"
    raise ValueError("unsupported type")


def _utf8(s):
    # Like Node's Buffer.from(s, "utf8"): lone surrogates become U+FFFD.
    return s.encode("utf-16", "surrogatepass").decode("utf-16", "replace").encode("utf-8")


def _sha(b):
    return hashlib.sha256(b).hexdigest()


def _sha_text(s):
    return _sha(_utf8(s))


def _parse_time(s):
    if not isinstance(s, str):
        return None
    try:
        t = datetime.fromisoformat(s[:-1] + "+00:00" if s.endswith("Z") else s)
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return t


# ---------- Ed25519 ----------
_SPKI_PREFIX = bytes.fromhex("302a300506032b6570032100")


def _pem_to_raw(pem):
    body = "".join(line for line in pem.strip().splitlines() if not line.startswith("-----"))
    der = base64.b64decode(body)
    if len(der) != 44 or der[:12] != _SPKI_PREFIX:
        raise ValueError("not an Ed25519 SPKI public key")
    return der[12:]


def _ed_verify(raw_pub, msg, sig):
    try:
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
        from cryptography.exceptions import InvalidSignature
    except ImportError:
        from ._ed25519 import verify
        return verify(raw_pub, msg, sig)
    try:
        Ed25519PublicKey.from_public_bytes(raw_pub).verify(sig, msg)
        return True
    except InvalidSignature:
        return False


def _b64url(s):
    s = str(s)
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


# ---------- trust anchors and key status (spec section 6) ----------
def _anchor_problem(a, signed_at):
    status = a.get("status", "active")
    if status == "revoked":
        return "key %s is revoked%s" % (a["key_id"], " (%s)" % a["revoked_at"] if a.get("revoked_at") else "")
    if status not in ("active", "retired"):
        return "key %s has unknown status %s" % (a["key_id"], status)
    t = _parse_time(signed_at)
    if a.get("valid_from"):
        vf = _parse_time(a["valid_from"])
        if t is None or vf is None or t < vf:
            return "signature time %s is before key validity %s" % (signed_at, a["valid_from"])
    if a.get("valid_until"):
        vu = _parse_time(a["valid_until"])
        if t is None or vu is None or t > vu:
            return "signature time %s is after key validity %s" % (signed_at, a["valid_until"])
    return None


def _sig_ok(anchors, role, payload, sig, signed_at):
    if not isinstance(sig, dict) or sig.get("alg") != "Ed25519":
        return False, "missing or unsupported signature"
    a = next((x for x in anchors if x["key_id"] == sig.get("key_id")), None)
    if a is None:
        return False, "key %s is not a trust anchor" % sig.get("key_id")
    if a["role"] != role:
        return False, "key %s has role %s, expected %s" % (sig.get("key_id"), a["role"], role)
    problem = _anchor_problem(a, signed_at)
    if problem:
        return False, problem
    try:
        ok = _ed_verify(_pem_to_raw(a["public_key_pem"]), canonicalize(payload).encode("utf-8"), _b64url(sig.get("sig")))
    except Exception as e:  # noqa: BLE001
        return False, "verification error: %s" % e
    return ok, ("valid %s signature (%s)" % (role, a["key_id"]) if ok else "signature does not verify")


# ---------- exact decimal arithmetic ----------
_DEC = re.compile(r"^-?\d+(\.\d+)?$")


def _dec_parse(x):
    if not isinstance(x, str) or not _DEC.match(x):
        raise ValueError("bad decimal")
    neg = x[0] == "-"
    body = x[1:] if neg else x
    dot = body.find(".")
    scale = 0 if dot < 0 else len(body) - dot - 1
    m = int(body.replace(".", ""))
    return (-m if neg else m), scale


def _dec_round(m, s, target):
    if s <= target:
        q = m * 10 ** (target - s)
    else:
        d = 10 ** (s - target)
        sign = -1 if m < 0 else 1
        a = m * sign
        q, rem = divmod(a, d)
        if rem * 2 > d or (rem * 2 == d and q & 1):
            q += 1
        q *= sign
    neg = q < 0
    digits = str(-q if neg else q).rjust(target + 1, "0")
    out = digits[:-target] + "." + digits[-target:] if target else digits
    return ("-" if neg else "") + out


# ---------- claim.source.check ----------
_JS_WS = re.compile("[\\t\\n\\v\\f\\r    -     　﻿]+")


def _u16(s):
    return s.encode("utf-16-le", "surrogatepass")


def _recompute_claims(inp):
    exact = inp.get("match") == "exact"

    def norm(s):
        return s if exact else " ".join(p for p in _JS_WS.split(unicodedata.normalize("NFC", s)) if p)

    texts = {}
    for s in inp["sources"]:
        if s["id"] in texts:
            raise ValueError("duplicate source id")
        texts[s["id"]] = norm(s["text"])
    ids = set()
    results = []
    for c in inp["claims"]:
        if c["id"] in ids:
            raise ValueError("duplicate claim id")
        ids.add(c["id"])
        none = {"quote_sha256": None, "occurrences": 0, "first_offset": None}
        sid = c.get("source_id")
        if not sid:
            results.append({"id": c["id"], "source_id": None, "status": "NO_SOURCE", "evidence_status": "UNKNOWN", **none})
            continue
        if sid not in texts:
            results.append({"id": c["id"], "source_id": sid, "status": "UNKNOWN_SOURCE_ID", "evidence_status": "UNKNOWN", **none})
            continue
        quote = norm(c["quote"]) if isinstance(c.get("quote"), str) else ""
        if not quote:
            results.append({"id": c["id"], "source_id": sid, "status": "NO_QUOTE", "evidence_status": "UNKNOWN", **none})
            continue
        t16, q16 = _u16(texts[sid]), _u16(quote)
        n, first, pos = 0, None, 0
        while n < 1000:
            i = t16.find(q16, pos)
            if i < 0:
                break
            if i % 2:  # not aligned to a UTF-16 code unit
                pos = i + 1
                continue
            if first is None:
                first = i // 2
            n += 1
            pos = i + len(q16)
        results.append({
            "id": c["id"], "source_id": sid,
            "status": "QUOTE_FOUND" if n else "QUOTE_NOT_FOUND",
            "evidence_status": "REPORTED" if n else "UNKNOWN",
            "quote_sha256": _sha_text(quote), "occurrences": n, "first_offset": first,
        })
    sources = [{"id": s["id"], "sha256": _sha_text(s["text"]), "normalized_sha256": _sha_text(norm(s["text"])),
                "length": len(_u16(s["text"])) // 2} for s in inp["sources"]]
    return {"results": results, "sources": sources}


_B64 = re.compile(r"^[A-Za-z0-9+/]*={0,2}$")


def recompute(product_id, inp):
    """Independent recomputation for the deterministic products (spec section 7). None = not supported."""
    try:
        if product_id == "calc.decimal":
            ps = [_dec_parse(v) for v in inp["values"]]
            if inp["op"] == "sum":
                s = max([0] + [p[1] for p in ps])
                m = sum(pm * 10 ** (s - psc) for pm, psc in ps)
            else:
                m, s = 1, 0
                for pm, psc in ps:
                    m *= pm
                    s += psc
            return {"result": _dec_round(m, s, inp["scale"])}
        if product_id == "hash.sha256.verify":
            if inp["encoding"] == "utf8":
                b = _utf8(inp["content"])
            elif inp["encoding"] == "base64" and len(inp["content"]) % 4 == 0 and _B64.match(inp["content"]):
                b = base64.b64decode(inp["content"])
            else:
                return None  # only canonical base64 is recomputed here; anything else stays UNKNOWN
            d = _sha(b)
            return {"computed_sha256": d, "match": d == inp["expected_sha256"]}
        if product_id == "claim.source.check":
            return _recompute_claims(inp)
        if product_id == "input.normalize":
            return recompute_schema_normalization(inp)
    except Exception:  # noqa: BLE001
        return None
    return None


def _cmp(v):
    try:
        return canonicalize(v)
    except Exception:  # noqa: BLE001
        return json.dumps(v)


def _iso_now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def verify_package(pkg, anchors, now=None):
    """Verify an evidence package (parsed JSON) against a list of trust anchors."""
    dims, crit = {}, []
    is_obj = isinstance(pkg, dict)
    body = {k: v for k, v in pkg.items() if k != "executor_signature"} if is_obj else {}
    required = ["format", "task", "task_signature", "execution", "claims", "uncertainty"]
    missing = [k for k in required if k not in pkg] if is_obj else required
    dims["Completeness"] = {"result": "FAIL", "detail": "missing: " + ",".join(missing)} if missing else {"result": "PASS", "detail": "all structural sections present"}
    if not missing:
        task, ex = pkg["task"], pkg["execution"]
        ts_ok, ts_why = _sig_ok(anchors, "orchestrator", task, pkg["task_signature"], task.get("declared_at"))
        es_ok, es_why = _sig_ok(anchors, "executor", body, pkg.get("executor_signature"), ex.get("finished_at"))
        dims["Authenticity"] = {"result": "PASS", "detail": "%s; %s" % (ts_why, es_why)} if ts_ok and es_ok else {"result": "FAIL", "detail": "task: %s; execution: %s" % (ts_why, es_why)}
        problems = []
        try:
            if _sha_text(canonicalize(task.get("success_criteria"))) != task.get("criteria_sha256"):
                problems.append("criteria hash mismatch")
            if ex.get("output") is not None and _sha_text(canonicalize(ex["output"])) != ex.get("output_sha256"):
                problems.append("output hash mismatch")
            if pkg.get("disclosure") == "FULL_INPUT" and _sha_text(canonicalize(pkg.get("input"))) != task.get("input_sha256"):
                problems.append("input hash mismatch")
        except Exception as e:  # noqa: BLE001
            problems.append("not canonicalisable: %s" % e)
        dims["Integrity"] = {"result": "FAIL", "detail": "; ".join(problems)} if problems else {"result": "PASS", "detail": "criteria, output and input hashes consistent"}
        decl, start = _parse_time(task.get("declared_at")), _parse_time(ex.get("started_at"))
        if decl is None or start is None:
            dims["TemporalBinding"] = {"result": "FAIL", "detail": "unparseable timestamps"}
        elif decl <= start and ts_ok:
            dims["TemporalBinding"] = {"result": "PASS", "detail": "criteria signed at or before execution start (platform clock, not a trusted timestamp authority)"}
        else:
            dims["TemporalBinding"] = {"result": "FAIL", "detail": "criteria not demonstrably fixed before execution"}
        dims["Execution"] = {"result": "FAIL" if ex.get("error") else "PASS", "detail": "executor reports %s; this stays REPORTED, not proof of correctness" % ex.get("claimed_status")}
        rc = recompute(task.get("product_id"), pkg.get("input")) if pkg.get("disclosure") == "FULL_INPUT" else None
        criteria = task.get("success_criteria") if isinstance(task.get("success_criteria"), list) else []
        out = ex.get("output")
        for c in criteria:
            if c.get("type") == "required_fields":
                miss = [f for f in (c.get("fields") or []) if not isinstance(out, dict) or f not in out]
                crit.append({"id": c.get("id"), "result": "FAIL" if miss else "PASS", "detail": "missing " + ",".join(miss) if miss else "fields present"})
            elif c.get("type") == "recompute_equal":
                if rc is None or c.get("field") not in rc:
                    crit.append({"id": c.get("id"), "result": "UNKNOWN", "detail": "input not disclosed: cannot recompute" if pkg.get("disclosure") != "FULL_INPUT" else "no independent implementation for %s" % task.get("product_id")})
                else:
                    a = _cmp(rc[c["field"]])
                    b = _cmp(out.get(c["field"]) if isinstance(out, dict) else None)
                    crit.append({"id": c.get("id"), "result": "PASS" if a == b else "FAIL", "detail": "independent recomputation equals %s" % b if a == b else "independent recomputation %s != claimed %s" % (a, b)})
            else:
                crit.append({"id": str(c.get("id")), "result": "UNKNOWN", "detail": "criterion type not supported"})
        any_fail = any(c["result"] == "FAIL" for c in crit)
        any_unknown = any(c["result"] == "UNKNOWN" for c in crit) or not crit
        dims["Correctness"] = {"result": "FAIL" if any_fail else "UNKNOWN" if any_unknown else "PASS", "detail": "%d/%d criteria PASS" % (sum(c["result"] == "PASS" for c in crit), len(crit))}
        dims["Independence"] = {"result": "UNKNOWN", "detail": "verifier code is independent of the producer; whether the party running it is independent is not something software can establish"}
        # Optional (aun-input-normalization/1): present only when the producer normalized the input.
        if isinstance(task, dict) and task.get("input_provenance") is not None:
            dims["InputProvenance"] = check_provenance(pkg, canonicalize)
    reasons, decision = [], "ACCEPTED"
    for d in ["Completeness", "Authenticity", "Integrity", "TemporalBinding", "Correctness"]:
        r = dims.get(d, {}).get("result", "UNKNOWN")
        if r == "FAIL":
            decision = "REJECTED"
            reasons.append("%s=FAIL: %s" % (d, dims.get(d, {}).get("detail", "missing")))
        elif r != "PASS" and decision != "REJECTED":
            decision = "ESCALATED"
            reasons.append("%s=%s" % (d, r))
    # A provably false transformation claim rejects; a withheld raw input (UNKNOWN) does not block.
    if dims.get("InputProvenance", {}).get("result") == "FAIL":
        decision = "REJECTED"
        reasons.append("InputProvenance=FAIL: %s" % dims["InputProvenance"]["detail"])
    if is_obj and isinstance(pkg.get("execution"), dict) and pkg["execution"].get("claimed_status") == "SUCCESS" and dims.get("Correctness", {}).get("result") == "FAIL":
        reasons.insert(0, "FALSE_SUCCESS_CLAIM_DETECTED: executor claimed SUCCESS but declared criteria failed independent verification")
    if decision == "ACCEPTED":
        reasons.append("all required dimensions PASS under %s" % POLICY)
    try:
        package_sha = _sha_text(canonicalize(pkg))
    except Exception:  # noqa: BLE001
        package_sha = None
    return {
        "verifier": VERIFIER,
        "verified_at": now or _iso_now(),
        "package_sha256": package_sha,
        "product": (pkg.get("task") or {}).get("product_id") if is_obj and isinstance(pkg.get("task"), dict) else None,
        "claimed_status": (pkg.get("execution") or {}).get("claimed_status") if is_obj and isinstance(pkg.get("execution"), dict) else None,
        "dimensions": dims,
        "criteria": crit,
        "governance": {"policy": POLICY, "decision": decision, "reasons": reasons},
        "note": "No aggregate trust score. Verification is not governance acceptance and not proof of a business outcome.",
    }


def anchors_from(doc):
    """Accepts a trust-anchor document ({"anchors": [...]}) or a bare list."""
    lst = doc if isinstance(doc, list) else doc.get("anchors", []) if isinstance(doc, dict) else []
    return [a for a in lst if isinstance(a, dict) and all(isinstance(a.get(k), str) for k in ("key_id", "role", "public_key_pem"))]
