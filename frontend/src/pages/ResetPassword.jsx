import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import logo from '../assets/nec-logo.jpeg';
import db from '../services/api';

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

const bannerStyle = (tone) => ({
    background: tone === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(34, 197, 94, 0.1)',
    border: `1px solid ${tone === 'error' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(34, 197, 94, 0.3)'}`,
    color: tone === 'error' ? '#ef4444' : '#16a34a',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    marginBottom: '1rem',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
});

const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token') || '';

    // Without a token this page is the "forgot password" screen: ask for an
    // email so the backend can send a fresh reset link.
    const [email, setEmail] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleRequestReset = async (e) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setIsLoading(true);
        try {
            const data = await db.forgotPassword(email);
            setSuccess(data.message || 'If that email exists, a reset link has been sent.');
            setEmail('');
        } catch (err) {
            setError(err.message || 'Unable to send the reset email. Please try again.');
        }
        setIsLoading(false);
    };

    const handleReset = async (e) => {
        e.preventDefault();
        setError('');
        setSuccess('');

        if (!PASSWORD_PATTERN.test(newPassword)) {
            setError('Password must be at least 8 characters and include an uppercase letter, a lowercase letter and a number.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setIsLoading(true);
        try {
            const data = await db.resetPassword(token, newPassword);
            setSuccess(data.message || 'Password updated. Redirecting to sign in...');
            setNewPassword('');
            setConfirmPassword('');
            setTimeout(() => {
                // Role-neutral landing page: the account may be a student's.
                window.location.href = '/';
            }, 1500);
        } catch (err) {
            setError(err.message || 'Unable to reset your password. The link may have expired.');
        }
        setIsLoading(false);
    };

    return (
        <div className="auth-split-container">
            {/* Left Side: Information */}
            <div className="auth-info-side">
                <div className="auth-icon-wrapper">
                    <i className="fas fa-lock"></i>
                </div>
                <div className="auth-info-content">
                    <h1>{token ? 'Set a new password' : 'Reset your password'}</h1>
                    <p>
                        {token
                            ? 'Choose a strong password for your account.'
                            : 'Enter your account email and we will send you a reset link.'}
                    </p>
                </div>
            </div>

            {/* Right Side: Form */}
            <div className="auth-form-side">
                <div className="auth-form-inner">
                    <div className="auth-mobile-logo" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
                        <img src={logo} alt="NEC Logo" style={{ height: '80px' }} />
                        <h1 style={{ fontSize: '1.5rem', textAlign: 'center' }}>Nandha Engineering College</h1>
                    </div>

                    <div className="auth-form-header">
                        <h2>{token ? 'New password' : 'Forgot password'}</h2>
                        <p>{token ? 'Enter and confirm your new password' : 'We will email you a reset link'}</p>
                    </div>

                    {error && (
                        <div style={bannerStyle('error')}>
                            <i className="fas fa-exclamation-circle"></i>
                            {error}
                        </div>
                    )}
                    {success && (
                        <div style={bannerStyle('success')}>
                            <i className="fas fa-check-circle"></i>
                            {success}
                        </div>
                    )}

                    {token ? (
                        <form onSubmit={handleReset}>
                            <div className="auth-input-group">
                                <label>New Password</label>
                                <div className="auth-input-wrapper">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        name="newPassword"
                                        autoComplete="new-password"
                                        placeholder="••••••••"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                    />
                                    <i
                                        className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                                        onClick={() => setShowPassword(!showPassword)}
                                    ></i>
                                </div>
                            </div>

                            <div className="auth-input-group">
                                <label>Confirm New Password</label>
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    name="confirmPassword"
                                    autoComplete="new-password"
                                    placeholder="••••••••"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                />
                            </div>

                            <button type="submit" className="btn-primary-large" disabled={isLoading}>
                                {isLoading ? (
                                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                                        <i className="fas fa-spinner fa-spin"></i> Updating...
                                    </span>
                                ) : 'Update Password'}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleRequestReset}>
                            <div className="auth-input-group">
                                <label>Email Address</label>
                                <input
                                    type="email"
                                    required
                                    name="email"
                                    autoComplete="email"
                                    placeholder="faculty@college.edu"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>

                            <button type="submit" className="btn-primary-large" disabled={isLoading}>
                                {isLoading ? (
                                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                                        <i className="fas fa-spinner fa-spin"></i> Sending...
                                    </span>
                                ) : 'Send Reset Link'}
                            </button>
                        </form>
                    )}

                    <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
                        <Link to="/faculty-login" className="forgot-password">Back to sign in</Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ResetPassword;
