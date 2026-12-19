"""Runs the public test vectors. Usage: python tests/test_vectors.py [path/to/vectors.json]"""
import hashlib
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from aun_verify import anchors_from, canonicalize, verify_package  # noqa: E402
from aun_verify import _ed25519  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "test-vectors", "vectors.json")

# RFC 8032 section 7.1, tests 1-3 (pure-Python fallback)
RFC = [
    ("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "",
     "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"),
    ("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "72",
     "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"),
    ("fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025", "af82",
     "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a"),
]


def main():
    fails = 0

    def check(ok, msg):
        nonlocal fails
        if not ok:
            fails += 1
            print("FAIL " + msg)

    for pub, msg, sig in RFC:
        check(_ed25519.verify(bytes.fromhex(pub), bytes.fromhex(msg), bytes.fromhex(sig)), "RFC 8032 vector " + msg)
        bad = bytearray(bytes.fromhex(sig))
        bad[0] ^= 1
        check(not _ed25519.verify(bytes.fromhex(pub), bytes.fromhex(msg), bytes(bad)), "RFC 8032 tampered " + msg)

    with open(PATH, encoding="utf-8") as f:
        v = json.load(f)
    for name in ("provenance-vectors.json", "schema-normalization-vectors.json"):
        extra = os.path.join(os.path.dirname(PATH), name)
        if os.path.exists(extra):
            with open(extra, encoding="utf-8") as f:
                v["packages"] += json.load(f)["packages"]
    for c in v["canonicalization"]["valid"]:
        s = canonicalize(json.loads(c["json"]))
        check(s == c["canonical"] and hashlib.sha256(s.encode("utf-8")).hexdigest() == c["sha256"], "canonical: " + c["name"])
    for c in v["canonicalization"]["invalid"]:
        try:
            canonicalize(json.loads(c["json"]))
            check(False, "canonical must reject: " + c["name"])
        except ValueError:
            pass
    for t in v["packages"]:
        r = verify_package(t["package"], anchors_from(t["anchors"]))
        d = r["governance"]["decision"]
        check(d == t["expected"]["decision"], "%s: expected %s, got %s (%s)" % (t["id"], t["expected"]["decision"], d, " | ".join(r["governance"]["reasons"])))
        rc = t["expected"].get("reasons_contain")
        if rc:
            check(any(rc in x for x in r["governance"]["reasons"]), "%s: reasons lack %s" % (t["id"], rc))
        print("%-9s %s" % (d, t["id"]))
    n = len(v["packages"])
    print("\n%d check(s) failed" % fails if fails else "\nall %d package vectors, canonicalisation and RFC 8032 vectors pass" % n)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
