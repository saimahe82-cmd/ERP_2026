import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import leaveService from '../services/leaveService';
import logo from '../assets/nec-logo.jpeg';
import './FacultyDashboard.css';
import db from '../services/api';
import useAutoRefresh from '../hooks/useAutoRefresh';
import AddStudentModal from '../components/AddStudentModal';
import ActionModal from '../components/ActionModal';
import { jsPDF } from 'jspdf';
import { downloadStudentProfilePdf } from '../utils/studentPdf';

// OD geotag locations are stored as JSON ({ lat, lng }); older records may hold
// a plain string, so parse defensively and ignore anything unusable.
const parseOdLocation = (value) => {
    if (!value || typeof value !== 'string') return null;
    try {
        const parsed = JSON.parse(value);
        return parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng) ? parsed : null;
    } catch {
        return null;
    }
};

/* ─────────────────────────────────────────────────────────────
   HELPERS & DATA
───────────────────────────────────────────────────────────── */

/* ─────────────────────────────────────────────────────────────
   LOCAL STORAGE HELPERS
───────────────────────────────────────────────────────────── */
const emptyExtra = () => ({
    phone: '', bloodGroup: '', address: '', parentName: '', parentPhone: '',
    fatherName: '', fatherPhone: '', fatherOccupation: '', fatherIncome: '',
    motherName: '', motherPhone: '', motherOccupation: '', motherIncome: '',
    siblings: [],
    caste: '', community: '',
    sslcSchool: '', sslcPlace: '', sslcGained: '', sslcTotal: '',
    hscSchool: '', hscPlace: '', hscGained: '', hscTotal: '',
    diplomaSchool: '', diplomaPlace: '', diplomaGained: '', diplomaTotal: '', diplomaApplicable: false,
    currentSemester: '',
    semesterGPAs: {
        sem1: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem2: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem3: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem4: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem5: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem6: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem7: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' },
        sem8: { gpa: '', courses: [], labCourses: [], marksheet: null, marksheetName: '' }
    },
    cgpa: '', attendance: '', section: '', notes: '',
    events: [], internships: [], publications: [],
    certifications: { nptel: [], pattern: [], vertical: [], others: [] },
    gender: '',
});

const getExtra = async (email) => {
    try {
        const r = await db.getStudentExtra(email);
        return { ...emptyExtra(), ...(r || {}) };
    } catch { return emptyExtra(); }
};

/* ─────────────────────────────────────────────────────────────
   TINY HELPERS
───────────────────────────────────────────────────────────── */
const getStatusConfig = (status) => {
    const config = {
        approved: { label: 'Approved', color: '#10b981', bg: '#dcfce7', icon: 'fa-check' },
        rejected: { label: 'Rejected', color: '#ef4444', bg: '#fee2e2', icon: 'fa-xmark' },
        pending: { label: 'Pending', color: '#f59e0b', bg: '#fef3c7', icon: 'fa-clock' },
    };
    return config[status] || { label: status, color: '#64748b', bg: '#f1f5f9', icon: 'fa-circle' };
};

const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatDateTime = (dateStr) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const getDuration = (from, to) => {
    if (!from || !to) return '-';
    const diff = Math.ceil((new Date(to) - new Date(from)) / (1000 * 60 * 60 * 24)) + 1;
    return diff <= 0 ? '-' : diff === 1 ? '1 Day' : `${diff} Days`;
};

