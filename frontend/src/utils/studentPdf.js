import { jsPDF } from 'jspdf';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 18;

const display = (value) => {
    if (value === undefined || value === null || value === '') return '—';
    if (Array.isArray(value)) return value.length ? value.map(display).join(', ') : '—';
    if (typeof value === 'object') {
        const entries = Object.entries(value).filter(([, v]) => v !== '' && v !== null && v !== undefined);
        return entries.length ? entries.map(([k, v]) => `${k}: ${display(v)}`).join(' · ') : '—';
    }
    return String(value);
};

/**
 * Builds a complete student profile PDF from the identity record (User),
 * the extended profile (StudentExtra) and the student's leave/OD requests.
 * Fields hidden by backend access rules simply won't be present in `extra`.
 */
export function buildStudentProfilePdf({ user = {}, extra = {}, requests = [], generatedBy = '' }) {
    const doc = new jsPDF('p', 'mm', 'a4');
    let y = MARGIN;

    const ensure = (needed) => {
        if (y + needed > BOTTOM) {
            doc.addPage();
            y = MARGIN;
        }
    };

    const heading = (title) => {
        ensure(16);
        doc.setFillColor(239, 246, 255);
        doc.rect(MARGIN, y, CONTENT_W, 9, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(30, 64, 175);
        doc.text(title, MARGIN + 3, y + 6);
        y += 13;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
    };

    const row = (label, value) => {
        const lines = doc.splitTextToSize(display(value), CONTENT_W - 66);
        const height = Math.max(6, lines.length * 4.4);
        ensure(height);
        doc.setFont('helvetica', 'bold');
        doc.text(String(label), MARGIN + 2, y + 4);
        doc.setFont('helvetica', 'normal');
        doc.text(lines, MARGIN + 66, y + 4);
        y += height;
    };

    const list = (title, items) => {
        if (!Array.isArray(items) || !items.length) return;
        heading(title);
        items.forEach((item, index) => row(`#${index + 1}`, item));
    };

    // ── Header ──
    doc.setFillColor(37, 99, 235);
    doc.rect(0, 0, PAGE_W, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('Student Profile', PAGE_W / 2, 18, { align: 'center' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Generated ${new Date().toLocaleString()}${generatedBy ? ` by ${generatedBy}` : ''}`, PAGE_W / 2, 27, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    y = 44;

    // ── Identity ──
    heading('Identity & Academic Record');
    row('Full Name', user.name);
    row('Register Number', extra.registerNo || user.registerNo);
    row('College Email', user.email);
    row('Personal Email', extra.personalEmail);
    row('Date of Birth', extra.dob);
    row('Department', user.department || extra.department);
    row('Year', user.year || extra.year);
    row('Section', extra.section);
    row('Vertical', extra.vertical || user.vertical);
    row('Phone', extra.phone || user.phone);
    row('Subject', user.subject);
    row('Leave Balance', user.leaveBalance);

    // ── Personal ──
    heading('Personal Details');
    row('Gender', extra.gender);
    row('Blood Group', extra.bloodGroup);
    row('Caste', extra.caste);
    row('Community', extra.community);
    row('Address', extra.address);
    row('Parent / Guardian Name', extra.parentName);
    row('Parent / Guardian Phone', extra.parentPhone || user.parentPhone);
    row('Accommodation', user.accommodation);
    row('Notes', extra.notes);

    // ── Family ──
    heading('Family Details');
    row("Father's Name", extra.fatherName);
    row("Father's Phone", extra.fatherPhone);
    row("Father's Occupation", extra.fatherOccupation);
    row("Father's Annual Income", extra.fatherIncome);
    row("Mother's Name", extra.motherName);
    row("Mother's Phone", extra.motherPhone);
    row("Mother's Occupation", extra.motherOccupation);
    row("Mother's Annual Income", extra.motherIncome);
    list('Sibling Details', extra.siblings);

    // ── Schooling ──
    heading('Schooling Details');
    row('SSLC School', extra.sslcSchool);
    row('SSLC Place', extra.sslcPlace);
    row('SSLC Marks (Gained / Total)', `${display(extra.sslcGained)} / ${display(extra.sslcTotal)}`);
    row('HSC School', extra.hscSchool);
    row('HSC Place', extra.hscPlace);
    row('HSC Marks (Gained / Total)', `${display(extra.hscGained)} / ${display(extra.hscTotal)}`);
    row('Diploma Applicable', extra.diplomaApplicable ? 'Yes' : 'No');
    row('Diploma School', extra.diplomaSchool);
    row('Diploma Place', extra.diplomaPlace);
    row('Diploma Marks (Gained / Total)', `${display(extra.diplomaGained)} / ${display(extra.diplomaTotal)}`);

    // ── Semesters ──
    heading('Semester-wise Academic Record');
    row('CGPA', extra.cgpa);
    row('Attendance %', extra.attendance);
    row('Current Semester', extra.currentSemester);
    const semesters = extra.semesterGPAs || {};
    Object.keys(semesters).sort().forEach((key) => {
        const sem = semesters[key] || {};
        row(key.toUpperCase(), [
            `GPA: ${display(sem.gpa)}`,
            `Courses: ${display(sem.courses)}`,
            `Lab Courses: ${display(sem.labCourses)}`,
            `Marksheet: ${display(sem.marksheetName || (sem.marksheet ? 'Attached' : undefined))}`,
        ].join(' | '));
        if (typeof sem.marksheet === 'string' && sem.marksheet.startsWith('data:image/')) {
            try {
                const props = doc.getImageProperties(sem.marksheet);
                const imgW = 70;
                const imgH = (props.height * imgW) / props.width;
                ensure(imgH + 4);
                // Honour the actual data-URL type; forcing JPEG corrupts PNG/WebP.
                const format = /^data:image\/png/i.test(sem.marksheet) ? 'PNG' : 'JPEG';
                doc.addImage(sem.marksheet, format, MARGIN + 66, y, imgW, imgH);
                y += imgH + 4;
            } catch {
                // An unreadable image must not break the rest of the PDF.
            }
        }
    });

    // ── Achievements ──
    list('Events', extra.events);
    list('Internships', extra.internships);
    list('Publications', extra.publications);
    list('Patents', extra.patents);
    heading('Certifications');
    const certs = extra.certifications || {};
    if (typeof certs === 'object' && !Array.isArray(certs)) {
        Object.entries(certs).forEach(([key, value]) => row(key, value));
    } else {
        row('Certifications', certs);
    }

    // ── Links ──
    heading('Professional Links');
    row('LeetCode', extra.leetcode);
    row('LinkedIn', extra.linkedin);
    row('GitHub', extra.github);

    // ── Leave / OD history ──
    const studentRequests = Array.isArray(requests)
        ? requests.filter(r => (r.studentEmail || '').toLowerCase() === String(user.email || '').toLowerCase())
        : [];
    if (studentRequests.length) {
        heading('Leave / OD Request History');
        studentRequests.forEach((req, index) => {
            row(`#${index + 1} ${display(req.type || req.leaveType)}`, [
                `From: ${display(req.fromDate)}`,
                `To: ${display(req.toDate)}`,
                `Status: ${display(req.status)}`,
                `Reason: ${display(req.reason)}`,
            ].join(' | '));
        });
    }

    // ── Footer ──
    const pages = doc.internal.getNumberOfPages();
    for (let page = 1; page <= pages; page += 1) {
        doc.setPage(page);
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Nandha Engineering College · Student Profile · ${user.email || ''}`, MARGIN, PAGE_H - 10);
        doc.text(`Page ${page} of ${pages}`, PAGE_W - MARGIN, PAGE_H - 10, { align: 'right' });
    }

    return doc;
}

export function downloadStudentProfilePdf(options) {
    const doc = buildStudentProfilePdf(options);
    const name = options?.user?.name || options?.user?.email || 'student';
    doc.save(`${String(name).replace(/[^\w.-]+/g, '_')}_Full_Profile.pdf`);
}

export default downloadStudentProfilePdf;
