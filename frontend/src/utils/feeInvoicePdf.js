import { jsPDF } from 'jspdf';

// Fee invoice PDF for one student: fee components from the database record
// (tuition always, hostel only for hostellers) and the total amount payable.
// Reflects the on-screen breakdown exactly — no paid/pending tracking here.
const inr = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN')}`;

export function downloadFeeInvoice(student, fee) {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const MARGIN = 15;
    const width = 210 - MARGIN * 2;
    let y = 20;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Fee Invoice', MARGIN, y);
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`Academic Year: ${fee.academicYear || '-'}`, MARGIN, y);
    y += 10;

    doc.setFont('helvetica', 'bold');
    doc.text('Student Details', MARGIN, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    const detailRows = [
        ['Name', student.name || '-'],
        ['Class', [student.className, student.section].filter(Boolean).join(' - ') || '-'],
        ['Admission No.', student.admissionNo || '-'],
        ['Register No.', student.registerNo || '-'],
        ['Email', student.email || '-'],
        ['Hosteller', fee.isHosteller ? 'Yes' : 'No'],
    ];
    for (const [label, value] of detailRows) {
        doc.text(`${label}:`, MARGIN, y);
        doc.text(String(value), MARGIN + 40, y);
        y += 6;
    }
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.text('Fee Details', MARGIN, y);
    y += 6;
    doc.setFont('helvetica', 'normal');

    const rows = [['Tuition Fee', inr(fee.tuitionFee)]];
    if (fee.isHosteller) rows.push(['Hostel Fee', inr(fee.hostelFee)]);
    for (const [label, value] of rows) {
        doc.text(label, MARGIN, y);
        doc.text(value, MARGIN + width, y, { align: 'right' });
        y += 6;
    }

    doc.setLineWidth(0.3);
    doc.line(MARGIN, y, MARGIN + width, y);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Total Amount Payable', MARGIN, y);
    doc.text(inr(fee.totalPayable), MARGIN + width, y, { align: 'right' });
    y += 10;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    if (fee.dueDate) {
        doc.text(`Due date: ${fee.dueDate}`, MARGIN, y);
        y += 6;
    }
    doc.text(`Generated on ${new Date().toLocaleDateString('en-IN')}`, MARGIN, y);

    const fileId = (student.admissionNo || student.registerNo || (student.email || 'student').split('@')[0])
        .replace(/[^A-Za-z0-9_-]/g, '');
    doc.save(`Fee-Invoice-${fileId}.pdf`);
}
