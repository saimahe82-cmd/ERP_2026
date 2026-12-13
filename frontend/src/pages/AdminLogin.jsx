import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import logo from '../assets/nec-logo.jpeg';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

const AdminLogin = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setIsLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/admin/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password }),
            });

            let data;
            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
                data = await response.json();
            } else {
                throw new Error(`Server error (${response.status}): ${response.statusText}`);
            }

            if (response.ok && data.success) {
                // Store admin token in localStorage
                localStorage.setItem('admin_token', data.token);
                localStorage.setItem('is_admin', 'true');
                navigate('/admin-dashboard');
            } else {
                setError(data.message || 'Invalid admin credentials.');
            }
        } catch (err) {
            setError(err.message || 'Unable to connect to server.');
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="login-box" style={{ maxWidth: '400px', margin: '0 auto' }}>
            <div className="auth-mobile-logo" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
                <img src={logo} alt="NEC Logo" style={{ height: '80px' }} />
                <h1 style={{ fontSize: '1.5rem', textAlign: 'center' }}>Nandha Engineering College</h1>
            </div>
            <Link to="/" className="back" style={{ marginBottom: '1rem', display: 'inline-block' }}>
                <i className="fas fa-arrow-left"></i> Back to Home
            </Link>
            <h1 style={{ textAlign: 'center', marginBottom: '0.5rem' }}>Admin Login</h1>
            <p style={{ textAlign: 'center', color: '#64748b', marginBottom: '2rem', fontSize: '0.9rem' }}>
                Administrator access only
            </p>

            {error && (
                <div style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: '#ef4444',
                    padding: '0.75rem 1rem',
                    borderRadius: '0.5rem',
                    marginBottom: '1.5rem',
                    fontSize: '0.875rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                }}>
                    <i className="fas fa-exclamation-circle"></i>
                    {error}
                </div>
            )}

            <form onSubmit={handleSubmit}>
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600' }}>Username</label>
                    <input
                        type="text"
                        required
                        name="username"
                        autoComplete="username"
                        placeholder="Enter admin username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        style={{ width: '100%', padding: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', fontSize: '1rem', boxSizing: 'border-box' }}
                    />
                </div>
                <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600' }}>Password</label>
                    <input
                        type="password"
                        required
                        name="password"
                        autoComplete="current-password"
                        placeholder="Enter admin password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        style={{ width: '100%', padding: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', fontSize: '1rem', boxSizing: 'border-box' }}
                    />
                </div>
                <button type="submit" disabled={isLoading} style={{
                    width: '100%',
                    padding: '0.75rem',
                    background: '#4f46e5',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '0.5rem',
                    fontSize: '1rem',
                    fontWeight: '600',
                    cursor: isLoading ? 'not-allowed' : 'pointer',
                }}>
                    {isLoading ? (
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                            <i className="fas fa-spinner fa-spin"></i> Signing in...
                        </span>
                    ) : 'Admin Sign In'}
                </button>
            </form>
        </div>
    );
};

export default AdminLogin;
