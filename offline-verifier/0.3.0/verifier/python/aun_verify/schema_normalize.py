"""aun-schema-normalization/1, independently re-implemented from the published rules:
https://agents.datenschaz.de/spec/schema-normalization-1.md

Recomputes the product input.normalize. Numbers follow ECMAScript Number-to-String semantics (RFC 8785).
Schema patterns are ECMAScript regular expressions; they are evaluated with Python `re` (ASCII mode).
A pattern Python cannot compile makes the recomputation unsupported (UNKNOWN), never a silent mismatch.
MIT licence.
"""
import json
import re
from decimal import Decimal

_DECIMAL = re.compile(r"-?[0-9]{1,60}(\.[0-9]{1,60})?")
_JS_WS = "\t\n\v\f\r                  　﻿"
_IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_INT = re.compile("[" + _JS_WS + r"]*-?(0|[1-9][0-9]{0,14})[" + _JS_WS + "]*")
_BOOL = re.compile("[" + _JS_WS + r"]*(true|false)[" + _JS_WS + "]*", re.IGNORECASE)


class PatternUnsupported(Exception):
    pass


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def es_number(n):
    """ECMAScript Number::toString (as used by JSON.stringify / RFC 8785)."""
    if isinstance(n, int):
        f = float(n)
        n = f
    if n != n or n in (float("inf"), float("-inf")):
        raise ValueError("non-finite number")
    if n == 0:
        return "0"
    sign = "-" if n < 0 else ""
    t = Decimal(repr(abs(n))).normalize().as_tuple()
    digits = "".join(str(d) for d in t.digits)
    k = len(digits)
    e = t.exponent + k  # value = 0.d1..dk * 10^e
    if k <= e <= 21:
        return sign + digits + "0" * (e - k)
    if 0 < e <= 21:
        return sign + digits[:e] + "." + digits[e:]
    if -6 < e <= 0:
        return sign + "0." + "0" * (-e) + digits
    exp = e - 1
    mant = digits[0] + ("." + digits[1:] if k > 1 else "")
    return sign + mant + "e" + ("+" if exp > 0 else "-") + str(abs(exp))


def _utf16(k):
    return k.encode("utf-16-be", "surrogatepass")