/* ─────────────────────────────────────────────────────────────
   REQUEST DETAIL MODAL
───────────────────────────────────────────────────────────── */
const RequestDetailModal = ({ request, onClose, onApprove, onReject, onForward, facultyEmail, userRole }) => {
    const [remarks, setRemarks] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const isProctor = request.proctorEmail?.toLowerCase() === facultyEmail.toLowerCase();
    const isClassFaculty = request.classFacultyEmail?.toLowerCase() === facultyEmail.toLowerCase();
    // Requests with neither assigned are shown to every faculty member, so any
    // of them can act on it (mirrors the backend rule).
    const isUnassigned = !request.proctorEmail && !request.classFacultyEmail;
    const canApprove = isProctor || isClassFaculty || isUnassigned;

    const statusConfig = getStatusConfig(request.facultyStatus || 'pending');
    const odLocation = parseOdLocation(request.odProofLocation);

    const handleApprove = async (e) => {
        e.preventDefault();
        if (!canApprove) return;
        setIsLoading(true);
        try {
            // The parent performs the API call and refreshes the list exactly
            // once; calling it here as well approved twice.
            await onApprove(request.id, request.studentName);
            onClose();
        } catch (err) {
            alert(err.message || 'Failed to approve request.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleReject = async (e) => {
        e.preventDefault();
        if (!canApprove) return;
        if (!remarks.trim()) {
            alert('Please provide a rejection reason.');
            return;
        }
        setIsLoading(true);
        try {
            // The parent sends the rejection with this reason; it no longer
            // opens a second modal after this one.
            await onReject(request.id, request.studentName, remarks.trim());
            onClose();
        } catch (err) {
            alert(err.message || 'Failed to reject request.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleForward = async () => {
        if (!canApprove || !onForward) return;
        setIsLoading(true);
        try {
            // Advances the request one step: proctor → class faculty (if any),
            // otherwise straight to the HOD. The backend decides the step.
            await onForward(request.id, request.studentName);
            onClose();
        } catch (err) {
            alert(err.message || 'Failed to forward request.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="request-detail-modal" onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9', background: '#f8fafc', borderRadius: '1rem 1rem 0 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <i className="fas fa-file-alt" style={{ fontSize: '1.25rem', color: '#1f4ed8' }}></i>
                        <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>Request Details</h2>
                    </div>
                    <button onClick={onClose} style={{ width: '32px', height: '32px', border: 'none', background: '#e2e8f0', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: '1rem' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>

                <div style={{ padding: '1.75rem' }}>
                    {/* Request Header */}
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
                        <div>
                            <p style={{ margin: '0 0 0.25rem', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Student</p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <div style={{ width: '44px', height: '44px', borderRadius: '50%', background: 'linear-gradient(135deg,#1e3a8a 0%,#0ea5e9 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: '1rem', flexShrink: 0 }}>
                                    {request.studentName?.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                    <p style={{ margin: 0, fontWeight: 700, color: '#1e293b', fontSize: '1rem' }}>{request.studentName}</p>
                                    <p style={{ margin: '0.125rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>{request.studentEmail}</p>
                                    {request.registerNo && <p style={{ margin: '0.125rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>Reg: {request.registerNo}</p>}
                                </div>
                            </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <p style={{ margin: '0 0 0.25rem', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Status</p>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', background: statusConfig.bg, color: statusConfig.color, borderRadius: '0.75rem', fontSize: '0.875rem', fontWeight: 700 }}>
                                <i className={`fas ${statusConfig.icon}`} aria-hidden="true" /> {statusConfig.label}
                            </span>
                            {request.rejectionReason && (
                                <div style={{ marginTop: '0.5rem', color: '#ef4444', fontSize: '0.875rem' }}>
                                    <strong>Rejection Reason:</strong> {request.rejectionReason}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Request Info Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Type</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem' }}>{request.type}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Leave Type</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem' }}>{request.leaveType}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Duration</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem', fontWeight: 700 }}>{getDuration(request.fromDate, request.toDate)}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>From Date</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem' }}>{formatDate(request.fromDate)}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>To Date</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.9375rem' }}>{formatDate(request.toDate)}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Applied On</p>
                            <p style={{ margin: 0, color: '#1e293b', fontSize: '0.875rem' }}>{formatDateTime(request.appliedAt)}</p>
                        </div>
                    </div>

                    {/* Reason */}
                    <div style={{ marginBottom: '1.5rem' }}>
                        <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Reason</p>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', minHeight: '80px', display: 'flex', alignItems: 'center' }}>
                            <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem', lineHeight: 1.5 }}>{request.reason}</p>
                        </div>
                    </div>

                    {/* R&D submission details */}
                    {(() => {
                        const rows = [
                            ['Journal', request.journalName],
                            ['ISSN', request.issn],
                            ['Indexed in', Array.isArray(request.indexedIn) ? request.indexedIn.join(', ') : request.indexedIn],
                            ['Impact factor', request.impactFactor],
                            ['Volume / Issue / Year', request.volumeIssueYear],
                            ['DOI', request.doi],
                            ['Conference', request.conferenceName],
                            ['Organized by', request.organizedBy],
                            ['Venue', request.venue],
                            ['Conference date', request.conferenceDate],
                            ['ISBN', request.isbn],
                            ['Patent title', request.patentTitle],
                            ['Application no.', request.applicationNo],
                            ['Filing date', request.filingDate],
                            ['Patent status', request.patentStatus],
                            ['Funding agency', request.fundingAgency],
                            ['Sanctioned amount', request.sanctionedAmount],
                            ['Duration', request.duration],
                        ].filter(([, value]) => value !== undefined && value !== null && value !== '');

                        if (!request.activityType && rows.length === 0) return null;

                        return (
                            <div style={{ marginBottom: '1.5rem' }}>
                                <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>R&amp;D Details</p>
                                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                                    {request.activityType && (
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.25rem 0', fontSize: '0.875rem' }}>
                                            <span style={{ color: '#64748b', textTransform: 'capitalize' }}>Activity</span>
                                            <span style={{ color: '#1e293b', fontWeight: 600, textTransform: 'capitalize', textAlign: 'right' }}>{request.activityType}</span>
                                        </div>
                                    )}
                                    {rows.map(([label, value]) => (
                                        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.25rem 0', fontSize: '0.875rem' }}>
                                            <span style={{ color: '#64748b' }}>{label}</span>
                                            <span style={{ color: '#1e293b', fontWeight: 600, textAlign: 'right' }}>{value}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })()}

                    {/* Attachments (order copy / R&D proof) */}
                    {(request.orderCopy || request.document) && (
                        <div style={{ marginBottom: '1.5rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Attachments</p>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                                {request.orderCopy && (
                                    <button
                                        type="button"
                                        onClick={() => db.openUpload(request.orderCopy).catch(() => alert('Unable to open the order copy.'))}
                                        style={{ padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                    >
                                        <i className="fas fa-paperclip" /> {request.orderCopyName || 'View order copy'}
                                    </button>
                                )}
                                {request.document && (
                                    <button
                                        type="button"
                                        onClick={() => db.openUpload(request.document).catch(() => alert('Unable to open the document.'))}
                                        style={{ padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                    >
                                        <i className="fas fa-file-pdf" /> {request.documentName || 'View document'}
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Proctor / Class Faculty Info */}
                    {(request.proctorEmail || request.classFacultyEmail) && (
                        <div style={{ marginBottom: '1.5rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Approval Chain</p>
                            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'start' }}>
                                <div style={{ flex: 1, padding: '0.75rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', textAlign: 'center' }}>
                                    <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>Proctor</p>
                                    <p style={{ margin: 0, color: '#1e293b', fontSize: '0.875rem' }}>{request.proctorEmail || '—'}</p>
                                    <p style={{ margin: '0.25rem 0 0', color: getStatusConfig(request.proctorStatus || 'pending').color, fontSize: '0.75rem', fontWeight: 600, textTransform: 'capitalize' }}>{request.proctorStatus || 'pending'}</p>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', color: '#94a3b8' }}>
                                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14"/></svg>
                                </div>
                                <div style={{ flex: 1, padding: '0.75rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', textAlign: 'center' }}>
                                    <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>Class Faculty</p>
                                    <p style={{ margin: 0, color: '#1e293b', fontSize: '0.875rem' }}>{request.classFacultyEmail || '—'}</p>
                                    <p style={{ margin: '0.25rem 0 0', color: getStatusConfig(request.classFacultyStatus || 'pending').color, fontSize: '0.75rem', fontWeight: 600, textTransform: 'capitalize' }}>{request.classFacultyStatus || 'pending'}</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* OD Proof */}
                    {request.odProof && (
                        <div style={{ marginBottom: '1.5rem' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>OD Verification Proof</p>
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                {/^(data:|blob:|https?:)/i.test(request.odProof) ? (
                                    <img src={request.odProof} alt="OD Proof" style={{ width: '60px', height: '60px', borderRadius: '0.5rem', objectFit: 'cover' }} />
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => db.openUpload(request.odProof).catch(() => {})}
                                        style={{ padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', color: '#1e293b', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                    >
                                        <i className="fas fa-paperclip" /> View proof
                                    </button>
                                )}
                                <div>
                                    <p style={{ margin: 0, color: '#1e293b', fontSize: '0.875rem', fontWeight: 600 }}>Uploaded Proof</p>
                                    {odLocation && (
                                        <a href={`https://www.google.com/maps/search/?api=1&query=${odLocation.lat},${odLocation.lng}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.25rem', color: '#2563eb', textDecoration: 'none', fontSize: '0.875rem', fontWeight: 600 }}>
                                            <i className="fas fa-location-dot" aria-hidden="true" /> View location
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Action Buttons */}
                    {canApprove && request.facultyStatus === 'pending' && (
                        <div style={{ marginTop: '1rem' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Remarks / Reason</label>
                            <textarea
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                placeholder="Required when rejecting; optional when approving"
                                rows={3}
                                style={{ width: '100%', padding: '0.75rem', borderRadius: '0.75rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', resize: 'vertical', boxSizing: 'border-box' }}
                            />
                        </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1rem' }}>
                        {canApprove && request.facultyStatus === 'pending' && (
                            <>
                                <button onClick={handleReject} disabled={isLoading} style={{
                                    flex: 1, minWidth: '140px', padding: '0.75rem 1.25rem', background: '#ef4444', color: '#fff',
                                    border: 'none', borderRadius: '0.75rem', fontWeight: 700, cursor: isLoading ? 'not-allowed' : 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                                }}>
                                    {isLoading ? <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/><path d="M12 6v6M12 12v6"/></svg></span> : 'Reject'}
                                </button>
                                <button onClick={handleForward} disabled={isLoading || !onForward} title="Advance this request to the next approver (HOD when no other faculty stage remains)" style={{
                                    flex: 1, minWidth: '160px', padding: '0.75rem 1.25rem', background: '#0a1628', color: '#fff',
                                    border: 'none', borderRadius: '0.75rem', fontWeight: 700, cursor: isLoading ? 'not-allowed' : 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                                }}>
                                    {isLoading ? <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/><path d="M12 6v6M12 12v6"/></svg></span> : <span><i className="fas fa-arrow-right" /> Forward to HOD</span>}
                                </button>
                                <button onClick={handleApprove} disabled={isLoading} style={{
                                    flex: 1, minWidth: '140px', padding: '0.75rem 1.25rem', background: '#10b981', color: '#fff',
                                    border: 'none', borderRadius: '0.75rem', fontWeight: 700, cursor: isLoading ? 'not-allowed' : 'pointer',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                                }}>
                                    {isLoading ? <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/><path d="M12 6v6M12 12v6"/></svg></span> : <span>Approve Request</span>}
                                </button>
                            </>
                        )}
                        {!canApprove && (
                            <button disabled style={{
                                flex: 1, padding: '0.75rem 1.25rem', background: '#e2e8f0', color: '#94a3b8',
                                border: 'none', borderRadius: '0.75rem', fontWeight: 700,
                                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                            }}>
                            Not Authorized
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

/* ─────────────────────────────────────────────────────────────
   STUDENT PROFILE MODAL
───────────────────────────────────────────────────────────── */
const StudentProfileModal = ({ student, onClose, onDownloadPDF }) => {
    const [extra, setExtra] = useState(emptyExtra());
    const [loading, setLoading] = useState(true);
    const [leaveRequests, setLeaveRequests] = useState([]);

    useEffect(() => {
        const loadData = async () => {
            try {
                const [ex, requests] = await Promise.all([
                    getExtra(student.email),
                    leaveService.getAllRequests()
                ]);
                setExtra({ ...emptyExtra(), ...(ex || {}) });
                setLeaveRequests((requests || []).filter(r => r.studentEmail === student.email));
            } catch (err) {
                console.error('Failed to load student data:', err);
            } finally {
                setLoading(false);
            }
        };
        loadData();
    }, [student.email]);

    if (loading) {
        return (
            <div className="modal-overlay">
                <div className="modal" style={{ width: '400px' }}>
                    <div style={{ padding: '2rem', textAlign: 'center' }}>
                        <div className="loading-spinner" style={{ width: '40px', height: '40px', border: '4px solid #e2e8f0', borderTopColor: '#1f4ed8', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto' }}></div>
                        <p style={{ marginTop: '1rem', color: '#64748b' }}>Loading student profile...</p>
                    </div>
                </div>
            </div>
        );
    }

    const approvedLeaves = leaveRequests.filter(r => r.status === 'approved' && r.type?.toLowerCase().includes('leave')).length;
    const pendingLeaves = leaveRequests.filter(r => r.status === 'pending').length;
    const rejectedLeaves = leaveRequests.filter(r => r.status === 'rejected').length;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="student-profile-modal" onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9', background: '#f8fafc', borderRadius: '1rem 1rem 0 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{ width: '44px', height: '44px', borderRadius: '50%', background: 'linear-gradient(135deg,#1e3a8a 0%,#0ea5e9 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: '1.25rem', flexShrink: 0 }}>
                            {student.name?.charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>{student.name}</h2>
                            <p style={{ margin: '0.125rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>{student.email}</p>
                        </div>
                    </div>
                    <button onClick={onClose} style={{ width: '32px', height: '32px', border: 'none', background: '#e2e8f0', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: '1rem' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>

                <div style={{ padding: '1.75rem' }}>
                    {/* Student Stats */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', textAlign: 'center' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Approved Leaves</p>
                            <p style={{ margin: 0, color: '#10b981', fontSize: '1.5rem', fontWeight: 700 }}>{approvedLeaves}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', textAlign: 'center' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Pending Requests</p>
                            <p style={{ margin: 0, color: '#f59e0b', fontSize: '1.5rem', fontWeight: 700 }}>{pendingLeaves}</p>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', textAlign: 'center' }}>
                            <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Rejected</p>
                            <p style={{ margin: 0, color: '#ef4444', fontSize: '1.5rem', fontWeight: 700 }}>{rejectedLeaves}</p>
                        </div>
                    </div>

                    {/* Student Info */}
                    <div style={{ marginBottom: '1.5rem' }}>
                        <p style={{ margin: '0 0 0.75rem', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Student Information</p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Register No</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{student.registerNo || '—'}</p>
                            </div>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Department</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{student.department || '—'}</p>
                            </div>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Year</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{student.year || '—'}</p>
                            </div>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Phone</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{extra.phone || '—'}</p>
                            </div>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Section</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{extra.section || '—'}</p>
                            </div>
                            <div>
                                <p style={{ margin: '0 0 0.25rem', fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>CGPA</p>
                                <p style={{ margin: 0, color: '#334155', fontSize: '0.9375rem' }}>{extra.cgpa || '—'}</p>
                            </div>
                        </div>
                    </div>

                    {/* Leave History */}
                    {leaveRequests.length > 0 && (
                        <div style={{ marginBottom: '1.5rem' }}>
                            <p style={{ margin: '0 0 0.75rem', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Leave & OD History</p>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                                            <th style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>Type</th>
                                            <th style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>Period</th>
                                            <th style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>Reason</th>
                                            <th style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {leaveRequests.slice(0, 5).map(r => {
                                            const sc = getStatusConfig(r.status || 'pending');
                                            return (
                                                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                    <td style={{ padding: '0.75rem', color: '#334155', fontSize: '0.8125rem' }}>{r.type}</td>
                                                    <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{formatDate(r.fromDate)} to {formatDate(r.toDate)}</td>
                                                    <td style={{ padding: '0.75rem', color: '#334155', fontSize: '0.8125rem', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.reason || '—'}</td>
                                                    <td style={{ padding: '0.75rem', color: sc.color, fontWeight: 700, textTransform: 'capitalize', fontSize: '0.75rem' }}>{sc.label}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {leaveRequests.length > 5 && (
                                <p style={{ marginTop: '0.5rem', color: '#64748b', fontSize: '0.8125rem' }}>{leaveRequests.length - 5} more requests...</p>
                            )}
                        </div>
                    )}

                    {/* Action Buttons */}
                    <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                        <button onClick={() => { onClose(); onDownloadPDF(student.email); }} style={{
                            padding: '0.6rem 1.25rem', background: '#1e3a8a', color: '#fff',
                            border: 'none', borderRadius: '0.75rem', fontWeight: 700, cursor: 'pointer', fontSize: '0.875rem',
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                        }}>
                            <i className="fas fa-file-pdf" style={{ fontSize: '0.875rem' }}></i> Download PDF
                        </button>
                        <button onClick={onClose} style={{
                            padding: '0.6rem 1.25rem', background: '#f8fafc', color: '#475569',
                            border: '1px solid #e2e8f0', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                        }}>Close</button>
                    </div>
                </div>
            </div>
        </div>
    );
};

/* ─────────────────────────────────────────────────────────────
   MAIN FACULTY DASHBOARD
───────────────────────────────────────────────────────────── */
/* ─────────────────────────────────────────────────────────────
   NAV DRAWER
   ───────────────────────────────────────────────────────────── */
const NavDrawer = ({ isOpen, onClose, facultyData, onLogout, navigate, onTrackHistory }) => {
    if (!isOpen) return null;
    return (
        <>
            <div className="nav-drawer-overlay" onClick={onClose} />
            <div className="nav-drawer">
                <div className="nav-drawer-header">
                    <div className="nav-drawer-avatar">{facultyData?.avatar || facultyData?.name?.charAt(0) || 'F'}</div>
                    <h3 className="nav-drawer-name">{facultyData?.name}</h3>
                    <p className="nav-drawer-sub">{facultyData?.subject}</p>
                    <p className="nav-drawer-sub">{facultyData?.email}</p>
                    <button className="nav-drawer-close" onClick={onClose} aria-label="Close navigation"><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>
                <div className="nav-drawer-body">
                    <div className="nav-drawer-section">Menu</div>
                    <button className="nav-drawer-item" onClick={() => { onClose(); navigate('/faculty-apply'); }}>
                        <span className="nav-drawer-icon"><i className="fas fa-file-pen" aria-hidden="true" /></span>
                        <span style={{ flex: 1 }}>
                            <span className="nav-drawer-label" style={{ display: 'block' }}>Apply Leave / OD</span>
                            <span className="nav-drawer-desc" style={{ display: 'block' }}>Submit a new request</span>
                        </span>
                    </button>
                    <button className="nav-drawer-item" onClick={() => { onClose(); onTrackHistory(); }}>
                        <span className="nav-drawer-icon"><i className="fas fa-clock-rotate-left" aria-hidden="true" /></span>
                        <span style={{ flex: 1 }}>
                            <span className="nav-drawer-label" style={{ display: 'block' }}>Track Leave History</span>
                            <span className="nav-drawer-desc" style={{ display: 'block' }}>View processed requests</span>
                        </span>
                    </button>
                    <button className="nav-drawer-item" onClick={() => { onClose(); navigate('/faculty-list'); }}>
                        <span className="nav-drawer-icon"><i className="fas fa-list" aria-hidden="true" /></span>
                        <span style={{ flex: 1 }}>
                            <span className="nav-drawer-label" style={{ display: 'block' }}>List</span>
                            <span className="nav-drawer-desc" style={{ display: 'block' }}>Students added by you</span>
                        </span>
                    </button>
                    <button className="nav-drawer-item" onClick={() => { onClose(); navigate('/student-360'); }}>
                        <span className="nav-drawer-icon"><i className="fas fa-user" aria-hidden="true" /></span>
                        <span style={{ flex: 1 }}>
                            <span className="nav-drawer-label" style={{ display: 'block' }}>Student 360°</span>
                            <span className="nav-drawer-desc" style={{ display: 'block' }}>Complete profile of a student</span>
                        </span>
                    </button>
                    <button className="nav-drawer-item" onClick={() => { onClose(); navigate('/exams'); }}>
                        <span className="nav-drawer-icon"><i className="fas fa-chart-column" aria-hidden="true" /></span>
                        <span style={{ flex: 1 }}>
                            <span className="nav-drawer-label" style={{ display: 'block' }}>Exams &amp; Results</span>
                            <span className="nav-drawer-desc" style={{ display: 'block' }}>Upload marks CSV by register number</span>
                        </span>
                    </button>
                </div>
                <div className="nav-drawer-logout">
                    <button className="nav-drawer-logout-btn" onClick={onLogout}>
                        <span className="nav-drawer-icon"><i className="fas fa-right-from-bracket" aria-hidden="true" /></span>
                        <span className="nav-drawer-label">Logout</span>
                    </button>
                </div>
            </div>
        </>
    );
};

const FacultyDashboard = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [facultyData, setFacultyData] = useState({ name: 'Faculty Name', email: 'faculty@example.com', subject: 'Subject', avatar: 'F' });
    const [pendingRequests, setPendingRequests] = useState([]);
    const [allRequests, setAllRequests] = useState([]);
    const [proctees, setProctees] = useState([]);
    const [students, setStudents] = useState([]);
    const [successMsg, setSuccessMsg] = useState('');
    const [overdueProofs, setOverdueProofs] = useState([]);
    const [selectedProof, setSelectedProof] = useState(null);
    const [myRequests, setMyRequests] = useState([]);
    const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
    const [addType, setAddType] = useState('student');
    const [isStudentDetailsOpen, setIsStudentDetailsOpen] = useState(false);
    const [actionModal, setActionModal] = useState({ isOpen: false, title: '', message: '', placeholder: '', onConfirm: () => { }, type: 'input' });
    const [isStatsOpen, setIsStatsOpen] = useState(false);
    const [isNavOpen, setIsNavOpen] = useState(false);
    const [showLeaveHistory, setShowLeaveHistory] = useState(false);
    const [isMenteesOpen, setIsMenteesOpen] = useState(false);

    // Request list state
    const [searchQuery, setSearchQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 15;
    const [selectedRequestIds, setSelectedRequestIds] = useState(new Set());

    // Modals
    const [selectedRequest, setSelectedRequest] = useState(null);
    const [showRequestDetail, setShowRequestDetail] = useState(false);
    const [selectedStudent, setSelectedStudent] = useState(null);
    const [showStudentProfile, setShowStudentProfile] = useState(false);

    useEffect(() => {
        const handleOpenMentees = () => setIsMenteesOpen(true);
        window.addEventListener('open-mentees', handleOpenMentees);
        return () => window.removeEventListener('open-mentees', handleOpenMentees);
    }, []);

    const loadData = useCallback(async () => {
        try {
            const [pending, all, myReqs, overdue] = await Promise.all([
                leaveService.getPendingForFaculty(),
                leaveService.getAllRequests(),
                leaveService.getMyRequests(),
                leaveService.getOverdueOdProofs(),
            ]);

            setPendingRequests(pending);
            setMyRequests(myReqs);
            setOverdueProofs(overdue);

            if (user) {
                const facultyEmail = user.email.toLowerCase();
                const fu = await db.getUserByEmail(user.email);
                if (fu) {
                    const myProctees = (fu.proctees || []).map(e => e.toLowerCase());
                    const myStudents = (fu.students || []).map(e => e.toLowerCase());
                    setProctees(fu.proctees || []);
                    setStudents(fu.students || []);

                    setAllRequests(all.filter(r => {
                        const reqProctor = (r.proctorEmail || '').toLowerCase();
                        const reqClassFaculty = (r.classFacultyEmail || '').toLowerCase();
                        const isMyProctee = myProctees.includes(r.studentEmail.toLowerCase());
                        const isMyStudent = myStudents.includes(r.studentEmail.toLowerCase());
                        return (
                            reqProctor === facultyEmail ||
                            reqClassFaculty === facultyEmail ||
                            isMyProctee ||
                            isMyStudent
                        );
                    }));
                }
            }
        } catch (err) {
            console.error('Failed to load faculty data:', err);
        }
    }, [user]);

    useEffect(() => {
        if (user) setFacultyData({ name: user.name || 'Faculty Name', email: user.email || 'faculty@example.com', subject: user.subject || 'Subject', avatar: (user.name || 'F').charAt(0).toUpperCase() });
        (async () => { await loadData(); })();
        const msg = new URLSearchParams(location.search).get('message');
        if (msg) { showNotification(`${msg}`); navigate('/faculty-dashboard', { replace: true }); }
    }, [user, loadData, location.search, navigate]);
    useAutoRefresh(loadData, 120000);

    // The main table is the faculty action queue: a request leaves it as soon
    // as this faculty member approves, forwards or rejects it. Processed
    // requests remain available under "Track Leave History".
    const filteredRequests = useMemo(() => {
        const myEmail = (user?.email || '').toLowerCase();
        const needsMyAction = (r) => {
            const isProctor = (r.proctorEmail || '').toLowerCase() === myEmail;
            const isClassFaculty = (r.classFacultyEmail || '').toLowerCase() === myEmail;
            const isUnassigned = !r.proctorEmail && !r.classFacultyEmail;
            if (isProctor && r.proctorStatus === 'pending') return true;
            if (isClassFaculty && r.classFacultyStatus === 'pending' && (r.proctorStatus === 'approved' || !r.proctorEmail)) return true;
            if (isUnassigned && r.facultyStatus === 'pending') return true;
            return false;
        };
        const filtered = allRequests.filter(r => {
            if (!needsMyAction(r)) return false;
            const matchesSearch = !searchQuery ||
                r.studentName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                r.studentEmail?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                r.registerNo?.toLowerCase().includes(searchQuery.toLowerCase());
            const matchesType = typeFilter === 'all' ||
                (typeFilter === 'leave' && r.leaveType !== 'od') ||
                (typeFilter === 'od' && r.leaveType === 'od');
            return matchesSearch && matchesType;
        });
        // Sort by appliedAt descending
        filtered.sort((a, b) => new Date(b.appliedAt) - new Date(a.appliedAt));
        return filtered;
    }, [allRequests, searchQuery, typeFilter, user]);

    const paginatedRequests = filteredRequests.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));

    const showNotification = msg => { setSuccessMsg(msg); setTimeout(() => setSuccessMsg(''), 4000); };
    const handleLogout = () => { logout(); navigate('/'); };

    const handleApprove = async (id, name) => {
        try {
            await leaveService.facultyApproveLocal(id);
            showNotification(`Approved for ${name}`);
            await loadData();
        } catch (err) {
            showNotification(`Failed to approve: ${err.message}`);
        }
    };

    // Explicit "Forward to HOD": advances one approval step and refreshes the
    // list. The backend returns the request it updated.
    const handleForward = async (id, name) => {
        const result = await leaveService.facultyForwardToHod(id);
        if (!result.success) {
            showNotification(`Failed to forward: ${result.message}`);
            throw new Error(result.message);
        }
        showNotification(`Forwarded ${name}'s request to the next approver`);
        await loadData();
    };

    // A row-level reject without a reason opens the prompt modal. The detail
    // modal passes the typed reason, which is sent directly (no second modal).
    const handleReject = async (id, name, reason) => {
        if (reason) {
            try {
                await leaveService.facultyReject(id, reason);
                showNotification(`Rejected for ${name}`);
                await loadData();
            } catch (err) {
                showNotification(`Failed: ${err.message}`);
            }
            return;
        }
        setActionModal({
            isOpen: true, title: 'Reject Request', message: `Reason for rejecting ${name}'s request:`, placeholder: 'e.g., Incomplete documentation', type: 'input',
            onConfirm: async (reason) => { if (!reason) return; try { await leaveService.facultyReject(id, reason); showNotification(`Rejected for ${name}`); await loadData(); } catch (err) { showNotification(`Failed: ${err.message}`); } }
        });
    };

    const handleBulkApprove = async () => {
        if (selectedRequestIds.size === 0) return;
        if (!window.confirm(`Approve ${selectedRequestIds.size} selected request(s)?`)) return;
        try {
            for (const id of selectedRequestIds) {
                await leaveService.facultyApproveLocal(id);
            }
            showNotification(`Approved ${selectedRequestIds.size} request(s)`);
            setSelectedRequestIds(new Set());
            await loadData();
        } catch (err) {
            showNotification(`Bulk approve failed: ${err.message}`);
        }
    };

    const handleBulkReject = async () => {
        if (selectedRequestIds.size === 0) return;
        const reason = window.prompt('Enter rejection reason for all selected requests:');
        if (!reason) return;
        try {
            for (const id of selectedRequestIds) {
                await leaveService.facultyReject(id, reason);
            }
            showNotification(`Rejected ${selectedRequestIds.size} request(s)`);
            setSelectedRequestIds(new Set());
            await loadData();
        } catch (err) {
            showNotification(`Bulk reject failed: ${err.message}`);
        }
    };

    const toggleSelectRequest = (id) => {
        const newSet = new Set(selectedRequestIds);
        if (newSet.has(id)) newSet.delete(id);
        else newSet.add(id);
        setSelectedRequestIds(newSet);
    };

    const toggleSelectAll = () => {
        if (selectedRequestIds.size === paginatedRequests.length) {
            setSelectedRequestIds(new Set());
        } else {
            setSelectedRequestIds(new Set(paginatedRequests.map(r => r.id)));
        }
    };

    const openStudentProfile = (student) => {
        setSelectedStudent(student);
        setShowStudentProfile(true);
    };

    const addStudent = type => { setAddType(type); setIsAddStudentOpen(true); setIsStudentDetailsOpen(false); };

    const generateBulkPDF = async (list, title) => {
        if (!list?.length) { showNotification(`No ${title.toLowerCase()} to download.`); return; }
        const doc = new jsPDF('l', 'mm', 'a4');
        doc.setFillColor(41, 128, 185); doc.rect(0, 0, 297, 40, 'F');
        doc.setTextColor(255, 255, 255); doc.setFontSize(22);
        doc.text(`${title} List`, 148.5, 25, { align: 'center' });
        doc.setTextColor(0, 0, 0); doc.setFontSize(10); let y = 55;
        doc.setFont('helvetica', 'bold');
        ['S.No', 'Register No', 'Name', 'Year', 'Department', 'Email'].forEach((h, i) => doc.text(h, [15, 30, 70, 130, 150, 200][i], y));
        y += 8; doc.line(15, y - 5, 282, y - 5); doc.setFont('helvetica', 'normal');
        const allUsers = await db.getUsers();
        list.forEach((email, idx) => {
            if (y > 180) { doc.addPage('l'); y = 20; }
            const s = allUsers.find(u => u.email === email && u.role === 'student');
            [String(idx + 1), s?.registerNo || 'N/A', s?.name || email, s?.year || 'N/A', s?.department || 'N/A', email].forEach((v, i) => doc.text(v, [15, 30, 70, 130, 150, 200][i], y));
            y += 8;
        });
        doc.save(`${title.replace(' ', '_')}_List.pdf`);
        setIsStudentDetailsOpen(false);
    };

    const generateStudentPDF = async (email) => {
        try {
            const allUsers = await db.getUsers();
            const s = allUsers.find(u => u.email === email && u.role === 'student');
            if (!s) { showNotification('Student not found.'); return; }
            const [extra, requests] = await Promise.all([
                db.getStudentExtra(email).catch(() => null),
                leaveService.getAllRequests().catch(() => []),
            ]);
            downloadStudentProfilePdf({
                user: s,
                extra: extra || {},
                requests: requests || [],
                generatedBy: user?.name,
            });
            setIsStudentDetailsOpen(false);
        } catch (err) {
            showNotification(`Could not generate the PDF: ${err.message}`);
        }
    };

    const removeStudent = async type => {
        const fu = await db.getUserByEmail(user.email); if (!fu) return;
        const list = type === 'proctee' ? (fu.proctees || []) : (fu.students || []);
        if (!list.length) { showNotification(`No ${type}s to remove.`); return; }
        setActionModal({
            isOpen: true, title: `Remove ${type === 'proctee' ? 'Proctee' : 'Student'}`, message: `Enter the exact Mail ID of the ${type} to remove:`, placeholder: 'student@college.edu', type: 'input',
            onConfirm: async sEmail => {
                const targetEmail = sEmail?.trim().toLowerCase();
                if (!targetEmail) return;
                const filtered = list.filter(e => e.toLowerCase() !== targetEmail);
                if (filtered.length === list.length) { showNotification(`"${sEmail}" not found in your list.`); return; }
                if (type === 'proctee') { await db.updateUser(fu.id, { proctees: filtered }); setProctees(filtered); }
                else { await db.updateUser(fu.id, { students: filtered }); setStudents(filtered); }
                showNotification(`${sEmail} removed.`);
                setIsStudentDetailsOpen(false);
                loadData();
            }
        });
    };

    const getStatusBadge = status => {
        if (!status) return <span className="status-badge status-pending">⏳ Pending</span>;
        if (status === 'approved') return <span className="status-badge status-approved">Approved</span>;
        if (status === 'rejected') return <span className="status-badge status-rejected">Rejected</span>;
        return <span className="status-badge status-pending">⏳ Pending</span>;
    };

    // Compute stats
    const totalStudents = students.length;
    const totalProctees = proctees.length;
    const pendingCount = pendingRequests.length;
    const processedCount = allRequests.filter(r => r.facultyStatus !== 'pending').length;
    const approvedCount = allRequests.filter(r => r.facultyStatus === 'approved').length;
    const rejectedCount = allRequests.filter(r => r.facultyStatus === 'rejected').length;

    return (
        <div className="bg-page">
            {/* ── SLIDE NAVIGATION DRAWER ── */}
            <NavDrawer
                isOpen={isNavOpen}
                onClose={() => setIsNavOpen(false)}
                facultyData={facultyData}
                onLogout={handleLogout}
                navigate={navigate}
                onTrackHistory={() => setShowLeaveHistory(true)}
            />

            {showLeaveHistory && (
                <LeaveHistoryModal
                    isOpen={showLeaveHistory}
                    onClose={() => setShowLeaveHistory(false)}
                    proctees={proctees}
                    students={students}
                    onViewStudent={openStudentProfile}
                />
            )}

            {/* Modals */}
            <StudentDetailsModal isOpen={isStudentDetailsOpen} onClose={() => setIsStudentDetailsOpen(false)} proctees={proctees} students={students} onAddStudent={addStudent} onRemoveStudent={removeStudent} onDownloadPDF={generateBulkPDF} />
            <MyMenteesModal isOpen={isMenteesOpen} onClose={() => setIsMenteesOpen(false)} facultyEmail={user?.email} onViewStudent={openStudentProfile} />
            <AddStudentModal isOpen={isAddStudentOpen} onClose={() => { setIsAddStudentOpen(false); setIsStudentDetailsOpen(true); }} onSuccess={msg => { loadData(); showNotification(msg); setIsStudentDetailsOpen(true); }} type={addType} facultyEmail={user?.email} />
            <ActionModal {...actionModal} onClose={() => setActionModal(p => ({ ...p, isOpen: false }))} />
            <ActionModal isOpen={isStatsOpen} onClose={() => setIsStatsOpen(false)} onConfirm={() => setIsStatsOpen(false)} title="Dashboard Notifications" type="info"
                message={`You have ${pendingRequests.length} pending requests and ${approvedCount} approved.${overdueProofs.length > 0 ? `\n\n${overdueProofs.length} students missing OD proofs.` : ''}`} />

            {/* Request Detail Modal */}
            {showRequestDetail && selectedRequest && (
                <RequestDetailModal
                    request={selectedRequest}
                    onClose={() => setShowRequestDetail(false)}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onForward={handleForward}
                    facultyEmail={user.email}
                    userRole={user.role}
                />
            )}

            {/* Student Profile Modal */}
            {showStudentProfile && selectedStudent && (
                <StudentProfileModal
                    student={selectedStudent}
                    onClose={() => setShowStudentProfile(false)}
                    onDownloadPDF={generateStudentPDF}
                />
            )}

            {/* ── TOP NAV ── */}
            <header className="topnav erp-faculty-topnav">
                <div className="topnav-inner">
                    <div className="topnav-brand" style={{ gap: '1rem' }}>
                        <img src={logo} alt="NEC Logo" style={{ height: '42px', borderRadius: '6px' }} />
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span className="brand-text" style={{ fontSize: '1.05rem', lineHeight: '1.2' }}>Nandha Engineering College</span>
                            <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.14em' }}>FACULTY PORTAL</span>
                        </div>
                    </div>

                    <div className="topnav-actions">
                        {/* Notification bell */}
                        <button className="icon-btn notification-btn" onClick={() => setIsStatsOpen(true)} style={{
                            background: 'rgba(255, 255, 255, 0.15)',
                            border: '1.5px solid rgba(255, 255, 255, 0.3)'
                        }}>
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
                            {(pendingRequests.length > 0 || overdueProofs.length > 0) && <span className="notification-dot" style={{ background: overdueProofs.length > 0 ? '#ef4444' : '#fbbf24' }}></span>}
                        </button>

                        {/* Hamburger menu */}
                        <button
                            className="nav-menu-btn"
                            onClick={() => setIsNavOpen(true)}
                            title="Menu"
                            aria-label="Open navigation menu"
                            style={{
                                background: 'rgba(255, 255, 255, 0.2)',
                                border: '1.5px solid rgba(255, 255, 255, 0.35)',
                                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)'
                            }}
                        >
                            <span style={{ background: '#fff' }} />
                            <span style={{ background: '#fff' }} />
                            <span style={{ background: '#fff' }} />
                        </button>
                    </div>
                </div>
            </header>

            <main className="dashboard-main">
                {successMsg && (
                    <div style={{ background: 'rgba(16,185,129,.1)', border: '1px solid rgba(16,185,129,.3)', color: '#10b981', padding: '.75rem 1rem', borderRadius: '.5rem', marginBottom: '1.5rem', fontSize: '.875rem' }}>
                        {successMsg}
                    </div>
                )}

                {/* Faculty Info card */}
                <div className="info-row fade-in">
                    <div className="card faculty-card">
                        <div className="faculty-avatar">{facultyData.avatar}</div>
                        <div className="faculty-details">
                            <h1 className="faculty-name">{facultyData.name}</h1>
                            <div className="faculty-meta">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" /></svg>
                                <span>{facultyData.subject}</span>
                            </div>
                            <div className="faculty-meta">
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
                                <span>{facultyData.email}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Stats Grid */}
                <div className="stats-grid">
                    {[
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>, cls: 'stat-icon-blue', val: totalStudents, label: 'Total Students', delay: '0ms' },
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><polyline points="16 11 18 13 22 9" /></svg>, cls: 'stat-icon-teal', val: totalProctees, label: 'Total Proctees', delay: '100ms' },
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>, cls: 'stat-icon-amber', val: pendingCount, label: 'Pending Requests', delay: '200ms' },
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>, cls: 'stat-icon-purple', val: processedCount, label: 'Processed', delay: '300ms' },
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l3 3 4 4-12-12-4 4 3 3z" /></svg>, cls: 'stat-icon-green', val: approvedCount, label: 'Approved', delay: '400ms' },
                        { icon: <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>, cls: 'stat-icon-red', val: rejectedCount, label: 'Rejected', delay: '500ms' },
                    ].map((s, i) => (
                        <div key={i} className="card stat-card fade-in" style={{ animationDelay: s.delay }}>
                            <div className={`stat-icon ${s.cls}`}>{s.icon}</div>
                            <p className="stat-value">{s.val}</p>
                            <p className="stat-label">{s.label}</p>
                        </div>
                    ))}
                </div>

                {/* Quick Actions */}
                <div className="card fade-in" style={{ padding: '1.5rem', animationDelay: '150ms', marginBottom: '2rem' }}>
                    <h2 style={{ margin: '0 0 1rem', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>Quick actions</h2>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <button onClick={() => navigate('/faculty-apply')} style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.75rem 1.25rem', background: 'var(--erp-ink)', color: '#fff',
                            border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                            boxShadow: '0 4px 12px rgba(10,22,40,.18)',
                        }}>
                            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M4.93 4.93l14.14 14.14"/></svg>
                            Apply Leave / OD
                        </button>
                        <button onClick={() => setIsStudentDetailsOpen(true)} style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.75rem 1.25rem', background: '#f8fafc', color: '#1e293b',
                            border: '1px solid #e2e8f0', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                        }}>
                            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                            Manage Students
                        </button>
                        <button onClick={() => setIsStatsOpen(true)} style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.75rem 1.25rem', background: '#f8fafc', color: '#1e293b',
                            border: '1px solid #e2e8f0', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                        }}>
                            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                            Notifications
                        </button>
                        {selectedRequestIds.size > 0 && (
                            <>
                                <button onClick={handleBulkApprove} style={{
                                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    padding: '0.75rem 1.25rem', background: '#10b981', color: '#fff',
                                    border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                                }}>
                                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 13l4 4L19 7"/></svg>
                                    Approve Selected ({selectedRequestIds.size})
                                </button>
                                <button onClick={handleBulkReject} style={{
                                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    padding: '0.75rem 1.25rem', background: '#ef4444', color: '#fff',
                                    border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem',
                                }}>
                                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 7l-8 6 8 6"/></svg>
                                    Reject Selected ({selectedRequestIds.size})
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Student Details entry card */}
                <div className="card fade-in" style={{ padding: '1.5rem', animationDelay: '150ms', marginBottom: '2rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                        <div>
                            <h2 style={{ margin: '0 0 .3rem', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>Student details</h2>
                            <p style={{ margin: 0, color: '#64748b', fontSize: '.875rem' }}>Complete profiles — faculty-editable overview, live leave/OD + student-submitted internships, publications & certifications</p>
                        </div>
                        <button onClick={() => setIsStudentDetailsOpen(true)} style={{ background: 'var(--erp-ink)', color: '#fff', border: 'none', borderRadius: '.75rem', padding: '.75rem 1.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '.9rem', display: 'flex', alignItems: 'center', gap: '.5rem', boxShadow: '0 4px 12px rgba(10,22,40,.18)', transition: 'all .2s', flexShrink: 0 }}
                            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 20px rgba(14,165,233,.45)'; }}
                            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(14,165,233,.35)'; }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                            Student Details
                        </button>
                    </div>
                    <div style={{ display: 'flex', gap: '.65rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                        {[
                            { dot: '#10b981', bg: '#f0fdf4', border: '#bbf7d0', color: '#166534', text: `${proctees.length} Proctees` },
                            { dot: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af', text: `${students.length} Students` },
                            { dot: '#f59e0b', bg: '#fffbeb', border: '#fde68a', color: '#92400e', text: 'Live Leave & OD' },
                            { dot: '#1f4ed8', bg: '#eef2fb', border: '#d8e2fa', color: '#1f4ed8', text: 'Student Certs & NPTEL' },
                            { dot: '#0ea5e9', bg: '#f0f9ff', border: '#bae6fd', color: '#0369a1', text: 'Student Internships & Pubs' },
                            { dot: '#10b981', bg: '#f0fdf4', border: '#bbf7d0', color: '#065f46', text: 'Faculty editable overview' },
                        ].map(c => (
                            <span key={c.text} style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', background: c.bg, border: `1px solid ${c.border}`, borderRadius: '999px', padding: '.28rem .8rem', fontSize: '.73rem', color: c.color, fontWeight: 600 }}>
                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: c.dot, display: 'inline-block', flexShrink: 0 }}></span>
                                {c.text}
                            </span>
                        ))}
                    </div>
                </div>

                {/* Leave/OD Requests Section */}
                <div className="card table-card fade-in" style={{ animationDelay: '400ms' }}>
                    <div style={{ padding: '1.5rem', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                        <div className="list-header">
                            <div className="list-title">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="hsl(35,95%,55%)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /></svg>
                                <h2>Requests for Leave / OD</h2>
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.25rem 0.5rem' }}>
                                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Search:</span>
                                <input
                                    type="text"
                                    placeholder="Search students..."
                                    value={searchQuery}
                                    onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                                    style={{ padding: '0.4rem', border: '1px solid #e2e8f0', borderRadius: '0.375rem', fontSize: '0.8125rem', outline: 'none', width: '180px' }}
                                />
                            </div>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #fde68a', background: '#fffbeb', color: '#92400e', fontSize: '0.8125rem', fontWeight: 600 }}>
                                Pending your action
                            </span>
                            <select
                                value={typeFilter}
                                onChange={(e) => { setTypeFilter(e.target.value); setCurrentPage(1); }}
                                style={{ padding: '0.5rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#fff', fontSize: '0.8125rem', cursor: 'pointer' }}
                            >
                                <option value="all">All Types</option>
                                <option value="leave">Leave Only</option>
                                <option value="od">OD Only</option>
                            </select>
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setTypeFilter('all');
                                    setCurrentPage(1);
                                }}
                                style={{ padding: '0.5rem 1rem', background: '#f1f5f9', color: '#475569', border: 'none', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}
                            >
                                Clear Filters
                            </button>
                        </div>
                    </div>
                    <div className="table-wrapper">
                        {/* Bulk actions bar */}
                        {selectedRequestIds.size > 0 && (
                            <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: '0.75rem', padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                <span style={{ color: '#92400e', fontWeight: 700, fontSize: '0.875rem' }}>{selectedRequestIds.size} request(s) selected</span>
                                <button onClick={toggleSelectAll} style={{ color: '#2563eb', fontWeight: 600, fontSize: '0.8125rem', textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer' }}>
                                    {selectedRequestIds.size === paginatedRequests.length ? 'Deselect All' : 'Select All'}
                                </button>
                                <button onClick={handleBulkApprove} style={{
                                    background: '#10b981', color: '#fff', border: 'none', borderRadius: '0.5rem', padding: '0.4rem 1rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem',
                                }}>Approve Selected</button>
                                <button onClick={handleBulkReject} style={{
                                    background: '#ef4444', color: '#fff', border: 'none', borderRadius: '0.5rem', padding: '0.4rem 1rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem', marginLeft: '0.5rem',
                                }}>Reject Selected</button>
                            </div>
                        )}
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc' }}>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', width: '40px' }}>
                                            <input
                                                type="checkbox"
                                                checked={selectedRequestIds.size === paginatedRequests.length && paginatedRequests.length > 0}
                                                onChange={toggleSelectAll}
                                                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                            />
                                        </th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>Student</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>Type</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>Reason</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>From</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>To</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>Status</th>
                                        <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid #e2e8f0' }}>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginatedRequests.length === 0 ?
                                        <tr><td colSpan="8" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '3rem' }}>
                                            <div style={{ fontSize: '3rem', marginBottom: '1rem', display: 'block', opacity: 0.5 }}><i className="fas fa-inbox" aria-hidden="true" /></div>
                                            <p style={{ margin: 0, color: '#334155', fontWeight: 600 }}>{filteredRequests.length === 0 ? 'No pending requests. Approved and rejected requests are under Track Leave History.' : 'No requests match your filters.'}</p>
                                        </td></tr>
                                        : paginatedRequests.map(req => {
                                            const isSelected = selectedRequestIds.has(req.id);
                                            const isProctor = req.proctorEmail?.toLowerCase() === user.email.toLowerCase();
                                            const isClassFaculty = req.classFacultyEmail?.toLowerCase() === user.email.toLowerCase();
                                            const canAct = isProctor || isClassFaculty;
                                            const sc = getStatusConfig(req.facultyStatus || 'pending');
                                            const isOd = req.type?.toLowerCase().includes('od') || req.type?.toLowerCase().includes('on-duty');

                                            return (
                                                <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9', background: isSelected ? '#fef3c7' : 'transparent', transition: 'background 0.2s', cursor: 'pointer' }}
                                                    onClick={() => {
                                                        setSelectedRequest(req);
                                                        setShowRequestDetail(true);
                                                    }}
                                                >
                                                    <td style={{ padding: '0.75rem 1rem' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => toggleSelectRequest(req.id)}
                                                            onClick={(e) => e.stopPropagation()}
                                                            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                                        />
                                                    </td>
                                                    <td className="td-name" style={{ padding: '0.75rem 1rem' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                            <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569', fontWeight: 600, fontSize: '0.875rem', flexShrink: 0 }}>
                                                                {req.studentName?.charAt(0).toUpperCase()}
                                                            </div>
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.875rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.studentName}</div>
                                                                <div style={{ fontSize: '0.7rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.studentEmail}</div>
                                                                {req.registerNo && <div style={{ fontSize: '0.7rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.registerNo}</div>}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '0.75rem 1rem' }}>
                                                        <span style={{ display: 'inline-block', padding: '1px 4px', fontSize: '0.6rem', marginRight: '4px', background: isOd ? '#eef2fb' : '#fef9c3', color: isOd ? '#1f4ed8' : '#854d0e', borderRadius: '4px' }}>
                                                            {req.type}
                                                        </span>
                                                        {req.proctorEmail?.toLowerCase() === user.email.toLowerCase() && req.proctorStatus === 'pending' && <span style={{ color: '#059669', fontSize: '0.7rem', fontWeight: 600, display: 'block', marginTop: '0.25rem' }}>{req.proctorStatus === 'pending' ? '• Proctor Approval' : ''}</span>}
                                                        {req.classFacultyEmail?.toLowerCase() === user.email.toLowerCase() && req.proctorStatus === 'approved' && req.classFacultyStatus === 'pending' && <span style={{ color: '#2563eb', fontSize: '0.7rem', fontWeight: 600, display: 'block', marginTop: '0.25rem' }}>{req.classFacultyStatus === 'pending' ? '• Class Faculty Approval' : ''}</span>}
                                                    </td>
                                                    <td style={{ padding: '0.75rem 1rem', color: '#334155', fontSize: '0.8125rem', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{req.reason || '—'}</td>
                                                    <td className="td-muted" style={{ padding: '0.75rem 1rem' }}>{formatDate(req.fromDate)}</td>
                                                    <td className="td-muted" style={{ padding: '0.75rem 1rem' }}>{formatDate(req.toDate)}</td>
                                                    <td style={{ padding: '0.75rem 1rem' }}>
                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.25rem 0.6rem', background: sc.bg, color: sc.color, borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 700 }}>
                                                            <i className={`fas ${sc.icon}`} aria-hidden="true" /> {sc.label}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '0.75rem 1rem' }}>
                                                        {canAct && req.facultyStatus === 'pending' ? (
                                                            <div style={{ display: 'flex', gap: '0.25rem' }}>
                                                                <button onClick={(e) => { e.stopPropagation(); handleApprove(req.id, req.studentName); }} style={{
                                                                    padding: '0.3rem 0.6rem', background: '#10b981', color: '#fff', border: 'none', borderRadius: '0.375rem', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer',
                                                                }}>Approve</button>
                                                                <button onClick={(e) => { e.stopPropagation(); handleReject(req.id, req.studentName); }} style={{
                                                                    padding: '0.3rem 0.6rem', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '0.375rem', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer',
                                                                }}>Reject</button>
                                                            </div>
                                                        ) : canAct && req.facultyStatus !== 'pending' ? (
                                                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>{sc.label}</span>
                                                        ) : (
                                                            <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Not authorized</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                                <span style={{ color: '#64748b', fontSize: '0.8125rem' }}>
                                    Showing {(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, filteredRequests.length)} of {filteredRequests.length}
                                </span>
                                <div style={{ display: 'flex', gap: '0.25rem' }}>
                                    <button
                                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                        disabled={currentPage === 1}
                                        style={{ padding: '0.4rem 0.8rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.5rem', color: '#475569', fontWeight: 600, cursor: currentPage === 1 ? 'not-allowed' : 'pointer', fontSize: '0.8125rem' }}
                                    >
                                        Prev
                                    </button>
                                    <span style={{ color: '#64748b', fontSize: '0.8125rem', padding: '0 0.5rem' }}>Page {currentPage} of {totalPages}</span>
                                    <button
                                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                        disabled={currentPage === totalPages}
                                        style={{ padding: '0.4rem 0.8rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.5rem', color: '#475569', fontWeight: 600, cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', fontSize: '0.8125rem' }}
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                {/* My Leave/OD Status */}
                <div className="card table-card fade-in" style={{ marginTop: '2rem', animationDelay: '500ms' }}>
                    <div className="list-header" style={{ borderBottom: '1px solid var(--border-light)', paddingBottom: '1rem' }}>
                        <div className="list-title">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                            <h2>My Leave / OD Status</h2>
                        </div>
                        <button onClick={() => navigate('/faculty-apply')} className="erp-btn erp-btn--primary erp-btn--sm" style={{ border: 'none', cursor: 'pointer' }}>Apply New</button>
                    </div>
                    <div className="table-wrapper">
                        {myRequests.length === 0
                            ? <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>You haven't submitted any requests yet.</div>
                            : (
                                <table>
                                    <thead><tr><th>Type</th><th>Period</th><th>HOD Status</th><th>Applied On</th></tr></thead>
                                    <tbody>
                                        {myRequests.map(req => (
                                            <tr key={req.id}>
                                                <td><span className={`badge ${req.type.toLowerCase().includes('leave') ? 'badge-amber' : 'badge-blue'}`}>{req.type}</span></td>
                                                <td>{req.fromDate} to {req.toDate}</td>
                                                <td>{getStatusBadge(req.hodStatus)}</td>
                                                <td style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{new Date(req.appliedAt).toLocaleDateString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )
                        }
                    </div>
                </div>

                {/* OD Proof Modal */}
                {selectedProof && (
                    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(4px)', animation: 'fadeIn .2s ease' }} onClick={() => setSelectedProof(null)}>
                        <div style={{ background: '#fff', padding: '1.5rem', borderRadius: '1rem', maxWidth: '500px', width: '90%', position: 'relative', boxShadow: '0 20px 25px -5px rgba(0,0,0,.1)' }} onClick={e => e.stopPropagation()}>
                            <button onClick={() => setSelectedProof(null)} style={{ position: 'absolute', top: '1rem', right: '1rem', background: '#f1f5f9', border: 'none', width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                            <h3 style={{ marginBottom: '.5rem', color: '#0f172a' }}>OD Verification Proof</h3>
                            <p style={{ fontSize: '.875rem', color: '#64748b', marginBottom: '1.5rem' }}>Submitted by <strong>{selectedProof.student}</strong> on {new Date(selectedProof.date).toLocaleString()}</p>
                            <div style={{ background: '#f8fafc', borderRadius: '.75rem', overflow: 'hidden', border: '1px solid #e2e8f0', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '200px' }}>
                                <img src={selectedProof.img} alt="OD Proof" style={{ maxWidth: '100%', maxHeight: '400px', objectFit: 'contain' }} />
                            </div>
                            <div style={{ display: 'flex', gap: '1rem' }}>
                                <a href={`https://www.google.com/maps/search/?api=1&query=${selectedProof.loc?.lat},${selectedProof.loc?.lng}`} target="_blank" rel="noopener noreferrer" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.5rem', padding: '.75rem', borderRadius: '.5rem', background: '#eff6ff', color: '#2563eb', textDecoration: 'none', fontWeight: 600, fontSize: '.875rem' }}><i className="fas fa-location-dot" aria-hidden="true" /> View location</a>
                                <button onClick={() => setSelectedProof(null)} style={{ flex: 1, padding: '.75rem', borderRadius: '.5rem', border: '1px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 600, fontSize: '.875rem', cursor: 'pointer' }}>Close</button>
                            </div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

/* ─────────────────────────────────────────────────────────────
   STUDENT DETAILS MODAL
───────────────────────────────────────────────────────────── */
const StudentDetailsModal = ({ isOpen, onClose, proctees, students, onAddStudent, onRemoveStudent, onDownloadPDF }) => {
    if (!isOpen) return null;
    return (
        <div className="modal-overlay" onClick={onClose}>
            <div style={{ background: '#fff', borderRadius: '1rem', width: '90%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,.25)', animation: 'slideUp 0.3s ease' }} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9' }}>
                    <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>Student Details</h2>
                    <button onClick={onClose} style={{ width: '32px', height: '32px', border: 'none', background: '#f1f5f9', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>
                <div style={{ padding: '1.5rem' }}>
                    <p style={{ color: '#64748b', fontSize: '0.875rem' }}>Manage your proctees and students. Download bulk PDF lists.</p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                        {[
                            { label: 'Proctees', count: proctees.length, color: '#10b981', type: 'proctee' },
                            { label: 'Students', count: students.length, color: '#3b82f6', type: 'student' },
                        ].map(item => (
                            <div key={item.label} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div>
                                    <p style={{ margin: '0 0 0.25rem', fontSize: '0.875rem', fontWeight: 700, color: '#1e293b' }}>{item.label}</p>
                                    <p style={{ margin: 0, color: '#64748b', fontSize: '0.8125rem' }}>{item.count} {item.label.toLowerCase()}</p>
                                </div>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button onClick={() => { onClose(); onAddStudent(item.type); }} style={{ padding: '0.5rem 1rem', background: item.color, color: '#fff', border: 'none', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}>
                                        Add {item.label}
                                    </button>
                                    <button onClick={() => { onClose(); onRemoveStudent(item.type); }} style={{ padding: '0.5rem 1rem', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}>
                                        Remove
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div style={{ marginTop: '1.5rem', display: 'flex', gap: '0.75rem' }}>
                        <button onClick={() => { onClose(); onDownloadPDF(proctees, 'Proctees List'); }} style={{ padding: '0.6rem 1.25rem', background: '#1e3a8a', color: '#fff', border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem' }}>
                            <i className="fas fa-file-pdf" aria-hidden="true" /> Download proctees PDF
                        </button>
                        <button onClick={() => { onClose(); onDownloadPDF(students, 'Students List'); }} style={{ padding: '0.6rem 1.25rem', background: '#1e3a8a', color: '#fff', border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem' }}>
                            <i className="fas fa-file-pdf" aria-hidden="true" /> Download students PDF
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

/* ─────────────────────────────────────────────────────────────
   MY MENTEES MODAL
───────────────────────────────────────────────────────────── */
const MyMenteesModal = ({ isOpen, onClose, facultyEmail, onViewStudent }) => {
    const [mentees, setMentees] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const loadMentees = async () => {
            try {
                if (!facultyEmail) return;
                const data = await leaveService.getStudentsForFaculty(facultyEmail, 'proctees');
                setMentees(data && data.success ? data.students : []);
            } catch (err) {
                console.error('Failed to load mentees:', err);
            } finally {
                setLoading(false);
            }
        };
        loadMentees();
    }, [facultyEmail]);

    if (!isOpen) return null;
    if (loading) {
        return (
            <div className="modal-overlay">
                <div style={{ background: '#fff', borderRadius: '1rem', width: '400px', padding: '2rem', textAlign: 'center' }}>
                    <div className="loading-spinner" style={{ margin: '0 auto' }}></div>
                    <p style={{ marginTop: '1rem', color: '#64748b' }}>Loading mentees...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div style={{ background: '#fff', borderRadius: '1rem', width: '90%', maxWidth: '700px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,.25)', animation: 'slideUp 0.3s ease' }} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9' }}>
                    <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>My Mentees</h2>
                    <button onClick={onClose} style={{ width: '32px', height: '32px', border: 'none', background: '#f1f5f9', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>
                <div style={{ padding: '1.75rem' }}>
                    {mentees.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                            <div style={{ fontSize: '3rem', marginBottom: '1rem', display: 'block', opacity: 0.5 }}><i className="fas fa-users" aria-hidden="true" /></div>
                            <p style={{ margin: 0, color: '#334155', fontWeight: 600 }}>No mentees found</p>
                            <p style={{ margin: '0.5rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>No proctees assigned to you yet.</p>
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc' }}>
                                        {['Name', 'Email', 'Register No', 'Department', 'Year', 'Action'].map(h => (
                                            <th key={h} style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {mentees.map(m => (
                                        <tr key={m.email} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '0.75rem', fontWeight: 600, color: '#1e293b' }}>{m.name}</td>
                                            <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{m.email}</td>
                                            <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{m.registerNo || '—'}</td>
                                            <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{m.department || '—'}</td>
                                            <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{m.year || '—'}</td>
                                            <td style={{ padding: '0.75rem' }}>
                                                <button onClick={() => { onClose(); onViewStudent(m); }} style={{
                                                    padding: '0.4rem 0.8rem', background: '#1f4ed8', color: '#fff', border: 'none', borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                                }}>View</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

/* ─────────────────────────────────────────────────────────────
   LEAVE HISTORY MODAL
───────────────────────────────────────────────────────────── */
const LeaveHistoryModal = ({ isOpen, onClose, proctees, students, onViewStudent }) => {
    const [allRequests, setAllRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [sectionFilter, setSectionFilter] = useState('all');

    useEffect(() => {
        const loadHistory = async () => {
            try {
                const data = await leaveService.getAllRequests();
                setAllRequests(data || []);
            } catch (err) {
                console.error('Failed to load history:', err);
            } finally {
                setLoading(false);
            }
        };
        loadHistory();
    }, []);

    const allEmails = [...(proctees || []), ...(students || [])].map(e => e.toLowerCase());

    const filteredRequests = allRequests.filter(r => {
        const matchesSection = sectionFilter === 'all' ||
            (sectionFilter === 'proctees' && allEmails.includes(r.studentEmail.toLowerCase())) ||
            (sectionFilter === 'students' && allEmails.includes(r.studentEmail.toLowerCase()));
        return matchesSection;
    }).sort((a, b) => new Date(b.appliedAt) - new Date(a.appliedAt));

    if (!isOpen) return null;
    if (loading) {
        return (
            <div className="modal-overlay">
                <div style={{ background: '#fff', borderRadius: '1rem', width: '400px', padding: '2rem', textAlign: 'center' }}>
                    <div className="loading-spinner" style={{ margin: '0 auto' }}></div>
                    <p style={{ marginTop: '1rem', color: '#64748b' }}>Loading leave history...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div style={{ background: '#fff', borderRadius: '1rem', width: '90%', maxWidth: '900px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,.25)', animation: 'slideUp 0.3s ease' }} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9' }}>
                    <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>Track Leave History</h2>
                    <button onClick={onClose} style={{ width: '32px', height: '32px', border: 'none', background: '#f1f5f9', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-xmark" aria-hidden="true" /></button>
                </div>
                <div style={{ padding: '1.75rem' }}>
                    <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
                        <button
                            onClick={() => setSectionFilter('all')}
                            style={{ padding: '0.5rem 1rem', background: sectionFilter === 'all' ? '#1e3a8a' : '#fff', color: sectionFilter === 'all' ? '#fff' : '#475569', border: '1px solid #e2e8f0', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}
                        >
                            All
                        </button>
                        <button
                            onClick={() => setSectionFilter('proctees')}
                            style={{ padding: '0.5rem 1rem', background: sectionFilter === 'proctees' ? '#1e3a8a' : '#fff', color: sectionFilter === 'proctees' ? '#fff' : '#475569', border: '1px solid #e2e8f0', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}
                        >
                            Proctees
                        </button>
                        <button
                            onClick={() => setSectionFilter('students')}
                            style={{ padding: '0.5rem 1rem', background: sectionFilter === 'students' ? '#1e3a8a' : '#fff', color: sectionFilter === 'students' ? '#fff' : '#475569', border: '1px solid #e2e8f0', borderRadius: '0.5rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.8125rem' }}
                        >
                            Class Students
                        </button>
                    </div>
                    {filteredRequests.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                            <div style={{ fontSize: '3rem', marginBottom: '1rem', display: 'block', opacity: 0.5 }}><i className="fas fa-inbox" aria-hidden="true" /></div>
                            <p style={{ margin: 0, color: '#334155', fontWeight: 600 }}>No leave history found.</p>
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                <thead>
                                    <tr style={{ background: '#f8fafc' }}>
                                        {['Student', 'Type', 'Period', 'Status', 'Action'].map(h => (
                                            <th key={h} style={{ padding: '0.75rem', textAlign: 'left', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: '0.7rem' }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredRequests.map(r => {
                                        const sc = getStatusConfig(r.facultyStatus || 'pending');
                                        return (
                                            <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.75rem', fontWeight: 600, color: '#1e293b' }}>{r.studentName}</td>
                                                <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{r.type}</td>
                                                <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{formatDate(r.fromDate)} to {formatDate(r.toDate)}</td>
                                                <td style={{ padding: '0.75rem' }}>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.6rem', background: sc.bg, color: sc.color, borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 600 }}>
                                                        <i className={`fas ${sc.icon}`} aria-hidden="true" /> {sc.label}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.75rem' }}>
                                                    <button onClick={() => { onClose(); onViewStudent({ name: r.studentName, email: r.studentEmail, registerNo: r.registerNo, department: r.department, year: r.year }); }} style={{
                                                        padding: '0.4rem 0.8rem', background: '#1f4ed8', color: '#fff', border: 'none', borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                                    }}>View Profile</button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default FacultyDashboard;
