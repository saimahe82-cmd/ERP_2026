const test = require('node:test');
const assert = require('node:assert/strict');
const { isSameDepartment } = require('../utils/access');

test('department comparison ignores case and surrounding spaces', () => {
    assert.equal(isSameDepartment('CSE', ' cse '), true);
});

test('department comparison rejects different departments', () => {
    assert.equal(isSameDepartment('CSE', 'ECE'), false);
});

test('a missing department never matches', () => {
    assert.equal(isSameDepartment('', ''), false);
    assert.equal(isSameDepartment(null, null), false);
    assert.equal(isSameDepartment('CSE', ''), false);
    assert.equal(isSameDepartment(undefined, 'CSE'), false);
});