def jcs_text(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if _is_num(v):
        return es_number(v)
    if isinstance(v, str):
        return _js_json_string(v)
    if isinstance(v, list):
        return "[" + ",".join(jcs_text(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(_js_json_string(k) + ":" + jcs_text(v[k]) for k in sorted(v, key=_utf16)) + "}"
    raise ValueError("unsupported type")


def _js_json_string(s):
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


def _number_to_decimal(n):
    try:
        s = es_number(n)
    except ValueError:
        return None
    if not _DECIMAL.fullmatch(s):
        return None
    return s if len(s.replace("-", "").replace(".", "").lstrip("0")) <= 15 else None


def _js_parse(text):
    def bad(_):
        raise ValueError("non-standard JSON constant")
    return json.loads(text, parse_constant=bad)


def _parse_json(s, open_ch):
    t = s.strip(_JS_WS)
    if not t.startswith(open_ch):
        return None, False
    try:
        return _js_parse(t), True
    except ValueError:
        return None, False


def _key_path(path, k):
    return "%s.%s" % (path, k) if _IDENT.fullmatch(k) else "%s[%s]" % (path, _js_json_string(k))


_cache = {}


def default_pattern_test(pattern, value):
    rx = _cache.get(pattern)
    if rx is None:
        try:
            rx = re.compile(pattern, re.ASCII)
        except re.error:
            raise PatternUnsupported(pattern)
        _cache[pattern] = rx
    return rx.search(value) is not None


def _node(v, s, path, o, out, depth):
    if not isinstance(s, dict) or depth > 32:
        return v
    typ = s.get("type") if isinstance(s.get("type"), str) else None
    pattern = s.get("pattern") if isinstance(s.get("pattern"), str) and len(s.get("pattern")) <= 200 else None

    def test(x):
        try:
            return o["pattern_test"](pattern, x)
        except PatternUnsupported:
            raise
        except Exception:  # noqa: BLE001
            return False

    if typ == "object" and isinstance(v, str):
        p, ok = _parse_json(v, "{")
        if ok and isinstance(p, dict):
            v = p
            out.append({"path": path, "rule": "json_string_parsed"})
    elif typ == "array" and isinstance(v, str):
        p, ok = _parse_json(v, "[")
        if ok and isinstance(p, list):
            v = p
            out.append({"path": path, "rule": "json_string_parsed"})
    elif typ == "integer" and isinstance(v, str) and _INT.fullmatch(v):
        v = int(v.strip(_JS_WS))
        out.append({"path": path, "rule": "string_to_integer"})
    elif typ == "number" and isinstance(v, str) and _DECIMAL.fullmatch(v.strip(_JS_WS)) and _number_to_decimal(float(v.strip(_JS_WS))) is not None:
        v = float(v.strip(_JS_WS))
        out.append({"path": path, "rule": "string_to_number"})
    elif typ == "boolean" and isinstance(v, str) and _BOOL.fullmatch(v):
        v = v.strip(_JS_WS).lower() == "true"
        out.append({"path": path, "rule": "string_to_boolean"})
    elif typ == "string" and _is_num(v):
        d = _number_to_decimal(v)
        if d is not None and (not pattern or test(d)):
            v = d
            out.append({"path": path, "rule": "number_to_string"})

    enum = s.get("enum")
    if isinstance(enum, list) and isinstance(v, str) and not any(isinstance(e, str) and e == v for e in enum):
        syn = (o.get("enum_synonyms") or {}).get(path)
        if isinstance(syn, dict) and v in syn and any(isinstance(e, str) and e == syn[v] for e in enum):
            v = syn[v]
            out.append({"path": path, "rule": "enum_synonym"})
        else:
            key = v.strip(_JS_WS).lower()
            hits = [e for e in enum if isinstance(e, str) and e.lower() == key]
            if len(hits) == 1:
                v = hits[0]
                out.append({"path": path, "rule": "enum_case"})
    elif pattern and isinstance(v, str) and typ in ("string", None) and not test(v):
        if v.lower() != v and test(v.lower()):
            v = v.lower()
            out.append({"path": path, "rule": "lowercase"})
        elif v.strip(_JS_WS) != v and test(v.strip(_JS_WS)):
            v = v.strip(_JS_WS)
            out.append({"path": path, "rule": "trimmed"})

    props = s.get("properties")
    if isinstance(v, dict) and isinstance(props, dict):
        obj = dict(v)
        aliases = o.get("aliases")
        if depth == 0 and isinstance(aliases, dict):
            for alias in sorted(aliases, key=_utf16):
                canonical = aliases[alias]
                if alias in obj and alias not in props and canonical in props and canonical not in obj:
                    obj[canonical] = obj.pop(alias)
                    out.append({"path": _key_path(path, alias), "rule": "alias:" + canonical})
        for k in sorted(props, key=_utf16):
            if k in obj:
                obj[k] = _node(obj[k], props[k], _key_path(path, k), o, out, depth + 1)
        v = obj
    elif isinstance(v, list) and isinstance(s.get("items"), dict):
        v = [_node(x, s["items"], "%s[%d]" % (path, i), o, out, depth + 1) for i, x in enumerate(v)]
    return v


def recompute_schema_normalization(inp, pattern_test=default_pattern_test):
    """Returns {canonical_input_json, changes}. Raises PatternUnsupported for patterns Python cannot evaluate."""
    schema = _js_parse(inp["schema_json"])
    raw = _js_parse(inp["input_json"])
    if not isinstance(schema, dict):
        raise ValueError("schema_json must be a JSON Schema object")
    changes = []
    out = _node(raw, schema, "$", {"aliases": inp.get("aliases"), "enum_synonyms": inp.get("enum_synonyms"), "pattern_test": pattern_test}, changes, 0)
    return {"canonical_input_json": jcs_text(out), "changes": changes}
