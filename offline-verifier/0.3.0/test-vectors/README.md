# AUN-EP/0.1 test vectors

- `vectors.json`:
  - 19 evidence packages, each with the trust anchors to use and the expected governance decision;
  - 6 canonicalisation cases;
  - the derivation of the test keys.
- `trust-anchors.test.json`: the default test anchors.
- `provenance-vectors.json`: 4 further packages for the optional InputProvenance dimension ([aun-input-normalization/1](https://agents.datenschaz.de/spec/input-normalization-1.md)), signed with the same test keys. Verifiers before 0.2.0 ignore that dimension and do not reach the two expected REJECTED decisions there.
- `schema-normalization-vectors.json`: 3 packages of the product `input.normalize` ([aun-schema-normalization/1](https://agents.datenschaz.de/spec/schema-normalization-1.md)): one valid, two with a validly signed but false canonical input or change list. Verifiers before 0.3.0 report them as ESCALATED (Correctness UNKNOWN).

**The keys are derived from published seeds. Anyone can sign with them. Never trust them outside tests.**

An implementation conforms to [AUN-EP/0.1](https://agents.datenschaz.de/spec/aun-ep-0.1.md) when it reaches every expected decision and handles every canonicalisation case. The JavaScript and Python reference verifiers in [`../verifier`](../verifier) and the hosted verifier (`POST https://agents.datenschaz.de/_api/v1/verify` with caller-supplied anchors) all pass.

The test vectors are licensed under MIT.
