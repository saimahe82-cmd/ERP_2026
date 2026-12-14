const StudentExtra = require('../models/StudentExtra');
const { canAccessStudent } = require('../utils/access');

const ALLOWED_UPDATE_FIELDS = [
    'section', 'year', 'department', 'phone', 'address',
    'guardianName', 'guardianPhone', 'accommodation', 'vertical'
];

// Admin-owned identity fields. Students can view them but must not be able to
// overwrite them through the self-service profile endpoint. Staff keep their
// existing edit access via the Student 360° / user endpoints.
const OWNER_LOCKED_FIELDS = ['registerNo', 'year', 'department'];

// Sensitive fields that only the record owner (the student themselves) can see
const SENSITIVE_FIELDS = [
    'personalEmail', 'dob',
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

exports.getExtra = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.updateExtra = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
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
            ? Object.keys(StudentExtra.schema.paths).filter(k =>
                !['_id', 'email', '__v', 'createdAt', 'updatedAt', ...OWNER_LOCKED_FIELDS].includes(k))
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
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// Shared with student360Controller so both strip exactly the same fields.
exports.SENSITIVE_FIELDS = SENSITIVE_FIELDS;
