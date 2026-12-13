import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import db from '../services/api';

// Step 2: daily attendance register.
// Staff (faculty/HOD) pick a date, see their students, set a status per
// student and save once. Students see their own summary + recent days.
const STATUSES = [
    { value: 'present', label: 'Present' },
    { value: 'absent', label: 'Absent' },
    { value: 'late', label: 'Late' },
    { value: 'leave', label: 'Leave' },
    { value: 'half_day', label: 'Half day' },
];

const cardStyle = {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem',
    padding: '1.25rem', marginBottom: '1rem',
};
const inputStyle = {
    padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1',
    fontSize: '0.875rem',
};
const primaryBtn = {
    padding: '0.5rem 1.25rem', borderRadius: '0.5rem', border: 'none',
    background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer',
};

const today = () => new Date().toISOString().slice(0, 10);

const AttendancePage = () => {
    const { user } = useAuth();
    const isStaff = ['faculty', 'hod'].includes(user?.role);

    // Staff marking state
    const [date, setDate] = useState(today());
    const [classFilter, setClassFilter] = useState('');
    const [register, setRegister] = useState(null); // { date, students[] }
    const [marks, setMarks] = useState({}); // email -> status
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');

    // Student view state
    const [own, setOwn] = useState(null);

    const loadRegister = useCallback(async () => {
        setLoading(true);
        setNotice('');
        try {
            const data = await db.getAttendanceRegister({ date, ...(classFilter ? { className: classFilter } : {}) });
            setRegister(data);
            const initial = {};
            for (const s of data.students) initial[s.email] = s.attendance?.status || 'present';
            setMarks(initial);
        } catch (err) {
            setNotice(err.message || 'Could not load the register.');
        } finally {
            setLoading(false);
        }
    }, [date, classFilter]);

    const loadOwn = useCallback(async () => {
        if (!user?.email) return;
        try {
            setOwn(await db.getStudentAttendance(user.email));
        } catch (err) {
            setNotice(err.message || 'Could not load your attendance.');
        }
    }, [user]);

    useEffect(() => { if (isStaff) loadRegister(); }, [isStaff, loadRegister]);
    useEffect(() => { if (!isStaff) loadOwn(); }, [isStaff, loadOwn]);

    const handleSave = async (e) => {
        e.preventDefault();
        const students = register?.students || [];
        if (!students.length) return;
        setSaving(true);
        setNotice('');
        try {
            const entries = students.map((s) => ({ studentEmail: s.email, status: marks[s.email] || 'present' }));
            const result = await db.markAttendance(date, entries);
            setNotice(`Saved attendance for ${result.marked} student(s) on ${date}.`);
            loadRegister();
        } catch (err) {
            setNotice(err.message || 'Could not save attendance.');
        } finally {
            setSaving(false);
        }
    };

    if (!isStaff) {
        const summary = own?.summary;
        return (
            <div style={{ padding: '1.5rem', maxWidth: '900px', margin: '0 auto' }}>
                <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>My Attendance</h1>
                {notice && <div style={{ ...cardStyle, color: '#b91c1c' }}>{notice}</div>}
                {!own ? <p>Loading…</p> : (
                    <>
                        <div style={cardStyle}>
                            <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
                                <div><div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>ATTENDANCE %</div><div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary?.percentage ?? '—'}</div></div>
                                <div><div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>PRESENT</div><div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary?.present ?? 0}</div></div>
                                <div><div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>ABSENT</div><div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary?.absent ?? 0}</div></div>
                                <div><div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>LATE</div><div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary?.late ?? 0}</div></div>
                                <div><div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>LEAVE</div><div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{summary?.leave ?? 0}</div></div>
                            </div>
                        </div>
                        <div style={cardStyle}>
                            {(own.records || []).length === 0 ? (
                                <p style={{ color: '#64748b', margin: 0 }}>No attendance marked yet.</p>
                            ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                    <thead><tr style={{ textAlign: 'left', color: '#64748b' }}><th style={{ padding: '0.4rem' }}>Date</th><th style={{ padding: '0.4rem' }}>Status</th><th style={{ padding: '0.4rem' }}>Remark</th></tr></thead>
                                    <tbody>
                                        {own.records.slice(0, 30).map((r) => (
                                            <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.4rem' }}>{r.date}</td>
                                                <td style={{ padding: '0.4rem', textTransform: 'capitalize' }}>{r.status.replace('_', ' ')}</td>
                                                <td style={{ padding: '0.4rem' }}>{r.remark || '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </>
                )}
            </div>
        );
    }

    return (
        <div style={{ padding: '1.5rem', maxWidth: '1000px', margin: '0 auto' }}>
            <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>Attendance Register</h1>
            <div style={cardStyle}>
                <form
                    onSubmit={(e) => { e.preventDefault(); loadRegister(); }}
                    style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'end' }}
                >
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                        Date<br /><input type="date" style={inputStyle} value={date} onChange={(e) => setDate(e.target.value)} />
                    </label>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                        Class (optional)<br /><input style={inputStyle} value={classFilter} onChange={(e) => setClassFilter(e.target.value)} placeholder="e.g. Grade 5" />
                    </label>
                    <button type="submit" style={primaryBtn} disabled={loading}>{loading ? 'Loading…' : 'Load register'}</button>
                </form>
            </div>

            {notice && <div style={{ ...cardStyle, color: '#475569' }}>{notice}</div>}

            {register && (
                <form onSubmit={handleSave} style={cardStyle}>
                    {register.students.length === 0 ? (
                        <p style={{ color: '#64748b', margin: 0 }}>No students found for this date/class in your access.</p>
                    ) : (
                        <>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr style={{ textAlign: 'left', color: '#64748b' }}>
                                        <th style={{ padding: '0.4rem' }}>Student</th>
                                        <th style={{ padding: '0.4rem' }}>Class</th>
                                        <th style={{ padding: '0.4rem' }}>Status</th>
                                        <th style={{ padding: '0.4rem' }}>Marked</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {register.students.map((s) => (
                                        <tr key={s.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '0.4rem' }}><strong>{s.name}</strong><div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{s.email}</div></td>
                                            <td style={{ padding: '0.4rem' }}>{[s.className, s.section].filter(Boolean).join('-') || '—'}</td>
                                            <td style={{ padding: '0.4rem' }}>
                                                <select
                                                    style={inputStyle} value={marks[s.email] || 'present'}
                                                    onChange={(e) => setMarks((prev) => ({ ...prev, [s.email]: e.target.value }))}
                                                >
                                                    {STATUSES.map((st) => <option key={st.value} value={st.value}>{st.label}</option>)}
                                                </select>
                                            </td>
                                            <td style={{ padding: '0.4rem', color: '#94a3b8' }}>{s.attendance ? 'Yes' : '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <div style={{ marginTop: '1rem' }}>
                                <button type="submit" style={primaryBtn} disabled={saving}>{saving ? 'Saving…' : `Save attendance for ${date}`}</button>
                            </div>
                        </>
                    )}
                </form>
            )}
        </div>
    );
};

export default AttendancePage;
