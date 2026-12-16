import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import logo from '../assets/nec-logo.jpeg';

const portals = [
    {
        to: '/student-login',
        index: '01',
        icon: 'fa-user-graduate',
        title: 'Student',
        desc: 'Apply for leave and on-duty, track approvals and keep your academic record current.',
        action: 'Student sign in',
        accent: false,
    },
    {
        to: '/faculty-login',
        index: '02',
        icon: 'fa-chalkboard-user',
        title: 'Faculty',
        desc: 'Review requests from your proctees, manage student profiles and download records.',
        action: 'Faculty sign in',
        accent: false,
    },
    {
        to: '/hod-login',
        index: '03',
        icon: 'fa-user-tie',
        title: 'HOD',
        desc: 'Department-wide approvals, verified on-duty records and consolidated reporting.',
        action: 'HOD sign in',
        accent: false,
    },
    {
        to: '/admin',
        index: '04',
        icon: 'fa-user-shield',
        title: 'Administration',
        desc: 'Provision accounts across departments, audit the register and export institution data.',
        action: 'Admin sign in',
        accent: true,
    },
];

const demoAccounts = [
    { role: 'Student', user: 'student.demo@nec.edu', password: 'Student@123', to: '/student-login' },
    { role: 'Faculty', user: 'faculty.demo@nec.edu', password: 'Faculty@123', to: '/faculty-login' },
    { role: 'HOD', user: 'hod.demo@nec.edu', password: 'Hod@12345', to: '/hod-login' },
    { role: 'Admin', user: 'admin', password: 'Admin@123', to: '/admin' },
];

