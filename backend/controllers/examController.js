const Exam = require('../models/Exam');
const ExamResult = require('../models/ExamResult');
const { canAccessStudent } = require('../utils/access');
const { accessibleStudents } = require('./attendanceController');

function gradeFor(percentage) {
    if (percentage >= 90) return 'A+';
    if (percentage >= 80) return 'A';
    if (percentage >= 70) return 'B+';
    if (percentage >= 60) return 'B';
    if (percentage >= 50) return 'C';
    if (percentage >= 40) return 'D';
    return 'F';
}

function normalize(value) {
    return String(value || '').trim().toUpperCase();
}

// POST /api/exams — define an exam's structure once (name, year, subjects).
exports.createExam = async (req, res) => {
    try {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        const academicYear = typeof req.body.academicYear === 'string' ? req.body.academicYear.trim() : '';
        const passPercent = req.body.passPercent === undefined ? 35 : Number(req.body.passPercent);
        const subjects = Array.isArray(req.body.subjects) ? req.body.subjects : [];

        if (!name || !academicYear) {
            return res.status(400).json({ success: false, message: 'Exam name and academic year are required.' });
        }
        if (!Number.isFinite(passPercent) || passPercent < 0 || passPercent > 100) {
            return res.status(400).json({ success: false, message: 'Pass percentage must be between 0 and 100.' });
        }
        if (!subjects.length || subjects.length > 20) {
            return res.status(400).json({ success: false, message: 'Add between 1 and 20 subjects.' });
        }
        const seen = new Set();
        for (const s of subjects) {
            const subjectName = typeof s?.name === 'string' ? s.name.trim() : '';
            const maxMarks = Number(s?.maxMarks);
            if (!subjectName || !Number.isFinite(maxMarks) || maxMarks <= 0) {
                return res.status(400).json({ success: false, message: 'Each subject needs a name and a positive max marks.' });
            }
            const key = subjectName.toLowerCase();
            if (seen.has(key)) {
                return res.status(400).json({ success: false, message: `Duplicate subject: ${subjectName}` });
            }
            seen.add(key);
        }

        const exam = await Exam.create({
            name,
            academicYear,
            subjects: subjects.map((s) => ({ name: s.name.trim(), maxMarks: Number(s.maxMarks) })),
            passPercent,
            createdBy: String(req.user.email || '').toLowerCase(),
        });
        res.status(201).json({ success: true, exam });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.listExams = async (req, res) => {
    try {
        const exams = await Exam.find({}).sort({ createdAt: -1 }).lean();
        res.json({ success: true, exams });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// Match one CSV row to a student. Register number is the ONLY key; the
// name in the file is compared for a warning, never used to match.
function evaluateRows(exam, studentsByRegisterNo, rows) {
    const matched = [];
    const unmatched = [];
    const invalid = [];

    (rows || []).forEach((row, index) => {
        const registerNo = String(row?.registerNo || '').trim();
        if (!registerNo) {
            invalid.push({ row: index + 2, registerNo: '', reason: 'Missing register number' });
            return;
        }
        const student = studentsByRegisterNo.get(normalize(registerNo));
        if (!student) {
            unmatched.push({ row: index + 2, registerNo, studentName: row.studentName || '' });
            return;
        }

        const marks = row.marks && typeof row.marks === 'object' ? row.marks : {};
        const subjectMarks = [];
        let totalObtained = 0;
        let totalMax = 0;
        let badReason = null;
        for (const subject of exam.subjects) {
            const raw = marks[subject.name] !== undefined
                ? marks[subject.name]
                : marks[subject.name.toLowerCase()];
            const obtained = Number(raw);
            if (raw === undefined || raw === '' || !Number.isFinite(obtained)) {
                badReason = `Missing or non-numeric mark for ${subject.name}`;
                break;
            }
            if (obtained < 0 || obtained > subject.maxMarks) {
                badReason = `${subject.name} mark ${obtained} is outside 0–${subject.maxMarks}`;
                break;
            }
            subjectMarks.push({ subject: subject.name, marksObtained: obtained, maxMarks: subject.maxMarks });
            totalObtained += obtained;
            totalMax += subject.maxMarks;
        }
        if (badReason) {
            invalid.push({ row: index + 2, registerNo, studentName: row.studentName || student.name || '', reason: badReason });
            return;
        }

        const percentage = Math.round((totalMax ? (totalObtained / totalMax) * 100 : 0) * 100) / 100;
        matched.push({
            student,
            subjectMarks,
            totalObtained,
            totalMax,
            percentage,
            grade: gradeFor(percentage),
            passed: percentage >= exam.passPercent,
            nameMismatch: Boolean(row.studentName && student.name && normalize(row.studentName) !== normalize(student.name)),
        });
    });

    return { matched, unmatched, invalid };
}

// POST /api/exams/:examId/import { rows, dryRun? }
// dryRun validates and matches without writing (the preview step).
// Rows are matched ONLY against students this faculty/HOD may access
// (their added students / department), so another class's marks can never
// be imported by accident. Re-import upserts by exam + student.
exports.importMarks = async (req, res) => {
    try {
        const exam = await Exam.findById(req.params.examId);
        if (!exam) return res.status(404).json({ success: false, message: 'Exam not found.' });
        if (!Array.isArray(req.body.rows) || !req.body.rows.length || req.body.rows.length > 1000) {
            return res.status(400).json({ success: false, message: 'Send between 1 and 1000 CSV rows.' });
        }

        const students = await accessibleStudents(req);
        const byRegisterNo = new Map();
        for (const s of students) {
            if (s.registerNo) byRegisterNo.set(normalize(s.registerNo), s);
        }

        const { matched, unmatched, invalid } = evaluateRows(exam, byRegisterNo, req.body.rows);
        const summary = {
            matched: matched.length,
            unmatched: unmatched.map(({ row, registerNo, studentName }) => ({ row, registerNo, studentName })),
            invalid: invalid.map(({ row, registerNo, studentName, reason }) => ({ row, registerNo, studentName, reason })),
            warnings: matched.filter((m) => m.nameMismatch).map((m) => ({
                registerNo: m.student.registerNo,
                reason: `Name in file differs from database name (${m.student.name})`,
            })),
        };

        if (req.body.dryRun) {
            return res.json({ success: true, dryRun: true, summary });
        }

        for (const m of matched) {
            await ExamResult.findOneAndUpdate(
                { examId: exam._id, studentEmail: m.student.email },
                {
                    $set: {
                        registerNo: m.student.registerNo,
                        studentName: m.student.name,
                        subjectMarks: m.subjectMarks,
                        totalObtained: m.totalObtained,
                        totalMax: m.totalMax,
                        percentage: m.percentage,
                        grade: m.grade,
                        passed: m.passed,
                        importedBy: String(req.user.email || '').toLowerCase(),
                    },
                },
                { new: true, upsert: true, runValidators: true }
            );
        }
        res.json({ success: true, dryRun: false, summary });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/exams/:examId/results — staff view, only accessible students,
// sorted by percentage with rank attached.
exports.getExamResults = async (req, res) => {
    try {
        const exam = await Exam.findById(req.params.examId).lean();
        if (!exam) return res.status(404).json({ success: false, message: 'Exam not found.' });
        const students = await accessibleStudents(req);
        const emails = students.map((s) => s.email);
        const results = await ExamResult.find({ examId: req.params.examId, studentEmail: { $in: emails } })
            .sort({ percentage: -1 })
            .lean();
        res.json({
            success: true,
            exam,
            results: results.map((r, i) => ({ ...r, rank: i + 1 })),
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// GET /api/exams/student/:email — a student's own results (or a staff
// member's allowed student), newest exam first.
exports.getStudentResults = async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const access = await canAccessStudent(req.user, email);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied. You cannot view this student.' });
        }
        const results = await ExamResult.find({ studentEmail: email }).sort({ createdAt: -1 }).lean();
        const exams = await Exam.find({ _id: { $in: results.map((r) => r.examId) } }).lean();
        const byId = new Map(exams.map((e) => [String(e._id), e]));
        res.json({
            success: true,
            results: results.map((r) => ({ ...r, exam: byId.get(String(r.examId)) || null })),
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};
