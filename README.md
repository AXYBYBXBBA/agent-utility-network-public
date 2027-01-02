# Datenschaz Agent Utility Network (AUN) — Public Distribution

**Can an agent give the right answer and still fail verification?**

Try it offline. Change one digit, then restore the answer and swap the verification keys. Three cases show how a buyer can check the calculation, the evidence and the signer separately.

From the repository root with Node.js 20+ (synthetic data, no account, network or payment required for the test)

```sh
node examples/verify-one-digit.mjs
```

[See the results and architecture](docs/one-digit.md) · [Check the same report in Python](docs/one-digit.md#compare-two-implementations) · [Inspect the JavaScript](examples/verify-one-digit.mjs)

If this example helps you evaluate agent tools, consider starring the repository.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![x402-list reported monitoring](https://agents.datenschaz.de/_api/v1/x402-list-badge)](https://x402-list.com/services/datenschaz-agent-utility-network)

External monitoring: [reported status and measured coverage (JSON)](https://agents.datenschaz.de/_api/v1/x402-list-status). Data: x402-list.com (CC BY 4.0). Payment readiness is not proof of delivery, customer demand or certification.


AUN provides deterministic utilities, signed evidence packages and independent verification for authorized business and agent workflows.

**This is the public integration repository, not the hosted service implementation.** It contains public documentation, examples and references to explicitly released artifacts. The private development repository, unpublished DBEO/EOM research, signing secrets, customer data and production configuration are not included or licensed here.

## Connect

| Interface | Canonical URL |
|---|---|
| MCP (streamable HTTP) | https://agents.datenschaz.de/_api/mcp |
| Bounded keyless MCP trial | https://agents.datenschaz.de/_api/mcp?profile=trial |
| REST / OpenAPI | [OpenAPI](https://agents.datenschaz.de/openapi.json) |
| Agent discovery | [agent-entry.json](https://agents.datenschaz.de/agent-entry.json) |
| AI Catalog / ARD | [AI Catalog](https://agents.datenschaz.de/.well-known/ai-catalog.json) · [ARD](https://agents.datenschaz.de/.well-known/ard.json) |
| Agent Skills | [Skills index](https://agents.datenschaz.de/.well-known/agent-skills/index.json) |
| Capability referrals | [AUN referrals](https://agents.datenschaz.de/capability-referrals.json) · [Internet of Evidence comparison paths](https://internet-of-evidence.floot.app/capability-network.json) |
| Business results | [Outcome catalog](https://agents.datenschaz.de/_api/v1/business-results) · [Live Evidence Shop catalog](https://agents.datenschaz.de/_api/shop/catalog) |
| Official MCP registry | [Canonical registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/de.datenschaz.agents%2Fagent-utility-network/versions/latest) · [MCPTry](https://mcptry.com/servers/de.datenschaz.agents/agent-utility-network) |
| API documentation | [Docs](https://agents.datenschaz.de/docs) |
| Integration guide | [Integrations](https://agents.datenschaz.de/integrations.md) |
| Public distribution metadata | [public-distribution.json](https://agents.datenschaz.de/public-distribution.json) |
| x402 payment routes | [Marketplace catalog](https://agents.datenschaz.de/x402-marketplace.json) |
| Pricing and commercial terms | [Pricing](https://agents.datenschaz.de/pricing) · [Terms](https://agents.datenschaz.de/terms) |

The new discovery references are first-party publisher descriptions, not independent endorsements. Consult live prices, data restrictions and verification limits before any authorized execution. Combined higher-value reports are not yet listed for sale.

## Find an evidence service by task

- **[Invoice Guard](https://agents.datenschaz.de/invoice-guard)** — structured invoice arithmetic before dispatch; not issuer or tax-law verification.
- **[Agent Payment Audit](https://agents.datenschaz.de/agent-payment-audit)** — reconcile supported public USDC transfers against expected recipient and amount; not proof of delivery.
- **[AI Evidence Guard](https://agents.datenschaz.de/ai-evidence-guard)** — compare literal quotations with supplied public excerpts; not proof of truth.

[Canonical task directory (JSON)](https://agents.datenschaz.de/guard-products.json) · [Internet of Evidence task referrals](https://internet-of-evidence.floot.app/use-cases.json) · [Workflow templates](https://agents.datenschaz.de/aun-commercial-workflows-0.1.0.json) · [Typed API catalog linkset](https://agents.datenschaz.de/_api/v1/api-catalog).

These are entry points to existing services, not new tariffs. The live catalog, eligibility, actual quote and explicit authorization govern. The workflow templates are inactive synthetic preflight candidates; native platform acceptance remains open. Use the local verifier for supported checks. No automatic purchase or retry.

For cross-platform referral evaluation, the published [registration contract](https://agents.datenschaz.de/x402-partner-registration.json) and [readback contract](https://agents.datenschaz.de/x402-partner-readback.json) describe a narrowly scoped, owner-enrolled unpaid calc-decimal pilot. Publication is not partner acceptance, paid settlement, a commission entitlement or a general interoperability claim.

## Datenschaz ecosystem — choose the right entry point

| Entry point | Scope |
|---|---|
| [Datenschaz](https://datenschaz.de) | Company and digital evidence architecture |
| [DBEO / EOM](https://eom.datenschaz.de) | Evidence architecture and methodology; not the AUN runtime |
| [Internet of Evidence](https://internet-of-evidence.floot.app) | Public discovery and evidence-gap mapping |
| [Evidence Gap Exchange](https://internet-of-evidence.floot.app/evidence-gap-exchange) | Compare evidence needs, local evaluation paths and published services |
| [AUN](https://agents.datenschaz.de) | Operational evidence utilities, supported signed outputs and business reports |

Machine-readable ecosystem (current revision at source): [ecosystem.json](https://internet-of-evidence.floot.app/ecosystem.json) · [Capability Network 0.3](https://internet-of-evidence.floot.app/capability-network.json) · [Tool discovery](https://internet-of-evidence.floot.app/tool-discovery.json).

[Datenschaz Workspace 0.3](https://internet-of-evidence.floot.app/workspace) ([descriptor](https://internet-of-evidence.floot.app/workspace.json)): free rule-based planning, local JSON export, browser-only synthetic organization simulation, and [external directory snapshot](https://internet-of-evidence.floot.app/x402-directory-snapshot.json) (reported point-in-time observations, x402-list.com CC BY 4.0, no partner endorsement). [Recurring evidence planning](https://internet-of-evidence.floot.app/recurring-evidence.json) links to existing developer-preview runners; not a new subscription, executable manifest, hosted scheduler, or automatic purchase.

Start with the task and required evidence, select a permitted free or paid path, confirm the live input contract and price, explicitly authorize any paid execution, and verify the resulting evidence. These links do not establish shared sign-on, automatic orchestration, independent recommendations or verified delivery quality. Only currently enabled offers in the [live shop catalog](https://agents.datenschaz.de/_api/shop/catalog) are orderable.

## Buy an existing evidence outcome or integrate recurring checks

[Choose a concrete evidence service](https://internet-of-evidence.floot.app/solutions) · [machine-readable buyer routes 0.2](https://internet-of-evidence.floot.app/buyer-routes.json).

Direct customer entry points: [USDC reconciliation](https://internet-of-evidence.floot.app/solutions?offer=payment&lang=en) · [invoice arithmetic](https://internet-of-evidence.floot.app/solutions?offer=invoice&lang=en) · [AI citation check](https://internet-of-evidence.floot.app/solutions?offer=citation&lang=en) · [scoped Quick Check](https://internet-of-evidence.floot.app/solutions?offer=quick-check&lang=en). URL parameters select the offer and language only, not purchase authorization or data eligibility.

- Agent USDC payment reconciliation: [Payment Assurance](https://agents.datenschaz.de/payment-assurance.json) (Base, Polygon, Arbitrum) and [optional integration pilot](https://agents.datenschaz.de/payment-pilot).
- Invoice arithmetic, AI citation checks, document integrity, evidence tables and scoped evidence Quick Checks: [current German B2B shop catalog](https://agents.datenschaz.de/_api/shop/catalog).
- Fixed-scope x402 options: POST `/_api/x402/spend-evidence-single` (0.002 USDC per single payment reference) and POST `/_api/x402/evidence-table-single` (0.30 USDC per single claim). Read the current quote and input contract before payment: [x402 marketplace contract](https://agents.datenschaz.de/x402-marketplace.json).
- [Free independent verification tools](https://agents.datenschaz.de/offline-verifier) for supported criteria; no claim of identity, finality, delivery or governance approval from settlement alone.

No automatic purchase. Public/synthetic nonpersonal and nonconfidential inputs only for the public cloud. The provider's live catalog determines price and eligibility; combined reports are not yet separately orderable.

## Integrate AUN evidence into your platform

[Evidence Network integration program](https://internet-of-evidence.floot.app/integrations) · [technical evaluation and attribution guide](INTEGRATION-PROGRAM.md) · [machine-readable program](https://internet-of-evidence.floot.app/integration-program.json). Open evaluation only; no confirmed joint integration or endorsement implied. [Local pilot economics and measurement plan](https://internet-of-evidence.floot.app/integrations#value) · [measurement template](https://internet-of-evidence.floot.app/pilot-measurement-template.json) · [read-only discovery consistency check](examples/check-discovery.mjs).

## Start with a synthetic, nonconfidential task

Use [Trial Lab](https://agents.datenschaz.de/customer-experience?lang=en) or [MCP configuration example](examples/mcp-config.json). The trial is bounded and subject to existing limits. Refresh tools/list after connecting or changing credentials. No automatic purchase or paid execution is authorized by this repository.

For a complete, explicitly invoked synthetic smoke test (Node.js 20+, no dependencies, account, key or payment), run `node examples/first-evidence.mjs` after cloning this repository. It initializes MCP, lists tools, calculates 0.30 exactly, downloads the evidence package and checks hosted verification. [Example source](examples/first-evidence.mjs). Trial quotas apply; no automatic retries. External independence remains UNKNOWN.

Run `node examples/x402-conformance-check.mjs` for an explicitly invoked, non-paying conformance check of the eleven published x402 routes and MCP discovery. The older `python3 examples/x402-integration-check.py` remains a historical nine-service contract/preflight check. [Live input contracts](https://agents.datenschaz.de/_api/v1/x402-input-contracts) · [International invoice arithmetic examples](https://agents.datenschaz.de/x402-international-invoice.json). No execution, wallet or payment required; external independent acceptance remains open.

## Reproducible evaluation and workflows

- [Evidence & Integration Benchmark](BENCHMARK.md): live synthetic results, explicit escalation and offline test vectors. Reproduce rather than trust a rating.
- [Apify task configurations](apify/task-plans.json) for four business outcomes; publisher preflight checked, actual task publication separate.
- [Manual n8n workflow candidate](examples/n8n-decimal-evidence.json): free synthetic exact amount calculation, inactive by default. Import acceptance not yet tested.
- [Business outcomes](https://agents.datenschaz.de/services?lang=en) and [existing marketplace purchase routes](https://agents.datenschaz.de/partners#marketplace-purchase). Existing prices and authorization apply.

## Payment assurance and recurring checks

- [Payment Assurance](https://agents.datenschaz.de/payment-assurance.json): native USDC on Base, Polygon or Arbitrum, 1–25 payments per call. At least two of three RPC endpoints must agree, no contradictory receipt, and confirmation-depth policy. Upstream independence and finality are not established. Existing tariff: 3 base credits + 2 per payment, or 0.01 USDC per payment via x402. Free input preflight; execution requires authorization.
- [30-day B2B Payment Pilot](https://agents.datenschaz.de/payment-pilot): EUR 149 net including 25,000 credits, setup session and support under pilot terms. No automatic purchase.
- [Continuous Payment Assurance](https://agents.datenschaz.de/continuous-assurance.json): customer-operated developer-preview runner with finite budget and deadline; no hosted scheduler or subscription.
- The existing Spend Evidence service is separate (single RPC, up to 50 references). Full offline recomputation of the new Payment Assurance product has not yet been accepted. Paid customer end-to-end acceptance remains open.

## Offline verification and SDK

- **Offline reference verifier 0.3.0 (MIT):** [download and SHA-256 manifest](https://agents.datenschaz.de/offline-verifier.json), [instructions](https://agents.datenschaz.de/offline-verifier). The published archive contains JavaScript, Python and synthetic test vectors; [exact public source mirror](offline-verifier/0.3.0). Its exact bytes can be checked using [the local download checker](examples/download-verifier.py).
- **x402 spend recorder SDK 0.1.3 (MIT):** [npm package](https://www.npmjs.com/package/x402-spend-evidence/v/0.1.3). [Exact released source mirror](packages/x402-spend-evidence). Install deliberately; recording is not authorization to pay.
- **Verification service:** [Online verifier](https://agents.datenschaz.de/verify). Signature and digest checks establish only the stated cryptographic and computational properties. They do not prove source truth, identity, delivery, authorization, regulatory compliance or acceptance.

## Versions

The hosted service contract (1.2.13), registry descriptor (1.2.13), offline verifier (0.3.0) and SDK (0.1.3) are independently versioned. Always use [live release metadata](https://agents.datenschaz.de/_api/v1/changelog) and [public distribution metadata](https://agents.datenschaz.de/public-distribution.json), not an assumed version match.

## Licensing and security

The materials in this repository are MIT-licensed, subject to the notices in [LICENSE](LICENSE) and [LICENSING.md](LICENSING.md). Hosted API use remains subject to separate terms and pricing. No confidential or personal payloads may be submitted to the public cloud.

Report suspected security problems privately to deutschland@datenschaz.de; do not post secrets, credentials or customer data in public issues.

Publisher: Datenschaz Deutschland UG (haftungsbeschränkt). [Legal notice](https://agents.datenschaz.de/impressum) · [Privacy](https://agents.datenschaz.de/datenschutz).
