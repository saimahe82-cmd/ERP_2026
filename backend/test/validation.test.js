const test = require('node:test');
const assert = require('node:assert/strict');
const schemas = require('../validation/schemas');

test('login requires a valid email and a password', () => {
    assert.ok(schemas.login.validate({}).error);
    assert.ok(schemas.login.validate({ email: 'not-an-email', password: 'x' }).error);
    assert.equal(schemas.login.validate({ email: 'student@example.com', password: 'Secret1' }).error, undefined);
});

test('reset requires both token and new password', () => {
    assert.ok(schemas.resetPassword.validate({ token: 'abc' }).error);
    assert.ok(schemas.resetPassword.validate({ newPassword: 'Secret1' }).error);
});

test('a leave request requires both dates', () => {
    assert.ok(schemas.createLeave.validate({ fromDate: '2026-01-01' }).error);
    assert.equal(schemas.createLeave.validate({ fromDate: '2026-01-01', toDate: '2026-01-02' }).error, undefined);
});

test('admin-created users must have a known role and a real password', () => {
    const valid = {
        name: 'New User',
        email: 'new@example.com',
        password: 'Password1',
        role: 'faculty',
    };
    assert.equal(schemas.adminCreateUser.validate(valid).error, undefined);
    assert.ok(schemas.adminCreateUser.validate({ ...valid, role: 'superuser' }).error);
    assert.ok(schemas.adminCreateUser.validate({ ...valid, password: 'short' }).error);
});

test('HOD actions only accept approved or rejected', () => {
    assert.ok(schemas.hodAction.validate({ action: 'pending' }).error);
    assert.equal(schemas.hodAction.validate({ action: 'approved' }).error, undefined);
});
