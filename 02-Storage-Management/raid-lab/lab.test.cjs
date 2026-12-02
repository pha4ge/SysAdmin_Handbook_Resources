// Run: node --test 02-Storage-Management/Labs/raid-lab/lab.test.cjs
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const compare = require('./lab.js');
const view = (level, n, ...failed) => compare(level, Array(n).fill(4), new Set(failed));

test('drive counts, capacity and placement use the teaching layouts', () => {
  for (const [level, n, capacity] of [
    ['single', 1, 4], ['r0', 2, 8], ['r1', 4, 4], ['r2', 7, 16],
    ['r3', 3, 8], ['r4', 3, 8], ['r5', 4, 12], ['r6', 4, 8], ['r6', 7, 20], ['r10', 6, 12],
  ]) {
    const { rows, status, capacity: actual } = view(level, n);
    assert.equal(actual, capacity);
    assert.equal(status, 'Healthy');
    assert.ok(rows.every(row => row.length === n));
  }
  for (const [level, n] of [['r0', 1], ['single', 2], ['r2', 4], ['r5', 2], ['r6', 3], ['r7', 4], ['r10', 5], ['r0', 8]]) {
    assert.ok(view(level, n).reason);
  }
  assert.ok(compare('r6', [4, 4, 4, 0], new Set()).reason);
  assert.deepEqual(view('r4', 3).rows.map(row => row.at(-1)), ['P1', 'P2', 'P3']);
  assert.deepEqual(view('r5', 4).rows.map(row => row.findIndex(c => /^P\d/.test(c))), [3, 2, 1]);
  assert.deepEqual(view('r6', 4).rows[0], ['A', 'B', 'Q1', 'P1']);
});

test('failure thresholds and mirror-pair placement differ', () => {
  const up = 'Degraded · readable';
  const down = 'Unavailable';
  assert.equal(view('r0', 2, 0).status, down);
  assert.equal(view('r1', 4, 0, 1, 2).status, up);
  assert.equal(view('r1', 4, 0, 1, 2, 3).status, down);
  assert.equal(view('r2', 7, 0).status, up);
  assert.equal(view('r2', 7, 0, 3).status, down);
  assert.equal(view('r5', 4, 0).status, up);
  assert.equal(view('r5', 4, 0, 2).status, down);
  assert.equal(view('r6', 4, 0, 2).status, up);
  assert.equal(view('r6', 4, 0, 2, 3).status, down);
  assert.equal(view('r10', 4, 0, 2).status, up);
  assert.equal(view('r10', 4, 0, 1).status, down);
});

test('mixed sizes separate usable space, protection and unused tails', () => {
  const drives = [8, 8, 4, 2];
  const expected = {
    r0: [8, 0], r1: [2, 6], r4: [6, 2], r5: [6, 2], r6: [4, 4], r10: [4, 4],
  };
  for (const [level, [capacity, protection]] of Object.entries(expected)) {
    const layout = compare(level, drives, new Set([3]));
    assert.equal(layout.capacity, capacity);
    assert.equal(layout.protection, protection);
    assert.deepEqual(layout.unusedByDrive, [6, 6, 2, 0]);
    assert.equal(layout.raw, 22);
    assert.equal(layout.memberSize, 2);
  }
  const decimal = compare('r1', [1.92, 3.84], new Set([0]));
  assert.equal(decimal.raw, 5.76);
  assert.equal(decimal.unused, 1.92);
  assert.equal(decimal.status, 'Degraded · readable');
  for (const size of [NaN, 0, 1001, 1.999]) assert.ok(compare('r1', [4, size], new Set()).reason);
});

test('capacity segments include zero and always sum to raw', () => {
  for (const [level, sizes] of [['r0', [4, 4]], ['r1', [4, 4]], ['r5', [8, 8, 4, 2]]]) {
    const result = compare(level, sizes, new Set());
    assert.equal(result.capacity + result.protection + result.unused, result.raw);
  }
  assert.equal(compare('r0', [4, 4], new Set()).protection, 0);
  assert.equal(compare('r1', [4, 4], new Set()).unused, 0);
});
