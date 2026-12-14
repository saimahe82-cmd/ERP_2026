const mongoose = require('mongoose');

// An exam's structure only: name, year, subjects with max marks, pass %.
// Marks themselves live in ExamResult, imported via CSV (matched by
// register number) — never typed per student.
const examSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    academicYear: { type: String, required: true, trim: true },
    subjects: [{
        name: { type: String, required: true, trim: true },
        maxMarks: { type: Number, required: true, min: 1 },
    }],
    passPercent: { type: Number, default: 35, min: 0, max: 100 },
    createdBy: { type: String, required: true, lowercase: true },
}, { timestamps: true });

examSchema.index({ academicYear: -1, createdAt: -1 });

module.exports = mongoose.model('Exam', examSchema);
