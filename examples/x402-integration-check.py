#!/usr/bin/env python3
"""AUN 11-route preflight check, public synthetic inputs only.
Save as x402-integration-check.py and run with Python 3. No third-party deps.
No payment signature, wallet, API key, paid execution, or automatic retry.
This verifies advertised contracts and free preflight, not paid delivery or certification.
"""
import json
import urllib.request
import sys

BASE = "https://agents.datenschaz.de"
HEADERS = {"Accept":"application/json","Content-Type":"application/json","X-AUN-Test":"1","User-Agent":"AUN-integration-QA/1.1"}
ROUTES = {"calc-decimal","hash-verify","claim-check","json-validate","invoice-check","payment-receipt","spend-evidence","payment-assurance","evidence-table","spend-evidence-single","evidence-table-single"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = urllib.request.build_opener(NoRedirect())

def require(condition, message):
    if not condition:
        raise ValueError(message)

def get_json(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode("utf-8"), headers=HEADERS, method="GET" if body is None else "POST")
    with OPENER.open(req, timeout=15) as response:
        return json.load(response)

def main():
    services = get_json("/_api/v1/x402-input-contracts")["services"]
    contracts = get_json("/_api/v1/capability-contracts")["services"]
    api = get_json("/openapi.json")
    require(len(services) == len(contracts) == len(ROUTES), "Unexpected inventory; review current version.")
    ids = {s["capability_id"] for s in services}
    require(ids == ROUTES and {c["capability_id"] for c in contracts} == ROUTES, "Unexpected route identities.")
    by_id = {c["capability_id"]:c for c in contracts}
    for service in services:
        cap = service["capability_id"]
        c = by_id[cap]
        path = "/_api/x402/" + cap
        require(service["path"] == path and c["endpoint"] == BASE+path and c["method"] == "POST", cap+": endpoint drift")
        advertised = api["paths"][path]["post"]["requestBody"]["content"]["application/json"]["schema"]["properties"]["input"]
        require(advertised == service["input_schema"] == c["input_schema"], cap+": schema divergence")
        require(service["contract_sha256"] == c["contract_sha256"], cap+": contract pin divergence")
        def preflight(value):
            return get_json("/_api/v1/capability-preflight", {"capability_id":cap,"contract_sha256":c["contract_sha256"],"input":value,"buyer":{"company":"Synthetic QA Example","country":"US"}})
        good = preflight(service["example_input"])
        require(good.get("valid") is True and good.get("executed") is False and good.get("credits_charged") == 0 and good.get("authorizes_payment") is False, cap+": example preflight not accepted")
        bad = preflight({})
        require(bad.get("valid") is False and bad.get("executed") is False and bad.get("credits_charged") == 0 and bad.get("authorizes_payment") is False, cap+": invalid preflight")
        print(cap + ": PASS (schema + unpaid preflight)")
    print("11/11 passed; no paid execution attempted. Independent operation requires an external operator running this script.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("FAIL or UNKNOWN:", str(exc), file=sys.stderr)
        sys.exit(1)
