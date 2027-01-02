"""Check the Node demo report with the Python verifier using public test data only."""
import copy
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1] / "offline-verifier" / "0.3.0"
sys.path.insert(0, str(root / "verifier" / "python"))
from aun_verify import anchors_from, verify_package

def check(report):
    data = json.loads((root / "test-vectors" / "vectors.json").read_text(encoding="utf-8"))
    item = next(t for t in data["packages"] if t["id"] == "valid-calc-sum")
    keys = anchors_from(item["anchors"])
    swapped = copy.deepcopy(keys)
    for i, key in enumerate(swapped):
        key["public_key_pem"] = keys[1-i]["public_key_pem"]
    original = item["package"]
    changed = copy.deepcopy(original)
    changed["execution"]["output"]["result"] = "1.31"
    rows = []
    for name, package, anchors in [
        ("original", original, keys), ("changed-digit", changed, keys),
        ("wrong-keys", original, swapped)
    ]:
        result = verify_package(package, anchors)
        dims = result["dimensions"]
        rows.append(dict(name=name, authenticity=dims["Authenticity"]["result"],
                         integrity=dims["Integrity"]["result"], arithmetic=dims["Correctness"]["result"],
                         decision=result["governance"]["decision"], package_sha256=result["package_sha256"],
                         policy=result["governance"]["policy"]))
    expected = dict(synthetic=True, fixture=item["id"], authorizes_payment=False, cases=rows)
    if json.dumps(report, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise SystemExit("Mismatch. Review the report and both verifier versions.")
    print("MATCH | 3 synthetic cases | JavaScript and Python | no payment authorization")

if __name__ == "__main__":
    check(json.load(sys.stdin))
