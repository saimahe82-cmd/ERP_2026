const User = require('../models/User');
const StudentExtra = require('../models/StudentExtra');
const LeaveRequest = require('../models/LeaveRequest');
const Attendance = require('../models/Attendance');
const StudentFee = require('../models/StudentFee');
const { canAccessStudent } = require('../utils/access');
const { summarize } = require('./attendanceController');

const SAFE_USER_PROJECTION = '-password -refreshToken -passwordResetToken -passwordResetExpires -failedLoginAttempts -lockUntil -tokenVersion';

// Mirrors SENSITIVE_FIELDS in studentExtraController: staff viewing a
// student's 360 must not receive the owner's private family/academic detail.
const SENSITIVE_FIELDS = [
    'personalEmail', 'dob', 'caste', 'community',
    'fatherName', 'fatherPhone', 'fatherOccupation', 'fatherIncome',
    'motherName', 'motherPhone', 'motherOccupation', 'motherIncome',
    'siblings', 'sslcSchool', 'sslcPlace', 'sslcGained', 'sslcTotal',
    'hscSchool', 'hscPlace', 'hscGained', 'hscTotal',
    'diplomaSchool', 'diplomaPlace', 'diplomaGained', 'diplomaTotal', 'diplomaApplicable',
    'currentSemester', 'semesterGPAs',
    'events', 'internships', 'publications', 'certifications',
    'leetcode', 'linkedin', 'github', 'notes', 'bloodGroup', 'gender',
];

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/student-360/:email — everything known about one student in one
// response. Modules not built yet (attendance ledger, fees, transport,
// sports, exams) return an explicit placeholder so the frontend template
// is stable when those steps land.
exports.getStudent360 = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot view this student.' });
        }

        const profile = await User.findOne({ email, role: 'student' }).select(SAFE_USER_PROJECTION).lean();
        if (!profile) return res.status(404).json({ success: false, message: 'Student not found.' });

        const extraDoc = await StudentExtra.findOne({ email }).lean();
        const extra = extraDoc || {};
        if (!access.isOwner) {
            for (const field of SENSITIVE_FIELDS) delete extra[field];
        }

        const recentLeaves = await LeaveRequest.find({ studentEmail: email })
            .select('type leaveType fromDate toDate status reason appliedAt')
            .sort({ appliedAt: -1 })
            .limit(20)
            .lean();
        const allStatuses = await LeaveRequest.find({ studentEmail: email }).select('status').lean();
        const leaveSummary = {
            total: allStatuses.length,
            approved: allStatuses.filter((r) => r.status === 'approved').length,
            pending: allStatuses.filter((r) => r.status === 'pending').length,
            rejected: allStatuses.filter((r) => r.status === 'rejected').length,
        };

        const feeDoc = await StudentFee.findOne({ studentEmail: email }).sort({ academicYear: -1, createdAt: -1 }).lean();
        const fees = feeDoc ? {
            academicYear: feeDoc.academicYear,
            tuitionFee: feeDoc.tuitionFee || 0,
            isHosteller: !!feeDoc.isHosteller,
            hostelFee: feeDoc.isHosteller ? (feeDoc.hostelFee || 0) : 0,
            totalPayable: (feeDoc.tuitionFee || 0) + (feeDoc.isHosteller ? (feeDoc.hostelFee || 0) : 0),
        } : null;

        const attendanceRecords = await Attendance.find({ studentEmail: email })
            .select('date status remark markedBy')
            .sort({ date: -1 })
            .limit(500)
            .lean();

        res.json({
            success: true,
            data: {
                profile,
                extra,
                academic: {
                    cgpa: extra.cgpa || '',
                    attendance: extra.attendance || '',
                    semesterGPAs: extra.semesterGPAs || {},
                },
                attendanceRegister: {
                    summary: summarize(attendanceRecords),
                    recent: attendanceRecords.slice(0, 10),
                },
                leaveHistory: { summary: leaveSummary, recent: recentLeaves },
                achievements: {
                    events: extra.events || [],
                    internships: extra.internships || [],
                    publications: extra.publications || [],
                    patents: extra.patents || [],
                },
                // Amounts come from the database only (seedStudentFees.js);
                // transport/sports/exams are later steps.
                fees,
                transport: null,
                sports: null,
                exams: null,
            },
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

const STUDENT_LIST_FIELDS = 'name email registerNo admissionNo className section year department phone';

// GET /api/student-360?q=&className= — staff directory of students they may
// see (faculty: proctees/class students; HOD: own department). Students use
// GET /:email for themselves instead.
exports.listStudents = async (req, res) => {
    try {
        const query = { role: 'student' };

        if (req.user.role === 'faculty') {
            const faculty = await User.findById(req.user.id).select('proctees students').lean();
            const emails = [...new Set([...(faculty?.proctees || []), ...(faculty?.students || [])].map((e) => String(e).toLowerCase()))];
            if (!emails.length) return res.json({ success: true, students: [] });
            query.email = { $in: emails };
        } else if (req.user.role === 'hod') {
            const hod = await User.findById(req.user.id).select('department').lean();
            if (hod?.department) query.department = new RegExp(`^${escapeRegex(hod.department)}$`, 'i');
        }

        if (req.query.className) query.className = new RegExp(`^${escapeRegex(req.query.className)}$`, 'i');
        if (req.query.q) {
            const rx = new RegExp(escapeRegex(req.query.q), 'i');
            query.$and = [{ $or: [{ name: rx }, { email: rx }, { registerNo: rx }, { admissionNo: rx }] }];
        }

        const students = await User.find(query)
            .select(STUDENT_LIST_FIELDS)
            .sort({ name: 1 })
            .limit(100)
            .lean();
        res.json({ success: true, students });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};
