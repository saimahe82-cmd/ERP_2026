const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { adminLoginLimiter } = require('../utils/rateLimits');

// Constant-time comparison, so response timing does not leak how much of the
// password matched (plain === short-circuits on the first differing byte).
function safeEqual(a, b) {
    const provided = Buffer.from(String(a));
    const expected = Buffer.from(String(b));
    if (provided.length !== expected.length) return false;
    return crypto.timingSafeEqual(provided, expected);
}

// ============================================================
// Admin credentials (from environment variables)
// ============================================================
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
// Separate signing key: a normal user JWT must never be usable for admin access.
const ADMIN_JWT_SECRET = process.env.JWT_ADMIN_SECRET;

// ============================================================
// Admin authentication middleware (real JWT)
// ============================================================
function adminAuth(req, res, next) {
    if (!ADMIN_JWT_SECRET) {
        return res.status(503).json({ success: false, message: 'Admin authentication is not configured on the server.' });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'Admin token required.' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, ADMIN_JWT_SECRET);
        if (decoded.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Access denied. Admin privileges required.' });
        }
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ success: false, message: 'Invalid or expired admin token.' });
    }
}

// ============================================================
// POST /api/admin/login — Admin login
// ============================================================
router.post('/login', adminLoginLimiter, (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ success: false, message: 'Username and password are required.' });
        }
        if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !ADMIN_JWT_SECRET) {
            return res.status(503).json({ success: false, message: 'Admin authentication is not configured on the server.' });
        }
        if (safeEqual(username, ADMIN_USERNAME) && safeEqual(password, ADMIN_PASSWORD)) {
            const token = jwt.sign({ username, role: 'admin' }, ADMIN_JWT_SECRET, { expiresIn: '8h' });
            return res.json({ success: true, token, message: 'Admin login successful.' });
        }
        return res.status(401).json({ success: false, message: 'Invalid admin credentials.' });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// GET /api/admin/stats — User counts by role and department
// ============================================================
router.get('/stats', adminAuth, async (req, res) => {
    try {
        const totalStudents = await User.countDocuments({ role: 'student' });
        const totalFaculty = await User.countDocuments({ role: 'faculty' });
        const totalHOD = await User.countDocuments({ role: 'hod' });
        const totalODChecker = await User.countDocuments({ role: 'od_checker' });

        // Users grouped by department
        const deptStats = await User.aggregate([
            {
                $group: {
                    _id: '$department' || 'Unassigned',
                    total: { $sum: 1 },
                    students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
                    faculty: { $sum: { $cond: [{ $eq: ['$role', 'faculty'] }, 1, 0] } },
                    hod: { $sum: { $cond: [{ $eq: ['$role', 'hod'] }, 1, 0] } },
                    od_checker: { $sum: { $cond: [{ $eq: ['$role', 'od_checker'] }, 1, 0] } },
                },
            },
            { $sort: { _id: 1 } },
        ]);

        res.json({
            success: true,
            stats: {
                byRole: {
                    student: totalStudents,
                    faculty: totalFaculty,
                    hod: totalHOD,
                    od_checker: totalODChecker,
                },
                byDepartment: deptStats,
                total: totalStudents + totalFaculty + totalHOD + totalODChecker,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// GET /api/admin/users — List all users (with optional filters)
// ============================================================
router.get('/users', adminAuth, async (req, res) => {
    try {
        const { role, department, sort = 'name', order = 'asc' } = req.query;
        const query = {};
        if (role) query.role = role;
        if (department) query.department = department;

        const sortOrder = order === 'desc' ? -1 : 1;
        const users = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires')
            .sort({ [sort]: sortOrder });

        res.json({ success: true, users, count: users.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// POST /api/admin/users — Add a new user (admin only)
// ============================================================
router.post('/users', adminAuth, async (req, res) => {
    try {
        const { name, email, password, role, department, ...extraFields } = req.body;

        if (!name || !email || !password || !role) {
            return res.status(400).json({
                success: false,
                message: 'Name, email, password, and role are required.',
            });
        }

        const validRoles = ['student', 'faculty', 'hod', 'od_checker'];
        if (!validRoles.includes(role)) {
            return res.status(400).json({ success: false, message: 'Invalid role.' });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const existing = await User.findOne({ email: normalizedEmail });
        if (existing) {
            return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role,
            department: department ? department.trim() : '',
            ...extraFields,
        });

        const userObj = newUser.toObject();
        delete userObj.password;
        delete userObj.refreshToken;

        res.status(201).json({ success: true, user: userObj, message: 'User created successfully.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// DELETE /api/admin/users/batch — Remove multiple users (admin only)
// Must be registered before /users/:id, otherwise "batch" is
// captured as an :id and rejected as an invalid ObjectId.
// ============================================================
router.delete('/users/batch', adminAuth, async (req, res) => {
    try {
        const { ids } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ success: false, message: 'No user IDs provided.' });
        }

        // Validate all IDs are valid MongoDB ObjectIds
        const invalidIds = ids.filter(id => !/^[0-9a-fA-F]{24}$/.test(id));
        if (invalidIds.length > 0) {
            return res.status(400).json({ success: false, message: 'Invalid user ID(s) provided.' });
        }

        const result = await User.deleteMany({ _id: { $in: ids } });

        res.json({
            success: true,
            message: `${result.deletedCount} user(s) removed successfully.`,
            deletedCount: result.deletedCount,
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// DELETE /api/admin/users/:id — Remove a user (admin only)
// ============================================================
router.delete('/users/:id', adminAuth, async (req, res) => {
    try {
        if (!/^[0-9a-fA-F]{24}$/.test(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID.' });
        }
        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }
        res.json({ success: true, message: `User ${user.email} removed successfully.` });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ============================================================
// GET /api/admin/export — Export user list as CSV
// ============================================================
router.get('/export', adminAuth, async (req, res) => {
    try {
        const { sort = 'name', order = 'asc', role } = req.query;
        const query = {};
        if (role) query.role = role;

        const sortOrder = order === 'desc' ? -1 : 1;
        const users = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires -__v')
            .sort({ [sort]: sortOrder });

        // Build CSV
        const headers = [
            'id', 'name', 'email', 'role', 'department',
            'registerNo', 'year', 'phone', 'parentPhone',
            'address', 'guardianName', 'guardianPhone', 'subject',
        ];

        const rows = users.map((u) => [
            u._id,
            `"${(u.name || '').replace(/"/g, '""')}"`,
            `"${(u.email || '').replace(/"/g, '""')}"`,
            `"${u.role || ''}"`,
            `"${u.department || ''}"`,
            `"${u.registerNo || ''}"`,
            `"${u.year || ''}"`,
            `"${u.phone || ''}"`,
            `"${u.parentPhone || ''}"`,
            `"${(u.address || '').replace(/"/g, '""')}"`,
            `"${(u.guardianName || '').replace(/"/g, '""')}"`,
            `"${u.guardianPhone || ''}"`,
            `"${u.subject || ''}"`,
        ]);

        const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="users-${new Date().toISOString().split('T')[0]}.csv"`);
        res.send(csv);
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
