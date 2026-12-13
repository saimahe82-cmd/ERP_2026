const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const mailer = require('../utils/mailer');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

// Reset tokens are persisted only as a SHA-256 hash, so a database leak cannot be
// turned into working reset links. The raw token exists only in the email.
function hashResetToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function generateToken(user) {
    return jwt.sign(
        { id: user._id, email: user.email, role: user.role, name: user.name, tv: user.tokenVersion || 0 },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
}

function generateRefreshToken(user) {
    return jwt.sign(
        { id: user._id, type: 'refresh' },
        process.env.JWT_SECRET,
        { expiresIn: '30d' }
    );
}

function validateEmail(email) {
    return EMAIL_REGEX.test(email);
}

function validatePassword(password) {
    return PASSWORD_REGEX.test(password);
}

function clientIp(req) {
    return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

async function handleLogin(req, res, allowedRoles, errorMessage) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password are required.' });
        }
        if (!validateEmail(email)) {
            return res.status(400).json({ success: false, message: 'Invalid email format.' });
        }

        const user = await User.findOne({ email: email.toLowerCase() });
        // Same answer whether the address exists or the password is wrong, so
        // the login form cannot be used to discover registered emails.
        if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password.' });
        if (!allowedRoles.includes(user.role)) {
            return res.status(400).json({ success: false, message: errorMessage });
        }

        // Lockout is scoped to the account AND the requesting IP. Otherwise an
        // attacker could deny access to any account with five bad passwords.
        const ip = clientIp(req);
        const failure = (user.loginFailures || []).find((entry) => entry.ip === ip);
        if (failure?.lockUntil && failure.lockUntil > new Date()) {
            return res.status(423).json({ success: false, message: 'Too many failed attempts from this device. Please try again later.' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            const failures = user.loginFailures || [];
            let entry = failures.find((item) => item.ip === ip);
            if (!entry) {
                entry = { ip, attempts: 0, lockUntil: null };
                failures.push(entry);
            }
            entry.attempts = (entry.attempts || 0) + 1;
            entry.lastAttemptAt = new Date();
            if (entry.attempts >= 5) {
                entry.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
                entry.attempts = 0;
            }
            const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
            user.loginFailures = failures
                .filter((item) => (item.lockUntil && item.lockUntil > new Date()) ||
                    (item.lastAttemptAt && item.lastAttemptAt > dayAgo))
                .slice(-20);
            await user.save();
            return res.status(401).json({ success: false, message: 'Invalid email or password.' });
        }

        // A successful login clears this device's failures only.
        user.loginFailures = (user.loginFailures || []).filter((entry) => entry.ip !== ip);
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        await user.save();

        const token = generateToken(user);
        const refreshToken = generateRefreshToken(user);
        user.refreshToken = refreshToken;
        await user.save();

        const userObj = user.toObject();
        delete userObj.password;
        delete userObj.refreshToken;
        delete userObj.passwordResetToken;
        delete userObj.passwordResetExpires;
        res.json({ success: true, user: userObj, token, refreshToken });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
}

exports.studentLogin = async (req, res) => handleLogin(req, res, ['student'], 'This is not a student account.');
exports.facultyLogin = async (req, res) => handleLogin(req, res, ['faculty', 'od_checker'], 'This is not a faculty account.');
exports.hodLogin = async (req, res) => handleLogin(req, res, ['hod'], 'This is not an HOD account.');

exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password -refreshToken -passwordResetToken -passwordResetExpires');
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, user });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.refreshToken = async (req, res) => {
    try {
        const { refreshToken } = req.body;
        if (!refreshToken) return res.status(400).json({ success: false, message: 'Refresh token is required.' });

        const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
        if (decoded.type !== 'refresh') return res.status(401).json({ success: false, message: 'Invalid token type.' });

        const user = await User.findById(decoded.id);
        if (!user || user.refreshToken !== refreshToken) {
            return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
        }

        const token = generateToken(user);
        res.json({ success: true, token });
    } catch (err) {
        res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
    }
};

exports.logout = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (user) {
            user.refreshToken = null;
            user.tokenVersion = (user.tokenVersion || 0) + 1;
            await user.save();
        }
        res.json({ success: true, message: 'Logged out successfully.' });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

const GENERIC_RESET_MESSAGE = 'If an account with that email exists, a password reset link has been sent.';

exports.forgotPassword = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email || !validateEmail(email)) {
            return res.status(400).json({ success: false, message: 'Valid email is required.' });
        }

        // Without an SMTP endpoint (and outside the development test-inbox fallback)
        // no mail can leave the server. Say so instead of answering "sent" to a
        // request that silently delivered nothing. This is a server-wide condition,
        // not per-address, so it reveals nothing about accounts.
        if (!mailer.canSend()) {
            return res.status(503).json({
                success: false,
                message: 'Password reset email is not configured on the server. Please contact the administrator.',
            });
        }

        const user = await User.findOne({ email: email.toLowerCase() });

        if (user) {
            const resetToken = crypto.randomBytes(32).toString('hex');
            user.passwordResetToken = hashResetToken(resetToken);
            user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
            await user.save();

            // Sent in the background so the response takes the same path and the
            // same time whether or not the account exists (no enumeration).
            mailer.sendPasswordResetEmail({ to: user.email, name: user.name, token: resetToken })
                .catch((err) => {
                    console.error(`[EMAIL] Password reset email to ${user.email} failed: ${err.message}`);
                });
        }

        res.json({ success: true, message: GENERIC_RESET_MESSAGE });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body;
        if (!token || !newPassword) {
            return res.status(400).json({ success: false, message: 'Token and new password are required.' });
        }
        if (!validatePassword(newPassword)) {
            return res.status(400).json({ success: false, message: 'Password must be at least 8 characters with uppercase, lowercase, and number.' });
        }

        if (typeof token !== 'string' || token.length > 200) {
            return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
        }

        const user = await User.findOne({
            passwordResetToken: hashResetToken(token),
            passwordResetExpires: { $gt: new Date() }
        });
        if (!user) return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });

        user.password = await bcrypt.hash(newPassword, 10);
        user.passwordResetToken = null;
        user.passwordResetExpires = null;
        // A reset ends every existing session, including stolen tokens.
        user.refreshToken = null;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        res.json({ success: true, message: 'Password reset successfully.' });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};
