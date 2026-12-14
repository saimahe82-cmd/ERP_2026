import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import db from '../services/api';
import leaveService from '../services/leaveService';
import { downloadStudentProfilePdf } from '../utils/studentPdf';

// Faculty view of the HOD List page, limited to students the faculty added.
// The backend returns only the caller's own `students` array
// (GET /api/users/students/:facultyEmail/students).
const YEAR_OPTIONS = [
    { value: 'all', label: 'All years' },
    { value: '1', label: '1st year' },
    { value: '2', label: '2nd year' },
    { value: '3', label: '3rd year' },
    { value: '4', label: '4th year' },
];
const YEAR_LABELS = { '1': '1st year', '2': '2nd year', '3': '3rd year', '4': '4th year' };

const cardStyle = {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem',
    padding: '1.25rem',
};
const controlStyle = {
    height: '2.5rem', padding: '0 0.75rem', borderRadius: '0.5rem',
    border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b',
    fontSize: '0.875rem', outline: 'none',
};
const backButtonStyle = {
    display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
    height: '2.25rem', padding: '0 0.75rem', borderRadius: '0.5rem',
    border: '1px solid #cbd5e1', background: '#fff', color: '#475569',
    fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer',
};
const primaryButtonStyle = {
    display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
    height: '2.5rem', padding: '0 1rem', border: 'none', borderRadius: '0.5rem',
    background: '#1f4ed8', color: '#fff', fontSize: '0.875rem',
    fontWeight: 600, cursor: 'pointer',
};
const secondaryButtonStyle = {
    display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
    height: '2.5rem', padding: '0 1rem', border: '1px solid #cbd5e1',
    borderRadius: '0.5rem', background: '#fff', color: '#334155',
    fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer',
};
const thStyle = {
    padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem',
    fontWeight: 600, color: '#64748b', whiteSpace: 'nowrap',
};
const tdStyle = { padding: '0.75rem 1rem', borderTop: '1px solid #f1f5f9' };
const labelStyle = {
    display: 'block', marginBottom: '0.5rem', fontSize: '0.75rem',
    fontWeight: 600, color: '#64748b',
};

const yearLabel = (year) => YEAR_LABELS[year] || (year ? `${year} year` : '—');

