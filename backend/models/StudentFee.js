const mongoose = require('mongoose');

// One fee record per student per academic year. Amounts are maintained in
// the database only (seedStudentFees.js / direct DB edits) — the API is
// read-only, so no screen can ever change what a student owes.
const studentFeeSchema = new mongoose.Schema({
    studentEmail: { type: String, required: true, lowercase: true, trim: true },
    academicYear: { type: String, required: true }, // e.g. "2026-27"
    tuitionFee: { type: Number, required: true, min: 0 },
    isHosteller: { type: Boolean, default: false },
    hostelFee: { type: Number, default: 0, min: 0 }, // charged only when isHosteller
    dueDate: { type: String, default: '' }, // optional, YYYY-MM-DD
}, { timestamps: true });

studentFeeSchema.index({ studentEmail: 1, academicYear: 1 }, { unique: true });
studentFeeSchema.index({ studentEmail: 1, academicYear: -1 });

module.exports = mongoose.model('StudentFee', studentFeeSchema);
