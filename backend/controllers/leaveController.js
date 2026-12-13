const LeaveRequest = require('../models/LeaveRequest');
const User = require('../models/User');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { canAccessStudent } = require('../utils/access');
const { computeStatus } = require('../utils/leaveStatus');
const fs = require('fs');
const path = require('path');


function getPagination(req) {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    return { page, limit, skip: (page - 1) * limit };
}

// Department codes are stored as short codes with inconsistent casing ("CSE", "cse"),
// so HOD lookups must match case-insensitively instead of by exact string.
function departmentFilter(department) {
    const value = String(department || '').trim();
    if (!value) return null;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped}$`, 'i');
}

// Persist the audit trail instead of only writing it to stdout, where it was
// lost on every restart. A failed audit write must not fail the user action.
function auditLog(action, requestId, userEmail, details, actorRole = '') {
    const entry = {
        action,
        entity: 'LeaveRequest',
        entityId: String(requestId),
        actorEmail: String(userEmail || ''),
        actorRole,
        details: details || '',
    };
    console.log(`[AUDIT] ${new Date().toISOString()} | Action: ${action} | Request: ${requestId} | User: ${userEmail} | Details: ${details || 'none'}`);
    AuditLog.create(entry).catch((err) => {
        console.error('[AUDIT] Unable to persist audit entry:', err.message);
    });
}

exports.addRequest = async (req, res) => {
    try {
        const data = req.body;
        const user = req.user;

        // Name and email are taken from the signed-in account, so the body only
        // has to carry the leave details.
        if (!data.fromDate || !data.toDate) {
            return res.status(400).json({ success: false, message: 'From date and to date are required.' });
        }
        if (new Date(data.fromDate) > new Date(data.toDate)) {
            return res.status(400).json({ success: false, message: 'From date cannot be after to date.' });
        }

        const sanitize = (str) => (typeof str === 'string' ? str.trim() : str);

        // The requester's own address is the only one accepted, so a body cannot
        // file a request in another student's name.
        const studentEmail = String(user.email || '').toLowerCase();
        if (!studentEmail) {
            return res.status(400).json({ success: false, message: 'Your account has no email address.' });
        }
        // A faculty member filing their own leave goes straight to the HOD.
        const selfService = user.role === 'faculty';

        const proctor = await User.findOne({
            role: 'faculty',
            proctees: { $elemMatch: { $regex: new RegExp(`^${studentEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
        });
        const classFaculty = await User.findOne({
            role: 'faculty',
            students: { $elemMatch: { $regex: new RegExp(`^${studentEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
        });

        const isEvent = (data.odType || data.odTypeLabel || '').toLowerCase().includes('event');

        // R&D detail fields are optional and only meaningful for R&D submissions,
        // but accepting them here keeps a single create path for every request.
        const rndDetailFields = [
            'journalName', 'issn', 'impactFactor', 'volumeIssueYear', 'doi',
            'conferenceName', 'organizedBy', 'venue', 'isbn',
            'patentTitle', 'applicationNo', 'filingDate', 'patentStatus',
            'fundingAgency', 'sanctionedAmount', 'duration',
        ];
        const rndDetails = {};
        rndDetailFields.forEach(field => {
            const value = sanitize(data[field]);
            if (value !== undefined && value !== null && value !== '') rndDetails[field] = value;
        });
        if (Array.isArray(data.indexedIn)) {
            rndDetails.indexedIn = data.indexedIn.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim());
        }
        if (data.date) rndDetails.conferenceDate = sanitize(data.date);

        const newReq = await LeaveRequest.create({
            studentName: sanitize(user.name || data.studentName),
            studentEmail: studentEmail,
            requesterRole: user.role === 'faculty' ? 'faculty' : 'student',
            registerNo: sanitize(data.registerNo || user.registerNo || user.email),
            type: sanitize(data.type || 'Leave Request'),
            leaveType: data.leaveType || 'personal',
            fromDate: data.fromDate,
            toDate: data.toDate,
            reason: sanitize(data.reason || ''),
            status: 'pending',
            proctorEmail: proctor?.email || null,
            classFacultyEmail: classFaculty?.email || null,
            // Approval flags always start pending: a client must never be able
            // to pre-approve its own request.
            proctorStatus: 'pending',
            classFacultyStatus: 'pending',
            hodStatus: 'pending',
            facultyStatus: selfService ? 'approved' : 'pending',
            checkerStatus: isEvent ? 'pending' : 'not_required',
            odType: data.odType || null,
            odTypeLabel: data.odTypeLabel || null,
            paperTitle: data.paperTitle || null,
            teamMembers: data.teamMembers || null,
            // File paths are only ever set by the authenticated upload routes,
            // never by the request body.
            file: null,
            eventName: sanitize(data.eventName || null),
            collegeName: sanitize(data.collegeName || null),
            activityType: data.activityType || null,
            title: sanitize(data.title || null),
            domain: sanitize(data.domain || null),
            abstract: sanitize(data.abstract || null),
            ...rndDetails,
            document: null,
            documentName: data.documentName ? sanitize(data.documentName) : null,
            orderCopy: null,
            alterations: data.alterations || [],
            medicalCertificate: data.medicalCertificate || null,
            odProof: null,
            odProofLocation: null,
            odProofUploadedAt: null,
            odCertificate: null,
            odPrize: null,
            appliedAt: new Date(),
        });

        await Notification.create({
            userId: studentEmail,
            message: `Your ${newReq.type} request from ${data.fromDate} to ${data.toDate} has been submitted.`,
            type: 'info',
        });

        // Float the new student leave request onto the proctor / class faculty dashboards
        if (proctor?.email && proctor.email !== classFaculty?.email) {
            await Notification.create({
                userId: proctor.email,
                message: `New ${newReq.type} request from ${studentEmail} (${data.fromDate} to ${data.toDate}) awaits your approval.`,
                type: 'info',
            });
        }
        if (classFaculty?.email && classFaculty.email !== proctor?.email) {
            await Notification.create({
                userId: classFaculty.email,
                message: `New ${newReq.type} request from ${studentEmail} (${data.fromDate} to ${data.toDate}) awaits your approval.`,
                type: 'info',
            });
        }

        auditLog('CREATE', newReq.id, user.email, `Created ${newReq.type} request`);
        res.status(201).json({ success: true, request: newReq });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getRequestsByStudent = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req);
        let email = req.query.email || req.user.email;

        if (req.user.role === 'student') {
            if (String(email).toLowerCase() !== String(req.user.email).toLowerCase()) {
                return res.status(403).json({ success: false, message: 'Access denied. You can only view your own requests.' });
            }
        } else {
            // Staff may read a student's requests only when that student is
            // theirs to see (proctee, class student, or own department).
            const access = await canAccessStudent(req.user, email);
            if (!access.allowed) {
                return res.status(403).json({ success: false, message: 'Access denied. You cannot view this student\'s requests.' });
            }
        }

        email = email.toLowerCase();
        const total = await LeaveRequest.countDocuments({ studentEmail: email, deletedAt: null });
        const requests = await LeaveRequest.find({ studentEmail: email, deletedAt: null })
            .sort({ appliedAt: -1 })
            .skip(skip)
            .limit(limit);

        res.json({ success: true, requests, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getMyStats = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

        const requests = await LeaveRequest.find({ studentEmail: user.email, deletedAt: null });
        const approved = requests.filter(r => r.status === 'approved').length;
        const approvedLeaves = requests.filter(r => r.status === 'approved' && r.leaveType !== 'od').length;
        const pending = requests.filter(r => r.status === 'pending').length;
        const rejected = requests.filter(r => r.status === 'rejected').length;

        res.json({
            success: true,
            stats: {
                balance: Math.max(0, (user.leaveBalance || 12) - approvedLeaves),
                approved,
                pending,
                rejected,
            }
        });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getPendingFacultyRequests = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req);
        const facultyEmail = req.user.email.toLowerCase();
        const query = {
            $or: [
                { proctorEmail: facultyEmail, proctorStatus: 'pending' },
                { classFacultyEmail: facultyEmail, classFacultyStatus: 'pending', $or: [{ proctorStatus: 'approved' }, { proctorEmail: null }] },
                { proctorEmail: null, classFacultyEmail: null, facultyStatus: 'pending' },
            ],
            deletedAt: null,
        };
        const total = await LeaveRequest.countDocuments(query);
        const requests = await LeaveRequest.find(query).sort({ appliedAt: -1 }).skip(skip).limit(limit);
        res.json({ success: true, requests, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getPendingHodRequests = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req);
        const hod = await User.findById(req.user.id);
        const hodDepartment = (hod?.department || '').trim().toLowerCase();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const query = {
            hodStatus: 'pending',
            $or: [
                { classFacultyStatus: 'approved' },
                { classFacultyEmail: null, facultyStatus: 'approved' }
            ],
            deletedAt: null,
        };
        const departmentUsers = await User.find({ department: departmentFilter(hodDepartment) }).distinct('email');
        query.studentEmail = { $in: departmentUsers };
        const requests = await LeaveRequest.find(query).sort({ appliedAt: -1 });
        const filtered = requests.filter(r => {
            if (r.leaveType === 'od' && (r.odType || r.odTypeLabel || '').toLowerCase().includes('event')) {
                return r.checkerStatus === 'approved';
            }
            return true;
        });
        const total = filtered.length;
        const paginated = filtered.slice(skip, skip + limit);
        res.json({ success: true, requests: paginated, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getAllRequests = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req);
        const { requesterRole, status, type } = req.query;
        const hod = await User.findById(req.user.id);
        const hodDepartment = (hod?.department || '').trim().toLowerCase();
        const isChecker = req.user.role === 'od_checker';
        if (!isChecker && !hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const query = { deletedAt: null };

        // If requesterRole filter is provided, use it; otherwise default to department-based filtering
        if (requesterRole && ['student', 'faculty'].includes(requesterRole)) {
            query.requesterRole = requesterRole;
        }

        if (status && ['pending', 'approved', 'rejected'].includes(status)) {
            query.status = status;
        }
        if (type) {
            query.leaveType = type;
        }

        // An OD checker only needs event ODs, from every department. HOD and
        // faculty stay scoped to their own department.
        if (isChecker) query.leaveType = 'od';

        // Department-based filtering for HOD and faculty. Users without a
        // department are not silently included: that would expose the requests
        // of every unassigned account to every HOD.
        if (!isChecker) {
            const departmentUsers = await User.find({ department: departmentFilter(hodDepartment) }).distinct('email');
            query.studentEmail = { $in: departmentUsers };
        }

        const total = await LeaveRequest.countDocuments(query);
        const requests = await LeaveRequest.find(query).sort({ appliedAt: -1 }).skip(skip).limit(limit);
        res.json({ success: true, requests, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.facultyApproveLocal = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        const isProctor = existing.proctorEmail?.toLowerCase() === user.email.toLowerCase();
        const isClassFaculty = existing.classFacultyEmail?.toLowerCase() === user.email.toLowerCase();
        // A request with no assigned proctor or class faculty is shown to every
        // faculty member (see getPendingFacultyRequests), so any of them may act.
        const isUnassigned = !existing.proctorEmail && !existing.classFacultyEmail;
        if (!isProctor && !isClassFaculty && !isUnassigned) {
            return res.status(403).json({ success: false, message: 'Access denied. You are not the proctor or class faculty for this request.' });
        }

        const updated = await LeaveRequest.findByIdAndUpdate(id, {
            proctorStatus: 'approved',
            classFacultyStatus: 'approved',
            facultyStatus: 'approved',
        }, { new: true });

        // HOD approval is still required; faculty approval does not finish the
        // workflow on its own.
        const status = computeStatus(updated);
        updated.status = status;
        await updated.save();

        await Notification.create({
            userId: updated.studentEmail,
            message: `Your ${updated.type} request has been approved by faculty and forwarded to the HOD.`,
            type: 'info',
        });

        auditLog('APPROVE_LOCAL', id, user.email, 'Fully approved by faculty');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.facultyForwardToHod = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        const isProctor = existing.proctorEmail?.toLowerCase() === user.email.toLowerCase();
        const isClassFaculty = existing.classFacultyEmail?.toLowerCase() === user.email.toLowerCase();
        // A request with no assigned proctor or class faculty is shown to every
        // faculty member (see getPendingFacultyRequests), so any of them may act.
        const isUnassigned = !existing.proctorEmail && !existing.classFacultyEmail;
        if (!isProctor && !isClassFaculty && !isUnassigned) {
            return res.status(403).json({ success: false, message: 'Access denied. You are not the proctor or class faculty for this request.' });
        }

        let updates = {};
        let message = '';

        if (isProctor && existing.proctorStatus === 'pending') {
            updates.proctorStatus = 'approved';
            if (!existing.classFacultyEmail || isClassFaculty) {
                updates.classFacultyStatus = 'approved';
                updates.facultyStatus = 'approved';
                message = `Your ${existing.type} request approved by Proctor and moved to HOD.`;
            } else {
                message = `Your ${existing.type} request approved by Proctor and moved to Class Faculty.`;
            }
        } else if (isClassFaculty && existing.classFacultyStatus === 'pending') {
            updates.classFacultyStatus = 'approved';
            updates.facultyStatus = 'approved';
            message = `Your ${existing.type} request approved by Class Faculty and moved to HOD.`;
        } else if (!existing.proctorEmail) {
            updates.facultyStatus = 'approved';
            message = `Your ${existing.type} request approved by faculty and moved to HOD.`;
        }

        const updated = await LeaveRequest.findByIdAndUpdate(id, updates, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        updated.status = computeStatus(updated);
        await updated.save();

        if (message) {
            await Notification.create({
                userId: updated.studentEmail,
                message,
                type: 'info',
            });
        }

        auditLog('FORWARD_TO_HOD', id, user.email, message);
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.facultyReject = async (req, res) => {
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        const isProctor = existing.proctorEmail?.toLowerCase() === user.email.toLowerCase();
        const isClassFaculty = existing.classFacultyEmail?.toLowerCase() === user.email.toLowerCase();
        // A request with no assigned proctor or class faculty is shown to every
        // faculty member (see getPendingFacultyRequests), so any of them may act.
        const isUnassigned = !existing.proctorEmail && !existing.classFacultyEmail;
        if (!isProctor && !isClassFaculty && !isUnassigned) {
            return res.status(403).json({ success: false, message: 'Access denied. You are not the proctor or class faculty for this request.' });
        }

        if (!reason || !reason.trim()) {
            return res.status(400).json({ success: false, message: 'A rejection reason is required.' });
        }

        let updates = {};
        if (isProctor) {
            updates.proctorStatus = 'rejected';
        } else if (isClassFaculty) {
            updates.classFacultyStatus = 'rejected';
        }
        updates.facultyStatus = 'rejected';
        updates.rejectionReason = reason.trim();

        const updated = await LeaveRequest.findByIdAndUpdate(id, updates, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        updated.status = computeStatus(updated);
        await updated.save();

        const rejectMessage = reason?.trim()
            ? `Your ${updated.type} request has been REJECTED by faculty. Reason: ${reason.trim()}`
            : `Your ${updated.type} request has been REJECTED by faculty.`;

        await Notification.create({
            userId: updated.studentEmail,
            message: rejectMessage,
            type: 'error',
        });

        auditLog('REJECT', id, user.email, reason?.trim() || 'Rejected by faculty');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.hodAction = async (req, res) => {
    try {
        const { id } = req.params;
        const { action, remarks } = req.body;

        if (!['approved', 'rejected'].includes(action)) {
            return res.status(400).json({ success: false, message: 'Action must be either "approved" or "rejected".' });
        }

        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        // An HOD acts only on requests from their own department. An HOD with no
        // department is rejected rather than being allowed to act on everything.
        const hod = await User.findById(req.user.id).select('department').lean();
        const hodDepartment = (hod?.department || '').trim().toLowerCase();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const owner = await User.findOne({ email: existing.studentEmail }).select('department').lean();
        const ownerDepartment = (owner?.department || '').trim().toLowerCase();
        if (!ownerDepartment || ownerDepartment !== hodDepartment) {
            return res.status(403).json({ success: false, message: 'Access denied. This request is not from your department.' });
        }

        const update = { hodStatus: action };
        if (action === 'rejected') {
            const reason = typeof remarks === 'string' ? remarks.trim() : '';
            update.rejectionReason = reason || 'Rejected by HOD';
        }
        const updated = await LeaveRequest.findByIdAndUpdate(id, update, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        updated.status = computeStatus(updated);
        await updated.save();

        await Notification.create({
            userId: updated.studentEmail,
            message: `Your ${updated.type} request has been ${action} by HOD.${action === 'rejected' && updated.rejectionReason ? ` Reason: ${updated.rejectionReason}` : ''}`,
            type: action === 'approved' ? 'success' : 'error',
        });

        auditLog('HOD_ACTION', id, req.user.email, `HOD ${action} request`);
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.uploadOdProof = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        if (existing.studentEmail.toLowerCase() !== user.email.toLowerCase()) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only upload proof for your own requests.' });
        }

        let filePath = null;
        if (req.file) {
            filePath = `/uploads/od-proofs/${req.file.filename}`;
        }

        // The client sends { lat, lng } JSON. Drop anything that is not valid
        // JSON so the stored value always maps back to a usable location.
        let location = req.body.location || null;
        if (typeof location === 'string') {
            try { JSON.parse(location); } catch { location = null; }
        }

        const updates = {
            odProof: filePath || req.body.file || null,
            odProofLocation: location,
            odProofUploadedAt: new Date().toISOString(),
            odCertificate: req.body.certificate || null,
            odPrize: req.body.prize || null,
        };

        const updated = await LeaveRequest.findByIdAndUpdate(id, updates, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        auditLog('UPLOAD_OD_PROOF', id, user.email, 'Uploaded OD proof');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.uploadMedicalCertificate = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        if (existing.studentEmail.toLowerCase() !== user.email.toLowerCase()) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only upload certificates for your own requests.' });
        }

        let filePath = null;
        if (req.file) {
            filePath = `/uploads/medical-certificates/${req.file.filename}`;
        }

        const updates = {
            medicalCertificate: filePath || req.body.file || null,
            medicalCertificateUploadedAt: new Date().toISOString(),
        };

        const updated = await LeaveRequest.findByIdAndUpdate(id, updates, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        auditLog('UPLOAD_MEDICAL_CERT', id, user.email, 'Uploaded medical certificate');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// Faculty OD approval order copy. Only the requester may attach it, and only to
// one of their own On-Duty requests.
exports.uploadOrderCopy = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        if (existing.studentEmail.toLowerCase() !== String(user.email).toLowerCase()) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only upload an order copy for your own request.' });
        }
        if (existing.leaveType !== 'od') {
            return res.status(400).json({ success: false, message: 'An order copy can only be attached to an On-Duty request.' });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file received.' });
        }

        const updated = await LeaveRequest.findByIdAndUpdate(id, {
            orderCopy: `/uploads/order-copies/${req.file.filename}`,
            orderCopyName: req.file.originalname,
            orderCopyUploadedAt: new Date().toISOString(),
        }, { new: true });

        auditLog('UPLOAD_ORDER_COPY', id, user.email, 'Uploaded OD order copy');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

// R&D proof document (PDF). Same ownership rule as the order copy.
exports.uploadRndDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });

        if (existing.studentEmail.toLowerCase() !== String(user.email).toLowerCase()) {
            return res.status(403).json({ success: false, message: 'Access denied. You can only upload a document for your own submission.' });
        }
        if (existing.leaveType !== 'rnd') {
            return res.status(400).json({ success: false, message: 'A document can only be attached to an R&D submission.' });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file received.' });
        }

        const updated = await LeaveRequest.findByIdAndUpdate(id, {
            document: `/uploads/rnd-documents/${req.file.filename}`,
            documentName: req.file.originalname,
            documentUploadedAt: new Date().toISOString(),
        }, { new: true });

        auditLog('UPLOAD_RND_DOCUMENT', id, user.email, 'Uploaded R&D proof document');
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getFacultyList = async (req, res) => {
    try {
        const hod = await User.findById(req.user.id);
        const hodDepartment = (hod?.department || '').trim().toLowerCase();
        if (!hodDepartment) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const query = {
            role: { $in: ['faculty', 'od_checker'] },
            department: departmentFilter(hodDepartment),
        };
        const faculty = await User.find(query)
            .select('name email department subject')
            .sort({ name: 1 });
        res.json({ success: true, faculty });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.getOverdueOdProofs = async (req, res) => {
    try {
        const { page, limit, skip } = getPagination(req);
        const now = new Date();
        // Same department scope as the request list: otherwise every faculty
        // member sees every department's missing OD proofs.
        const requester = await User.findById(req.user.id).select('department').lean();
        const department = (requester?.department || '').trim().toLowerCase();
        if (!department) {
            return res.status(403).json({ success: false, message: 'Your account has no department assigned. Contact an administrator.' });
        }
        const departmentUsers = await User.find({ department: departmentFilter(department) }).distinct('email');
        const query = {
            $or: [
                { type: 'On-Duty' },
                { type: 'od' },
            ],
            status: 'approved',
            odProof: null,
            deletedAt: null,
            studentEmail: { $in: departmentUsers },
        };
        const requests = await LeaveRequest.find(query);
        const overdue = requests.filter(leaveReq => {
            const endDate = new Date(leaveReq.toDate);
            endDate.setHours(23, 59, 59, 999);
            return now > endDate;
        });
        const total = overdue.length;
        const paginated = overdue.slice(skip, skip + limit);
        res.json({ success: true, requests: paginated, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.checkerAction = async (req, res) => {
    try {
        const { id } = req.params;
        const { checkerStatus } = req.body;

        if (!['approved', 'rejected'].includes(checkerStatus)) {
            return res.status(400).json({ success: false, message: 'Checker status must be either "approved" or "rejected".' });
        }

        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });
        const isEventOd = (existing.odType || existing.odTypeLabel || '').toLowerCase().includes('event');
        if (!isEventOd) {
            return res.status(400).json({ success: false, message: 'Only event OD requests need verification.' });
        }

        const updated = await LeaveRequest.findByIdAndUpdate(id, { checkerStatus }, { new: true });
        if (!updated) return res.status(404).json({ success: false, message: 'Request not found.' });

        // The HOD may already have approved while verification was pending, so
        // re-derive the final status now that the checker has acted.
        updated.status = computeStatus(updated);
        await updated.save();

        await Notification.create({
            userId: updated.studentEmail,
            message: `Your Event OD has been ${checkerStatus} by the Verification Officer.`,
            type: checkerStatus === 'approved' ? 'success' : 'error',
        });

        auditLog('CHECKER_ACTION', id, req.user.email, `Checker ${checkerStatus} request`);
        res.json({ success: true, request: updated });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};

exports.deleteRequest = async (req, res) => {
    try {
        const { id } = req.params;
        const user = req.user;
        const existing = await LeaveRequest.findById(id);
        if (!existing) return res.status(404).json({ success: false, message: 'Request not found.' });
        if (existing.deletedAt) return res.status(400).json({ success: false, message: 'Request has already been deleted.' });

        const isOwner = existing.studentEmail.toLowerCase() === String(user.email).toLowerCase();
        if (!isOwner) {
            // Staff may delete only what they are allowed to see: their proctees,
            // their class students, or students of their own department.
            const access = await canAccessStudent(user, existing.studentEmail);
            if (!access.allowed) {
                return res.status(403).json({ success: false, message: 'Access denied. You can only delete your own requests.' });
            }
        }

        // Soft delete first, so a failed file cleanup cannot lose the record.
        existing.deletedAt = new Date();
        await existing.save();

        // Clean up associated files
        const filesToDelete = [];
        if (existing.medicalCertificate) filesToDelete.push(existing.medicalCertificate);
        if (existing.odProof && existing.odProof.startsWith('/uploads/')) filesToDelete.push(existing.odProof);
        if (existing.odCertificate) filesToDelete.push(existing.odCertificate);

        for (const filePath of filesToDelete) {
            try {
                const fullPath = path.join(__dirname, '..', filePath);
                if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
            } catch (e) {
                console.warn(`Failed to delete file: ${filePath}`, e.message);
            }
        }

        auditLog('DELETE', id, user.email, 'Soft deleted request');
        res.json({ success: true });
    } catch (err) {
        console.error('Unhandled API error:', err);
        res.status(500).json({ success: false, message: 'Internal server error.' });
    }
};
