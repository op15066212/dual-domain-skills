import assert from 'node:assert/strict';

// Count binary strings with no adjacent ones in two independent ways.
let previous = 1, next = 2;
for (let n = 0; n <= 12; n++) {
  let enumerated = 0;
  for (let mask = 0; mask < 2 ** n; mask++) {
    if ((mask & (mask >> 1)) === 0) enumerated++;
  }
  assert.equal(previous, enumerated, 'length ' + n);
  [previous, next] = [next, previous + next];
}
assert.equal('0011'.includes('111'), false);
assert.equal('0111'.includes('111'), true);
console.log('PASS counts 0..12 and distinguishing suffix');
