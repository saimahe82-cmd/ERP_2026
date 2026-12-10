import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAutoRefresh from '../hooks/useAutoRefresh';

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
    const [selectedUsers, setSelectedUsers] = useState(new Set());
    const navigate = useNavigate();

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
    }, [navigate]);

    const apiFetch = async (endpoint, options = {}) => {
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
    };

    // `silent` keeps existing data on screen while refreshing: no spinner,
    // no flicker. It is used by the auto-refresh timer and after mutations.
    const loadData = async (silent = false) => {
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
    };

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
        <div style={{ fontFamily: 'system-ui, -apple-system, sans-serif', maxWidth: '1400px', margin: '0 auto', padding: '2rem' }}>
            {/* Database Source Indicator */}
            <div style={{
                background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '0.75rem',
                padding: '0.75rem 1rem', marginBottom: '1.5rem', display: 'flex',
                alignItems: 'center', gap: '0.75rem',
            }}>
                <i className="fas fa-database" style={{ color: '#15803d', fontSize: '1.25rem' }}></i>
                <div>
                    <div style={{ fontWeight: 700, color: '#166534', fontSize: '0.875rem' }}>
                        Online Database Connected
                    </div>
                    <div style={{ color: '#166534', fontSize: '0.75rem' }}>
                        All user records are stored in MongoDB Atlas (online database).
                    </div>
                </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <div>
                    <h1 style={{ margin: 0, color: '#1e293b' }}>Admin Panel</h1>
                    <p style={{ color: '#64748b', margin: '0.25rem 0 0' }}>
                        Manage students, faculty, and HOD accounts
                        <span style={{ display: 'block', fontSize: '0.78rem', marginTop: '0.3rem' }}>
                            <i className="fas fa-sync-alt" style={{ marginRight: '0.35rem' }}></i>
                            Auto-updates every 15s{lastUpdated ? ` · last synced ${lastUpdated.toLocaleTimeString()}` : ''}
                        </span>
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button onClick={handleExport} style={{
                        padding: '0.6rem 1rem', background: '#10b981', color: '#fff',
                        border: 'none', borderRadius: '0.5rem', fontWeight: '600', cursor: 'pointer',
                    }}>
                        <i className="fas fa-download"></i> Export CSV
                    </button>
                    <button onClick={logout} style={{
                        padding: '0.6rem 1rem', background: '#ef4444', color: '#fff',
                        border: 'none', borderRadius: '0.5rem', fontWeight: '600', cursor: 'pointer',
                    }}>
                        <i className="fas fa-sign-out-alt"></i> Logout
                    </button>
                </div>
            </div>

            {error && (
                <div style={{
                    background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: '#ef4444', padding: '0.75rem 1rem', borderRadius: '0.5rem',
                    marginBottom: '1.5rem', fontSize: '0.875rem',
                }}>
                    <i className="fas fa-exclamation-circle"></i> {error}
                </div>
            )}

            {/* Stats Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem', color: '#64748b', fontSize: '0.875rem', textTransform: 'uppercase' }}>Students</h3>
                    <p style={{ margin: 0, fontSize: '2rem', fontWeight: '700', color: '#3b82f6' }}>{byRole.student || 0}</p>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem', color: '#64748b', fontSize: '0.875rem', textTransform: 'uppercase' }}>Faculty</h3>
                    <p style={{ margin: 0, fontSize: '2rem', fontWeight: '700', color: '#10b981' }}>{byRole.faculty || 0}</p>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem', color: '#64748b', fontSize: '0.875rem', textTransform: 'uppercase' }}>HOD</h3>
                    <p style={{ margin: 0, fontSize: '2rem', fontWeight: '700', color: '#f59e0b' }}>{byRole.hod || 0}</p>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 0.5rem', color: '#64748b', fontSize: '0.875rem', textTransform: 'uppercase' }}>Total Users</h3>
                    <p style={{ margin: 0, fontSize: '2rem', fontWeight: '700', color: '#6366f1' }}>{stats?.total || 0}</p>
                </div>
            </div>

            {/* Department Breakdown */}
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem', marginBottom: '2rem' }}>
                <h2 style={{ margin: '0 0 1rem', color: '#1e293b', fontSize: '1.125rem' }}>Users by Department</h2>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                        <thead>
                            <tr style={{ textAlign: 'left', borderBottom: '2px solid #e2e8f0' }}>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Department</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Total</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Students</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Faculty</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>HOD</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>OD Checker</th>
                            </tr>
                        </thead>
                        <tbody>
                            {byDept.map((dept) => (
                                <tr key={dept._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                    <td style={{ padding: '0.75rem', color: '#334155' }}>{dept._id || 'Unassigned'}</td>
                                    <td style={{ padding: '0.75rem', color: '#334155', fontWeight: '600' }}>{dept.total}</td>
                                    <td style={{ padding: '0.75rem', color: '#334155' }}>{dept.students}</td>
                                    <td style={{ padding: '0.75rem', color: '#334155' }}>{dept.faculty}</td>
                                    <td style={{ padding: '0.75rem', color: '#334155' }}>{dept.hod}</td>
                                    <td style={{ padding: '0.75rem', color: '#334155' }}>{dept.od_checker}</td>
                                </tr>
                            ))}
                            {byDept.length === 0 && (
                                <tr><td colSpan="6" style={{ padding: '1rem', color: '#64748b', textAlign: 'center' }}>No department data</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Add User Form */}
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem', marginBottom: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.125rem' }}>Add New User</h2>
                    <button onClick={() => setShowAddForm(!showAddForm)} style={{
                        padding: '0.5rem 1rem', background: '#6366f1', color: '#fff',
                        border: 'none', borderRadius: '0.5rem', fontWeight: '600', cursor: 'pointer', fontSize: '0.875rem',
                    }}>
                        {showAddForm ? 'Hide Form' : 'Add User'}
                    </button>
                </div>
                {showAddForm && (
                    <form onSubmit={handleAddUser} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: '600', color: '#334155' }}>Full Name</label>
                            <input name="name" required style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }} />
                        </div>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: '600', color: '#334155' }}>Email</label>
                            <input name="email" type="email" required style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }} />
                        </div>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: '600', color: '#334155' }}>Password</label>
                            <input name="password" type="password" required style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }} />
                        </div>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: '600', color: '#334155' }}>Role</label>
                            <select name="role" style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }}>
                                <option value="student">Student</option>
                                <option value="faculty">Faculty</option>
                                <option value="hod">HOD</option>
                                <option value="od_checker">OD Checker</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: '600', color: '#334155' }}>Department</label>
                            <select name="department" defaultValue="" style={{ width: '100%', padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem' }}>
                                <option value="">Select department</option>
                                {DEPARTMENTS.map((dept) => (
                                    <option key={dept.code} value={dept.code}>{dept.label}</option>
                                ))}
                            </select>
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                            <button type="submit" style={{
                                padding: '0.6rem 1.2rem', background: '#10b981', color: '#fff',
                                border: 'none', borderRadius: '0.5rem', fontWeight: '600', cursor: 'pointer',
                            }}>
                                Create User
                            </button>
                        </div>
                    </form>
                )}
            </div>

            {/* User List */}
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h2 style={{ margin: 0, color: '#1e293b', fontSize: '1.125rem' }}>All Users</h2>
                    {selectedUsers.size > 0 && (
                        <div style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            background: '#fef3c7', border: '1px solid #fde68a', borderRadius: '0.5rem',
                            padding: '0.5rem 1rem',
                        }}>
                            <span style={{ color: '#92400e', fontWeight: 600, fontSize: '0.875rem' }}>
                                {selectedUsers.size} user(s) selected
                            </span>
                            <button onClick={handleRemoveSelected} style={{
                                background: '#ef4444', color: '#fff', border: 'none',
                                padding: '0.4rem 0.8rem', borderRadius: '0.375rem', fontSize: '0.75rem',
                                fontWeight: 600, cursor: 'pointer',
                            }}>
                                Remove Selected
                            </button>
                        </div>
                    )}
                </div>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                        <thead>
                            <tr style={{ textAlign: 'left', borderBottom: '2px solid #e2e8f0' }}>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600', width: '40px' }}>
                                    <input
                                        type="checkbox"
                                        checked={isAllSelected}
                                        onChange={toggleSelectAll}
                                        style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                    />
                                </th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Name</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Email</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Role</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Department</th>
                                <th style={{ padding: '0.75rem', color: '#64748b', fontWeight: '600' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((user) => {
                                const id = String(user.id || user._id);
                                const isSelected = selectedUsers.has(id);
                                return (
                                    <tr key={id} style={{ borderBottom: '1px solid #f1f5f9', background: isSelected ? '#fef3c7' : 'transparent' }}>
                                        <td style={{ padding: '0.75rem' }}>
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleSelect(id)}
                                                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                            />
                                        </td>
                                        <td style={{ padding: '0.75rem', color: '#334155', fontWeight: isSelected ? 700 : 500 }}>{user.name}</td>
                                        <td style={{ padding: '0.75rem', color: '#334155' }}>{user.email}</td>
                                        <td style={{ padding: '0.75rem', color: '#334155' }}>
                                            <span style={{ display: 'inline-block', padding: '0.125rem 0.5rem', background: '#e0e7ff', color: '#4f46e5', borderRadius: '0.25rem', fontSize: '0.75rem', fontWeight: '600' }}>
                                                {user.role}
                                            </span>
                                        </td>
                                        <td style={{ padding: '0.75rem', color: '#334155' }}>{user.department || '-'}</td>
                                        <td style={{ padding: '0.75rem' }}>
                                            <button onClick={() => handleDeleteUser(id, user.email)} style={{
                                                background: '#ef4444', color: '#fff', border: 'none',
                                                padding: '0.4rem 0.8rem', borderRadius: '0.375rem', fontSize: '0.75rem',
                                                fontWeight: '600', cursor: 'pointer',
                                            }}>
                                                Remove
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {users.length === 0 && (
                                <tr><td colSpan="6" style={{ padding: '1rem', color: '#64748b', textAlign: 'center' }}>No users found</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default AdminDashboard;
