# AUN Evidence & Integration Benchmark

Publisher-run synthetic conformance and integration evaluation, 19 December 2026. **Not an independent audit, certification, or customer success metric.**

| Task | Observed result | Hosted verifier |
|---|---|---|
| Reconcile decimal amounts | 1.30, half-even rounding | ACCEPTED |
| Check file/text digest | match=true | ACCEPTED |
| Catch missing JSON field | valid=false | ESCALATED (Correctness UNKNOWN) |
| Check cited quotes | FOUND / NOT_FOUND / NO_SOURCE | ACCEPTED |

All four live trial calls returned HTTP 200, zero credits charged, and a matching package digest from the hosted verification path. Independence remains UNKNOWN. The JSON Schema escalation is intentional, not a failure to hide.

The released MIT offline verifier 0.3.0 passed 26 package vectors in JavaScript and 26 in Python. JavaScript also passed six canonicalisation vectors; Python reported passing canonicalisation and RFC 8032 vectors. These include tampered packages, false success, revoked keys, missing input and forged normalization metadata. Download and compare the pinned archive digest before reproducing.

## Reproduce

From the repository root, Node >=20:

```sh
node examples/first-evidence.mjs
```

This invokes only the bounded synthetic trial, with no key or paid execution. For the offline conformance suite:

```sh
cd offline-verifier/0.3.0
node verifier/js/test/run-vectors.mjs
python verifier/python/tests/test_vectors.py
```

See [record](benchmarks/2026-12-19.json) for exact expected/observed data and limits, [four trial inputs](https://agents.datenschaz.de/trial-examples.json), and [33-case reasoning benchmark](https://agents.datenschaz.de/benchmark?lang=en) (a separate open self-test with public answers). Report mismatches with versions and reproducible steps, not private packages, keys, or customer data. Do not equate cryptographic integrity with factual truth, identity, authorization or legal acceptance.

## Integration distribution

- [Apify plans](apify/task-plans.json): four schema-checked synthetic tasks, not published in the Apify account yet. [Publisher helper](apify/publish-tasks.mjs) defaults to read-only preflight; explicit local authentication and --publish are required to create/publish tasks. Never run or pay automatically.
- [n8n workflow candidate](examples/n8n-decimal-evidence.json): inactive, manual synthetic REST call; no credentials, no payment. Its HTTP request was checked live, but n8n import/execution and public template-store acceptance have not been tested.
