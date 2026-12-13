const User = require('../models/User');

// Empty departments never match. Without this an account with no department
// would compare equal to another unassigned account and see their records.
function isSameDepartment(first, second) {
    const a = String(first || '').trim().toLowerCase();
    const b = String(second || '').trim().toLowerCase();
    return Boolean(a && b && a === b);
}

/**
 * Single source of truth for "may this requester see this student's records?".
 * Used by the student-extra endpoints and by private file downloads so both
 * apply exactly the same ownership, proctor/class-faculty and department rules.
 */
async function canAccessStudent(user, targetEmail) {
    const requesterEmail = (user.email || '').toLowerCase();
    const targetEmailLower = String(targetEmail || '').toLowerCase();

    // Owner can always access their own record
    if (requesterEmail && requesterEmail === targetEmailLower) return { allowed: true, isOwner: true };

    const requesterRole = user.role;

    // OD checker cannot access other students' records
    if (requesterRole === 'od_checker') return { allowed: false, isOwner: false };

    // Fetch the requester's full record to check department / associations
    const requester = await User.findById(user.id);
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

    // HOD: can access students and faculty in their department. Faculty-owned
    // records (faculty leave/OD and R&D submissions) are part of the same
    // department scope, so the attachment behind them must open too.
    if (requesterRole === 'hod') {
        const targetUser = await User.findOne({ email: targetEmailLower, role: { $in: ['student', 'faculty'] } });
        if (!targetUser) return { allowed: false, isOwner: false };
        if (isSameDepartment(targetUser.department, requester.department)) {
            return { allowed: true, isOwner: false };
        }
        return { allowed: false, isOwner: false };
    }

    // Any other role (e.g., student trying to access another student)
    return { allowed: false, isOwner: false };
}

module.exports = { canAccessStudent, isSameDepartment };
