# x402-spend-evidence

Developer-preview recorder for supported x402 settlement responses. Not a complete payment ledger or independent verification.

Your agent pays sellers over x402. Afterwards someone has to answer: *what did we pay, to whom, was it what we were quoted, and what did we get for it?* This package records supported settlement responses visible to the wrapped client and sends them in batches to the [Datenschaz Agent Utility Network](https://agents.datenschaz.de) spend-evidence service, which

- reads every settlement from the chain itself (Base, Polygon, Arbitrum; native USDC),
- compares it with the quote your client accepted from the 402 response: `MATCH`, or `MISMATCH` with `PAYTO_DIFFERS` (paid to another address than quoted), `AMOUNT_DIFFERS` or `NO_MATCHING_TRANSFER`,
- records the verdicts of your pre-pay guard (any provider) as *reported*,
- binds the SHA-256 of each paid response,
- and returns one Ed25519-signed package with a ledger summary (totals settled as quoted, per network and asset) that your operator, accountant or auditor can verify offline.

Compatibility depends on supported settlement headers and an explicitly captured accepted quote. It does not replace a guard: guards decide *before* paying, this records *what happened*.

## Install

```bash
npm install x402-spend-evidence@0.1.1
```

Node >= 18, no dependencies.

## Use with @x402/fetch

```js
import { wrapFetchWithPayment } from "@x402/fetch";
import { wrapFetchWithEvidence } from "x402-spend-evidence";

const fetchWithEvidence = wrapFetchWithEvidence(wrapFetchWithPayment, fetch, walletClient, {
  mode: "x402",                                     // pays $0.002 per recorded payment from the same wallet
  buyer: { company: "Acme GmbH", country: "DE" },   // business customers only (self-declared)
  ledger: { period: "2026-12", cost_center: "research-agents" },
});

const res = await fetchWithEvidence("https://seller.example/api/data"); // pays as usual, records the payment

const evidence = await fetchWithEvidence.evidence.flush(); // explicit authorization for the evidence batch
console.log(evidence.output.summary);       // { payments, match, mismatch, unknown, findings, totals, overall }
// Keep evidence.evidence.share_url private; it may contain an access token.
```

If your x402 client is set up differently, use the two halves directly:

```js
import { createSpendEvidence } from "x402-spend-evidence";

const ev = createSpendEvidence({ mode: "x402", buyer: { company: "Acme GmbH", country: "DE" } });
const payFetch = yourX402Wrapper(ev.captureFetch(fetch)); // inner: sees the 402 quotes
ev.setPayFetch(payFetch);                                // used to pay for the evidence
const fetchWithEvidence = ev.wrap(payFetch);             // outer: sees the settlements
```

## Modes

| mode | how the evidence is paid | batch size |
|---|---|---|
| `"trial"` (default) | free, no account (daily trial quota) | up to 5 |
| `"x402"` | $0.002 per payment, from your agent's wallet via your x402 client | up to 50 |
| `"apiKey"` | AUN credits (1 + 1 per payment), `apiKey: "aun_…"` | up to 50 |

An unsuccessful or uncertain batch stays queued. Do not retry a paid or ambiguous request until reconciled.

## Pre-pay guards

This callback runs AFTER payment; retrieve previously recorded pre-pay verdicts only. This SDK is not a pre-payment guard:

```js
createSpendEvidence({
  mode: "x402",
  buyer: { company: "Acme GmbH", country: "DE" },
  guard: async (url, requirement) => [{ provider: "my-guard", verdict: "ALLOW" }],
});
```

## What it records per payment

`network`, `tx_hash` (from `PAYMENT-RESPONSE`), `quote` (`pay_to`, `amount_atomic`, `asset`, `resource_url` from the accepted 402 option), `payer`, `response_sha256`, optional `guard` and `ref`. No request bodies or payment keys are intentionally captured. URLs, wallet addresses, ledger labels, references and guard details may contain identifying or sensitive data. Query strings are removed but paths may still contain secrets. Calls to the evidence service itself are never recorded.

## Limits

- One read of each transaction through one public RPC at one time (OBSERVED); anyone can re-read the chain to confirm.
- Quote, guard verdicts and response hash are as stated by your client; the package proves what was stated and what settled, not that a seller is honest or a response correct.
- Not an invoice, not tax or legal advice.

API reference: https://agents.datenschaz.de/llms.txt · OpenAPI: https://agents.datenschaz.de/openapi.json

## License

MIT © Datenschaz Deutschland UG (haftungsbeschränkt)

## Delivery recovery (0.1.1 candidate)

Use a private `journalPath` (single writer), stable `journalScope` in API-key mode, and explicit operator approval before paid execution. A transport or malformed acknowledgment leaves the batch queued and blocks automatic retry. `deliveryUnknown()` reports this state; reconcile against authoritative payment and delivery evidence before calling `reconcile('confirmed_delivered')` or `reconcile('confirmed_not_delivered')`. Do not infer either from a timeout. The acknowledgment checks product, status, package digest and batch count; it is not independent package verification. `onReceipt` receives each acknowledged batch; `flush()` returns only the last. Keep durable receipts separately. Protect the journal; atomic rename/fsync is not a guarantee against all storage failures. A quote is omitted unless a matching accepted option was explicitly captured. Do not retry a seller payment merely because local recording failed. No live paid acceptance of this candidate is claimed.

## Explicit submission and optional recovery

Version 0.1.1 no longer auto-submits by default. Call `flush()` only with operator approval for the current queue and cost. `autoFlush: true` opts in to automatic submission; use only with separately enforced spending limits. A `flush()` processes the queue as it existed when called. For x402, the SDK creates a private recovery key before sending a batch. Configure `journalPath` in a private local directory to retain this key across restarts. The journal now contains a bearer secret; never upload or share it. After uncertain delivery, `await ev.recover()` uses the read-only AUN recovery endpoint with the same key; it does not use a paying fetch. Unconfirmed recovery remains blocked; reconcile manually. `onGap` can report `LOCAL_RECORDING_FAILED`; the seller response is still returned to avoid triggering a second seller payment. Inspect recording gaps before treating the ledger as complete. No paid integration acceptance has been performed.
