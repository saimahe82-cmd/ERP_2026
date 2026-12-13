import React, { useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from './Sidebar';

const DashboardLayout = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [showApplyMenu, setShowApplyMenu] = useState(true);
    const [showProfile, setShowProfile] = useState(false);

    const handleLogout = () => {
        logout();
        navigate('/');
    };

    return (
        <div className="erp-shell">
            <Sidebar
                user={user}
                logout={handleLogout}
                showApplyMenu={showApplyMenu}
                setShowApplyMenu={setShowApplyMenu}
                showProfile={showProfile}
                setShowProfile={setShowProfile}
            />
            <main className="erp-main">
                <div className="erp-main__inner">
                    <Outlet context={{ showProfile, setShowProfile }} />
                </div>
            </main>
        </div>
    );
};

export default DashboardLayout;
