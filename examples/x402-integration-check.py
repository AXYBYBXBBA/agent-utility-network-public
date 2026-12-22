#!/usr/bin/env python3
"""Public, synthetic smoke test. GET discovery and POST free preflight only.
No wallet, API key, charge, product execution or automatic retries."""
import json
import urllib.request
import sys

BASE = "https://agents.datenschaz.de"
HEADERS = {"Accept":"application/json","Content-Type":"application/json","X-AUN-Test":"1","User-Agent":"AUN-integration-QA/1.0"}

def get_json(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode("utf-8"), headers=HEADERS, method="GET" if body is None else "POST")
    with urllib.request.urlopen(req, timeout=15) as response:
        return json.load(response)

def main():
    contracts = get_json("/_api/v1/x402-input-contracts")["services"]
    api = get_json("/openapi.json")
    assert len(contracts) == 9, "Unexpected service inventory; review current version."
    for service in contracts:
        tool = service["tool"]
        advertised = api["paths"][service["path"]]["post"]["requestBody"]["content"]["application/json"]["schema"]["properties"]["input"]
        assert advertised == service["input_schema"], f"{tool}: schema divergence"
        def preflight(value):
            return get_json("/_api/v1/check-input", {"tool":"pay_per_call_x402","input":{"tool":tool,"input":value,"buyer":{"company":"Synthetic QA Example","country":"US"}}})
        good = preflight(service["example_input"])
        assert good["executable"] is True and good["executed"] is False and good["credits_charged"] == 0, f"{tool}: example preflight not accepted"
        bad = preflight({})
        assert bad["executable"] is False and bad["executed"] is False and bad["credits_charged"] == 0, f"{tool}: invalid preflight"
        print(tool + ": PASS (schema + unpaid preflight)")
    print("9/9 passed; no paid execution attempted. Independent operation requires an external operator running this script.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("FAIL or UNKNOWN:", str(exc), file=sys.stderr)
        sys.exit(1)
