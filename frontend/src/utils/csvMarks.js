// Minimal CSV reader for the marks-upload template (no new dependency).
// Handles quoted fields, commas inside quotes, CRLF and a UTF-8 BOM.

export function parseRecords(text) {
    const records = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const src = String(text || '').replace(/^﻿/, '');

    for (let i = 0; i < src.length; i += 1) {
        const ch = src[i];
        if (inQuotes) {
            if (ch === '"') {
                if (src[i + 1] === '"') { field += '"'; i += 1; }
                else inQuotes = false;
            } else field += ch;
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field); field = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && src[i + 1] === '\n') i += 1;
            row.push(field); field = '';
            records.push(row); row = [];
        } else field += ch;
    }
    if (field.length || row.length) { row.push(field); records.push(row); }
    return records.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const REGISTER_HEADERS = ['registerno', 'register number', 'regno', 'reg no', 'rollno', 'roll number', 'roll no'];
const NAME_HEADERS = ['studentname', 'student name', 'name'];

// Returns { rows: [{ registerNo, studentName, marks: {Subject: raw} }] }.
// Throws with a readable message when required columns are missing.
export function parseMarksCsv(text, subjects) {
    const records = parseRecords(text);
    if (!records.length) throw new Error('The CSV file is empty.');
    const headers = records[0].map((h) => String(h).trim());
    const lower = headers.map((h) => h.toLowerCase());

    const regIdx = headers.findIndex((_, i) => REGISTER_HEADERS.includes(lower[i]));
    if (regIdx < 0) throw new Error('CSV needs a RegisterNo column.');
    const nameIdx = headers.findIndex((_, i) => NAME_HEADERS.includes(lower[i]));

    const subjectIdx = new Map();
    const missing = [];
    for (const subject of subjects) {
        const idx = headers.findIndex((h) => h.trim().toLowerCase() === subject.name.trim().toLowerCase());
        if (idx < 0) missing.push(subject.name);
        else subjectIdx.set(subject.name, idx);
    }
    if (missing.length) throw new Error(`CSV is missing column(s): ${missing.join(', ')}`);

    const rows = records.slice(1).map((cells) => {
        const marks = {};
        for (const subject of subjects) marks[subject.name] = String(cells[subjectIdx.get(subject.name)] ?? '').trim();
        return {
            registerNo: String(cells[regIdx] ?? '').trim(),
            studentName: nameIdx >= 0 ? String(cells[nameIdx] ?? '').trim() : '',
            marks,
        };
    });
    return { rows };
}

export function csvEscape(value) {
    const s = String(value ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
