AUN Offline Verifier 0.3.0 — MIT distribution

Only the previously published verifier, test vectors and public trust-anchor snapshot are included. No service backend or research engines.

Extract the ZIP into a folder. From that folder:
  node verifier/js/test/run-vectors.mjs
  python verifier/python/tests/test_vectors.py

Verify a package:
  node verifier/js/bin/aun-verify.mjs package.json --anchors trust-anchors.datenschaz.json
  cd verifier/python
  python -m aun_verify ../../package.json --anchors ../../trust-anchors.datenschaz.json

Node >=18, Python >=3.9. No required dependencies. Test keys are public and MUST NOT be trusted in production. Review the current public trust anchors at https://agents.datenschaz.de/_api/v1/trust-anchors against independently trusted keys and revocation information before use. Signature and integrity are not factual truth, identity or independent validation. Specification: https://agents.datenschaz.de/spec/aun-ep-0.1.md

SOURCE-MANIFEST.json identifies the exact original file blobs; it is not a signed attestation.
