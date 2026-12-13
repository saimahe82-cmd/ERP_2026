const mongoose = require('mongoose');

const STATUSES = ['present', 'absent', 'late', 'leave', 'half_day'];

// One row per student per day. studentEmail is the identity key used across
// the whole ERP; className/section are snapshots from the student profile
// at marking time (the classes module will replace the labels later).
const attendanceSchema = new mongoose.Schema({
    studentEmail: { type: String, required: true, lowercase: true, trim: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    status: { type: String, enum: STATUSES, required: true },
    remark: { type: String, default: '' },
    markedBy: { type: String, required: true, lowercase: true },
    className: { type: String, default: '' },
    section: { type: String, default: '' },
}, { timestamps: true });

attendanceSchema.index({ studentEmail: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: 1, className: 1, section: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
module.exports.STATUSES = STATUSES;
