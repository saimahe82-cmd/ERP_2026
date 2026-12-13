const User = require('../models/User');
const bcrypt = require('bcryptjs');
const { canAccessStudent, isSameDepartment } = require('../utils/access');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

// Never serialize credentials or password-reset secrets to API clients.
const SAFE_USER_PROJECTION = '-password -refreshToken -passwordResetToken -passwordResetExpires';

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

exports.getUsers = async (req, res) => {
    try {
        // Faculty and HODs only need people from their own department. An
        // account with no department is rejected instead of seeing everyone.
        const requester = await User.findById(req.user.id).select('department').lean();
        const requesterDepartment = (requester?.department || '').trim();
        if (!requesterDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const query = {
            department: new RegExp(`^${escapeRegex(requesterDepartment)}$`, 'i'),
        };
        const allUsers = await User.find(query).select(SAFE_USER_PROJECTION);
        res.json({ success: true, users: allUsers });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getUserByEmail = async (req, res) => {
    try {
        const targetEmail = req.params.email.toLowerCase();
        // Every role goes through the same rule: own profile, a student you are
        // assigned to, or (for an HOD) someone in your department. Without this
        // any signed-in user could read the whole directory by email.
        const access = await canAccessStudent(req.user, targetEmail);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot view this profile.' });
        }
        const user = await User.findOne({ email: targetEmail }).select(SAFE_USER_PROJECTION);
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, user });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getProctorForStudent = async (req, res) => {
    try {
        const studentEmail = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, studentEmail);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. This student is not assigned to you.' });
        }
        const proctor = await User.findOne({
            role: 'faculty',
            proctees: { $elemMatch: { $regex: new RegExp(`^${escapeRegex(studentEmail)}$`, 'i') } }
        }).select(SAFE_USER_PROJECTION);
        if (!proctor) return res.json({ success: true, user: null });
        res.json({ success: true, user: proctor });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getClassFacultyForStudent = async (req, res) => {
    try {
        const studentEmail = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, studentEmail);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. This student is not assigned to you.' });
        }
        const faculty = await User.findOne({
            role: 'faculty',
            students: { $elemMatch: { $regex: new RegExp(`^${escapeRegex(studentEmail)}$`, 'i') } }
        }).select(SAFE_USER_PROJECTION);
        if (!faculty) return res.json({ success: true, user: null });
        res.json({ success: true, user: faculty });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const isSelf = req.user.id === id;
        const isStaff = ['faculty', 'hod'].includes(req.user.role);

        const existingUser = await User.findById(id);
        if (!existingUser) return res.status(404).json({ success: false, message: 'User not found.' });

        if (!isSelf) {
            if (!isStaff) {
                return res.status(403).json({ success: false, message: 'Access denied. You can only update your own profile.' });
            }
            // Same rule as the file and student-record endpoints: a faculty
            // member may only edit their proctees / class students, an HOD only
            // students of their own department.
            const access = await canAccessStudent(req.user, existingUser.email);
            if (!access.allowed) {
                return res.status(403).json({ success: false, message: 'Access denied. This student is not assigned to you.' });
            }
            // Email is both the login identifier and the password-reset
            // destination, so staff must not change someone else's address.
            if (req.body.email !== undefined) {
                return res.status(403).json({ success: false, message: 'Only an administrator can change another user\'s email.' });
            }
        }

        // Department is assigned by an administrator, never by the account
        // owner: a self-service change would let an HOD switch into another
        // department and read its records.
        const ALLOWED_FIELDS = ['name', 'email', 'phone', 'parentPhone', 'accommodation', 'vertical', 'address', 'guardianName', 'guardianPhone', 'subject', 'registerNo', 'year', 'className', 'section', 'admissionNo'];
        if (isStaff) ALLOWED_FIELDS.push('leaveBalance');
        // Password changes only for the account owner, never for someone else.
        if (isSelf) ALLOWED_FIELDS.push('password');
        if (isSelf && existingUser.role === 'faculty') ALLOWED_FIELDS.push('proctees', 'students');

        const updates = {};
        for (const key of ALLOWED_FIELDS) {
            if (req.body[key] !== undefined) {
                updates[key] = req.body[key];
            }
        }
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, message: 'No valid fields to update.' });
        }

        // Student lists are emails. Only add a student from the same department;
        // removing one always works, so a moved student can be cleaned up.
        for (const key of ['proctees', 'students']) {
            if (updates[key] === undefined) continue;
            if (!Array.isArray(updates[key])) {
                return res.status(400).json({ success: false, message: `${key} must be a list of emails.` });
            }
            const next = updates[key].map((e) => String(e || '').trim().toLowerCase()).filter(Boolean);
            const current = (existingUser[key] || []).map((e) => String(e).toLowerCase());
            const additions = next.filter((e) => !current.includes(e));

            if (additions.length > 0) {
                const facultyDept = (existingUser.department || '').trim();
                const students = await User.find({ email: { $in: additions }, role: 'student' }).select('email department');
                const found = new Set(students.map((s) => s.email.toLowerCase()));
                const missing = additions.filter((e) => !found.has(e));
                if (missing.length > 0) {
                    return res.status(400).json({ success: false, message: `Not a student account: ${missing.join(', ')}` });
                }
                if (facultyDept) {
                    const wrongDept = students.filter((s) => (s.department || '').toLowerCase() !== facultyDept.toLowerCase());
                    if (wrongDept.length > 0) {
                        return res.status(403).json({ success: false, message: `Cannot add a student from another department: ${wrongDept.map((s) => s.email).join(', ')}` });
                    }
                }
            }
            updates[key] = next;
        }

        if (updates.email) {
            const normalizedEmail = String(updates.email).trim().toLowerCase();
            if (!EMAIL_REGEX.test(normalizedEmail)) {
                return res.status(400).json({ success: false, message: 'Invalid email format.' });
            }
            const emailTaken = await User.findOne({ email: normalizedEmail, _id: { $ne: id } }).select('_id');
            if (emailTaken) {
                return res.status(409).json({ success: false, message: 'That email is already in use by another account.' });
            }
            updates.email = normalizedEmail;
            // The token carries the old address; force one fresh login so the
            // session and the stored email cannot drift apart.
            if (normalizedEmail !== String(existingUser.email).toLowerCase()) {
                updates.tokenVersion = (existingUser.tokenVersion || 0) + 1;
            }
        }
        if (updates.password) {
            if (!PASSWORD_REGEX.test(updates.password)) {
                return res.status(400).json({ success: false, message: 'Password must be at least 8 characters with uppercase, lowercase, and number.' });
            }
            updates.password = await bcrypt.hash(updates.password, 10);
            // Changing the password ends every existing session.
            updates.tokenVersion = (existingUser.tokenVersion || 0) + 1;
        }

        const user = await User.findByIdAndUpdate(id, updates, { new: true }).select(SAFE_USER_PROJECTION);
        res.json({ success: true, user });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.linkStudentByEmail = async (req, res) => {
    try {
        const { email, facultyEmail, type } = req.body;
        if (!email || !facultyEmail) {
            return res.status(400).json({ success: false, message: 'Student email and faculty email are required.' });
        }
        if (!['proctee', 'student'].includes(type)) {
            return res.status(400).json({ success: false, message: 'Type must be either "proctee" or "student".' });
        }
        if (!EMAIL_REGEX.test(email) || !EMAIL_REGEX.test(facultyEmail)) {
            return res.status(400).json({ success: false, message: 'Invalid email format.' });
        }
        if (facultyEmail.toLowerCase() !== req.user.email.toLowerCase()) {
            return res.status(403).json({ success: false, message: 'You can only link students to your own account.' });
        }

        const studentEmail = email.trim().toLowerCase();
        const student = await User.findOne({ email: studentEmail });
        if (!student) return res.status(404).json({ success: false, message: 'No student with that Mail ID' });
        if (student.role !== 'student') return res.status(400).json({ success: false, message: 'This email is not associated with a student account.' });

        const faculty = await User.findOne({ email: facultyEmail.toLowerCase() });
        if (!faculty) return res.status(404).json({ success: false, message: 'Faculty record not found.' });

        if (!student.department || !faculty.department) {
            return res.status(405).json({ success: false, message: 'Department information is missing. Please update your profile with a department before adding students.' });
        }
        if (student.department.toLowerCase() !== faculty.department.toLowerCase()) {
            return res.status(403).json({ success: false, message: `Cannot add student from a different department. Your department: ${faculty.department}, Student's department: ${student.department}.` });
        }

        const listKey = type === 'proctee' ? 'proctees' : 'students';
        const currentList = faculty[listKey] || [];

        if (currentList.includes(student.email)) {
            return res.status(409).json({ success: false, message: `This student is already in your ${type} list.` });
        }

        await User.findByIdAndUpdate(faculty._id, { [listKey]: [...currentList, student.email] });
        res.json({ success: true, user: student });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getStudentsForFaculty = async (req, res) => {
    try {
        const { facultyEmail, type } = req.params;
        if (!['proctees', 'students'].includes(type)) {
            return res.status(400).json({ success: false, message: 'Type must be either "proctees" or "students".' });
        }
        const isSelf = facultyEmail.toLowerCase() === req.user.email.toLowerCase();
        const isHod = req.user.role === 'hod';
        if (!isSelf && !isHod) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only view your own student list.' });
        }

        const faculty = await User.findOne({ email: facultyEmail.toLowerCase() });
        if (!faculty) return res.status(404).json({ success: false, message: 'Faculty not found.' });

        // An HOD may only inspect faculty from their own department.
        if (isHod && !isSelf) {
            const hod = await User.findById(req.user.id).select('department').lean();
            if (!isSameDepartment(hod?.department, faculty.department)) {
                return res.status(403).json({ success: false, message: 'Access denied. This faculty member is not from your department.' });
            }
        }

        const listKey = type === 'proctees' ? 'proctees' : 'students';
        const emails = faculty[listKey] || [];
        const students = await User.find({ email: { $in: emails.map(e => e.toLowerCase()) } }).select(SAFE_USER_PROJECTION);

        res.json({ success: true, students });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getUsersByDepartment = async (req, res) => {
    try {
        const hod = await User.findById(req.user.id);
        if (!hod) return res.status(404).json({ success: false, message: 'HOD not found.' });
        const hodDepartment = (hod?.department || '').trim().toLowerCase();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }

        const [students, faculty] = await Promise.all([
            User.find({ role: 'student', department: { $regex: new RegExp(`^${escapeRegex(hodDepartment)}$`, 'i') } })
                .select(SAFE_USER_PROJECTION)
                .sort({ name: 1 }),
            User.find({ role: 'faculty', department: { $regex: new RegExp(`^${escapeRegex(hodDepartment)}$`, 'i') } })
                .select(SAFE_USER_PROJECTION)
                .sort({ name: 1 }),
        ]);

        res.json({
            success: true,
            department: hodDepartment,
            students,
            faculty,
            counts: {
                students: students.length,
                faculty: faculty.length,
            },
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getAllStudents = async (req, res) => {
    try {
        const { year } = req.query;
        const hod = await User.findById(req.user.id).select('department').lean();
        const hodDepartment = (hod?.department || '').trim();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }

        const query = {
            role: 'student',
            // An HOD only ever sees their own department, whatever the query asks for.
            department: new RegExp(`^${escapeRegex(hodDepartment)}$`, 'i'),
        };
        if (year) query.year = year;

        const students = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires -__v')
            .sort({ year: 1, name: 1 });
        res.json({ success: true, students, count: students.length });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getAllFaculty = async (req, res) => {
    try {
        const hod = await User.findById(req.user.id).select('department').lean();
        const hodDepartment = (hod?.department || '').trim();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }

        const query = {
            role: 'faculty',
            department: new RegExp(`^${escapeRegex(hodDepartment)}$`, 'i'),
        };

        const faculty = await User.find(query)
            .select('-password -refreshToken -passwordResetToken -passwordResetExpires -__v')
            .sort({ name: 1 });
        res.json({ success: true, faculty, count: faculty.length });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};
