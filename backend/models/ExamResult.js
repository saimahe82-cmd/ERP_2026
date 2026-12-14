const mongoose = require('mongoose');

// One student's marks in one exam. Created/updated only by CSV import,
// matched by register number against the importing faculty's own students.
const examResultSchema = new mongoose.Schema({
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
    studentEmail: { type: String, required: true, lowercase: true, trim: true },
    registerNo: { type: String, required: true, trim: true },
    studentName: { type: String, default: '' },
    subjectMarks: [{
        subject: { type: String, required: true },
        marksObtained: { type: Number, required: true, min: 0 },
        maxMarks: { type: Number, required: true, min: 1 },
    }],
    totalObtained: { type: Number, required: true, min: 0 },
    totalMax: { type: Number, required: true, min: 1 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    grade: { type: String, required: true },
    passed: { type: Boolean, required: true },
    importedBy: { type: String, required: true, lowercase: true },
}, { timestamps: true });

examResultSchema.index({ examId: 1, studentEmail: 1 }, { unique: true });
examResultSchema.index({ studentEmail: 1, createdAt: -1 });

module.exports = mongoose.model('ExamResult', examResultSchema);
