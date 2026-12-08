const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authMiddleware } = require('../middleware/auth');
const { authLimiter, forgotPasswordLimiter } = require('../utils/rateLimits');

// ── Login only (3 ways: student, faculty, hod) ──
// Limits are defined in utils/rateLimits.js.
router.post('/student-login', authLimiter, authController.studentLogin);
router.post('/faculty-login', authLimiter, authController.facultyLogin);
router.post('/hod-login', authLimiter, authController.hodLogin);

// ── Session / token management ──
router.get('/me', authMiddleware, authController.getMe);
router.post('/refresh-token', authController.refreshToken);
router.post('/logout', authMiddleware, authController.logout);

// ── Password reset ──
router.post('/forgot-password', forgotPasswordLimiter, authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);

module.exports = router;
