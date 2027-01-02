// Offline demonstration. Only the public synthetic fixture is read.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { verifyPackage, anchorsFrom } from '../offline-verifier/0.3.0/verifier/js/src/index.mjs';

const file = new URL('../offline-verifier/0.3.0/test-vectors/vectors.json', import.meta.url);
const fixture = JSON.parse(readFileSync(file, 'utf8')).packages.find(x => x.id === 'valid-calc-sum');
const original = fixture.package;
const keys = anchorsFrom(fixture.anchors);
assert.equal(original.execution.output.result, '1.30');
assert.equal(original.task.authorization.customer_ref, 'cus_test_vector');
assert.equal(keys.length, 2);
const edited = structuredClone(original);
edited.execution.output.result = '1.31';
const swapped = keys.map((k,i) => ({...k, public_key_pem: keys[1-i].public_key_pem}));
const cases = [];
for (const [name, pkg, anchors, expected] of [
  ['original',original,keys,['PASS','PASS','PASS','ACCEPTED']],
  ['changed-digit',edited,keys,['FAIL','FAIL','FAIL','REJECTED']],
  ['wrong-keys',original,swapped,['FAIL','PASS','PASS','REJECTED']]
]) {
  const r = verifyPackage(pkg, anchors);
  const { Authenticity, Integrity, Correctness } = r.dimensions;
  const actual = [Authenticity.result, Integrity.result, Correctness.result, r.governance.decision];
  assert.deepEqual(actual, expected, name);
  cases.push({name, authenticity:actual[0], integrity:actual[1], arithmetic:actual[2],
    decision:actual[3], package_sha256:r.package_sha256, policy:r.governance.policy});
}
const report = {synthetic:true, fixture:fixture.id, authorizes_payment:false, cases};
if (process.argv.includes('--json')) console.log(JSON.stringify(report));
else {
  console.log('Synthetic demo only. Never trust these test keys in production.');
  console.table(cases.map(({name, authenticity, integrity, arithmetic, decision}) =>
    ({name, authenticity, integrity, arithmetic, decision})));
  console.log('All three outcomes matched. The last answer is correct, but its signatures fail under the selected keys.');
}
