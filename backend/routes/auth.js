const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authMiddleware } = require('../middleware/auth');

// ── Login only (3 ways: student, faculty, hod) ──
router.post('/student-login', authController.studentLogin);
router.post('/faculty-login', authController.facultyLogin);
router.post('/hod-login', authController.hodLogin);

// ── Session / token management ──
router.get('/me', authMiddleware, authController.getMe);
router.post('/refresh-token', authController.refreshToken);
router.post('/logout', authMiddleware, authController.logout);

// ── Password reset ──
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);

module.exports = router;