const Welcome = () => {
    const vantaRef = useRef(null);

    useEffect(() => {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion || !vantaRef.current) return undefined;

        let cancelled = false;
        let effect = null;

        import('vanta/dist/vanta.net.min')
            .then(({ default: NET }) => {
                if (cancelled || !vantaRef.current) return;
                effect = NET({
                    el: vantaRef.current,
                    THREE,
                    mouseControls: true,
                    touchControls: true,
                    gyroControls: false,
                    minHeight: 200,
                    minWidth: 200,
                    scale: 1,
                    scaleMobile: 1,
                    color: 0x4f6fff,
                    backgroundColor: 0x0a1628,
                    points: 10,
                    maxDistance: 22,
                    spacing: 17,
                    showDots: false,
                });
            })
            .catch(() => {
                /* The navy gradient remains as a graceful fallback. */
            });

        return () => {
            cancelled = true;
            if (effect) effect.destroy();
        };
    }, []);

    return (
        <div className="erp-welcome">
            <header className="erp-welcome__nav">
                <Link to="/" className="erp-welcome__brand">
                    <img src={logo} alt="Nandha Engineering College" />
                    <span>
                        <span className="erp-welcome__brand-name">Nandha Engineering College</span>
                        <span className="erp-welcome__brand-sub">Academic operations</span>
                    </span>
                </Link>
                <nav className="erp-welcome__navlinks" aria-label="Portals">
                    <a href="#portals">Portals</a>
                    <a href="#demo-access">Demo access</a>
                    <Link to="/student-login" className="erp-underline">Student sign in</Link>
                </nav>
            </header>

            <main className="erp-welcome__main">
                <section className="erp-hero" aria-labelledby="welcome-title">
                    <div className="erp-hero__vanta" ref={vantaRef} aria-hidden="true" />
                    <div className="erp-hero__veil" aria-hidden="true" />

                    <div className="erp-hero__grid">
                        <div className="erp-hero__copy" data-gsap-reveal>
                            <span className="erp-hero__eyebrow">Institution-wide workspace</span>
                            <h1 id="welcome-title">
                                Leave, on-duty and student records <span className="erp-hero__accent">in one place.</span>
                            </h1>
                            <p className="erp-hero__lead">
                                A single, auditable workflow connecting students, faculty and the
                                head of department — from the first request to the final approval.
                            </p>
                            <div className="erp-hero__actions">
                                <Link to="/student-login" className="erp-btn erp-btn--light">
                                    Student sign in <i className="fas fa-arrow-right" aria-hidden="true" />
                                </Link>
                                <Link to="/staff" className="erp-btn erp-btn--outline">
                                    Staff portal
                                </Link>
                            </div>
                        </div>

                        <div className="erp-access" aria-label="Quick access">
                            <div className="erp-access__label">
                                <span>Quick access</span>
                                <span className="erp-mono">04 portals</span>
                            </div>
                            {portals.map((portal) => (
                                <Link to={portal.to} className="erp-access__row" key={portal.to} data-gsap-reveal>
                                    <span className="erp-access__index">{portal.index}</span>
                                    <span className="erp-access__icon">
                                        <i className={`fas ${portal.icon}`} aria-hidden="true" />
                                    </span>
                                    <span className="erp-access__text">
                                        <span className="erp-access__name">{portal.title}</span>
                                        <span className="erp-access__desc">{portal.action}</span>
                                    </span>
                                    <i className="fas fa-arrow-right erp-access__arrow" aria-hidden="true" />
                                </Link>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="portals" aria-labelledby="portals-title">
                    <div className="erp-section-head">
                        <div>
                            <span className="erp-eyebrow">Role-based portals</span>
                            <h2 id="portals-title">Every role has a focused surface.</h2>
                            <p>One design language, four purpose-built workspaces.</p>
                        </div>
                        <span className="erp-section-head__count">SEC. / 04 PORTALS</span>
                    </div>

                    <div className="erp-portals">
                        {portals.map((portal) => (
                            <Link
                                to={portal.to}
                                key={`card-${portal.to}`}
                                className={`erp-portal${portal.accent ? ' erp-portal--accent' : ''}`}
                                data-gsap-reveal
                            >
                                <div className="erp-portal__top">
                                    <span className="erp-portal__index">{portal.index}</span>
                                    <span className="erp-portal__icon">
                                        <i className={`fas ${portal.icon}`} aria-hidden="true" />
                                    </span>
                                </div>
                                <div>
                                    <h3 className="erp-portal__title">{portal.title}</h3>
                                    <p className="erp-portal__desc">{portal.desc}</p>
                                </div>
                                <span className="erp-portal__link">
                                    Continue <i className="fas fa-arrow-right" aria-hidden="true" />
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>

                <section id="demo-access" aria-labelledby="demo-title" style={{ marginTop: '3.5rem' }}>
                    <div className="erp-demo" data-gsap-reveal>
                        <div>
                            <span className="erp-eyebrow">Local demo</span>
                            <h2 id="demo-title">Try the system with seeded accounts.</h2>
                            <p>
                                These credentials exist in the local development database. Sign in to
                                any portal to explore the complete approval flow.
                            </p>
                            <p>
                                Passwords follow the role name, e.g. <code>Student@123</code>.
                            </p>
                            <div className="erp-demo__meta">
                                <span className="erp-badge erp-badge--info">Local MongoDB</span>
                                <span className="erp-badge">Sample data</span>
                                <span className="erp-badge">Safe to explore</span>
                            </div>
                        </div>

                        <div className="erp-table-wrap">
                            <table className="erp-demo-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Role</th>
                                        <th scope="col">Username</th>
                                        <th scope="col">Password</th>
                                        <th scope="col">Open</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {demoAccounts.map((account) => (
                                        <tr key={account.role}>
                                            <td data-label="Role"><strong>{account.role}</strong></td>
                                            <td data-label="Username"><code>{account.user}</code></td>
                                            <td data-label="Password"><code>{account.password}</code></td>
                                            <td data-label="Open">
                                                <Link to={account.to}>
                                                    Sign in <i className="fas fa-arrow-right" style={{ fontSize: '0.6rem' }} aria-hidden="true" />
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="erp-welcome__footer">
                <span>© {new Date().getFullYear()} Nandha Engineering College — Department ERP</span>
                <span>
                    <i className="fas fa-circle-check" aria-hidden="true" style={{ color: 'var(--erp-success)' }} />
                    Local environment · persistent MongoDB
                </span>
            </footer>
        </div>
    );
};

export default Welcome;

