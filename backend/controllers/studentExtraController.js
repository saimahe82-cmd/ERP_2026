const StudentExtra = require('../models/StudentExtra');
const User = require('../models/User');

const ALLOWED_UPDATE_FIELDS = [
    'section', 'year', 'department', 'phone', 'address',
    'guardianName', 'guardianPhone', 'accommodation', 'vertical'
];

// Sensitive fields that only the record owner (the student themselves) can see
const SENSITIVE_FIELDS = [
    'caste', 'community',
    'fatherName', 'fatherPhone', 'fatherOccupation', 'fatherIncome',
    'motherName', 'motherPhone', 'motherOccupation', 'motherIncome',
    'siblings',
    'sslcSchool', 'sslcPlace', 'sslcGained', 'sslcTotal',
    'hscSchool', 'hscPlace', 'hscGained', 'hscTotal',
    'diplomaSchool', 'diplomaPlace', 'diplomaGained', 'diplomaTotal', 'diplomaApplicable',
    'currentSemester', 'semesterGPAs',
    'events', 'internships', 'publications',
    'certifications', 'leetcode', 'linkedin', 'github', 'notes',
    'bloodGroup', 'gender',
];

function stripSensitiveFields(doc, isOwner) {
    if (!doc || isOwner) return doc;
    const obj = doc.toObject ? doc.toObject() : { ...doc };
    for (const field of SENSITIVE_FIELDS) {
        delete obj[field];
    }
    return obj;
}

async function canAccessStudent(req, targetEmail) {
    const requesterEmail = req.user.email.toLowerCase();
    const targetEmailLower = targetEmail.toLowerCase();

    // Owner can always access their own record
    if (requesterEmail === targetEmailLower) return { allowed: true, isOwner: true };

    const requesterRole = req.user.role;

    // OD checker cannot access other students' records
    if (requesterRole === 'od_checker') return { allowed: false, isOwner: false };

    // Fetch the requester's full record to check department / associations
    const requester = await User.findById(req.user.id);
    if (!requester) return { allowed: false, isOwner: false };

    // Faculty: can access their proctees and class students
    if (requesterRole === 'faculty') {
        const proctees = (requester.proctees || []).map(e => e.toLowerCase());
        const students = (requester.students || []).map(e => e.toLowerCase());
        if (proctees.includes(targetEmailLower) || students.includes(targetEmailLower)) {
            return { allowed: true, isOwner: false };
        }
        return { allowed: false, isOwner: false };
    }

    // HOD: can access students in their department
    if (requesterRole === 'hod') {
        const targetStudent = await User.findOne({ email: targetEmailLower, role: 'student' });
        if (!targetStudent) return { allowed: false, isOwner: false };
        const targetDept = (targetStudent.department || '').toLowerCase();
        const hodDept = (requester.department || '').toLowerCase();
        if (targetDept && hodDept && targetDept === hodDept) {
            return { allowed: true, isOwner: false };
        }
        return { allowed: false, isOwner: false };
    }

    // Any other role (e.g., student trying to access another student)
    return { allowed: false, isOwner: false };
}

exports.getExtra = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only view your own record.' });
        }

        const extra = await StudentExtra.findOne({ email });
        if (!extra) {
            return res.json({ success: true, data: null });
        }

        // Strip sensitive fields if the requester is not the record owner
        const safeData = stripSensitiveFields(extra, access.isOwner);
        res.json({ success: true, data: safeData });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateExtra = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only update your own record.' });
        }

        // Non-owners cannot update sensitive fields
        if (!access.isOwner) {
            const sensitiveInBody = SENSITIVE_FIELDS.some(f => req.body[f] !== undefined);
            if (sensitiveInBody) {
                return res.status(403).json({
                    success: false,
                    message: 'Access denied. You cannot update sensitive personal fields.',
                });
            }
        }

        const updates = {};
        const allowedFields = access.isOwner
            ? Object.keys(StudentExtra.schema.paths).filter(k => k !== '_id' && k !== 'email' && k !== '__v')
            : ALLOWED_UPDATE_FIELDS;

        for (const key of allowedFields) {
            if (req.body[key] !== undefined) {
                updates[key] = req.body[key];
            }
        }
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, message: 'No valid fields to update.' });
        }

        const extra = await StudentExtra.findOneAndUpdate(
            { email },
            { $set: updates },
            { new: true, upsert: true }
        );
        res.json({ success: true, data: extra });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};
