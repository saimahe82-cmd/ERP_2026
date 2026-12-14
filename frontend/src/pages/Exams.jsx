import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import db from '../services/api';
import { parseMarksCsv, csvEscape } from '../utils/csvMarks';
import { downloadReportCard } from '../utils/reportCardPdf';

// Step 4: Exams & Results.
// Staff: create an exam (subjects once), download the CSV template, upload
// the filled CSV, preview matched/unmatched, confirm import. Matching is
// by register number ONLY against students this faculty/HOD has added.
// Students: their own results, allocated from imports, + report card PDF.
const cardStyle = {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem',
    padding: '1.25rem', marginBottom: '1rem',
};
const headingStyle = {
    margin: '0 0 0.75rem', fontSize: '0.8rem', fontWeight: 700, color: '#64748b',
    textTransform: 'uppercase', letterSpacing: '0.05em',
};
const inputStyle = {
    padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1',
    fontSize: '0.875rem',
};
const primaryBtn = {
    padding: '0.5rem 1.25rem', borderRadius: '0.5rem', border: 'none',
    background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer',
};

const summaryLines = (summary) => [
    `Matched: ${summary.matched}`,
    ...(summary.unmatched || []).map((u) => `Row ${u.row}: ${u.registerNo} not found among your students`),
    ...(summary.invalid || []).map((u) => `Row ${u.row}: ${u.registerNo} — ${u.reason}`),
    ...(summary.warnings || []).map((u) => `Warning ${u.registerNo}: ${u.reason}`),
];