const FacultyList = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [students, setStudents] = useState([]);
    const [year, setYear] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [selected, setSelected] = useState(null);

    const loadStudents = useCallback(async () => {
        if (!user?.email) return;
        setLoading(true);
        setError('');
        try {
            setStudents(await db.getStudentsForFaculty(user.email, 'students'));
        } catch (err) {
            setError(err.message || 'Could not load your student list.');
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => { loadStudents(); }, [loadStudents]);

    const visibleStudents = useMemo(() => (
        students
            .filter((student) => year === 'all' || String(student.year) === year)
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    ), [students, year]);

    const downloadList = () => {
        if (!visibleStudents.length) {
            setNotice('No students to download.');
            return;
        }
        setNotice('');
        const headers = ['Name', 'Email', 'Register No', 'Department', 'Year', 'Phone'];
        const rows = visibleStudents.map((student) => [
            student.name || '', student.email || '', student.registerNo || '',
            student.department || '', student.year || '', student.phone || '',
        ]);
        const csv = [headers, ...rows]
            .map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(','))
            .join('\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `student-list-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const downloadPdf = async () => {
        if (!selected) return;
        setNotice('');
        try {
            const [extra, requests] = await Promise.all([
                db.getStudentExtra(selected.email).catch(() => null),
                leaveService.getRequestsByRole('student').catch(() => []),
            ]);
            downloadStudentProfilePdf({
                user: selected,
                extra: extra || {},
                requests: requests || [],
                generatedBy: user?.name,
            });
        } catch (err) {
            setNotice(err.message || 'Could not generate the PDF.');
        }
    };

    return (
        <div style={{ minHeight: '100vh', background: '#f8fafc', padding: '2rem 1.5rem' }}>
            <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
                <button type="button" onClick={() => navigate('/faculty-dashboard')} style={backButtonStyle}>
                    <i className="fas fa-arrow-left" aria-hidden="true" />
                    Back to dashboard
                </button>

                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap', margin: '1.5rem 0' }}>
                    <div>
                        <h1 style={{ margin: 0, color: '#1e293b', fontSize: '1.5rem', fontWeight: 600 }}>Student List</h1>
                        <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
                            {visibleStudents.length} student{visibleStudents.length === 1 ? '' : 's'} added by you
                        </p>
                    </div>
                    <button type="button" onClick={downloadList} style={primaryButtonStyle}>
                        <i className="fas fa-download" aria-hidden="true" />
                        Download CSV
                    </button>
                </header>

                <div style={{ ...cardStyle, display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    <div>
                        <label htmlFor="faculty-list-year" style={labelStyle}>Year</label>
                        <select id="faculty-list-year" value={year} onChange={(e) => setYear(e.target.value)} style={{ ...controlStyle, minWidth: '12rem' }}>
                            {YEAR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </div>
                </div>

                {notice && (
                    <div role="status" style={{ ...cardStyle, padding: '0.75rem 1rem', marginBottom: '1rem', color: '#92400e', background: '#fffbeb', borderColor: '#fde68a', fontSize: '0.875rem' }}>
                        {notice}
                    </div>
                )}
                {error && (
                    <div role="alert" style={{ ...cardStyle, padding: '0.75rem 1rem', marginBottom: '1rem', color: '#991b1b', background: '#fef2f2', borderColor: '#fecaca', fontSize: '0.875rem' }}>
                        {error}
                    </div>
                )}

                <div style={cardStyle}>
                    {loading ? (
                        <p style={{ margin: 0, padding: '2rem 0', textAlign: 'center', color: '#64748b', fontSize: '0.875rem' }}>Loading students…</p>
                    ) : visibleStudents.length === 0 ? (
                        <div style={{ padding: '2rem 0', textAlign: 'center' }}>
                            <i className="fas fa-user-graduate" aria-hidden="true" style={{ fontSize: '1.5rem', color: '#94a3b8' }} />
                            <p style={{ margin: '0.75rem 0 0', color: '#334155', fontWeight: 600 }}>No students found</p>
                            <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
                                {students.length === 0 ? 'Add students from your dashboard to see them here.' : 'No students match the selected year.'}
                            </p>
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr>
                                        {['Name', 'Email', 'Register No', 'Department', 'Year', 'Action'].map((heading) => (
                                            <th key={heading} style={thStyle}>{heading}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleStudents.map((student) => (
                                        <tr
                                            key={student.id || student._id || student.email}
                                            onClick={() => setSelected(student)}
                                            style={{ cursor: 'pointer' }}
                                        >
                                            <td style={{ ...tdStyle, fontWeight: 600, color: '#1e293b' }}>{student.name || '—'}</td>
                                            <td style={{ ...tdStyle, color: '#64748b' }}>{student.email}</td>
                                            <td style={{ ...tdStyle, color: '#334155' }}>{student.registerNo || '—'}</td>
                                            <td style={{ ...tdStyle, color: '#64748b' }}>{student.department || '—'}</td>
                                            <td style={tdStyle}>{yearLabel(student.year)}</td>
                                            <td style={tdStyle}>
                                                <button type="button" onClick={() => setSelected(student)} style={{ ...secondaryButtonStyle, height: '2rem', padding: '0 0.75rem', fontSize: '0.8125rem' }}>
                                                    <i className="fas fa-eye" aria-hidden="true" />
                                                    View
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {selected && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="faculty-list-detail-title"
                    style={{ position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: 'rgba(15, 23, 42, 0.6)' }}
                    onClick={() => setSelected(null)}
                >
                    <div style={{ width: '100%', maxWidth: '600px', maxHeight: '85vh', overflowY: 'auto', background: '#fff', borderRadius: '0.75rem' }} onClick={(event) => event.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.25rem 1.5rem', borderBottom: '1px solid #f1f5f9' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <i className="fas fa-user-graduate" aria-hidden="true" style={{ color: '#1f4ed8' }} />
                                <h2 id="faculty-list-detail-title" style={{ margin: 0, color: '#1e293b', fontSize: '1.125rem', fontWeight: 600 }}>Student Details</h2>
                            </div>
                            <button type="button" onClick={() => setSelected(null)} aria-label="Close details" style={{ ...secondaryButtonStyle, width: '2rem', height: '2rem', padding: 0, justifyContent: 'center' }}>
                                <i className="fas fa-xmark" aria-hidden="true" />
                            </button>
                        </div>

                        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', margin: 0, padding: '1.5rem' }}>
                            {[
                                ['Name', selected.name],
                                ['Email', selected.email],
                                ['Register No', selected.registerNo],
                                ['Department', selected.department],
                                ['Year', yearLabel(selected.year)],
                                ['Phone', selected.phone],
                            ].map(([label, value]) => (
                                <div key={label}>
                                    <dt style={{ marginBottom: '0.25rem', color: '#94a3b8', fontSize: '0.75rem', fontWeight: 600 }}>{label}</dt>
                                    <dd style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem' }}>{value || '—'}</dd>
                                </div>
                            ))}
                        </dl>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', padding: '1rem 1.5rem', borderTop: '1px solid #f1f5f9' }}>
                            <button type="button" onClick={() => setSelected(null)} style={secondaryButtonStyle}>Close</button>
                            <button type="button" onClick={downloadPdf} style={primaryButtonStyle}>
                                <i className="fas fa-file-pdf" aria-hidden="true" />
                                Download full PDF
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default FacultyList;
