import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import db from '../services/api';

// Step 1 of the school ERP: one student's complete profile in a single view.
// Data comes from GET /api/student-360/:email (profile + academic + leave
// history + achievements). Fees/transport/sports/exams are later steps and
// are shown as placeholders rather than invented data.
const cardStyle = {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem',
    padding: '1.25rem', marginBottom: '1rem',
};
const headingStyle = {
    margin: '0 0 0.75rem', fontSize: '0.8rem', fontWeight: 700, color: '#64748b',
    textTransform: 'uppercase', letterSpacing: '0.05em',
};
const inputStyle = {
    width: '100%', padding: '0.5rem 0.75rem', borderRadius: '0.5rem',
    border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box',
};

const Field = ({ label, value }) => (
    <div>
        <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>{label}</div>
        <div style={{ fontSize: '0.9rem', color: '#1e293b' }}>{value || '—'}</div>
    </div>
);

const gridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' };

const Student360 = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const dashboardPath = user?.role === 'faculty' ? '/faculty-dashboard'
        : user?.role === 'hod' ? '/hod-dashboard'
        : '/student-dashboard';
    const isStaff = ['faculty', 'hod'].includes(user?.role);
    const ownEmail = user?.role === 'student' ? user.email : null;

    const [students, setStudents] = useState(isStaff ? [] : null);
    const [search, setSearch] = useState('');
    const [selectedEmail, setSelectedEmail] = useState(ownEmail || '');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [form, setForm] = useState(null);

    const loadStudents = useCallback(async (q = '') => {
        try {
            setStudents(await db.listStudents360(q ? { q } : {}));
        } catch (err) {
            setError(err.message || 'Could not load students.');
        }
    }, []);

    const load360 = useCallback(async (email) => {
        if (!email) { setData(null); return; }
        setLoading(true);
        setError('');
        try {
            const result = await db.getStudent360(email);
            setData(result);
            const p = result.profile || {};
            const x = result.extra || {};
            setForm({
                name: p.name || '', phone: p.phone || x.phone || '',
                className: p.className || '', section: p.section || x.section || '',
                admissionNo: p.admissionNo || '', registerNo: p.registerNo || '',
                address: p.address || x.address || '',
                guardianName: p.guardianName || '', guardianPhone: p.guardianPhone || x.guardianPhone || '',
            });
        } catch (err) {
            setData(null);
            setError(err.message || 'Could not load this student.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { if (isStaff) loadStudents(); }, [isStaff, loadStudents]);
    useEffect(() => { load360(selectedEmail); }, [selectedEmail, load360]);

    const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

    const handleSave = async (e) => {
        e.preventDefault();
        const profileId = data?.profile?.id || data?.profile?._id;
        if (!profileId || !form) return;
        setNotice('');
        try {
            await db.updateUser(profileId, {
                name: form.name, phone: form.phone, className: form.className,
                section: form.section, admissionNo: form.admissionNo,
                registerNo: form.registerNo, address: form.address,
                guardianName: form.guardianName, guardianPhone: form.guardianPhone,
            });
            // Section/address also live on StudentExtra; keep both in sync.
            await db.updateStudentExtra(selectedEmail, {
                section: form.section, address: form.address,
                guardianName: form.guardianName, guardianPhone: form.guardianPhone,
            }).catch(() => {});
            setNotice('Profile saved.');
            load360(selectedEmail);
            if (isStaff) loadStudents(search);
        } catch (err) {
            setNotice(err.message || 'Could not save the profile.');
        }
    };

    const profile = data?.profile || {};
    const extra = data?.extra || {};
    const academic = data?.academic || {};
    const leaves = data?.leaveHistory || { summary: {}, recent: [] };
    const achievements = data?.achievements || {};

    return (
        <div style={{ padding: '1.5rem', maxWidth: '1100px', margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
                <button
                    type="button" onClick={() => navigate(dashboardPath)}
                    style={{ padding: '0.4rem 0.85rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}
                >
                    ← Back to Dashboard
                </button>
            </div>
            <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>Student 360° Profile</h1>

            {isStaff && (
                <div style={cardStyle}>
                    <h2 style={headingStyle}>Find a student</h2>
                    <form
                        onSubmit={(e) => { e.preventDefault(); loadStudents(search); }}
                        style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}
                    >
                        <input
                            style={inputStyle} value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search name, email, register / admission no."
                        />
                        <button type="submit" style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Search</button>
                    </form>
                    {students === null ? <p>Loading…</p> : students.length === 0 ? (
                        <p style={{ color: '#64748b' }}>No students found for your access.</p>
                    ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {students.map((s) => (
                                <button
                                    key={s.id} type="button"
                                    onClick={() => setSelectedEmail(s.email)}
                                    style={{
                                        padding: '0.4rem 0.75rem', borderRadius: '999px', cursor: 'pointer',
                                        border: '1px solid #cbd5e1', fontSize: '0.8rem',
                                        background: selectedEmail === s.email ? '#2563eb' : '#f8fafc',
                                        color: selectedEmail === s.email ? '#fff' : '#1e293b', fontWeight: 600,
                                    }}
                                >
                                    {s.name}{s.className ? ` · ${s.className}${s.section ? `-${s.section}` : ''}` : ''}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {error && <div style={{ ...cardStyle, color: '#b91c1c', borderColor: '#fecaca' }}>{error}</div>}
            {loading && <p>Loading profile…</p>}
            {!loading && !selectedEmail && <p style={{ color: '#64748b' }}>Select a student above to view their 360° profile.</p>}

            {data && form && (
                <>
                    <div style={cardStyle}>
                        <h2 style={headingStyle}>{profile.name} — Personal</h2>
                        <form onSubmit={handleSave}>
                            <div style={gridStyle}>
                                <label>Full name<input style={inputStyle} value={form.name} onChange={set('name')} /></label>
                                <label>Phone<input style={inputStyle} value={form.phone} onChange={set('phone')} /></label>
                                <label>Class<input style={inputStyle} value={form.className} onChange={set('className')} placeholder="e.g. Grade 5" /></label>
                                <label>Section<input style={inputStyle} value={form.section} onChange={set('section')} /></label>
                                <label>Admission no.<input style={inputStyle} value={form.admissionNo} onChange={set('admissionNo')} /></label>
                                <label>Register no.<input style={inputStyle} value={form.registerNo} onChange={set('registerNo')} /></label>
                                <label>Guardian name<input style={inputStyle} value={form.guardianName} onChange={set('guardianName')} /></label>
                                <label>Guardian phone<input style={inputStyle} value={form.guardianPhone} onChange={set('guardianPhone')} /></label>
                                <label>Address<input style={inputStyle} value={form.address} onChange={set('address')} /></label>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '1rem' }}>
                                <button type="submit" style={{ padding: '0.5rem 1.25rem', borderRadius: '0.5rem', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Save profile</button>
                                {notice && <span style={{ color: '#475569', fontSize: '0.875rem' }}>{notice}</span>}
                            </div>
                        </form>
                        <div style={{ ...gridStyle, marginTop: '1rem' }}>
                            <Field label="Email" value={profile.email} />
                            <Field label="Email (personal)" value={extra.personalEmail} />
                            <Field label="Date of birth" value={extra.dob} />
                            <Field label="Blood group" value={extra.bloodGroup} />
                            <Field label="Gender" value={extra.gender} />
                            <Field label="Parent phone" value={profile.parentPhone || extra.parentPhone} />
                        </div>
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>Academic</h2>
                        <div style={gridStyle}>
                            <Field label="Class / Section" value={[profile.className, profile.section].filter(Boolean).join(' - ')} />
                            <Field label="CGPA" value={academic.cgpa} />
                            <Field label="Attendance %" value={data.attendanceRegister?.summary?.percentage != null ? `${data.attendanceRegister.summary.percentage}% (${data.attendanceRegister.summary.present} present / ${data.attendanceRegister.summary.totalMarked} marked)` : (academic.attendance || '')} />
                            <Field label="Department / Year" value={[profile.department, profile.year].filter(Boolean).join(' · ')} />
                        </div>
                        <p style={{ color: '#94a3b8', fontSize: '0.8rem', marginBottom: 0 }}>
                            Attendance % comes from the daily register (Step 2); exam results arrive in a later step.
                        </p>
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>
                            Leave history — {leaves.summary.total || 0} total
                            ({leaves.summary.approved || 0} approved · {leaves.summary.pending || 0} pending · {leaves.summary.rejected || 0} rejected)
                        </h2>
                        {(leaves.recent || []).length === 0 ? (
                            <p style={{ color: '#64748b', margin: 0 }}>No leave requests yet.</p>
                        ) : (
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr style={{ textAlign: 'left', color: '#64748b' }}>
                                        <th style={{ padding: '0.4rem' }}>Type</th><th style={{ padding: '0.4rem' }}>From</th>
                                        <th style={{ padding: '0.4rem' }}>To</th><th style={{ padding: '0.4rem' }}>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {leaves.recent.map((r) => (
                                        <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '0.4rem' }}>{r.type || r.leaveType}</td>
                                            <td style={{ padding: '0.4rem' }}>{r.fromDate}</td>
                                            <td style={{ padding: '0.4rem' }}>{r.toDate}</td>
                                            <td style={{ padding: '0.4rem' }}>{r.status}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>Achievements</h2>
                        <div style={gridStyle}>
                            <Field label="Events" value={String((achievements.events || []).length)} />
                            <Field label="Internships" value={String((achievements.internships || []).length)} />
                            <Field label="Publications" value={String((achievements.publications || []).length)} />
                            <Field label="Patents" value={String((achievements.patents || []).length)} />
                        </div>
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>Fees — amount payable ({data.fees?.academicYear || '—'})</h2>
                        {data.fees ? (
                            <div style={gridStyle}>
                                <Field label="Tuition fee" value={`₹${Number(data.fees.tuitionFee || 0).toLocaleString('en-IN')}`} />
                                {data.fees.isHosteller && <Field label="Hostel fee" value={`₹${Number(data.fees.hostelFee || 0).toLocaleString('en-IN')}`} />}
                                <Field label="Total payable" value={`₹${Number(data.fees.totalPayable || 0).toLocaleString('en-IN')}`} />
                            </div>
                        ) : (
                            <p style={{ color: '#64748b', margin: 0 }}>Fee details are not updated yet.</p>
                        )}
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>Exams — latest result</h2>
                        {data.exams ? (
                            <div style={gridStyle}>
                                <Field label="Exam" value={`${data.exams.latestExamName}${data.exams.academicYear ? ` (${data.exams.academicYear})` : ''}`} />
                                <Field label="Percentage" value={`${data.exams.percentage}%`} />
                                <Field label="Grade" value={`${data.exams.grade} · ${data.exams.passed ? 'PASS' : 'FAIL'}`} />
                                <Field label="Total" value={`${data.exams.totalObtained} / ${data.exams.totalMax}`} />
                            </div>
                        ) : (
                            <p style={{ color: '#64748b', margin: 0 }}>No exam results published yet.</p>
                        )}
                    </div>

                    {['Transport', 'Sports'].map((label) => (
                        <div key={label} style={cardStyle}>
                            <h2 style={headingStyle}>{label}</h2>
                            <p style={{ color: '#94a3b8', margin: 0 }}>Coming in a later step — included here so the 360° view is complete from day one.</p>
                        </div>
                    ))}
                </>
            )}
        </div>
    );
};

export default Student360;
