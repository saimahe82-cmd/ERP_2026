import { Link, useLocation } from 'react-router-dom';
import logo from '../assets/nec-logo.jpeg';

const Sidebar = ({ user, logout, showApplyMenu, setShowApplyMenu }) => {
    const location = useLocation();

    const onDashboard = location.pathname === '/student-dashboard';
    const viewParam = new URLSearchParams(location.search).get('view');
    const onDetails = onDashboard && viewParam === 'details';
    const onProject = onDashboard && viewParam === 'project';

    const navClass = (active) => `erp-nav__link${active ? ' is-active' : ''}`;

    return (
        <aside className="erp-sidebar">
            <div className="erp-sidebar__brand">
                <img src={logo} alt="Nandha Engineering College" className="erp-sidebar__logo" />
                <div>
                    <div className="erp-sidebar__wordmark">Nandha Engineering College</div>
                    <span className="erp-sidebar__role">Student workspace</span>
                </div>
            </div>

            <nav className="erp-nav" aria-label="Student navigation">
                <div className="erp-nav__label">Workspace</div>

                <Link to="/student-dashboard" className={navClass(onDashboard && !onDetails && !onProject)}>
                    <i className="fas fa-th-large" aria-hidden="true" />
                    <span>Dashboard</span>
                </Link>

                <button
                    type="button"
                    className={navClass(location.pathname === '/apply-leave' || location.pathname === '/apply-od')}
                    onClick={() => setShowApplyMenu(!showApplyMenu)}
                    aria-expanded={showApplyMenu}
                >
                    <i className="fas fa-paper-plane" aria-hidden="true" />
                    <span>Apply</span>
                    <i
                        className={`fas fa-chevron-${showApplyMenu ? 'up' : 'down'}`}
                        style={{ marginLeft: 'auto', fontSize: '0.6rem', opacity: 0.5 }}
                        aria-hidden="true"
                    />
                </button>

                {showApplyMenu && (
                    <div className="erp-nav__sub">
                        <Link to="/apply-leave" className={navClass(location.pathname === '/apply-leave')}>
                            <i className="fas fa-file-medical" aria-hidden="true" />
                            <span>Leave Application</span>
                        </Link>
                        <Link to="/apply-od" className={navClass(location.pathname === '/apply-od')}>
                            <i className="fas fa-briefcase" aria-hidden="true" />
                            <span>OD Application</span>
                        </Link>
                    </div>
                )}

                <Link to="/exams" className={navClass(location.pathname === '/exams')}>
                    <i className="fas fa-chart-bar" aria-hidden="true" />
                    <span>My Results</span>
                </Link>

                <Link to="/student-dashboard?view=project" className={navClass(onProject)}>
                    <i className="fas fa-diagram-project" aria-hidden="true" />
                    <span>My Project</span>
                </Link>

                <div className="erp-nav__label">Account</div>

                <Link to="/student-dashboard?view=details" className={navClass(onDetails)}>
                    <i className="fas fa-id-card" aria-hidden="true" />
                    <span>My Details</span>
                </Link>

                <div className="erp-nav__link erp-nav__link--danger" onClick={logout} role="button" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') logout(); }}>
                    <i className="fas fa-arrow-right-from-bracket" aria-hidden="true" />
                    <span>Sign out</span>
                </div>
            </nav>

            <div className="erp-sidebar__profile">
                <div className="erp-sidebar__avatar">
                    <img src={logo} alt="" />
                </div>
                <div style={{ minWidth: 0 }}>
                    <div className="erp-sidebar__name">{user?.name || 'Student'}</div>
                    <div className="erp-sidebar__meta">{user?.registerNo || user?.email || 'Student account'}</div>
                </div>
            </div>
        </aside>
    );
};

export default Sidebar;
