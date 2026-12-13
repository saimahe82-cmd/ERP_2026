const StudentFee = require('../models/StudentFee');
const User = require('../models/User');
const { canAccessStudent } = require('../utils/access');

// Amounts live in the database only; the app never writes StudentFee docs.
// Total is always derived here so a stored hostelFee on a day-scholar record
// can never inflate what the student is shown.
function enrich(record) {
    if (!record) return null;
    const obj = record.toObject ? record.toObject() : { ...record };
    obj.hostelFee = obj.isHosteller ? obj.hostelFee || 0 : 0;
    obj.totalPayable = (obj.tuitionFee || 0) + obj.hostelFee;
    return obj;
}

// GET /api/fees/student/:email — the student's own fee record(s), newest
// year first. No record yet is a normal state (fees not entered in the
// database), returned as an empty list rather than an error.
exports.getStudentFee = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot view this student.' });
        }

        const student = await User.findOne({ email, role: 'student' })
            .select('name email className section admissionNo registerNo')
            .lean();
        if (!student) return res.status(404).json({ success: false, message: 'Student not found.' });

        const records = await StudentFee.find({ studentEmail: email }).sort({ academicYear: -1, createdAt: -1 }).lean();
        res.json({
            success: true,
            data: {
                student,
                records: records.map(enrich),
            },
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.enrich = enrich;
