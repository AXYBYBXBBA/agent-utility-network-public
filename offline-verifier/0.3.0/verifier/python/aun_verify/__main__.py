"""Usage: python -m aun_verify <package.json> --anchors <trust-anchors.json> [--json]

Offline. Exit code 0 = ACCEPTED, 1 = REJECTED, 2 = ESCALATED, 3 = usage or input error.
"""
import argparse
import json
import sys

from . import anchors_from, verify_package


def main(argv=None):
    ap = argparse.ArgumentParser(prog="aun-verify", description="Offline verifier for AUN-EP evidence packages.")
    ap.add_argument("package")
    ap.add_argument("--anchors", required=True, help="trust-anchor JSON you decided to trust (e.g. a saved copy of "
                    "https://agents.datenschaz.de/_api/v1/trust-anchors)")
    ap.add_argument("--json", action="store_true", help="print the full report as JSON")
    a = ap.parse_args(argv)
    try:
        with open(a.package, encoding="utf-8") as f:
            pkg = json.load(f)
        with open(a.anchors, encoding="utf-8") as f:
            anchors = anchors_from(json.load(f))
    except (OSError, ValueError) as e:
        print("cannot read input: %s" % e, file=sys.stderr)
        return 3
    r = verify_package(pkg, anchors)
    if a.json:
        print(json.dumps(r, indent=2, ensure_ascii=False))
    else:
        g = r["governance"]
        print("decision: %s (%s)" % (g["decision"], g["policy"]))
        print("product:  %s   package sha256: %s" % (r["product"], r["package_sha256"]))
        for k, v in r["dimensions"].items():
            print("  %-7s %s: %s" % (v["result"], k, v["detail"]))
        for c in r["criteria"]:
            print("  %-7s criterion %s: %s" % (c["result"], c["id"], c["detail"]))
        for x in g["reasons"]:
            print("  - %s" % x)
    return {"ACCEPTED": 0, "REJECTED": 1, "ESCALATED": 2}.get(r["governance"]["decision"], 3)


if __name__ == "__main__":
    sys.exit(main())
