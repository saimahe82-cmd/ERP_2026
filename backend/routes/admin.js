const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const StudentExtra = require('../models/StudentExtra');
const AuditLog = require('../models/AuditLog');
const { adminLoginLimiter } = require('../utils/rateLimits');
const { validate } = require('../middleware/validate');
const schemas = require('../validation/schemas');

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
router.post('/login', adminLoginLimiter, validate(schemas.adminLogin), (req, res) => {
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
        console.error('Unhandled API error:', err);
        return res.status(500).json({ success: false, message: 'Internal server error.' });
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
                    _id: { $ifNull: ['$department', 'Unassigned'] },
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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
});

// ============================================================
// GET /api/admin/audit-logs — Recent security-relevant changes
// ============================================================
router.get('/audit-logs', adminAuth, async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
        const query = {};
        if (req.query.entityId) query.entityId = String(req.query.entityId).slice(0, 128);
        if (req.query.actor) query.actorEmail = String(req.query.actor).toLowerCase().slice(0, 255);

        const logs = await AuditLog.find(query).sort({ createdAt: -1 }).limit(limit).lean();
        res.json({ success: true, logs, count: logs.length });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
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
        const sortable = ['name', 'email', 'role', 'department', 'year', 'createdAt'];
        const sortField = sortable.includes(sort) ? sort : 'name';
        const users = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires')
            .sort({ [sortField]: sortOrder });

        res.json({ success: true, users, count: users.length });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
});

// ============================================================
// POST /api/admin/users — Add a new user (admin only)
// ============================================================
router.post('/users', adminAuth, validate(schemas.adminCreateUser), async (req, res) => {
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

        // Only these extra profile fields may come from the request: spreading
        // the whole body would let a caller set internal fields such as
        // failedLoginAttempts or passwordResetToken.
        const EXTRA_FIELDS = ['registerNo', 'year', 'phone', 'parentPhone', 'accommodation',
            'vertical', 'address', 'guardianName', 'guardianPhone', 'subject', 'leaveBalance'];
        const extra = {};
        for (const key of EXTRA_FIELDS) {
            if (extraFields[key] !== undefined) extra[key] = extraFields[key];
        }

        const newUser = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role,
            department: department ? department.trim() : '',
            ...extra,
        });

        const userObj = newUser.toObject();
        delete userObj.password;
        delete userObj.refreshToken;

        res.status(201).json({ success: true, user: userObj, message: 'User created successfully.' });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
});

// ============================================================
// POST /api/admin/users/bulk — Create many users from a CSV upload
// (admin only). Rows are validated with the same rules as single create;
// valid rows are created, invalid/duplicate rows are reported back one by
// one so the admin can fix just those lines and re-upload.
// ============================================================
const BULK_ROLES = ['student', 'faculty', 'hod', 'od_checker'];
const BULK_OPTIONAL_FIELDS = ['department', 'registerNo', 'year', 'phone', 'parentPhone', 'accommodation',
    'vertical', 'address', 'guardianName', 'guardianPhone', 'subject', 'className', 'section', 'admissionNo'];
const BULK_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/users/bulk', adminAuth, async (req, res) => {
    try {
        const rows = Array.isArray(req.body?.users) ? req.body.users : [];
        if (!rows.length || rows.length > 500) {
            return res.status(400).json({ success: false, message: 'Send between 1 and 500 user rows.' });
        }

        const text = (v) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim());
        const emails = rows.map((r) => text(r?.email).toLowerCase()).filter(Boolean);
        const existing = emails.length
            ? new Set((await User.find({ email: { $in: [...new Set(emails)] } }).select('email').lean()).map((u) => u.email))
            : new Set();

        const seenInFile = new Set();
        const created = [];
        const failed = [];

        for (let i = 0; i < rows.length; i += 1) {
            const row = rows[i] || {};
            const rowNo = i + 2; // CSV line number including the header row
            const fail = (email, reason) => failed.push({ row: rowNo, email: email || '', reason });
            const name = text(row.name);
            const email = text(row.email).toLowerCase();
            const password = typeof row.password === 'string' ? row.password : '';
            const role = text(row.role).toLowerCase();

            if (!name || !email || !password || !role) { fail(email, 'Name, email, password and role are required.'); continue; }
            if (!BULK_EMAIL_RE.test(email)) { fail(email, 'Invalid email address.'); continue; }
            if (password.length < 8) { fail(email, 'Password must be at least 8 characters.'); continue; }
            if (!BULK_ROLES.includes(role)) { fail(email, `Invalid role "${role}". Use student, faculty, hod or od_checker.`); continue; }
            if (seenInFile.has(email)) { fail(email, 'Duplicate email within the uploaded file.'); continue; }
            seenInFile.add(email);
            if (existing.has(email)) { fail(email, 'An account with this email already exists.'); continue; }

            const extra = {};
            for (const key of BULK_OPTIONAL_FIELDS) {
                const value = text(row[key]);
                if (value) extra[key] = value;
            }
            const newUser = await User.create({
                name,
                email,
                password: await bcrypt.hash(password, 10),
                role,
                ...extra,
            });
            created.push({ id: newUser._id, name: newUser.name, email: newUser.email, role: newUser.role });
        }

        res.json({
            success: true,
            created: created.length,
            failed,
            users: created,
            message: `Created ${created.length} user(s); ${failed.length} row(s) failed.`,
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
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
        const sortable = ['name', 'email', 'role', 'department', 'year', 'createdAt'];
        const sortField = sortable.includes(sort) ? sort : 'name';
        const users = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires -__v')
            .sort({ [sortField]: sortOrder });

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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
});

