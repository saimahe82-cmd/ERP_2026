const rateLimit = require('express-rate-limit');

// Every rate limit in the app lives here so the policy can be read at once.
// Each limiter buckets per client IP (see TRUST_PROXY in server.js).
const WINDOW_MS = 15 * 60 * 1000;

const reject = (message) => ({ success: false, message });

function limit(max, message, options = {}) {
    return rateLimit({
        windowMs: WINDOW_MS,
        max,
        message: reject(message),
        ...options,
    });
}

// Coarse safety net over the whole API.
const generalLimiter = limit(1000, 'Too many requests. Please try again later.');

// Student / faculty / HOD logins: one shared bucket per IP, so switching login
// type does not reset the count. Successful logins are not counted.
const authLimiter = limit(10, 'Too many login attempts. Please try again later.', {
    skipSuccessfulRequests: true,
});

// Every accepted reset request can send an email, so this caps mailbox spam.
const forgotPasswordLimiter = limit(5, 'Too many password reset requests. Please try again later.');

// Admin is the only account-creation path, so it gets the strictest limit.
const adminLoginLimiter = limit(5, 'Too many admin login attempts. Please try again later.', {
    skipSuccessfulRequests: true,
});

module.exports = { generalLimiter, authLimiter, forgotPasswordLimiter, adminLoginLimiter };
