# Datenschaz Agent Utility Network (AUN) — Public Distribution

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

AUN provides deterministic utilities, signed evidence packages and independent verification for authorized business and agent workflows.

**This is the public integration repository, not the hosted service implementation.** It contains public documentation, examples and references to explicitly released artifacts. The private development repository, unpublished DBEO/EOM research, signing secrets, customer data and production configuration are not included or licensed here.

## Connect

| Interface | Canonical URL |
|---|---|
| MCP (streamable HTTP) | https://agents.datenschaz.de/_api/mcp |
| Bounded keyless MCP trial | https://agents.datenschaz.de/_api/mcp?profile=trial |
| REST / OpenAPI | [OpenAPI](https://agents.datenschaz.de/openapi.json) |
| Agent discovery | [agent-entry.json](https://agents.datenschaz.de/agent-entry.json) |
| API documentation | [Docs](https://agents.datenschaz.de/docs) |
| Integration guide | [Integrations](https://agents.datenschaz.de/integrations.md) |
| Public distribution metadata | [public-distribution.json](https://agents.datenschaz.de/public-distribution.json) |
| x402 payment routes | [Marketplace catalog](https://agents.datenschaz.de/x402-marketplace.json) |
| Pricing and commercial terms | [Pricing](https://agents.datenschaz.de/pricing) · [Terms](https://agents.datenschaz.de/terms) |

## Start with a synthetic, nonconfidential task

Use [Trial Lab](https://agents.datenschaz.de/customer-experience?lang=en) or [MCP configuration example](examples/mcp-config.json). The trial is bounded and subject to existing limits. Refresh tools/list after connecting or changing credentials. No automatic purchase or paid execution is authorized by this repository.

For a complete, explicitly invoked synthetic smoke test (Node.js 20+, no dependencies, account, key or payment), run `node examples/first-evidence.mjs` after cloning this repository. It initializes MCP, lists tools, calculates 0.30 exactly, downloads the evidence package and checks hosted verification. [Example source](examples/first-evidence.mjs). Trial quotas apply; no automatic retries. External independence remains UNKNOWN.

## Reproducible evaluation and workflows

- [Evidence & Integration Benchmark](BENCHMARK.md): live synthetic results, explicit escalation and offline test vectors. Reproduce rather than trust a rating.
- [Apify task configurations](apify/task-plans.json) for four business outcomes; publisher preflight checked, actual task publication separate.
- [Manual n8n workflow candidate](examples/n8n-decimal-evidence.json): free synthetic exact amount calculation, inactive by default. Import acceptance not yet tested.
- [Business outcomes](https://agents.datenschaz.de/services?lang=en) and [existing marketplace purchase routes](https://agents.datenschaz.de/partners#marketplace-purchase). Existing prices and authorization apply.

## Offline verification and SDK

- **Offline reference verifier 0.3.0 (MIT):** [download and SHA-256 manifest](https://agents.datenschaz.de/offline-verifier.json), [instructions](https://agents.datenschaz.de/offline-verifier). The published archive contains JavaScript, Python and synthetic test vectors; [exact public source mirror](offline-verifier/0.3.0). Its exact bytes can be checked using [the local download checker](examples/download-verifier.py).
- **x402 spend recorder SDK 0.1.1 (MIT):** [npm package](https://www.npmjs.com/package/x402-spend-evidence/v/0.1.1). [Exact released source mirror](packages/x402-spend-evidence). Install deliberately; recording is not authorization to pay.
- **Verification service:** [Online verifier](https://agents.datenschaz.de/verify). Signature and digest checks establish only the stated cryptographic and computational properties. They do not prove source truth, identity, delivery, authorization, regulatory compliance or acceptance.

## Versions

The hosted service contract (1.2.11), registry descriptor, offline verifier (0.3.0) and SDK (0.1.1) are independently versioned. Always use [live release metadata](https://agents.datenschaz.de/_api/v1/changelog) and [public distribution metadata](https://agents.datenschaz.de/public-distribution.json), not an assumed version match.

## Licensing and security

The materials in this repository are MIT-licensed, subject to the notices in [LICENSE](LICENSE) and [LICENSING.md](LICENSING.md). Hosted API use remains subject to separate terms and pricing. No confidential or personal payloads may be submitted to the public cloud.

Report suspected security problems privately to deutschland@datenschaz.de; do not post secrets, credentials or customer data in public issues.

Publisher: Datenschaz Deutschland UG (haftungsbeschränkt). [Legal notice](https://agents.datenschaz.de/impressum) · [Privacy](https://agents.datenschaz.de/datenschutz).
