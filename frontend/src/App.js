import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import AdminRoute from './components/AdminRoute';
import SmoothScroll from './components/SmoothScroll';
import RouteTransition from './components/RouteTransition';
import ScrollReveal from './components/ScrollReveal';
import Welcome from './pages/Welcome';
import StaffSelection from './pages/StaffSelection';
import FacultyLogin from './pages/FacultyLogin';
import HodLogin from './pages/HodLogin';
import ResetPassword from './pages/ResetPassword';
import StudentLogin from './pages/StudentLogin';
import StudentDashboard from './pages/StudentDashboard';
import StaffDashboard from './pages/StaffDashboard';
import FacultyDashboard from './pages/FacultyDashboard';
import FacultyList from './pages/FacultyList';
import HodDashboard from './pages/HodDashboard';
import LeaveApplication from './pages/LeaveApplication';
import ODApplication from './pages/ODApplication';
import RndSubmission from './pages/RndSubmission';
import FacultyLeaveApplication from './pages/FacultyLeaveApplication';
import FacultyAchievements from './pages/FacultyAchievements';
import StudentAnalysis from './pages/StudentAnalysis';
import Student360 from './pages/Student360';
import AttendancePage from './pages/Attendance';
import FeesPage from './pages/Fees';
import ExamsPage from './pages/Exams';
import DashboardLayout from './components/DashboardLayout';
import ODChecker from './pages/ODChecker';
import AdminLogin from './pages/AdminLogin';
import AdminDashboard from './pages/AdminDashboard';

function App() {
    return (
        <AuthProvider>
            <Router>
                <SmoothScroll>
                    <ScrollReveal />
                    <RouteTransition>
                    <Routes>
                    <Route path="/" element={<Welcome />} />

                    {/* Admin — separate login at /admin */}
                    <Route path="/admin" element={<AdminLogin />} />
                    <Route path="/admin-dashboard" element={
                        <AdminRoute>
                            <AdminDashboard />
                        </AdminRoute>
                    } />

                    {/* Student login */}
                    <Route path="/student-login" element={<StudentLogin />} />

                    {/* Faculty / HOD login */}
                    <Route path="/faculty-login" element={<FacultyLogin />} />
                    <Route path="/hod-login" element={<HodLogin />} />
                    <Route path="/reset-password" element={<ResetPassword />} />

                    {/* Staff selection (no signup) */}
                    <Route path="/staff" element={<StaffSelection />} />

                    {/* Student Dashboard Layout Routes */}
                    <Route element={<DashboardLayout />}>
                        <Route path="/student-dashboard" element={
                            <PrivateRoute roles={['student']}>
                                <StudentDashboard />
                            </PrivateRoute>
                        } />
                        <Route path="/apply-leave" element={
                            <PrivateRoute roles={['student']}>
                                <LeaveApplication />
                            </PrivateRoute>
                        } />
                        <Route path="/apply-od" element={
                            <PrivateRoute roles={['student']}>
                                <ODApplication />
                            </PrivateRoute>
                        } />
                    </Route>

                    {/* Non-Layout Routes */}
                    <Route path="/staff-dashboard" element={
                        <PrivateRoute roles={['faculty', 'hod']}>
                            <StaffDashboard />
                        </PrivateRoute>
                    } />
                    <Route path="/faculty-dashboard" element={
                        <PrivateRoute roles={['faculty']}>
                            <FacultyDashboard />
                        </PrivateRoute>
                    } />
                    <Route path="/faculty-list" element={
                        <PrivateRoute roles={['faculty']}>
                            <FacultyList />
                        </PrivateRoute>
                    } />
                    <Route path="/hod-dashboard" element={
                        <PrivateRoute roles={['hod']}>
                            <HodDashboard />
                        </PrivateRoute>
                    } />
                    <Route path="/rnd-submission" element={
                        <PrivateRoute roles={['faculty']}>
                            <RndSubmission />
                        </PrivateRoute>
                    } />
                    <Route path="/faculty-leave-application" element={
                        <PrivateRoute roles={['faculty']}>
                            <FacultyLeaveApplication />
                        </PrivateRoute>
                    } />
                    <Route path="/faculty-achievements" element={
                        <PrivateRoute roles={['faculty']}>
                            <FacultyAchievements />
                        </PrivateRoute>
                    } />
                    <Route path="/faculty-apply" element={
                        <PrivateRoute roles={['faculty']}>
                            <FacultyLeaveApplication />
                        </PrivateRoute>
                    } />
                    <Route path="/od-checker" element={
                        <PrivateRoute roles={['od_checker']}>
                            <ODChecker />
                        </PrivateRoute>
                    } />
                    <Route path="/student-analysis" element={
                        <PrivateRoute roles={['student']}>
                            <StudentAnalysis />
                        </PrivateRoute>
                    } />
                    <Route path="/student-360" element={
                        <PrivateRoute roles={['student', 'faculty', 'hod']}>
                            <Student360 />
                        </PrivateRoute>
                    } />
                    <Route path="/attendance" element={
                        <PrivateRoute roles={['student', 'faculty', 'hod']}>
                            <AttendancePage />
                        </PrivateRoute>
                    } />
                    <Route path="/fees" element={
                        <PrivateRoute roles={['student', 'faculty', 'hod']}>
                            <FeesPage />
                        </PrivateRoute>
                    } />
                    <Route path="/exams" element={
                        <PrivateRoute roles={['student', 'faculty', 'hod']}>
                            <ExamsPage />
                        </PrivateRoute>
                    } />
                </Routes>
                    </RouteTransition>
                </SmoothScroll>
            </Router>
        </AuthProvider>
    );
}

export default App;
