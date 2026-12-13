const test = require('node:test');
const assert = require('node:assert/strict');
const { computeStatus } = require('../utils/leaveStatus');

const base = {
    proctorStatus: 'pending',
    classFacultyStatus: 'pending',
    hodStatus: 'pending',
    facultyStatus: 'pending',
    checkerStatus: 'not_required',
    odType: 'personal',
};

test('a fresh request is pending', () => {
    assert.equal(computeStatus(base), 'pending');
});

test('HOD approval finishes a personal leave', () => {
    assert.equal(computeStatus({ ...base, hodStatus: 'approved' }), 'approved');
});

test('any rejection wins over approvals', () => {
    assert.equal(computeStatus({ ...base, hodStatus: 'approved', facultyStatus: 'rejected' }), 'rejected');
    assert.equal(computeStatus({ ...base, proctorStatus: 'rejected' }), 'rejected');
    assert.equal(computeStatus({ ...base, classFacultyStatus: 'rejected' }), 'rejected');
});

test('an event OD also needs the checker', () => {
    const event = { ...base, odType: 'event', hodStatus: 'approved', checkerStatus: 'pending' };
    assert.equal(computeStatus(event), 'pending');
    assert.equal(computeStatus({ ...event, checkerStatus: 'approved' }), 'approved');
    assert.equal(computeStatus({ ...event, checkerStatus: 'rejected' }), 'rejected');
});

test('a non-event OD ignores the checker status', () => {
    assert.equal(computeStatus({ ...base, hodStatus: 'approved', checkerStatus: 'pending' }), 'approved');
});

test('only the three overall states are returned', () => {
    const inputs = [
        base,
        { ...base, hodStatus: 'approved' },
        { ...base, hodStatus: 'rejected' },
        { ...base, odType: 'event', hodStatus: 'approved', checkerStatus: 'approved' },
    ];
    const allowed = new Set(['pending', 'approved', 'rejected']);
    for (const input of inputs) {
        assert.ok(allowed.has(computeStatus(input)));
    }
});
