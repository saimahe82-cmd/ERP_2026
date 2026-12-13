const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authMiddleware } = require('../middleware/auth');
const { authLimiter, forgotPasswordLimiter } = require('../utils/rateLimits');
const { validate } = require('../middleware/validate');
const schemas = require('../validation/schemas');

// ── Login only (3 ways: student, faculty, hod) ──
// Limits are defined in utils/rateLimits.js.
router.post('/student-login', authLimiter, validate(schemas.login), authController.studentLogin);
router.post('/faculty-login', authLimiter, validate(schemas.login), authController.facultyLogin);
router.post('/hod-login', authLimiter, validate(schemas.login), authController.hodLogin);

// ── Session / token management ──
router.get('/me', authMiddleware, authController.getMe);
router.post('/refresh-token', authController.refreshToken);
router.post('/logout', authMiddleware, authController.logout);

// ── Password reset ──
router.post('/forgot-password', forgotPasswordLimiter, validate(schemas.forgotPassword), authController.forgotPassword);
router.post('/reset-password', validate(schemas.resetPassword), authController.resetPassword);

module.exports = router;
