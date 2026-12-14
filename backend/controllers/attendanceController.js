const Attendance = require('../models/Attendance');
const User = require('../models/User');
const { canAccessStudent } = require('../utils/access');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value) {
    if (!DATE_RE.test(String(value || ''))) return false;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Percentage over marked school days; approved leave is excluded from both.
// late counts as attended, half_day as half.
function summarize(records) {
    const summary = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0, totalMarked: records.length, percentage: null };
    for (const r of records) {
        if (summary[r.status] !== undefined) summary[r.status] += 1;
    }
    const countable = summary.present + summary.absent + summary.late + summary.half_day;
    summary.percentage = countable === 0
        ? null
        : Math.round(((summary.present + summary.late + summary.half_day * 0.5) / countable) * 1000) / 10;
    return summary;
}

// Students the requester may mark/view: faculty -> proctees + class students,
// HOD -> own department. Mirrors the student-360 directory rule.
async function accessibleStudents(req, { className, section } = {}) {
    const query = { role: 'student' };
    if (req.user.role === 'faculty') {
        const faculty = await User.findById(req.user.id).select('proctees students').lean();
        const emails = [...new Set([...(faculty?.proctees || []), ...(faculty?.students || [])].map((e) => String(e).toLowerCase()))];
        if (!emails.length) return [];
        query.email = { $in: emails };
    } else if (req.user.role === 'hod') {
        const hod = await User.findById(req.user.id).select('department').lean();
        if (hod?.department) query.department = new RegExp(`^${escapeRegex(hod.department)}$`, 'i');
    }
    if (className) query.className = new RegExp(`^${escapeRegex(className)}$`, 'i');
    if (section) query.section = new RegExp(`^${escapeRegex(section)}$`, 'i');
    return User.find(query).select('name email className section registerNo admissionNo').sort({ name: 1 }).lean();
}

// POST /api/attendance { date, entries: [{ studentEmail, status, remark? }] }
// Upserts one register day; re-marking the same date corrects the entry.
exports.markAttendance = async (req, res) => {
    try {
        const { date, entries } = req.body;
        if (!isValidDate(date)) {
            return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
        }
        if (!Array.isArray(entries) || entries.length === 0 || entries.length > 200) {
            return res.status(400).json({ success: false, message: 'Send between 1 and 200 attendance entries.' });
        }
        for (const entry of entries) {
            if (!entry?.studentEmail || !Attendance.STATUSES.includes(entry.status)) {
                return res.status(400).json({ success: false, message: `Each entry needs a studentEmail and a status of: ${Attendance.STATUSES.join(', ')}.` });
            }
        }

        // Every marked student must be one the requester may access.
        const students = await accessibleStudents(req);
        const allowed = new Set(students.map((s) => s.email));
        const byEmail = new Map(students.map((s) => [s.email, s]));
        for (const entry of entries) {
            if (!allowed.has(String(entry.studentEmail).toLowerCase())) {
                return res.status(403).json({ success: false, message: `Access denied. ${entry.studentEmail} is not a student you can mark.` });
            }
        }

        const results = [];
        for (const entry of entries) {
            const email = String(entry.studentEmail).toLowerCase();
            const student = byEmail.get(email);
            const record = await Attendance.findOneAndUpdate(
                { studentEmail: email, date },
                {
                    $set: {
                        status: entry.status,
                        remark: typeof entry.remark === 'string' ? entry.remark.trim() : '',
                        markedBy: String(req.user.email || '').toLowerCase(),
                        className: student?.className || '',
                        section: student?.section || '',
                    },
                },
                { new: true, upsert: true, runValidators: true }
            );
            results.push(record);
        }
        res.json({ success: true, date, marked: results.length, records: results });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// GET /api/attendance/register?date=&className=&section= — today's register
// with any existing marks merged in, ready for the marking page.
exports.getRegister = async (req, res) => {
    try {
        const date = req.query.date || new Date().toISOString().slice(0, 10);
        if (!isValidDate(date)) {
            return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
        }
        const students = await accessibleStudents(req, { className: req.query.className, section: req.query.section });
        const records = await Attendance.find({ date, studentEmail: { $in: students.map((s) => s.email) } }).lean();
        const byEmail = new Map(records.map((r) => [r.studentEmail, r]));
        res.json({
            success: true,
            date,
            students: students.map((s) => ({ ...s, attendance: byEmail.get(s.email) || null })),
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// GET /api/attendance/student/:email?from=&to= — one student's register
// history (own record, or a student the requester may access).
exports.getStudentAttendance = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot view this student.' });
        }
        const filter = { studentEmail: email };
        if (isValidDate(req.query.from)) filter.date = { $gte: req.query.from };
        if (isValidDate(req.query.to)) filter.date = { ...filter.date, $lte: req.query.to };

        const records = await Attendance.find(filter).sort({ date: -1 }).limit(500).lean();
        res.json({ success: true, studentEmail: email, summary: summarize(records), records });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// DELETE /api/attendance/:id — correct a mistaken mark (same access rule).
exports.deleteAttendance = async (req, res) => {
    try {
        const record = await Attendance.findById(req.params.id);
        if (!record) return res.status(404).json({ success: false, message: 'Attendance record not found.' });
        const access = await canAccessStudent(req.user, record.studentEmail);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot change this record.' });
        }
        await record.deleteOne();
        res.json({ success: true, message: 'Attendance record deleted.' });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.summarize = summarize;
exports.accessibleStudents = accessibleStudents;