// ============================================================
// ============================================================
// GET /api/admin/students/export — Export student details (CSV or PDF)
// Admin-token only (adminAuth), so there are no per-role branches here:
// an admin may export any student, optionally filtered by department.
// ============================================================
router.get('/students/export', adminAuth, async (req, res) => {
    try {
        const { format = 'csv', department, single, id } = req.query;

        if (single && id) {
            if (!/^[0-9a-fA-F]{24}$/.test(id)) {
                return res.status(400).json({ success: false, message: 'Invalid student ID.' });
            }
            const student = await User.findById(id).select('-password -refreshToken -passwordResetToken -passwordResetExpires');
            if (!student) return res.status(404).json({ success: false, message: 'Student not found.' });

            const extra = await StudentExtra.findOne({ email: student.email });
            const data = mergeStudentData(student, extra);
            return format === 'pdf'
                ? exportStudentPDF(req, res, [data])
                : exportStudentCSV(req, res, [data]);
        }

        const query = { role: 'student', deletedAt: null };
        if (department) query.department = department;

        let students = await User.find(query).select('-password -refreshToken -passwordResetToken -passwordResetExpires');

        // Fetch StudentExtra for each student
        const studentEmails = students.map(s => s.email.toLowerCase());
        const extras = await StudentExtra.find({ email: { $in: studentEmails } });

        const studentData = students.map(s => {
            const extra = extras.find(e => e.email.toLowerCase() === s.email.toLowerCase());
            return mergeStudentData(s, extra);
        });

        // Format export
        if (format === 'pdf') {
            return exportStudentPDF(req, res, studentData);
        } else {
            return exportStudentCSV(req, res, studentData);
        }
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
});

function mergeStudentData(user, extra) {
    const base = {
        id: user._id,
        name: user.name || '',
        email: user.email || '',
        role: user.role || '',
        department: user.department || '',
        registerNo: user.registerNo || '',
        year: user.year || '',
        phone: user.phone || '',
        address: user.address || '',
        guardianName: user.guardianName || '',
        guardianPhone: user.guardianPhone || '',
        subject: user.subject || '',
    };

    if (!extra) return base;

    const extraFields = {
        section: extra.section || '',
        cgpa: extra.cgpa || '',
        attendance: extra.attendance || '',
        bloodGroup: extra.bloodGroup || '',
        parentName: extra.parentName || '',
        parentPhone: extra.parentPhone || '',
        fatherName: extra.fatherName || '',
        fatherPhone: extra.fatherPhone || '',
        fatherOccupation: extra.fatherOccupation || '',
        fatherIncome: extra.fatherIncome || '',
        motherName: extra.motherName || '',
        motherPhone: extra.motherPhone || '',
        motherOccupation: extra.motherOccupation || '',
        motherIncome: extra.motherIncome || '',
        siblings: extra.siblings || [],
        caste: extra.caste || '',
        community: extra.community || '',
        sslcSchool: extra.sslcSchool || '',
        sslcPlace: extra.sslcPlace || '',
        sslcGained: extra.sslcGained || '',
        sslcTotal: extra.sslcTotal || '',
        hscSchool: extra.hscSchool || '',
        hscPlace: extra.hscPlace || '',
        hscGained: extra.hscGained || '',
        hscTotal: extra.hscTotal || '',
        diplomaSchool: extra.diplomaSchool || '',
        diplomaPlace: extra.diplomaPlace || '',
        diplomaGained: extra.diplomaGained || '',
        diplomaTotal: extra.diplomaTotal || '',
        diplomaApplicable: extra.diplomaApplicable || '',
        currentSemester: extra.currentSemester || '',
        semesterGPAs: extra.semesterGPAs || {},
        leetcode: extra.leetcode || '',
        linkedin: extra.linkedin || '',
        github: extra.github || '',
        notes: extra.notes || '',
        vertical: extra.vertical || '',
        // certifications is complex object; store summary
        certifications: extra.certifications ? JSON.stringify(extra.certifications) : '',
        events: extra.events || [],
        internships: extra.internships || [],
        publications: extra.publications || [],
    };

    return { ...base, ...extraFields };
}

function exportStudentCSV(req, res, studentData) {
    const headers = [
        'id', 'name', 'email', 'role', 'department', 'registerNo', 'year',
        'phone', 'address', 'guardianName', 'guardianPhone', 'subject',
        'section', 'cgpa', 'attendance', 'bloodGroup',
        'parentName', 'parentPhone', 'fatherName', 'fatherPhone', 'fatherOccupation', 'fatherIncome',
        'motherName', 'motherPhone', 'motherOccupation', 'motherIncome',
        'siblings', 'caste', 'community',
        'sslcSchool', 'sslcPlace', 'sslcGained', 'sslcTotal',
        'hscSchool', 'hscPlace', 'hscGained', 'hscTotal',
        'diplomaSchool', 'diplomaPlace', 'diplomaGained', 'diplomaTotal', 'diplomaApplicable',
        'currentSemester', 'leetcode', 'linkedin', 'github', 'notes', 'vertical',
        'certifications', 'events', 'internships', 'publications',
    ];

    const rows = studentData.map((s) => [
        s.id,
        `"${(s.name || '').replace(/"/g, '""')}"`,
        `"${(s.email || '').replace(/"/g, '""')}"`,
        `"${s.role || ''}"`,
        `"${s.department || ''}"`,
        `"${s.registerNo || ''}"`,
        `"${s.year || ''}"`,
        `"${s.phone || ''}"`,
        `"${s.address || ''}"`,
        `"${s.guardianName || ''}"`,
        `"${s.guardianPhone || ''}"`,
        `"${s.subject || ''}"`,
        `"${s.section || ''}"`,
        `"${s.cgpa || ''}"`,
        `"${s.attendance || ''}"`,
        `"${s.bloodGroup || ''}"`,
        `"${s.parentName || ''}"`,
        `"${s.parentPhone || ''}"`,
        `"${s.fatherName || ''}"`,
        `"${s.fatherPhone || ''}"`,
        `"${s.fatherOccupation || ''}"`,
        `"${s.fatherIncome || ''}"`,
        `"${s.motherName || ''}"`,
        `"${s.motherPhone || ''}"`,
        `"${s.motherOccupation || ''}"`,
        `"${s.motherIncome || ''}"`,
        // siblings as comma-separated string
        `"${(Array.isArray(s.siblings) ? s.siblings.join(', ') : '')}"`,
        `"${s.caste || ''}"`,
        `"${s.community || ''}"`,
        `"${s.sslcSchool || ''}"`,
        `"${s.sslcPlace || ''}"`,
        `"${s.sslcGained || ''}"`,
        `"${s.sslcTotal || ''}"`,
        `"${s.hscSchool || ''}"`,
        `"${s.hscPlace || ''}"`,
        `"${s.hscGained || ''}"`,
        `"${s.hscTotal || ''}"`,
        `"${s.diplomaSchool || ''}"`,
        `"${s.diplomaPlace || ''}"`,
        `"${s.diplomaGained || ''}"`,
        `"${s.diplomaTotal || ''}"`,
        `"${s.diplomaApplicable || ''}"`,
        `"${s.currentSemester || ''}"`,
        `"${s.leetcode || ''}"`,
        `"${s.linkedin || ''}"`,
        `"${s.github || ''}"`,
        `"${s.notes || ''}"`,
        `"${s.vertical || ''}"`,
        `"${s.certifications || ''}"`,
        `"${Array.isArray(s.events) ? s.events.join(', ') : ''}"`,
        `"${Array.isArray(s.internships) ? s.internships.join(', ') : ''}"`,
        `"${Array.isArray(s.publications) ? s.publications.join(', ') : ''}"`,
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="students-${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csv);
}

function exportStudentPDF(req, res, studentData) {
    // Simple PDF generation using base64-encoded text approach
    // In a production app, you'd use a library like jsPDF or pdfkit
    // For now, return a simple text-based PDF indication
    const pdfContent = generateSimplePDF(studentData);
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="students-${new Date().toISOString().split('T')[0]}.pdf"`);
    res.send(pdfContent);
}

function generateSimplePDF(studentData) {
    // This is a placeholder: returns a simple text buffer
    // A real implementation would use pdfkit or jsDOM + jsPDF
    const lines = [];
    lines.push('NANDHA ENGINEERING COLLEGE');
    lines.push('STUDENT DETAILS EXPORT');
    lines.push('========================');
    lines.push('Generated: ' + new Date().toLocaleString());
    lines.push('');
    
    studentData.forEach((s, i) => {
        lines.push(`--- Student ${i + 1} ---`);
        lines.push(`Name: ${s.name}`);
        lines.push(`Email: ${s.email}`);
        lines.push(`Role: ${s.role}`);
        lines.push(`Department: ${s.department}`);
        lines.push(`Register No: ${s.registerNo}`);
        lines.push(`Year: ${s.year}`);
        lines.push(`Phone: ${s.phone}`);
        lines.push(`Address: ${s.address}`);
        lines.push(`Guardian Name: ${s.guardianName}`);
        lines.push(`Guardian Phone: ${s.guardianPhone}`);
        lines.push(`Subject: ${s.subject}`);
        lines.push(`Section: ${s.section}`);
        lines.push(`CGPA: ${s.cgpa}`);
        lines.push(`Attendance: ${s.attendance}`);
        lines.push(`Blood Group: ${s.bloodGroup}`);
        lines.push(`Parent Name: ${s.parentName}`);
        lines.push(`Parent Phone: ${s.parentPhone}`);
        lines.push(`Father Name: ${s.fatherName}`);
        lines.push(`Father Phone: ${s.fatherPhone}`);
        lines.push(`Father Occupation: ${s.fatherOccupation}`);
        lines.push(`Father Income: ${s.fatherIncome}`);
        lines.push(`Mother Name: ${s.motherName}`);
        lines.push(`Mother Phone: ${s.motherPhone}`);
        lines.push(`Mother Occupation: ${s.motherOccupation}`);
        lines.push(`Mother Income: ${s.motherIncome}`);
        lines.push(`Siblings: ${Array.isArray(s.siblings) ? s.siblings.join(', ') : ''}`);
        lines.push(`Caste: ${s.caste}`);
        lines.push(`Community: ${s.community}`);
        lines.push(`SSLc School: ${s.sslcSchool}`);
        lines.push(`SSLc Place: ${s.sslcPlace}`);
        lines.push(`SSLc Gained: ${s.sslcGained}`);
        lines.push(`SSLc Total: ${s.sslcTotal}`);
        lines.push(`HSC School: ${s.hscSchool}`);
        lines.push(`HSC Place: ${s.hscPlace}`);
        lines.push(`HSC Gained: ${s.hscGained}`);
        lines.push(`HSC Total: ${s.hscTotal}`);
        lines.push(`Diploma School: ${s.diplomaSchool}`);
        lines.push(`Diploma Place: ${s.diplomaPlace}`);
        lines.push(`Diploma Gained: ${s.diplomaGained}`);
        lines.push(`Diploma Total: ${s.diplomaTotal}`);
        lines.push(`Diploma Applicable: ${s.diplomaApplicable}`);
        lines.push(`Current Semester: ${s.currentSemester}`);
        lines.push(`LeetCode: ${s.leetcode}`);
        lines.push(`LinkedIn: ${s.linkedin}`);
        lines.push(`GitHub: ${s.github}`);
        lines.push(`Notes: ${s.notes}`);
        lines.push(`Vertical: ${s.vertical}`);
        lines.push(`Certifications: ${s.certifications}`);
        lines.push(`Events: ${Array.isArray(s.events) ? s.events.join(', ') : ''}`);
        lines.push(`Internships: ${Array.isArray(s.internships) ? s.internships.join(', ') : ''}`);
        lines.push(`Publications: ${Array.isArray(s.publications) ? s.publications.join(', ') : ''}`);
        lines.push('');
    });

    // Return a simple text that will be served as PDF
    // In real app, this would be proper PDF binary
    return Buffer.from(lines.join('\n'), 'utf-8');
}

module.exports = router;
