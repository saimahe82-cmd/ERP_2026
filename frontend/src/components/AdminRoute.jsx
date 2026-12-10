import React from 'react';
import { Navigate } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';

// The admin session is separate from the student/faculty one: it lives in its
// own token, so it needs its own guard instead of PrivateRoute.
const AdminRoute = ({ children }) => {
    const token = localStorage.getItem('admin_token');

    if (!token) return <Navigate to="/admin" replace />;

    try {
        const decoded = jwtDecode(token);
        if (decoded.role !== 'admin' || (decoded.exp && decoded.exp * 1000 < Date.now())) {
            localStorage.removeItem('admin_token');
            return <Navigate to="/admin" replace />;
        }
    } catch {
        localStorage.removeItem('admin_token');
        return <Navigate to="/admin" replace />;
    }

    return children;
};

export default AdminRoute;
