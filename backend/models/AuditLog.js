const mongoose = require('mongoose');

// Durable record of who changed what. The leave workflow used to log approvals
// to stdout only, which disappeared on restart and could not be reviewed.
const auditLogSchema = new mongoose.Schema({
    action: { type: String, required: true, maxlength: 64 },
    entity: { type: String, required: true, default: 'LeaveRequest', maxlength: 64 },
    entityId: { type: String, required: true, maxlength: 128 },
    actorEmail: { type: String, default: '', maxlength: 255 },
    actorRole: { type: String, default: '', maxlength: 32 },
    details: { type: String, default: '', maxlength: 2000 },
    requestId: { type: String, default: null, maxlength: 128 },
}, { timestamps: true });

auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ actorEmail: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });
// Retention: audit entries older than two years are removed automatically.
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 730 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
