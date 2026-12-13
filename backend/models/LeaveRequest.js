const mongoose = require('mongoose');

// Approval flags may take exactly these values. Keeping them in one place stops
// a typo such as "aproved" from silently stalling a request forever.
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];
const CHECKER_STATUSES = [...APPROVAL_STATUSES, 'not_required'];

const leaveRequestSchema = new mongoose.Schema({
    studentName: { type: String, required: true },
    studentEmail: { type: String, required: true, lowercase: true },
    requesterRole: { type: String, enum: ['student', 'faculty'], default: 'student' },
    registerNo: { type: String, default: '' },
    type: { type: String, default: 'Leave Request' },
    leaveType: { type: String, default: 'personal' },
    // Stored as real dates so range queries, sorting and overdue checks work.
    fromDate: { type: Date },
    toDate: { type: Date },
    reason: { type: String, default: '' },
    status: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    proctorEmail: { type: String, default: null },
    classFacultyEmail: { type: String, default: null },
    proctorStatus: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    classFacultyStatus: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    hodStatus: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    facultyStatus: { type: String, enum: APPROVAL_STATUSES, default: 'pending' },
    checkerStatus: { type: String, enum: CHECKER_STATUSES, default: 'not_required' },
    odType: { type: String, default: null },
    odTypeLabel: { type: String, default: null },
    paperTitle: { type: String, default: null },
    teamMembers: { type: String, default: null },
    file: { type: String, default: null },
    eventName: { type: String, default: null },
    collegeName: { type: String, default: null },
    activityType: { type: String, default: null },
    title: { type: String, default: null },
    domain: { type: String, default: null },
    abstract: { type: String, default: null },
    // R&D submission details, grouped by activity type.
    journalName: { type: String, default: null },
    issn: { type: String, default: null },
    indexedIn: { type: [String], default: [] },
    impactFactor: { type: String, default: null },
    volumeIssueYear: { type: String, default: null },
    doi: { type: String, default: null },
    conferenceName: { type: String, default: null },
    organizedBy: { type: String, default: null },
    venue: { type: String, default: null },
    conferenceDate: { type: String, default: null },
    isbn: { type: String, default: null },
    patentTitle: { type: String, default: null },
    applicationNo: { type: String, default: null },
    filingDate: { type: String, default: null },
    patentStatus: { type: String, default: null },
    fundingAgency: { type: String, default: null },
    sanctionedAmount: { type: String, default: null },
    duration: { type: String, default: null },
    // Uploaded R&D proof (PDF).
    document: { type: String, default: null },
    documentName: { type: String, default: null },
    documentUploadedAt: { type: String, default: null },
    // Faculty OD approval order copy.
    orderCopy: { type: String, default: null },
    orderCopyName: { type: String, default: null },
    orderCopyUploadedAt: { type: String, default: null },
    alterations: [{ type: mongoose.Schema.Types.Mixed }],
    medicalCertificate: { type: String, default: null },
    medicalCertificateUploadedAt: { type: String, default: null },
    odProof: { type: String, default: null },
    odProofLocation: { type: String, default: null },
    odProofUploadedAt: { type: String, default: null },
    odCertificate: { type: String, default: null },
    odPrize: { type: String, default: null },
    appliedAt: { type: Date, default: Date.now },
    deletedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },
}, { timestamps: true });

leaveRequestSchema.index({ studentEmail: 1, status: 1 });
leaveRequestSchema.index({ studentEmail: 1, appliedAt: -1 });
leaveRequestSchema.index({ status: 1 });
leaveRequestSchema.index({ proctorEmail: 1 });
leaveRequestSchema.index({ classFacultyEmail: 1 });
leaveRequestSchema.index({ appliedAt: -1 });

// The API has always returned plain YYYY-MM-DD strings to the React app. Keep
// that contract while storing Dates, so existing forms keep working untouched.
leaveRequestSchema.set('toJSON', {
    transform: (doc, ret) => {
        for (const key of ['fromDate', 'toDate']) {
            if (ret[key] instanceof Date) {
                ret[key] = ret[key].toISOString().slice(0, 10);
            }
        }
        return ret;
    },
});

module.exports = mongoose.model('LeaveRequest', leaveRequestSchema);

