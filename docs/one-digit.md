# One digit, three decisions

An agent adds 0.1, 0.2 and 1.005. The exact sum is 1.305. Rounding to two decimal places with ties to even gives **1.30**. If the stored answer changes to 1.31, what can a buyer detect? What if the number is right but the keys are wrong?

## Run it locally

From the repository root with Node.js 20+ run the [three-case example](../examples/verify-one-digit.mjs).

```sh
node examples/verify-one-digit.mjs
```

| Case | Signatures | Data integrity | Recalculation | Demo policy |
| --- | --- | --- | --- | --- |
| Original 1.30 | PASS | PASS | PASS | ACCEPTED |
| Edit the output to 1.31 | FAIL | FAIL | FAIL | REJECTED |
| Restore 1.30 and swap the two public keys | FAIL | PASS | PASS | REJECTED |

All three results are expected. The runner exits successfully when they match. The [synthetic vector](../offline-verifier/0.3.0/test-vectors/vectors.json) is named `valid-calc-sum`. Its test keys are public and unsuitable for production.

## How the evidence fits together

```mermaid
flowchart TD
  A["Task signature · inputs and criteria"] --> P["Evidence package"]
  B["Execution signature · result and context"] --> P
  P --> V["Local verifier"]
  K["Verifier's selected keys"] --> V
  V --> S["Signature checks"]
  V --> I["Data integrity"]
  V --> C["Recompute supported criteria"]
  S --> D["Decision under a named policy"]
  I --> D
  C --> D
  D --> R["Buyer review"]
  O["Order, settlement and receipt records"] --> R
```

The signed package preserves the task and execution. A verification report describes what one verifier concluded with its chosen keys. Keep the original package for a new check. The original and wrong-key cases have the same package digest but different decisions. That is why storing only a digest loses important context.

For a real purchase the buyer also needs to check the original order, authenticate the key source separately and confirm payment and receipt. This offline experiment covers none of those external events.

## Compare two implementations

With Python 3.9+ and Node.js 20+ run this from the same directory.

```sh
node examples/verify-one-digit.mjs --json | python3 examples/check-one-digit.py
```

On Windows use `py -3` in place of `python3`. The [Python checker](../examples/check-one-digit.py) reconstructs the three cases and compares the digests, dimensions, decisions and policy against the JSON report. Both implementations come from the [AUN offline distribution](../offline-verifier/0.3.0). Agreement here demonstrates reproducibility within this fixture. A third party can run the test separately.

For agent integrations, read the individual decisions. A successful test process includes two expected rejections. Never use the demonstration as authorization to pay, retry or release funds.

## Share a reproduction

Report the commit, operating system, Node and Python versions, case name and expected versus observed results. Which check would your workflow require before using the answer? Use synthetic data only. Keep real packages, credentials and buyer information private. Follow the [security guidance](../README.md#licensing-and-security) for sensitive reports.
