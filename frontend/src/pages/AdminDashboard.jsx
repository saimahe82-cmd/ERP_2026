import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import useAutoRefresh from '../hooks/useAutoRefresh';
import { parseRecords, csvEscape } from '../utils/csvMarks';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Canonical department list — value stored in DB is always the short code,
// so department-wise classification stays consistent (no "cse" / "Computer Science" variants).
const DEPARTMENTS = [
    { code: 'CSE', label: 'CSE - Computer Science & Engineering' },
    { code: 'ECE', label: 'ECE - Electronics & Communication Engineering' },
    { code: 'EEE', label: 'EEE - Electrical & Electronics Engineering' },
    { code: 'MECH', label: 'MECH - Mechanical Engineering' },
    { code: 'CIVIL', label: 'CIVIL - Civil Engineering' },
    { code: 'IT', label: 'IT - Information Technology' },
    { code: 'AI&DS', label: 'AI&DS - Artificial Intelligence & Data Science' },
    { code: 'CSBS', label: 'CSBS - Computer Science & Business Systems' },
];

const AdminDashboard = () => {
    const [stats, setStats] = useState(null);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [lastUpdated, setLastUpdated] = useState(null);
    const [error, setError] = useState('');
    const [showAddForm, setShowAddForm] = useState(false);
    const [showBulkForm, setShowBulkForm] = useState(false);
    const [bulkRows, setBulkRows] = useState(null);
    const [bulkResult, setBulkResult] = useState(null);
    const [bulkBusy, setBulkBusy] = useState(false);
    const [selectedUsers, setSelectedUsers] = useState(new Set());
    const [formRole, setFormRole] = useState('student');
    const navigate = useNavigate();

    // Check admin auth on mount
    // (defined after loadData so the callback is in scope for the dependency list)

    const apiFetch = useCallback(async (endpoint, options = {}) => {
        const token = localStorage.getItem('admin_token');
        const res = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers: {
                ...(options.headers || {}),
                Authorization: `Bearer ${token}`,
            },
        });

        let data;
        const contentType = res.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            data = await res.json();
        } else {
            throw new Error(`Server error (${res.status}): ${res.statusText}`);
        }

        if (res.status === 401 || res.status === 403) {
            localStorage.removeItem('admin_token');
            navigate('/admin');
            throw new Error(data.message || 'Admin session expired. Please sign in again.');
        }

        if (!res.ok) {
            throw new Error(data.message || `Request failed (${res.status})`);
        }
        return data;
    }, [navigate]);

    // `silent` keeps existing data on screen while refreshing: no spinner,
    // no flicker. It is used by the auto-refresh timer and after mutations.
    const loadData = useCallback(async (silent = false) => {
        if (!localStorage.getItem('admin_token')) return;
        try {
            if (!silent) setLoading(true);
            setError('');
            const [statsData, usersData] = await Promise.all([
                apiFetch('/admin/stats'),
                apiFetch('/admin/users'),
            ]);

            if (statsData.success) setStats(statsData.stats);
            if (usersData.success) setUsers(usersData.users);
            setLastUpdated(new Date());
        } catch (err) {
            // A failed poll must not wipe the data already on screen.
            if (!silent) setError(err.message || 'Failed to load data.');
        } finally {
            if (!silent) setLoading(false);
        }
    }, [apiFetch]);

    // Check admin auth on mount
    useEffect(() => {
        // AdminRoute already checked the token; here we only make sure the
        // session is real before loading data.
        const token = localStorage.getItem('admin_token');
        if (!token) {
            navigate('/admin');
            return;
        }
        loadData();
    }, [navigate, loadData]);

    // Keep stats and the user list current without a page refresh: poll every
    // 15s, and immediately refetch when the tab is refocused or made visible.
    useAutoRefresh(() => loadData(true), 15000);

    const handleAddUser = async (e) => {
        e.preventDefault();
        const formData = new FormData(e.target);
        const userData = {
            name: formData.get('name'),
            email: formData.get('email'),
            password: formData.get('password'),
            role: formData.get('role'),
            department: formData.get('department'),
            registerNo: formData.get('registerNo') || '',
            year: formData.get('year') || '',
            phone: formData.get('phone') || '',
            subject: formData.get('subject') || '',
        };

        // Basic client-side validation
        if (!userData.name || !userData.email || !userData.password || !userData.role) {
            setError('Name, email, password, and role are required.');
            return;
        }

        try {
            setError('');
            const data = await apiFetch('/admin/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(userData),
            });
            if (data.success) {
                setShowAddForm(false);
                e.target.reset();
                setSelectedUsers(new Set());
                loadData(true);
            } else {
                setError(data.message || 'Failed to create user.');
            }
        } catch (err) {
            setError(err.message || 'Failed to create user.');
        }
    };

    // ── Bulk add from CSV ──
    // Columns: Name, Email, Password, Role (student/faculty/hod/od_checker),
    // optional: Department, RegisterNo, Year, Phone, Subject, ClassName,
    // Section, AdmissionNo. The server validates every row and reports
    // per-row failures; valid rows are created.
    const BULK_HEADERS = ['Name', 'Email', 'Password', 'Role', 'Department', 'RegisterNo', 'Year', 'Phone', 'Subject', 'ClassName', 'Section', 'AdmissionNo'];
    const BULK_FIELD_MAP = {
        name: 'name', fullname: 'name',
        email: 'email', password: 'password', role: 'role',
        department: 'department', registerno: 'registerNo', year: 'year',
        phone: 'phone', subject: 'subject', classname: 'className', class: 'className',
        section: 'section', admissionno: 'admissionNo', admissionnumber: 'admissionNo',
    };

    const handleBulkFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setBulkResult(null);
        try {
            const records = parseRecords(await file.text());
            if (!records.length) throw new Error('The CSV file is empty.');
            const headers = records[0].map((h) => String(h).trim().toLowerCase().replace(/\s+/g, ''));
            const fields = headers.map((h) => BULK_FIELD_MAP[h]);
            if (!fields.includes('email') || !fields.includes('password') || !fields.includes('role')) {
                throw new Error('CSV needs Name, Email, Password and Role columns. Download the template below.');
            }
            const rows = records.slice(1).map((cells) => {
                const row = {};
                fields.forEach((field, idx) => { if (field) row[field] = String(cells[idx] ?? '').trim(); });
                return row;
            });
            setBulkRows(rows);
        } catch (err) {
            setError(err.message || 'Could not read that CSV file.');
        }
    };

    const handleDownloadBulkTemplate = () => {
        const blob = new Blob([BULK_HEADERS.map(csvEscape).join(',')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'users-template.csv';
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleBulkImport = async () => {
        if (!bulkRows?.length) return;
        setBulkBusy(true);
        setBulkResult(null);
        try {
            const data = await apiFetch('/admin/users/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ users: bulkRows }),
            });
            const lines = [`Created ${data.created ?? 0} user(s).`];
            for (const f of data.failed || []) lines.push(`Row ${f.row} (${f.email || 'no email'}): ${f.reason}`);
            setBulkResult(lines);
            setBulkRows(null);
            setSelectedUsers(new Set());
            loadData(true);
        } catch (err) {
            setError(err.message || 'Bulk import failed.');
        } finally {
            setBulkBusy(false);
        }
    };

    const toggleSelect = (id) => {
        const newSet = new Set(selectedUsers);
        if (newSet.has(id)) {
            newSet.delete(id);
        } else {
            newSet.add(id);
        }
        setSelectedUsers(newSet);
    };

    const toggleSelectAll = () => {
        if (selectedUsers.size === users.length) {
            setSelectedUsers(new Set());
        } else {
            setSelectedUsers(new Set(users.map(u => String(u.id || u._id))));
        }
    };

    const isAllSelected = users.length > 0 && selectedUsers.size === users.length;

    const handleDeleteUser = async (id, email) => {
        if (!id) {
            setError('Unable to remove user: missing user ID.');
            return;
        }
        if (!window.confirm(`Are you sure you want to remove ${email}?`)) return;
        try {
            setError('');
            const data = await apiFetch(`/admin/users/${id}`, {
                method: 'DELETE',
            });
            if (data.success) {
                setSelectedUsers(new Set());
                loadData(true);
            } else {
                setError(data.message || 'Failed to remove user.');
            }
        } catch (err) {
            setError(err.message || 'Failed to remove user.');
        }
    };

    const handleRemoveSelected = async () => {
        if (selectedUsers.size === 0) return;
        const selectedList = Array.from(selectedUsers);
        const confirmed = window.confirm(
            `Are you sure you want to remove ${selectedUsers.size} selected user(s)? This cannot be undone.`
        );
        if (!confirmed) return;
        try {
            setError('');
            const data = await apiFetch('/admin/users/batch', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: selectedList }),
            });
            if (data.success) {
                setSelectedUsers(new Set());
                loadData(true);
            } else {
                setError(data.message || 'Failed to remove selected users.');
            }
        } catch (err) {
            setError(err.message || 'Failed to remove selected users.');
        }
    };

    const handleExport = async () => {
        try {
            setError('');
            const token = localStorage.getItem('admin_token');
            const res = await fetch(`${API_BASE_URL}/admin/export`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            // Without this check an expired session downloads the JSON error
            // body as a .csv file instead of telling the admin to sign in again.
            if (!res.ok) {
                let message = 'Failed to export data.';
                try { message = (await res.json()).message || message; } catch { /* non-JSON error body */ }
                throw new Error(message);
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `users-${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setError(err.message || 'Failed to export data.');
        }
    };

    const logout = () => {
        localStorage.removeItem('admin_token');
        localStorage.removeItem('is_admin');
        navigate('/admin');
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
                <div style={{
                    width: '40px', height: '40px', border: '4px solid #e2e8f0',
                    borderTopColor: '#4f46e5', borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                }}></div>
            </div>
        );
    }

    const byRole = stats?.byRole || {};
    const byDept = stats?.byDepartment || [];

    return (
        <div className="erp-admin">
            {/* Database connection indicator */}
            <div className="erp-db-strip">
                <span className="erp-db-strip__dot" aria-hidden="true" />
                <span>
                    <strong>Database connected</strong> · the ERP API is serving records from the
                    local MongoDB deployment on this machine.
                </span>
            </div>

            <div className="erp-admin__head">
                <div>
                    <span className="erp-eyebrow">Institution administration</span>
                    <h1 className="erp-admin__title">Admin panel</h1>
                    <p className="erp-admin__sub">
                        Manage student, faculty and HOD accounts across every department.
                    </p>
                </div>
                <div className="erp-admin__actions">
                    <span className="erp-chip">
                        <i className="fas fa-rotate" aria-hidden="true" /> Auto-refresh 15s
                        {lastUpdated ? ` · ${lastUpdated.toLocaleTimeString()}` : ''}
                    </span>
                    <button type="button" className="erp-btn erp-btn--primary" onClick={handleExport}>
                        <i className="fas fa-download" aria-hidden="true" /> Export CSV
                    </button>
                    <button type="button" className="erp-btn erp-btn--danger" onClick={logout}>
                        <i className="fas fa-arrow-right-from-bracket" aria-hidden="true" /> Sign out
                    </button>
                </div>
            </div>

            {error && (
                <div className="erp-alert erp-alert--error">
                    <i className="fas fa-circle-exclamation" aria-hidden="true" />
                    <span>{error}</span>
                </div>
            )}

            {/* Role KPIs */}
            <div className="erp-kpi-grid">
                {[
                    { label: 'Students', value: byRole.student || 0, foot: 'Student accounts', icon: 'fa-user-graduate', tone: 'blue' },
                    { label: 'Faculty', value: byRole.faculty || 0, foot: 'Teaching staff', icon: 'fa-chalkboard-user', tone: 'green' },
                    { label: 'HOD', value: byRole.hod || 0, foot: 'Department heads', icon: 'fa-user-tie', tone: 'amber' },
                    { label: 'Total users', value: stats?.total || 0, foot: 'All active accounts', icon: 'fa-users', tone: 'red' },
                ].map((kpi) => (
                    <div className="erp-stat" key={kpi.label}>
                        <div className="erp-stat__top">
                            <span className="erp-stat__label">{kpi.label}</span>
                            <span className={`erp-stat__icon erp-stat__icon--${kpi.tone}`}>
                                <i className={`fas ${kpi.icon}`} aria-hidden="true" />
                            </span>
                        </div>
                        <div className="erp-stat__value">{kpi.value}</div>
                        <div className="erp-stat__foot">{kpi.foot}</div>
                    </div>
                ))}
            </div>

            {/* Department breakdown */}
            <section className="erp-admin-card" aria-labelledby="dept-title">
                <div className="erp-admin-card__head">
                    <h2 className="erp-admin-card__title" id="dept-title">Users by department</h2>
                    <span className="erp-badge erp-badge--info">
                        {byDept.length} {byDept.length === 1 ? 'department' : 'departments'}
                    </span>
                </div>
                <div className="erp-admin-card__body erp-admin-card__body--flush">
                    <div className="erp-table-wrap">
                        <table className="erp-table">
                            <thead>
                                <tr>
                                    <th scope="col">Department</th>
                                    <th scope="col">Total</th>
                                    <th scope="col">Students</th>
                                    <th scope="col">Faculty</th>
                                    <th scope="col">HOD</th>
                                    <th scope="col">OD checker</th>
                                </tr>
                            </thead>
                            <tbody>
                                {byDept.map((dept) => (
                                    <tr key={dept._id}>
                                        <td><strong>{dept._id || 'Unassigned'}</strong></td>
                                        <td className="erp-num">{dept.total}</td>
                                        <td className="erp-num">{dept.students}</td>
                                        <td className="erp-num">{dept.faculty}</td>
                                        <td className="erp-num">{dept.hod}</td>
                                        <td className="erp-num">{dept.od_checker}</td>
                                    </tr>
                                ))}
                                {byDept.length === 0 && (
                                    <tr>
                                        <td colSpan="6">
                                            <div className="erp-empty">
                                                <i className="fas fa-building-columns" aria-hidden="true" />
                                                No department data yet
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>

            {/* Add user */}
            <section className="erp-admin-card" aria-labelledby="add-user-title">
                <div className="erp-admin-card__head">
                    <h2 className="erp-admin-card__title" id="add-user-title">Add a new user</h2>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                        type="button"
                        className={`erp-btn ${showBulkForm ? 'erp-btn--ghost' : ''}`}
                        onClick={() => { setShowBulkForm(!showBulkForm); if (!showBulkForm) setShowAddForm(false); }}
                    >
                        {showBulkForm ? 'Hide bulk add' : <><i className="fas fa-file-csv" aria-hidden="true" /> Bulk add (CSV)</>}
                    </button>
                    <button
                        type="button"
                        className={`erp-btn ${showAddForm ? 'erp-btn--ghost' : 'erp-btn--accent'}`}
                        onClick={() => { setShowAddForm(!showAddForm); if (!showAddForm) setShowBulkForm(false); }}
                    >
                        {showAddForm ? 'Hide form' : <><i className="fas fa-plus" aria-hidden="true" /> Add user</>}
                    </button>
                </div>
                </div>
                {showAddForm && (
                    <div className="erp-admin-card__body">
                        <form onSubmit={handleAddUser} className="erp-form-grid">
                            <div className="erp-field">
                                <label className="erp-label" htmlFor="admin-name">Full name</label>
                                <input className="erp-input" id="admin-name" name="name" required />
                            </div>
                            <div className="erp-field">
                                <label className="erp-label" htmlFor="admin-email">Email</label>
                                <input className="erp-input" id="admin-email" name="email" type="email" required />
                            </div>
                            <div className="erp-field">
                                <label className="erp-label" htmlFor="admin-password">Password</label>
                                <input className="erp-input" id="admin-password" name="password" type="password" required />
                            </div>
                            <div className="erp-field">
                                <label className="erp-label" htmlFor="admin-role">Role</label>
                                <select className="erp-select" id="admin-role" name="role" defaultValue="student" onChange={(e) => setFormRole(e.target.value)}>
                                    <option value="student">Student</option>
                                    <option value="faculty">Faculty</option>
                                    <option value="hod">HOD</option>
                                    <option value="od_checker">OD Checker</option>
                                </select>
                            </div>
                            <div className="erp-field" style={{ display: formRole === 'student' ? 'block' : 'none' }}>
                                <label className="erp-label" htmlFor="admin-year">Year</label>
                                <select className="erp-select" id="admin-year" name="year">
                                    <option value="">Select year</option>
                                    <option value="1">1st Year</option>
                                    <option value="2">2nd Year</option>
                                    <option value="3">3rd Year</option>
                                    <option value="4">4th Year</option>
                                </select>
                            </div>
                            <div className="erp-field" style={{ display: formRole === 'student' ? 'block' : 'none' }}>
                                <label className="erp-label" htmlFor="admin-semester">Semester</label>
                                <select className="erp-select" id="admin-semester" name="semester">
                                    <option value="">Select semester</option>
                                    <option value="1">1st Semester</option>
                                    <option value="2">2nd Semester</option>
                                </select>
                            </div>
                            <div className="erp-field">
                                <label className="erp-label" htmlFor="admin-department">Department</label>
                                <select className="erp-select" id="admin-department" name="department" defaultValue="">
                                    <option value="">Select department</option>
                                    {DEPARTMENTS.map((dept) => (
                                        <option key={dept.code} value={dept.code}>{dept.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="erp-field" style={{ alignSelf: 'end' }}>
                                <button type="submit" className="erp-btn erp-btn--primary">
                                    <i className="fas fa-user-plus" aria-hidden="true" /> Create user
                                </button>
                            </div>
                        </form>
                    </div>
                )}
                {showBulkForm && (
                    <div className="erp-admin-card__body">
                        <p style={{ marginTop: 0, color: '#64748b', fontSize: '0.875rem' }}>
                            Upload a CSV with columns <strong>Name, Email, Password, Role</strong> and optional
                            Department, RegisterNo, Year, Phone, Subject, ClassName, Section, AdmissionNo.
                            Role must be student, faculty, hod or od_checker. Valid rows are created;
                            failed rows are reported back by line number.
                        </p>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <button type="button" className="erp-btn erp-btn--ghost" onClick={handleDownloadBulkTemplate}>
                                <i className="fas fa-download" aria-hidden="true" /> Download CSV template
                            </button>
                            <label className="erp-btn erp-btn--accent" style={{ cursor: 'pointer' }}>
                                <i className="fas fa-upload" aria-hidden="true" /> Choose CSV file
                                <input type="file" accept=".csv,text/csv" hidden onChange={handleBulkFile} />
                            </label>
                            {bulkRows && (
                                <button type="button" className="erp-btn erp-btn--primary" onClick={handleBulkImport} disabled={bulkBusy}>
                                    {bulkBusy ? 'Importing…' : `Import ${bulkRows.length} user(s)`}
                                </button>
                            )}
                        </div>
                        {bulkRows && (
                            <p style={{ color: '#475569', fontSize: '0.875rem', marginBottom: 0 }}>
                                {bulkRows.length} row(s) ready. The server checks duplicates and roles before creating anything.
                            </p>
                        )}
                        {bulkResult && (
                            <div style={{ marginTop: '0.75rem' }}>
                                {bulkResult.map((line, idx) => (
                                    <div key={idx} style={{ fontSize: '0.875rem', color: idx === 0 ? '#059669' : '#b45309', fontWeight: idx === 0 ? 600 : 400 }}>{line}</div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </section>

            {/* User list */}
            <section className="erp-admin-card" aria-labelledby="users-title">
                <div className="erp-admin-card__head">
                    <h2 className="erp-admin-card__title" id="users-title">
                        All users <span className="erp-muted erp-tiny" style={{ fontWeight: 500 }}>· {users.length}</span>
                    </h2>
                    {selectedUsers.size > 0 && (
                        <div className="erp-selection-bar">
                            <span>{selectedUsers.size} selected</span>
                            <button type="button" className="erp-btn erp-btn--danger erp-btn--sm" onClick={handleRemoveSelected}>
                                <i className="fas fa-trash-can" aria-hidden="true" /> Remove selected
                            </button>
                        </div>
                    )}
                </div>
                <div className="erp-admin-card__body erp-admin-card__body--flush">
                    <div className="erp-table-wrap">
                        <table className="erp-table">
                            <thead>
                                <tr>
                                    <th scope="col" style={{ width: '42px' }}>
                                        <input
                                            type="checkbox"
                                            className="erp-check"
                                            checked={isAllSelected}
                                            onChange={toggleSelectAll}
                                            aria-label="Select all users"
                                        />
                                    </th>
                                    <th scope="col">Name</th>
                                    <th scope="col">Email</th>
                                    <th scope="col">Role</th>
                                    <th scope="col">Department</th>
                                    <th scope="col" style={{ textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((user) => {
                                    const id = String(user.id || user._id);
                                    const isSelected = selectedUsers.has(id);
                                    return (
                                        <tr key={id} className={isSelected ? 'is-selected' : ''}>
                                            <td>
                                                <input
                                                    type="checkbox"
                                                    className="erp-check"
                                                    checked={isSelected}
                                                    onChange={() => toggleSelect(id)}
                                                    aria-label={`Select ${user.name}`}
                                                />
                                            </td>
                                            <td><strong>{user.name}</strong></td>
                                            <td className="erp-muted">{user.email}</td>
                                            <td>
                                                <span className={`erp-role erp-role--${user.role}`}>
                                                    {user.role === 'hod' ? 'HOD' : user.role === 'od_checker' ? 'OD checker' : user.role}
                                                </span>
                                            </td>
                                            <td>{user.department || '—'}</td>
                                            <td style={{ textAlign: 'right' }}>
                                                <button
                                                    type="button"
                                                    className="erp-btn erp-btn--danger erp-btn--sm"
                                                    onClick={() => handleDeleteUser(id, user.email)}
                                                >
                                                    Remove
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {users.length === 0 && (
                                    <tr>
                                        <td colSpan="6">
                                            <div className="erp-empty">
                                                <i className="fas fa-user-slash" aria-hidden="true" />
                                                No users found
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default AdminDashboard;
