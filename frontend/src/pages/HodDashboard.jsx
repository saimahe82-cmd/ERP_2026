import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import leaveService from '../services/leaveService';
import db from '../services/api';
import useAutoRefresh from '../hooks/useAutoRefresh';
import { downloadStudentProfilePdf } from '../utils/studentPdf';
import logo from '../assets/nec-logo.jpeg';
import './HodDashboard.css';

const HodDashboard = () => {
    const { user, logout, refreshUser } = useAuth();
    const navigate = useNavigate();
    const [activePage, setActivePage] = useState('dashboard');
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedRequestId, setSelectedRequestId] = useState(null);
    const [modalRemarks, setModalRemarks] = useState('');

    // Separate tabs for student and faculty
    const [activeTab, setActiveTab] = useState('student'); // 'student' or 'faculty'

    // Filter states
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');

    const [studentRequests, setStudentRequests] = useState([]);
    const [facultyRequests, setFacultyRequests] = useState([]);
    const [facultyList, setFacultyList] = useState([]);
    const [departmentMembers, setDepartmentMembers] = useState({ students: [], faculty: [], department: null, counts: { students: 0, faculty: 0 } });
    const [page, setPage] = useState(1);
    const pageSize = 20;

    // List page state
    const [listType, setListType] = useState('student'); // 'student' | 'faculty'
    const [listYearFilter, setListYearFilter] = useState('all'); // 'all' | '1' | '2' | '3' | '4'
    const [studentList, setStudentList] = useState([]);
    const [facultyListAll, setFacultyListAll] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [showDetailModal, setShowDetailModal] = useState(false);

    // HOD profile page. The form starts empty (the HOD fills in the name,
    // work email, personal email and phone); department is autofilled from
    // the signed-in user and stays read-only.
    const [profile, setProfile] = useState({
        name: '',
        email: '',
        personalEmail: '',
        phone: '',
        department: user?.department || '',
    });
    const [profileSaving, setProfileSaving] = useState(false);

    const loadRequests = useCallback(async () => {
        try {
            const [studentRes, facultyRes, faculty] = await Promise.all([
                leaveService.getRequestsByRole('student'),
                leaveService.getRequestsByRole('faculty'),
                leaveService.getFacultyList(),
            ]);
            // Handle requests without requesterRole (backward compatibility)
            const normalizedStudentRes = studentRes.map(r => ({ ...r, requesterRole: r.requesterRole || 'student' }));
            const normalizedFacultyRes = facultyRes.map(r => ({ ...r, requesterRole: r.requesterRole || 'faculty' }));
            setStudentRequests(normalizedStudentRes);
            setFacultyRequests(normalizedFacultyRes);
            setFacultyList(faculty);
        } catch (err) {
            console.error('Failed to load requests:', err);
        }

        // Load department members separately so one failure doesn't break everything
        try {
            const deptMembers = await leaveService.getUsersByDepartment();
            if (deptMembers && deptMembers.success) {
                setDepartmentMembers(deptMembers);
                console.log('Department members loaded:', deptMembers);
            }
        } catch (err) {
            console.error('Failed to load department members:', err);
        }
    }, []);

    const loadListData = useCallback(async () => {
        try {
            if (listType === 'student') {
                const params = {};
                if (listYearFilter !== 'all') params.year = listYearFilter;
                const data = await leaveService.getAllStudents(params);
                if (data && data.success) {
                    setStudentList(data.students || []);
                }
            } else {
                const data = await leaveService.getAllFaculty();
                if (data && data.success) {
                    setFacultyListAll(data.faculty || []);
                }
            }
        } catch (err) {
            console.error('Failed to load list data:', err);
        }
    }, [listType, listYearFilter]);

    useEffect(() => {
        loadRequests();
    }, [loadRequests]);
    useAutoRefresh(loadRequests, 60000);

    useEffect(() => {
        loadListData();
    }, [loadListData]);

    const handleLogout = () => {
        logout();
        navigate('/');
    };

    const showNotification = (msg) => {
        alert(msg);
    };

    const saveProfile = async () => {
        if (!user?._id && !user?.id) {
            showNotification('You are not signed in.');
            return;
        }
        setProfileSaving(true);
        try {
            await db.updateUser(user._id || user.id, {
                name: profile.name,
                email: profile.email,
                phone: profile.phone,
                personalEmail: profile.personalEmail,
            });
            await refreshUser();
            showNotification('Profile saved.');
        } catch (err) {
            showNotification(`Could not save the profile: ${err.message}`);
        } finally {
            setProfileSaving(false);
        }
    };

    const openUserDetail = (user) => {
        setSelectedUser(user);
        setShowDetailModal(true);
    };

    const closeUserDetail = () => {
        setSelectedUser(null);
        setShowDetailModal(false);
    };

    const downloadList = () => {
        const list = listType === 'student' ? studentList : facultyListAll;
        if (!list || list.length === 0) {
            showNotification('No data to download.');
            return;
        }

        const headers = listType === 'student'
            ? ['Name', 'Email', 'Register No', 'Department', 'Year', 'Phone']
            : ['Name', 'Email', 'Department', 'Subject', 'Phone'];

        const rows = list.map(u => [
            u.name || '',
            u.email || '',
            listType === 'student' ? (u.registerNo || '') : (u.department || ''),
            listType === 'student' ? (u.year || '') : (u.subject || ''),
            listType === 'student' ? (u.phone || '') : (u.phone || ''),
        ]);

        const csvContent = [
            headers.join(','),
            ...rows.map(r => r.map(f => `"${String(f).replace(/"/g, '""')}"`).join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${listType}-list-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const downloadStudentPDF = async () => {
        if (!selectedUser || listType !== 'student') return;
        try {
            const [extra, requests] = await Promise.all([
                db.getStudentExtra(selectedUser.email).catch(() => null),
                leaveService.getRequestsByRole('student').catch(() => []),
            ]);
            downloadStudentProfilePdf({
                user: selectedUser,
                extra: extra || {},
                requests: requests || [],
                generatedBy: user?.name,
            });
        } catch (err) {
            showNotification(`Could not generate the PDF: ${err.message}`);
        }
    };

    const getYearLabel = (year) => {
        const labels = { '1': '1st Year', '2': '2nd Year', '3': '3rd Year', '4': '4th Year' };
        return labels[year] || year;
    };

    const openModal = (id) => {
        setSelectedRequestId(id);
        setModalRemarks('');
        setModalOpen(true);
    };

    const closeModal = () => {
        setModalOpen(false);
        setSelectedRequestId(null);
    };

    const handleAction = async (status) => {
        if (!selectedRequestId) return;
        const result = await leaveService.hodAction(selectedRequestId, status, modalRemarks);
        if (!result?.success) {
            showNotification(result?.message || 'Failed to update the request.');
            return;
        }
        await loadRequests();
        closeModal();
    };

    const currentRequests = activeTab === 'student' ? studentRequests : facultyRequests;

    const filteredRequests = currentRequests.filter(r => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (typeFilter !== 'all') {
            if (typeFilter === 'od' && r.leaveType !== 'od') return false;
            if (typeFilter === 'leave' && r.leaveType === 'od') return false;
        }
        return true;
    });

    const paginate = (list) => {
        const start = (page - 1) * pageSize;
        return list.slice(start, start + pageSize);
    };

    const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
    const paginatedRequests = paginate(filteredRequests);

    const pendingCount = currentRequests.filter(r => r.status === 'pending').length;
    const approvedCount = currentRequests.filter(r => r.status === 'approved').length;
    const rejectedCount = currentRequests.filter(r => r.status === 'rejected').length;

    const formatDate = (dateStr) => {
        if (!dateStr) return '-';
        return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };

    const getDuration = (from, to) => {
        if (!from || !to) return '-';
        const diff = Math.ceil((new Date(to) - new Date(from)) / (1000 * 60 * 60 * 24)) + 1;
        return diff <= 0 ? '-' : diff === 1 ? '1 Day' : `${diff} Days`;
    };

    const getStatusColor = (status) => {
        switch (status) {
            case 'approved': return '#10b981';
            case 'rejected': return '#ef4444';
            case 'pending': return '#f59e0b';
            default: return '#64748b';
        }
    };

    const selectedRequest = currentRequests.find(r => r.id === selectedRequestId);

    return (
        <div className="hod-dashboard-wrapper">
            {/* SIDEBAR */}
            <nav className="sidebar">
                <div className="sidebar-header">HOD Panel</div>
                <div className="sidebar-nav">
                    <button className={activePage === 'dashboard' ? 'active' : ''} onClick={() => setActivePage('dashboard')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
                            <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
                        </svg>
                        Dashboard
                    </button>
                    <button className={activePage === 'requests' ? 'active' : ''} onClick={() => setActivePage('requests')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                        </svg>
                        Leave Requests
                    </button>
                    <button className={activePage === 'list' ? 'active' : ''} onClick={() => setActivePage('list')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <line x1="3" y1="9" x2="21" y2="9" />
                            <line x1="9" y1="21" x2="9" y2="21" />
                        </svg>
                        List
                    </button>
                    <button className={activePage === 'profile' ? 'active' : ''} onClick={() => setActivePage('profile')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                            <circle cx="12" cy="7" r="4" />
                        </svg>
                        Profile
                    </button>
                    <button onClick={() => navigate('/student-360')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="8" r="4" />
                            <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
                        </svg>
                        Student 360°
                    </button>
                </div>
                <div style={{ marginTop: 'auto', padding: '16px 8px' }}>
                    <div className="sidebar-nav">
                        <button onClick={handleLogout} style={{ color: '#ef4444' }}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                                <polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
                            </svg>
                            Logout
                        </button>
                    </div>
                </div>
            </nav>

            {/* MAIN */}
            <div className="main">
                <div className="topbar erp-hod-topbar">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <img src={logo} alt="NEC Logo" style={{ height: '42px', borderRadius: '6px' }} />
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span className="erp-hod-topbar__title">Nandha Engineering College</span>
                            <span className="erp-hod-topbar__sub">HOD Dashboard</span>
                        </div>
                    </div>
                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <span className="erp-hod-topbar__dept">
                            <i className="fas fa-building" style={{ marginRight: '0.35rem' }}></i>
                            {user?.department || 'No Department'}
                        </span>
                        <span className="erp-hod-topbar__user">{user?.name || 'HOD'}</span>
                    </div>
                </div>
                <div className="content">

                    {/* ── DASHBOARD PAGE ── */}
                    {activePage === 'dashboard' && (
                        <div className="page active">
                            <h1>Dashboard Overview</h1>
                            <div className="stats-grid">
                                <div className="stat-card" data-gsap-reveal>
                                    <div className="stat-card-header">
                                        <span className="stat-card-title">Student Requests</span>
                                        <span className="stat-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                                                <polyline points="14 2 14 8 20 8" />
                                            </svg>
                                        </span>
                                    </div>
                                    <div className="stat-card-value">{studentRequests.length}</div>
                                    <div className="stat-card-desc">Total student requests</div>
                                </div>
                                <div className="stat-card" data-gsap-reveal>
                                    <div className="stat-card-header">
                                        <span className="stat-card-title">Faculty Requests</span>
                                        <span className="stat-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <rect x="2" y="7" width="20" height="14" rx="2" />
                                                <path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16" />
                                            </svg>
                                        </span>
                                    </div>
                                    <div className="stat-card-value">{facultyRequests.length}</div>
                                    <div className="stat-card-desc">Total faculty requests</div>
                                </div>
                                <div className="stat-card" data-gsap-reveal>
                                    <div className="stat-card-header">
                                        <span className="stat-card-title">Pending (Students)</span>
                                        <span className="stat-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                                            </svg>
                                        </span>
                                    </div>
                                    <div className="stat-card-value">{studentRequests.filter(r => r.status === 'pending').length}</div>
                                    <div className="stat-card-desc">Awaiting approval</div>
                                </div>
                                <div className="stat-card" data-gsap-reveal>
                                    <div className="stat-card-header">
                                        <span className="stat-card-title">Pending (Faculty)</span>
                                        <span className="stat-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                                            </svg>
                                        </span>
                                    </div>
                                    <div className="stat-card-value">{facultyRequests.filter(r => r.status === 'pending').length}</div>
                                    <div className="stat-card-desc">Awaiting approval</div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ── DEPARTMENT MEMBERS ── */}
                    {activePage === 'dashboard' && departmentMembers.department && (
                        <div className="page active">
                            <h1>Department Members &middot; {departmentMembers.department.toUpperCase()}</h1>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
                                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                                    <h3 style={{ margin: '0 0 1rem', color: '#1e293b', fontSize: '1.125rem' }}>
                                        <i className="fas fa-user-graduate" style={{ marginRight: '0.5rem', color: '#1f4ed8' }}></i>
                                        Students ({departmentMembers.counts.students})
                                    </h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem' }}>
                                        {departmentMembers.students.length > 0 ? (
                                            departmentMembers.students.map(s => (
                                                <div key={s.email} style={{ background: '#f8fafc', borderRadius: '0.5rem', padding: '0.75rem', border: '1px solid #f1f5f9' }}>
                                                    <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>{s.name}</div>
                                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{s.email}</div>
                                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{s.registerNo || '-'}</div>
                                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{s.year || '-'} Year</div>
                                                </div>
                                            ))
                                        ) : (
                                            <div style={{ fontSize: '0.875rem', color: '#94a3b8', textAlign: 'center', padding: '1rem' }}>No students found</div>
                                        )}
                                    </div>
                                </div>
                                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                                    <h3 style={{ margin: '0 0 1rem', color: '#1e293b', fontSize: '1.125rem' }}>
                                        <i className="fas fa-chalkboard-teacher" style={{ marginRight: '0.5rem', color: '#10b981' }}></i>
                                        Faculty ({departmentMembers.counts.faculty})
                                    </h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem' }}>
                                        {departmentMembers.faculty.length > 0 ? (
                                            departmentMembers.faculty.map(f => (
                                                <div key={f.email} style={{ background: '#f8fafc', borderRadius: '0.5rem', padding: '0.75rem', border: '1px solid #f1f5f9' }}>
                                                    <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>{f.name}</div>
                                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.email}</div>
                                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{f.subject || '-'}</div>
                                                </div>
                                            ))
                                        ) : (
                                            <div style={{ fontSize: '0.875rem', color: '#94a3b8', textAlign: 'center', padding: '1rem' }}>No faculty found</div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}


                    {/* ── REQUESTS PAGE ── */}
                    {activePage === 'requests' && (
                        <div className="page active">
                            {/* Tabs */}
                            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', borderBottom: '2px solid #e2e8f0', paddingBottom: '0' }}>
                                <button
                                    onClick={() => { setActiveTab('student'); setPage(1); }}
                                    style={{
                                        padding: '0.75rem 1.5rem', border: 'none', background: 'none',
                                        fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer',
                                        color: activeTab === 'student' ? '#1f4ed8' : '#64748b',
                                        borderBottom: activeTab === 'student' ? '3px solid #1f4ed8' : '3px solid transparent',
                                        marginBottom: '-2px', transition: 'all 0.2s',
                                    }}
                                >
                                    <i className="fas fa-user-graduate" style={{ marginRight: '0.5rem' }}></i>
                                    Student Requests ({studentRequests.length})
                                </button>
                                <button
                                    onClick={() => { setActiveTab('faculty'); setPage(1); }}
                                    style={{
                                        padding: '0.75rem 1.5rem', border: 'none', background: 'none',
                                        fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer',
                                        color: activeTab === 'faculty' ? '#1f4ed8' : '#64748b',
                                        borderBottom: activeTab === 'faculty' ? '3px solid #1f4ed8' : '3px solid transparent',
                                        marginBottom: '-2px', transition: 'all 0.2s',
                                    }}
                                >
                                    <i className="fas fa-chalkboard-teacher" style={{ marginRight: '0.5rem' }}></i>
                                    Faculty Requests ({facultyRequests.length})
                                </button>
                            </div>

                            {/* Faculty List - Only shown in faculty tab */}
                            {activeTab === 'faculty' && (
                                <div style={{ marginBottom: '1.5rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                                            <i className="fas fa-users" style={{ marginRight: '0.5rem', color: '#1f4ed8' }}></i>
                                            Faculty Members
                                        </h3>
                                        <span style={{
                                            fontSize: '0.75rem', color: '#64748b', background: '#f8fafc',
                                            padding: '0.25rem 0.75rem', borderRadius: '0.5rem',
                                            border: '1px solid #e2e8f0',
                                        }}>
                                            <i className="fas fa-info-circle" style={{ marginRight: '0.25rem', color: '#1f4ed8' }}></i>
                                            Auto-shows {user?.department} faculty
                                        </span>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
                                        {facultyList.map(faculty => {
                                            const facultyReqs = facultyRequests.filter(r => r.studentEmail === faculty.email);
                                            const pendingCount = facultyReqs.filter(r => r.status === 'pending').length;
                                            const approvedCount = facultyReqs.filter(r => r.status === 'approved').length;
                                            const rejectedCount = facultyReqs.filter(r => r.status === 'rejected').length;
                                            return (
                                                <div key={faculty.email} style={{
                                                    background: '#fff', borderRadius: '0.75rem', padding: '1rem',
                                                    border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                                                }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                                                        <div style={{
                                                            width: '40px', height: '40px', borderRadius: '10px',
                                                            background: 'var(--erp-accent)',
                                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                            color: '#fff', fontWeight: 700, fontSize: '0.875rem', flexShrink: 0,
                                                        }}>
                                                            {faculty.name?.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()}
                                                        </div>
                                                        <div style={{ minWidth: 0 }}>
                                                            <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                {faculty.name}
                                                            </div>
                                                            <div style={{ fontSize: '0.7rem', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                {faculty.subject || faculty.department || faculty.email}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.7rem' }}>
                                                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', background: '#fef3c7', color: '#92400e', fontWeight: 600 }}>
                                                            Pending: {pendingCount}
                                                        </span>
                                                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', background: '#d1fae5', color: '#065f46', fontWeight: 600 }}>
                                                            Approved: {approvedCount}
                                                        </span>
                                                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', background: '#fee2e2', color: '#991b1b', fontWeight: 600 }}>
                                                            Rejected: {rejectedCount}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Filters */}
                            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 600 }}>Status:</span>
                                    <select
                                        value={statusFilter}
                                        onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                                        style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#fff', fontSize: '0.875rem', cursor: 'pointer' }}
                                    >
                                        <option value="all">All Status</option>
                                        <option value="pending">Pending</option>
                                        <option value="approved">Approved</option>
                                        <option value="rejected">Rejected</option>
                                    </select>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 600 }}>Type:</span>
                                    <select
                                        value={typeFilter}
                                        onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
                                        style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#fff', fontSize: '0.875rem', cursor: 'pointer' }}
                                    >
                                        <option value="all">All Types</option>
                                        <option value="leave">Leave</option>
                                        <option value="od">On-Duty</option>
                                    </select>
                                </div>
                                <div style={{ marginLeft: 'auto', display: 'flex', gap: '1.5rem', fontSize: '0.875rem' }}>
                                    <span style={{ color: '#f59e0b', fontWeight: 600 }}>Pending: {pendingCount}</span>
                                    <span style={{ color: '#10b981', fontWeight: 600 }}>Approved: {approvedCount}</span>
                                    <span style={{ color: '#ef4444', fontWeight: 600 }}>Rejected: {rejectedCount}</span>
                                </div>
                            </div>

                            {/* Requests Table */}
                            <div className="card">
                                <div className="card-content" style={{ paddingTop: '20px' }}>
                                    {paginatedRequests.length === 0 ? (
                                        <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                                            <i className="fas fa-inbox" style={{ fontSize: '2rem', marginBottom: '0.5rem', display: 'block' }}></i>
                                            No {activeTab} requests found.
                                        </div>
                                    ) : (
                                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                            <thead>
                                                <tr style={{ background: '#f8fafc' }}>
                                                    {['ID', 'Name', 'Type', 'Duration', 'Reason', 'From', 'To', 'Status', 'Action'].map(h => (
                                                        <th key={h} style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em', borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>{h}</th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {paginatedRequests.map(req => (
                                                    <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                        <td className="mono" style={{ padding: '1rem', fontSize: '0.75rem', color: '#64748b' }}>{req.id?.substring(0, 8)}...</td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>{req.studentName}</div>
                                                            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{req.registerNo}</div>
                                                        </td>
                                                        <td style={{ padding: '1rem', fontSize: '0.875rem', color: '#475569' }}>{req.type}</td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <span style={{ fontWeight: 700, color: '#1f4ed8', background: '#eef2fb', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem' }}>
                                                                {getDuration(req.fromDate, req.toDate)}
                                                            </span>
                                                        </td>
                                                        <td style={{ padding: '1rem', maxWidth: '150px' }}>
                                                            <div style={{ fontSize: '0.8rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={req.reason}>
                                                                {req.reason || '-'}
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: '1rem', fontSize: '0.8rem', color: '#475569', whiteSpace: 'nowrap' }}>{formatDate(req.fromDate)}</td>
                                                        <td style={{ padding: '1rem', fontSize: '0.8rem', color: '#475569', whiteSpace: 'nowrap' }}>{formatDate(req.toDate)}</td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <span style={{
                                                                padding: '0.25rem 0.75rem', borderRadius: '9999px',
                                                                background: `${getStatusColor(req.status)}15`,
                                                                color: getStatusColor(req.status),
                                                                fontSize: '0.7rem', fontWeight: 600, }}>
                                                                {req.status}
                                                            </span>
                                                        </td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <button className="btn btn-ghost" onClick={() => openModal(req.id)}>
                                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '16px', height: '16px' }}>
                                                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                                    <circle cx="12" cy="12" r="3" />
                                                                </svg>
                                                                View
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                    {totalPages > 1 && (
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', padding: '1rem' }}>
                                            <button className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
                                            <span style={{ display: 'flex', alignItems: 'center', padding: '0 1rem', fontSize: '0.875rem', color: '#64748b' }}>Page {page} of {totalPages}</span>
                                            <button className="btn btn-ghost" disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

            {/* ── LIST PAGE ── */}
            {activePage === 'list' && (
                <div className="page active">
                    {/* Page Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid #f1f5f9' }}>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                                <i className="fas fa-list" style={{ fontSize: '1.5rem', color: '#1f4ed8' }}></i>
                                <h1 style={{ margin: 0, color: '#1e293b', fontSize: '1.5rem', fontWeight: 700 }}>
                                    {listType === 'student' ? 'Student List' : 'Faculty List'}
                                </h1>
                            </div>
                            <p style={{ color: '#64748b', fontSize: '0.875rem', margin: 0 }}>
                                {listType === 'student' ? studentList.length : facultyListAll.length} record{listType === 'student' ? studentList.length === 1 || studentList.length === 0 ? '' : 's' : facultyListAll.length === 1 ? '' : 's'} found
                            </p>
                        </div>
                        <button onClick={downloadList} style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.75rem 1.5rem', background: '#10b981', color: '#fff',
                            border: 'none', borderRadius: '0.75rem', fontWeight: 600, cursor: 'pointer', fontSize: '0.875rem', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)',
                        }}>
                            <i className="fas fa-download"></i> Download CSV
                        </button>
                    </div>

                    {/* Filter Cards */}
                    <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: '250px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>View</label>
                            <select
                                value={listType}
                                onChange={(e) => { setListType(e.target.value); setSelectedUser(null); }}
                                style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#fff', fontSize: '0.875rem', color: '#334155', cursor: 'pointer', outline: 'none' }}
                            >
                                <option value="student">Students</option>
                                <option value="faculty">Faculty</option>
                            </select>
                        </div>
                        {listType === 'student' && (
                            <div style={{ flex: 1, minWidth: '250px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#64748b', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>Year</label>
                                <select
                                    value={listYearFilter}
                                    onChange={(e) => setListYearFilter(e.target.value)}
                                    style={{ width: '100%', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#fff', fontSize: '0.875rem', color: '#334155', cursor: 'pointer', outline: 'none' }}
                                >
                                    <option value="all">All Years</option>
                                    <option value="1">1st Year</option>
                                    <option value="2">2nd Year</option>
                                    <option value="3">3rd Year</option>
                                    <option value="4">4th Year</option>
                                </select>
                            </div>
                        )}
                    </div>

                    {/* List Table */}
                    <div className="card table-card" style={{ border: '1px solid #e2e8f0', borderRadius: '1rem', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                        <div style={{ padding: '1.5rem' }}>
                            {(listType === 'student' ? studentList : facultyListAll).length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '4rem 2rem', color: '#94a3b8' }}>
                                    <div style={{ fontSize: '3rem', marginBottom: '1rem', display: 'block', opacity: 0.5 }}>
                                        {listType === 'student' ? <i className="fas fa-user-graduate" /> : <i className="fas fa-chalkboard-teacher" />}
                                    </div>
                                    <h3 style={{ margin: '0 0 0.5rem', color: '#334155', fontSize: '1.125rem', fontWeight: 600 }}>
                                        No {listType === 'student' ? 'students' : 'faculty'} found
                                    </h3>
                                    <p style={{ margin: 0, color: '#64748b', fontSize: '0.875rem' }}>
                                        {listType === 'student' ? 'No student records match your current filters.' : 'No faculty records found in your department.'}
                                    </p>
                                </div>
                            ) : (
                                <div style={{ overflowX: 'auto' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                                        <thead>
                                            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                                                {listType === 'student'
                                                    ? ['Name', 'Email', 'Register No', 'Department', 'Year', 'Action'].map(h => (
                                                        <th key={h} style={{ padding: '1rem 0.75rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em', borderBottom: 'none', whiteSpace: 'nowrap' }}>{h}</th>
                                                    ))
                                                    : ['Name', 'Email', 'Department', 'Subject', 'Action'].map(h => (
                                                        <th key={h} style={{ padding: '1rem 0.75rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em', borderBottom: 'none', whiteSpace: 'nowrap' }}>{h}</th>
                                                    ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(listType === 'student' ? studentList : facultyListAll).map((user) => (
                                                <tr key={user.id || user._id} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.2s', cursor: 'pointer' }}>
                                                    {listType === 'student' ? (
                                                        <>
                                                            <td style={{ padding: '1rem 0.75rem', fontWeight: 600, color: '#1e293b', fontSize: '0.875rem' }}>{user.name}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{user.email}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#334155', fontSize: '0.8125rem', fontWeight: 500 }}>{user.registerNo || '-'}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{user.department || '-'}</td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <span style={{ display: 'inline-block', padding: '0.2rem 0.6rem', background: '#e0e7ff', color: '#1f4ed8', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 600 }}>
                                                                    {getYearLabel(user.year) || '-'}
                                                                </span>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <button onClick={(e) => { e.stopPropagation(); openUserDetail(user); }} style={{
                                                                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                                                                    padding: '0.4rem 0.8rem', background: '#1f4ed8', color: '#fff',
                                                                    border: 'none', borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                                                }}>
                                                                    <i className="fas fa-eye" style={{ fontSize: '0.75rem' }}></i> View
                                                                </button>
                                                            </td>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <td style={{ padding: '1rem 0.75rem', fontWeight: 600, color: '#1e293b', fontSize: '0.875rem' }}>{user.name}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{user.email}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{user.department || '-'}</td>
                                                            <td style={{ padding: '1rem 0.75rem', color: '#64748b', fontSize: '0.8125rem' }}>{user.subject || '-'}</td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <button onClick={(e) => { e.stopPropagation(); openUserDetail(user); }} style={{
                                                                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                                                                    padding: '0.4rem 0.8rem', background: '#1f4ed8', color: '#fff',
                                                                    border: 'none', borderRadius: '0.5rem', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer',
                                                                }}>
                                                                    <i className="fas fa-eye" style={{ fontSize: '0.75rem' }}></i> View
                                                                </button>
                                                            </td>
                                                        </>
                                                    )}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ── PROFILE PAGE ── */}
            {activePage === 'profile' && (
                <div className="page active">
                    <h1>Profile</h1>
                    <div className="card" style={{ maxWidth: '640px' }}>
                        <form onSubmit={saveProfile} style={{ display: 'grid', gap: '1rem', padding: '1.25rem' }}>
                            {[
                                ['Full name', 'name'],
                                ['Work email', 'email'],
                                ['Personal email', 'personalEmail'],
                                ['Phone', 'phone'],
                            ].map(([label, key]) => (
                                <label key={key} style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
                                    {label}
                                    <input value={profile[key]} onChange={(e) => setProfile({ ...profile, [key]: e.target.value })} style={{ padding: '0.55rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', fontSize: '0.9rem' }} />
                                </label>
                            ))}
                            <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
                                Department
                                <input value={profile.department} readOnly style={{ padding: '0.55rem 0.75rem', border: '1px solid #e2e8f0', borderRadius: '0.5rem', fontSize: '0.9rem', background: '#f8fafc', color: '#64748b' }} />
                            </label>
                            <div>
                                <button type="submit" className="btn btn-approve" disabled={profileSaving}>{profileSaving ? 'Saving...' : 'Save profile'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

                </div>
            </div>

            {/* ── MODAL ── */}
            {modalOpen && selectedRequest && (
                <div className="modal-overlay" onClick={(e) => { if (e.target.className === 'modal-overlay') closeModal(); }}>
                    <div className="modal" data-lenis-prevent>
                        <h2>{selectedRequest.type} &middot; {selectedRequest.studentName}</h2>
                        <div className="modal-grid">
                            <div><span className="label">Register No:</span> <strong>{selectedRequest.registerNo || '-'}</strong></div>
                            <div><span className="label">Type:</span> <strong>{selectedRequest.type}</strong></div>
                            <div><span className="label">From:</span> <strong>{formatDate(selectedRequest.fromDate)}</strong></div>
                            <div><span className="label">To:</span> <strong>{formatDate(selectedRequest.toDate)}</strong></div>
                            <div><span className="label">Duration:</span> <strong>{getDuration(selectedRequest.fromDate, selectedRequest.toDate)}</strong></div>
                            <div><span className="label">Status:</span> <span className={`badge badge-${selectedRequest.status}`}>{selectedRequest.status}</span></div>
                            <div style={{ gridColumn: '1 / -1' }}><span className="label">Reason:</span> <strong>{selectedRequest.reason || '-'}</strong></div>
                            {selectedRequest.rejectionReason && (
                                <div style={{ gridColumn: '1 / -1' }}>
                                    <span className="label">Rejection Reason:</span>
                                    <strong style={{ color: '#ef4444' }}>{selectedRequest.rejectionReason}</strong>
                                </div>
                            )}
                            {selectedRequest.proctorEmail && (
                                <div><span className="label">Proctor:</span> <strong>{selectedRequest.proctorEmail}</strong></div>
                            )}
                            {selectedRequest.classFacultyEmail && (
                                <div><span className="label">Class Faculty:</span> <strong>{selectedRequest.classFacultyEmail}</strong></div>
                            )}
                        </div>

                        {/* R&D submission details */}
                        {(() => {
                            const rows = [
                                ['Journal', selectedRequest.journalName],
                                ['ISSN', selectedRequest.issn],
                                ['Indexed in', Array.isArray(selectedRequest.indexedIn) ? selectedRequest.indexedIn.join(', ') : selectedRequest.indexedIn],
                                ['Impact factor', selectedRequest.impactFactor],
                                ['Volume / Issue / Year', selectedRequest.volumeIssueYear],
                                ['DOI', selectedRequest.doi],
                                ['Conference', selectedRequest.conferenceName],
                                ['Organized by', selectedRequest.organizedBy],
                                ['Venue', selectedRequest.venue],
                                ['Conference date', selectedRequest.conferenceDate],
                                ['ISBN', selectedRequest.isbn],
                                ['Patent title', selectedRequest.patentTitle],
                                ['Application no.', selectedRequest.applicationNo],
                                ['Filing date', selectedRequest.filingDate],
                                ['Patent status', selectedRequest.patentStatus],
                                ['Funding agency', selectedRequest.fundingAgency],
                                ['Sanctioned amount', selectedRequest.sanctionedAmount],
                                ['Duration', selectedRequest.duration],
                            ].filter(([, value]) => value !== undefined && value !== null && value !== '');

                            if (!selectedRequest.activityType && rows.length === 0) return null;

                            return (
                                <div style={{ marginTop: '1.25rem' }}>
                                    <p style={{ margin: '0 0 0.5rem', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em' }}>R&amp;D Details</p>
                                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1rem' }}>
                                        {selectedRequest.activityType && (
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.2rem 0', fontSize: '0.875rem' }}>
                                                <span style={{ color: '#64748b' }}>Activity</span>
                                                <strong style={{ color: '#1e293b', textTransform: 'capitalize', textAlign: 'right' }}>{selectedRequest.activityType}</strong>
                                            </div>
                                        )}
                                        {rows.map(([label, value]) => (
                                            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '0.2rem 0', fontSize: '0.875rem' }}>
                                                <span style={{ color: '#64748b' }}>{label}</span>
                                                <strong style={{ color: '#1e293b', textAlign: 'right' }}>{value}</strong>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Attachments */}
                        {(selectedRequest.orderCopy || selectedRequest.document) && (
                            <div style={{ marginTop: '1.25rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                                {selectedRequest.orderCopy && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost"
                                        onClick={() => db.openUpload(selectedRequest.orderCopy).catch(() => alert('Unable to open the order copy.'))}
                                    >
                                        <i className="fas fa-paperclip" /> {selectedRequest.orderCopyName || 'View order copy'}
                                    </button>
                                )}
                                {selectedRequest.document && (
                                    <button
                                        type="button"
                                        className="btn btn-ghost"
                                        onClick={() => db.openUpload(selectedRequest.document).catch(() => alert('Unable to open the document.'))}
                                    >
                                        <i className="fas fa-file-pdf" /> {selectedRequest.documentName || 'View document'}
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Approve / Reject actions - only for pending */}
                        {selectedRequest.status === 'pending' && (
                            <div className="modal-actions-area">
                                <textarea
                                    placeholder="Add remarks..."
                                    value={modalRemarks}
                                    onChange={(e) => setModalRemarks(e.target.value)}
                                />
                                <div className="modal-actions">
                                    <button className="btn btn-reject" onClick={() => handleAction('rejected')}><i className="fas fa-times" /> Reject</button>
                                    <button className="btn btn-approve" onClick={() => handleAction('approved')}><i className="fas fa-check" /> Approve</button>
                                </div>
                            </div>
                        )}

                        <div className="modal-actions" style={{ marginTop: '16px' }}>
                            <button className="btn btn-ghost" onClick={closeModal} style={{ marginLeft: 'auto' }}>Close</button>
                        </div>
                    </div>
                </div>
            )}


            {/* ── USER DETAIL MODAL ── */}
            {showDetailModal && selectedUser && (
                <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 500, animation: 'fadeIn 0.3s ease' }} onClick={closeUserDetail}>
                    <div className="modal" data-lenis-prevent style={{ background: '#fff', borderRadius: '1.25rem', width: '90%', maxWidth: '600px', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', animation: 'slideUp 0.3s ease' }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1.5rem 1.75rem', borderBottom: '1px solid #f1f5f9' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <i className={listType === 'student' ? 'fas fa-user-graduate' : 'fas fa-chalkboard-teacher'} style={{ fontSize: '1.25rem', color: listType === 'student' ? '#1f4ed8' : '#10b981' }}></i>
                                <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.25rem', fontWeight: 700 }}>
                                    {listType === 'student' ? 'Student Details' : 'Faculty Details'}
                                </h2>
                            </div>
                            <button onClick={closeUserDetail} style={{
                                width: '32px', height: '32px', border: 'none', background: '#f1f5f9', borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: '1rem',
                            }}>×</button>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1.5rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Name</label>
                                <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.name}</p>
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Email</label>
                                <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.email}</p>
                            </div>
                            {listType === 'student' && (
                                <>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Register No</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.registerNo || '-'}</p>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Department</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.department || '-'}</p>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Year</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{getYearLabel(selectedUser.year) || '-'}</p>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Phone</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.phone || '-'}</p>
                                    </div>
                                </>
                            )}
                            {listType === 'faculty' && (
                                <>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Department</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.department || '-'}</p>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Subject</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.subject || '-'}</p>
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', marginBottom: '0.375rem' }}>Phone</label>
                                        <p style={{ margin: 0, color: '#1e293b', fontSize: '1rem', fontWeight: 500 }}>{selectedUser.phone || '-'}</p>
                                    </div>
                                </>
                            )}
                        </div>
                        <div style={{ padding: '1rem 1.75rem', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                            {listType === 'student' && (
                                <button onClick={downloadStudentPDF} style={{
                                    padding: '0.6rem 1.5rem', background: '#10b981', color: '#fff',
                                    border: 'none', borderRadius: '0.5rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer',
                                }}>
                                    <i className="fas fa-file-pdf" style={{ marginRight: '0.4rem' }}></i> Download Full PDF
                                </button>
                            )}
                            <button onClick={closeUserDetail} style={{
                                padding: '0.6rem 1.5rem', background: '#f8fafc', color: '#475569',
                                border: '1px solid #e2e8f0', borderRadius: '0.5rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer',
                            }}>Close</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default HodDashboard;

