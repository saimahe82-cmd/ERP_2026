import { jsPDF } from 'jspdf';

// Report card PDF for one student's result in one exam. Mirrors the
// on-screen marks table exactly.
export function downloadReportCard(studentName, registerNo, exam, result) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const MARGIN = 15;
    const width = 210 - MARGIN * 2;
    let y = 20;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Report Card', MARGIN, y);
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`${exam?.name || 'Exam'}${exam?.academicYear ? ` · ${exam.academicYear}` : ''}`, MARGIN, y);
    y += 10;

    const details = [
        ['Student', studentName || result.studentName || '-'],
        ['Register No.', registerNo || result.registerNo || '-'],
    ];
    for (const [label, value] of details) {
        doc.setFont('helvetica', 'bold');
        doc.text(`${label}:`, MARGIN, y);
        doc.setFont('helvetica', 'normal');
        doc.text(String(value), MARGIN + 40, y);
        y += 6;
    }
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.text('Subject', MARGIN, y);
    doc.text('Marks', MARGIN + width, y, { align: 'right' });
    y += 2;
    doc.setLineWidth(0.3);
    doc.line(MARGIN, y, MARGIN + width, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    for (const s of result.subjectMarks || []) {
        doc.text(s.subject, MARGIN, y);
        doc.text(`${s.marksObtained} / ${s.maxMarks}`, MARGIN + width, y, { align: 'right' });
        y += 6;
    }

    doc.line(MARGIN, y, MARGIN + width, y);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Total', MARGIN, y);
    doc.text(`${result.totalObtained} / ${result.totalMax}`, MARGIN + width, y, { align: 'right' });
    y += 7;
    doc.text(`Percentage: ${result.percentage}%`, MARGIN, y);
    y += 7;
    doc.text(`Grade: ${result.grade}   Result: ${result.passed ? 'PASS' : 'FAIL'}`, MARGIN, y);
    y += 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, MARGIN, y);

    const fileId = String(registerNo || result.registerNo || 'student').replace(/[^A-Za-z0-9_-]/g, '');
    doc.save(`Report-Card-${fileId}.pdf`);
}