const ExamsPage = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const isStaff = ['faculty', 'hod'].includes(user?.role);

    // Staff state
    const [exams, setExams] = useState([]);
    const [selectedExamId, setSelectedExamId] = useState('');
    const [examForm, setExamForm] = useState({ name: '', academicYear: '2026-27', passPercent: 35 });
    const [subjectRows, setSubjectRows] = useState([{ name: '', maxMarks: 100 }]);
    const [preview, setPreview] = useState(null); // { rows, summary }
    const [resultsData, setResultsData] = useState(null);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    // Student state
    const [myResults, setMyResults] = useState(null);
    const [selectedResultId, setSelectedResultId] = useState('');

    const selectedExam = exams.find((e) => String(e._id || e.id) === String(selectedExamId)) || null;

    const loadExams = useCallback(async () => {
        try {
            const list = await db.listExams();
            setExams(list);
            if (list.length && !selectedExamId) setSelectedExamId(String(list[0]._id || list[0].id));
        } catch (err) { setNotice(err.message || 'Could not load exams.'); }
    }, [selectedExamId]);

    const loadResults = useCallback(async (examId) => {
        if (!examId) { setResultsData(null); return; }
        try { setResultsData(await db.getExamResults(examId)); }
        catch (err) { setNotice(err.message || 'Could not load results.'); }
    }, []);

    const loadMine = useCallback(async () => {
        if (!user?.email) return;
        try {
            const results = await db.getStudentResults(user.email);
            setMyResults(results);
            if (results.length && !selectedResultId) setSelectedResultId(String(results[0]._id || results[0].id));
        } catch (err) { setNotice(err.message || 'Could not load your results.'); }
    }, [user, selectedResultId]);

    useEffect(() => { if (isStaff) loadExams(); }, [isStaff, loadExams]);
    useEffect(() => { if (isStaff && selectedExamId) loadResults(selectedExamId); }, [isStaff, selectedExamId, loadResults]);
    useEffect(() => { if (!isStaff) loadMine(); }, [isStaff, loadMine]);

    const handleCreateExam = async (e) => {
        e.preventDefault();
        setBusy(true); setNotice('');
        try {
            const exam = await db.createExam({
                ...examForm,
                subjects: subjectRows.filter((s) => s.name.trim()),
            });
            setNotice(`Exam "${exam.name}" created. Now upload its CSV below.`);
            setExamForm({ name: '', academicYear: examForm.academicYear, passPercent: 35 });
            setSubjectRows([{ name: '', maxMarks: 100 }]);
            setSelectedExamId(String(exam._id || exam.id));
            loadExams();
        } catch (err) { setNotice(err.message || 'Could not create the exam.'); }
        finally { setBusy(false); }
    };

    const handleDownloadTemplate = async () => {
        if (!selectedExam) return;
        try {
            const students = await db.listStudents360();
            const headers = ['RegisterNo', 'StudentName', ...selectedExam.subjects.map((s) => s.name)];
            const lines = [headers.map(csvEscape).join(',')];
            for (const s of students) {
                if (!s.registerNo) continue;
                lines.push([s.registerNo, s.name, ...selectedExam.subjects.map(() => '')].map(csvEscape).join(','));
            }
            const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `marks-template-${selectedExam.name.replace(/\s+/g, '-')}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) { setNotice(err.message || 'Could not build the template.'); }
    };

    const handleFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !selectedExam) return;
        setBusy(true); setNotice(''); setPreview(null);
        try {
            const text = await file.text();
            const { rows } = parseMarksCsv(text, selectedExam.subjects);
            const summary = await db.importExamMarks(selectedExam._id || selectedExam.id, rows, true);
            setPreview({ rows, summary });
        } catch (err) { setNotice(err.message || 'Could not read that CSV.'); }
        finally { setBusy(false); }
    };

    const handleConfirmImport = async () => {
        if (!preview || !selectedExam) return;
        setBusy(true); setNotice('');
        try {
            const summary = await db.importExamMarks(selectedExam._id || selectedExam.id, preview.rows, false);
            setNotice(`Imported ${summary.matched} student's marks into "${selectedExam.name}".`);
            setPreview(null);
            loadResults(selectedExam._id || selectedExam.id);
        } catch (err) { setNotice(err.message || 'Import failed.'); }
        finally { setBusy(false); }
    };

    if (!isStaff) {
        const selected = (myResults || []).find((r) => String(r._id || r.id) === String(selectedResultId)) || null;
        return (
            <div style={{ padding: '1.5rem', maxWidth: '900px', margin: '0 auto' }}>
                <button
                    type="button" onClick={() => navigate('/student-dashboard')}
                    style={{ padding: '0.4rem 0.85rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem', marginBottom: '0.75rem' }}
                >
                    ← Back to Dashboard
                </button>
                <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>My Results</h1>
                {notice && <div style={{ ...cardStyle, color: '#b91c1c' }}>{notice}</div>}
                {!myResults ? <p>Loading…</p> : myResults.length === 0 ? (
                    <div style={cardStyle}><p style={{ margin: 0, color: '#64748b' }}>No results published yet. Your marks will appear here after your faculty uploads them.</p></div>
                ) : (
                    <>
                        <div style={cardStyle}>
                            <h2 style={headingStyle}>Exams</h2>
                            <select style={inputStyle} value={selectedResultId} onChange={(e) => setSelectedResultId(e.target.value)}>
                                {myResults.map((r) => (
                                    <option key={r.id} value={String(r._id || r.id)}>
                                        {r.exam?.name || 'Exam'}{r.exam?.academicYear ? ` · ${r.exam.academicYear}` : ''} — {r.percentage}% ({r.grade})
                                    </option>
                                ))}
                            </select>
                        </div>
                        {selected && (
                            <div style={cardStyle}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                                    <div>
                                        <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{selected.exam?.name || 'Exam'}</div>
                                        <div style={{ color: '#64748b', fontSize: '0.875rem' }}>
                                            Total {selected.totalObtained}/{selected.totalMax} · {selected.percentage}% · Grade {selected.grade} ·{' '}
                                            <strong style={{ color: selected.passed ? '#059669' : '#dc2626' }}>{selected.passed ? 'PASS' : 'FAIL'}</strong>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => downloadReportCard(selected.studentName, selected.registerNo, selected.exam, selected)}
                                        style={{ ...primaryBtn, background: '#0f172a' }}
                                    >
                                        ⬇ Download Report Card
                                    </button>
                                </div>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', marginTop: '1rem' }}>
                                    <tbody>
                                        {(selected.subjectMarks || []).map((s) => (
                                            <tr key={s.subject} style={{ borderTop: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.5rem 0.4rem' }}>{s.subject}</td>
                                                <td style={{ padding: '0.5rem 0.4rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{s.marksObtained} / {s.maxMarks}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                )}
            </div>
        );
    }

    return (
        <div style={{ padding: '1.5rem', maxWidth: '1100px', margin: '0 auto' }}>
            <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>Exams &amp; Results</h1>
            {notice && <div style={{ ...cardStyle, color: '#475569' }}>{notice}</div>}

            <div style={cardStyle}>
                <h2 style={headingStyle}>1 · Create exam</h2>
                <form onSubmit={handleCreateExam}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                        <input style={inputStyle} placeholder="Exam name e.g. Unit Test 1" value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} required />
                        <input style={inputStyle} placeholder="Academic year" value={examForm.academicYear} onChange={(e) => setExamForm({ ...examForm, academicYear: e.target.value })} required />
                        <label style={{ fontSize: '0.8rem', color: '#475569' }}>
                            Pass %{' '}
                            <input style={{ ...inputStyle, width: '5rem' }} type="number" min="0" max="100" value={examForm.passPercent}
                                onChange={(e) => setExamForm({ ...examForm, passPercent: e.target.value })} />
                        </label>
                    </div>
                    {subjectRows.map((row, idx) => (
                        <div key={idx} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', alignItems: 'center' }}>
                            <input style={inputStyle} placeholder="Subject" value={row.name}
                                onChange={(e) => setSubjectRows(subjectRows.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))} />
                            <input style={{ ...inputStyle, width: '7rem' }} type="number" min="1" placeholder="Max" value={row.maxMarks}
                                onChange={(e) => setSubjectRows(subjectRows.map((r, i) => (i === idx ? { ...r, maxMarks: e.target.value } : r)))} />
                            <button type="button" onClick={() => setSubjectRows(subjectRows.filter((_, i) => i !== idx))} style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer', fontWeight: 700 }}>Remove</button>
                        </div>
                    ))}
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button type="button" onClick={() => setSubjectRows([...subjectRows, { name: '', maxMarks: 100 }])} style={{ ...inputStyle, cursor: 'pointer', background: '#fff', fontWeight: 600 }}>+ Subject</button>
                        <button type="submit" style={primaryBtn} disabled={busy}>Create exam</button>
                    </div>
                </form>
            </div>

            <div style={cardStyle}>
                <h2 style={headingStyle}>2 · Upload marks CSV</h2>
                <p style={{ color: '#64748b', fontSize: '0.875rem', marginTop: 0 }}>
                    Marks are matched by <strong>register number</strong> against the students you have added.
                    Students not in your list are reported as unmatched and are never imported.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select style={inputStyle} value={selectedExamId} onChange={(e) => { setSelectedExamId(e.target.value); setPreview(null); }}>
                        <option value="">Select exam…</option>
                        {exams.map((e) => <option key={e.id} value={String(e._id || e.id)}>{e.name} · {e.academicYear}</option>)}
                    </select>
                    <button type="button" onClick={handleDownloadTemplate} disabled={!selectedExam} style={{ ...inputStyle, cursor: 'pointer', background: '#fff', fontWeight: 600 }}>
                        ⬇ Download CSV template
                    </button>
                    <label style={{ ...primaryBtn, display: 'inline-block', opacity: selectedExam && !busy ? 1 : 0.5 }}>
                        {busy ? 'Working…' : 'Upload CSV'}
                        <input type="file" accept=".csv,text/csv" hidden disabled={!selectedExam || busy} onChange={handleFile} />
                    </label>
                </div>
                {selectedExam && (
                    <p style={{ color: '#94a3b8', fontSize: '0.8rem', marginBottom: 0 }}>
                        Subjects: {selectedExam.subjects.map((s) => `${s.name} (${s.maxMarks})`).join(', ')} · Pass {selectedExam.passPercent}%
                    </p>
                )}

                {preview && (
                    <div style={{ marginTop: '1rem', borderTop: '1px solid #f1f5f9', paddingTop: '1rem' }}>
                        <h3 style={headingStyle}>Preview — nothing saved yet</h3>
                        {summaryLines(preview.summary).map((line, i) => (
                            <div key={i} style={{ fontSize: '0.875rem', color: i === 0 ? '#059669' : '#b45309', fontWeight: i === 0 ? 700 : 400 }}>{line}</div>
                        ))}
                        {preview.summary.matched > 0 && (
                            <button type="button" onClick={handleConfirmImport} disabled={busy} style={{ ...primaryBtn, marginTop: '0.75rem' }}>
                                Confirm import ({preview.summary.matched} students)
                            </button>
                        )}
                    </div>
                )}
            </div>

            {resultsData && selectedExam && (
                <div style={cardStyle}>
                    <h2 style={headingStyle}>Results — {selectedExam.name}</h2>
                    {(resultsData.results || []).length === 0 ? (
                        <p style={{ color: '#64748b', margin: 0 }}>No marks imported for this exam yet.</p>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                            <thead>
                                <tr style={{ textAlign: 'left', color: '#64748b' }}>
                                    <th style={{ padding: '0.4rem' }}>Rank</th><th style={{ padding: '0.4rem' }}>Student</th>
                                    <th style={{ padding: '0.4rem' }}>Register No.</th><th style={{ padding: '0.4rem' }}>Total</th>
                                    <th style={{ padding: '0.4rem' }}>%</th><th style={{ padding: '0.4rem' }}>Grade</th><th style={{ padding: '0.4rem' }}>Result</th>
                                </tr>
                            </thead>
                            <tbody>
                                {resultsData.results.map((r) => (
                                    <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                                        <td style={{ padding: '0.4rem' }}>#{r.rank}</td>
                                        <td style={{ padding: '0.4rem', fontWeight: 600 }}>{r.studentName}</td>
                                        <td style={{ padding: '0.4rem' }}>{r.registerNo}</td>
                                        <td style={{ padding: '0.4rem' }}>{r.totalObtained}/{r.totalMax}</td>
                                        <td style={{ padding: '0.4rem' }}>{r.percentage}%</td>
                                        <td style={{ padding: '0.4rem' }}>{r.grade}</td>
                                        <td style={{ padding: '0.4rem', color: r.passed ? '#059669' : '#dc2626', fontWeight: 700 }}>{r.passed ? 'PASS' : 'FAIL'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
        </div>
    );
};

export default ExamsPage;
