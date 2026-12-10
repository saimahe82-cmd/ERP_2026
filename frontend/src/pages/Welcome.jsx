import React from 'react';
import { Link } from 'react-router-dom';
import logo from '../assets/nec-logo.jpeg';

const Welcome = () => {
    return (
        <div className="container" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
            <img src={logo} alt="NEC Logo" style={{ height: '120px', marginBottom: '1.5rem' }} />
            <h1 style={{ color: 'var(--primary)', fontSize: '2.5rem', fontWeight: 800, marginBottom: '0.5rem' }}>Nandha Engineering College</h1>

            <div className="cards">
                <Link to="/student-login" className="card">
                    <i className="fas fa-user-graduate"></i>
                    <h2>Student</h2>
                    <span>Portal for student leave requests</span>
                </Link>
                <Link to="/staff" className="card">
                    <i className="fas fa-users-gear"></i>
                    <h2>Staff</h2>
                    <span>Faculty & Administration access</span>
                </Link>
                <Link to="/admin" className="card" style={{ background: 'var(--accent, #dc2626)', color: '#fff' }}>
                    <i className="fas fa-user-shield"></i>
                    <h2>Admin</h2>
                    <span>Administrator access only</span>
                </Link>
            </div>

            <div style={{ maxWidth: '720px', margin: '2.5rem auto 0', textAlign: 'left', background: '#fff', borderRadius: '12px', padding: '1.5rem', boxShadow: '0 2px 12px rgba(0,0,0,.08)', color: '#1f2937' }}>
                <h2 style={{ fontSize: '1.35rem', marginBottom: '.35rem' }}>Live demo — no signup needed</h2>
                <p style={{ margin: '0 0 1rem', color: '#6b7280' }}>Use any of the accounts below with password <code>Demo@123</code>.</p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.95rem' }}>
                    <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '2px solid #e5e7eb' }}>
                            <th style={{ padding: '.5rem .25rem' }}>Role</th>
                            <th style={{ padding: '.5rem .25rem' }}>Email</th>
                            <th style={{ padding: '.5rem .25rem' }}>Open</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                            <td style={{ padding: '.5rem .25rem' }}>Student</td>
                            <td style={{ padding: '.5rem .25rem' }}><code>student@demo.com</code></td>
                            <td style={{ padding: '.5rem .25rem' }}><Link to="/student-login">Sign in</Link></td>
                        </tr>
                        <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                            <td style={{ padding: '.5rem .25rem' }}>Faculty</td>
                            <td style={{ padding: '.5rem .25rem' }}><code>faculty@demo.com</code></td>
                            <td style={{ padding: '.5rem .25rem' }}><Link to="/faculty-login">Sign in</Link></td>
                        </tr>
                        <tr>
                            <td style={{ padding: '.5rem .25rem' }}>HOD</td>
                            <td style={{ padding: '.5rem .25rem' }}><code>hod@demo.com</code></td>
                            <td style={{ padding: '.5rem .25rem' }}><Link to="/hod-login">Sign in</Link></td>
                        </tr>
                    </tbody>
                </table>
                <p style={{ margin: '1rem 0 0', color: '#6b7280', fontSize: '.85rem' }}>Shared read-only demo accounts — please don't change account settings.</p>
            </div>
        </div>
    );
};

export default Welcome;
