import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import db from '../services/api';
import { downloadFeeInvoice } from '../utils/feeInvoicePdf';

// Step 3: fees are read-only here by design. Amounts are maintained in the
// database only (backend/scripts/seedStudentFees.js) — no screen in this
// app can create or change them. Students see only their own record;
// staff see the same view for students they already have access to.
const cardStyle = {
    background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem',
    padding: '1.25rem', marginBottom: '1rem',
};
const headingStyle = {
    margin: '0 0 0.75rem', fontSize: '0.8rem', fontWeight: 700, color: '#64748b',
    textTransform: 'uppercase', letterSpacing: '0.05em',
};
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const FeesPage = () => {
    const { user } = useAuth();
    const isStaff = ['faculty', 'hod'].includes(user?.role);

    const [students, setStudents] = useState(isStaff ? [] : null);
    const [search, setSearch] = useState('');
    const [selectedEmail, setSelectedEmail] = useState(user?.role === 'student' ? user.email : '');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const loadStudents = useCallback(async (q = '') => {
        try { setStudents(await db.listStudents360(q ? { q } : {})); }
        catch (err) { setError(err.message || 'Could not load students.'); }
    }, []);

    const loadFee = useCallback(async (email) => {
        if (!email) { setData(null); return; }
        setLoading(true);
        setError('');
        try { setData(await db.getStudentFee(email)); }
        catch (err) { setData(null); setError(err.message || 'Could not load fee details.'); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { if (isStaff) loadStudents(); }, [isStaff, loadStudents]);
    useEffect(() => { loadFee(selectedEmail); }, [selectedEmail, loadFee]);

    const fee = data?.records?.[0] || null;
    const student = data?.student || {};

    return (
        <div style={{ padding: '1.5rem', maxWidth: '900px', margin: '0 auto' }}>
            <h1 style={{ marginTop: 0, fontSize: '1.5rem' }}>My Fees</h1>

            {isStaff && (
                <div style={cardStyle}>
                    <h2 style={headingStyle}>Find a student</h2>
                    <form onSubmit={(e) => { e.preventDefault(); loadStudents(search); }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <input
                            style={{ flex: 1, padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                            value={search} onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search name, email, register / admission no."
                        />
                        <button type="submit" style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Search</button>
                    </form>
                    {students === null ? <p>Loading…</p> : students.length === 0 ? (
                        <p style={{ color: '#64748b', margin: 0 }}>No students found for your access.</p>
                    ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {students.map((s) => (
                                <button
                                    key={s.id} type="button" onClick={() => setSelectedEmail(s.email)}
                                    style={{
                                        padding: '0.4rem 0.75rem', borderRadius: '999px', cursor: 'pointer',
                                        border: '1px solid #cbd5e1', fontSize: '0.8rem',
                                        background: selectedEmail === s.email ? '#2563eb' : '#f8fafc',
                                        color: selectedEmail === s.email ? '#fff' : '#1e293b', fontWeight: 600,
                                    }}
                                >
                                    {s.name}{s.className ? ` · ${s.className}` : ''}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {error && <div style={{ ...cardStyle, color: '#b91c1c', borderColor: '#fecaca' }}>{error}</div>}
            {loading && <p>Loading fee details…</p>}
            {!loading && !selectedEmail && <p style={{ color: '#64748b' }}>Select a student above to view their fees.</p>}

            {data && !fee && (
                <div style={cardStyle}>
                    <p style={{ margin: 0, color: '#475569' }}>
                        Fee details are not updated yet{student.name ? ` for ${student.name}` : ''}.
                    </p>
                </div>
            )}

            {data && fee && (
                <>
                    <div style={cardStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                            <div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{student.name}</div>
                                <div style={{ color: '#64748b', fontSize: '0.875rem' }}>
                                    {[student.className, student.section].filter(Boolean).join(' - ')}
                                    {student.admissionNo ? ` · Admission ${student.admissionNo}` : ''}
                                    {` · ${fee.academicYear || ''}`}
                                    {fee.isHosteller ? ' · Hosteller' : ''}
                                </div>
                                <div style={{ marginTop: '0.75rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>Total amount payable</div>
                                <div style={{ fontSize: '2rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{inr(fee.totalPayable)}</div>
                                {fee.dueDate && <div style={{ color: '#b45309', fontSize: '0.875rem', fontWeight: 600 }}>Due date: {fee.dueDate}</div>}
                            </div>
                            <button
                                type="button" onClick={() => downloadFeeInvoice(student, fee)}
                                style={{ padding: '0.6rem 1.25rem', borderRadius: '0.5rem', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                            >
                                ⬇ Download Invoice
                            </button>
                        </div>
                    </div>

                    <div style={cardStyle}>
                        <h2 style={headingStyle}>Fee breakdown</h2>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                            <tbody>
                                <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                                    <td style={{ padding: '0.6rem 0.4rem' }}>Tuition Fee</td>
                                    <td style={{ padding: '0.6rem 0.4rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{inr(fee.tuitionFee)}</td>
                                </tr>
                                {fee.isHosteller && (
                                    <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                                        <td style={{ padding: '0.6rem 0.4rem' }}>Hostel Fee</td>
                                        <td style={{ padding: '0.6rem 0.4rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{inr(fee.hostelFee)}</td>
                                    </tr>
                                )}
                                <tr>
                                    <td style={{ padding: '0.6rem 0.4rem', fontWeight: 700 }}>Total Amount Payable</td>
                                    <td style={{ padding: '0.6rem 0.4rem', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{inr(fee.totalPayable)}</td>
                                </tr>
                            </tbody>
                        </table>
                        {(data.records || []).length > 1 && (
                            <div style={{ marginTop: '1rem' }}>
                                <h3 style={{ ...headingStyle, marginBottom: '0.4rem' }}>Previous years</h3>
                                {(data.records || []).slice(1).map((r) => (
                                    <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 0', color: '#475569', fontSize: '0.875rem' }}>
                                        <span>{r.academicYear}</span>
                                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{inr(r.totalPayable)}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export default FeesPage;
