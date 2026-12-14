import { jwtDecode } from 'jwt-decode';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

function getToken() {
    return localStorage.getItem('auth_token');
}

function setToken(token) {
    localStorage.setItem('auth_token', token);
}

function clearToken() {
    localStorage.removeItem('auth_token');
}

async function apiRequest(endpoint, options = {}) {
    const token = getToken();
    const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
    };

    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
        throw new Error('Server returned an invalid response. Please try again.');
    }

    const data = await response.json();
    if (!response.ok) {
        const error = new Error(data.message || 'Request failed');
        error.status = response.status;
        throw error;
    }
    return data;
}

// Uploaded files are served by an authenticated route, so they cannot be linked
// directly: fetch them with the auth header and open the resulting blob.
function isInlineFile(value) {
    return typeof value === 'string' && /^(data:|blob:|https?:\/\/)/i.test(value);
}

async function openUpload(relativePath) {
    if (!relativePath) throw new Error('No file to open.');

    if (isInlineFile(relativePath)) {
        window.open(relativePath, '_blank', 'noopener,noreferrer');
        return;
    }

    const token = getToken();
    const base = API_BASE_URL.replace(/\/api\/?$/, '');
    const path = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    const response = await fetch(`${base}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (!response.ok) {
        throw new Error('Unable to open this file.');
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const db = {
    // ── Auth ──
    studentLogin: async (email, password) => {
        const data = await apiRequest('/auth/student-login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        });
        if (data.token) setToken(data.token);
        return { success: true, user: data.user };
    },

    facultyLogin: async (email, password) => {
        const data = await apiRequest('/auth/faculty-login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        });
        if (data.token) setToken(data.token);
        localStorage.setItem('facultyName', data.user.name);
        localStorage.setItem('facultyEmail', data.user.email);
        localStorage.setItem('facultySubject', data.user.subject || '');
        return { success: true, user: data.user };
    },

    hodLogin: async (email, password) => {
        const data = await apiRequest('/auth/hod-login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        });
        if (data.token) setToken(data.token);
        return { success: true, user: data.user };
    },

    forgotPassword: async (email) => {
        return apiRequest('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email }),
        });
    },

    resetPassword: async (token, newPassword) => {
        return apiRequest('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token, newPassword }),
        });
    },

    getMe: async () => {
        const token = getToken();
        if (!token) return null;
        try {
            const data = await apiRequest('/auth/me');
            return data.user;
        } catch (err) {
            // Only a genuine auth failure means "logged out". Transient errors
            // (429 rate limit, 5xx, network blips) must not destroy the session.
            if (err.status === 401 || err.status === 404) {
                clearToken();
                return null;
            }
            // Stay logged in using the claims already stored in the token.
            try {
                const decoded = jwtDecode(token);
                if (decoded.exp && decoded.exp * 1000 > Date.now()) {
                    return { id: decoded.id, email: decoded.email, role: decoded.role, name: decoded.name };
                }
            } catch {
                // Unreadable token — treat as invalid and clear it below.
            }
            clearToken();
            return null;
        }
    },

    logout: () => {
        clearToken();
        localStorage.removeItem('facultyName');
        localStorage.removeItem('facultyEmail');
        localStorage.removeItem('facultySubject');
    },

    logoutRequest: async () => {
        await apiRequest('/auth/logout', { method: 'POST' });
    },

    // ── Users ──
    getUsers: async () => {
        const data = await apiRequest('/users');
        return data.users;
    },

    getUserByEmail: async (email) => {
        const data = await apiRequest(`/users/by-email/${encodeURIComponent(email)}`);
        return data.user;
    },

    updateUser: async (id, updates) => {
        const data = await apiRequest(`/users/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updates),
        });
        return data.user;
    },

    getProctorForStudent: async (studentEmail) => {
        const data = await apiRequest(`/users/proctor/${encodeURIComponent(studentEmail)}`);
        return data.user;
    },

    getClassFacultyForStudent: async (studentEmail) => {
        const data = await apiRequest(`/users/class-faculty/${encodeURIComponent(studentEmail)}`);
        return data.user;
    },

    linkStudentByEmail: async (email, facultyEmail, type) => {
        const data = await apiRequest('/users/link-student', {
            method: 'POST',
            body: JSON.stringify({ email, facultyEmail, type }),
        });
        return { success: true, user: data.user };
    },

    getStudentsForFaculty: async (facultyEmail, type) => {
        const validTypes = ['proctees', 'students'];
        if (!validTypes.includes(type)) {
            throw new Error(`Invalid type. Must be one of: ${validTypes.join(', ')}`);
        }
        const data = await apiRequest(`/users/students/${encodeURIComponent(facultyEmail)}/${type}`);
        return data.students;
    },

    // ── Leave Requests ──
    addRequest: async (requestData) => {
        const data = await apiRequest('/leaves', {
            method: 'POST',
            body: JSON.stringify(requestData),
        });
        return data.request;
    },

    getRequests: async () => {
        const data = await apiRequest('/leaves/all');
        return data.requests;
    },

    getRequestsByRole: async (role) => {
        const data = await apiRequest(`/leaves/all?requesterRole=${role}`);
        return data.requests;
    },

    getRequestsByStudent: async (email) => {
        const data = await apiRequest(`/leaves/my?email=${encodeURIComponent(email)}`);
        return data.requests;
    },

    getMyRequests: async () => {
        const data = await apiRequest('/leaves/my');
        return data.requests;
    },

    getMyStats: async () => {
        const data = await apiRequest('/leaves/my/stats');
        return data.stats;
    },

    getPendingFacultyRequests: async () => {
        const data = await apiRequest('/leaves/pending/faculty');
        return data.requests;
    },

    getPendingHodRequests: async () => {
        const data = await apiRequest('/leaves/pending/hod');
        return data.requests;
    },

    updateRequest: async (id, updates) => {
        if (updates.checkerStatus) {
            const data = await apiRequest(`/leaves/${id}/checker-action`, {
                method: 'POST',
                body: JSON.stringify({ checkerStatus: updates.checkerStatus }),
            });
            return data.request;
        }
        if (updates.hodStatus) {
            const data = await apiRequest(`/leaves/${id}/hod-action`, {
                method: 'POST',
                body: JSON.stringify({ action: updates.hodStatus }),
            });
            return data.request;
        }
        // No backend PUT /leaves/:id route exists. Supported updates use the
        // dedicated approval endpoints above; fail loudly instead of a 404.
        throw new Error(`Unsupported update field(s): ${Object.keys(updates).join(', ')}`);
    },

    checkerAction: async (id, checkerStatus) => {
        const data = await apiRequest(`/leaves/${id}/checker-action`, {
            method: 'POST',
            body: JSON.stringify({ checkerStatus }),
        });
        return data.request;
    },

    facultyApproveLocal: async (id) => {
        const data = await apiRequest(`/leaves/${id}/faculty-approve-local`, { method: 'POST' });
        return data.request;
    },

    facultyForwardToHod: async (id) => {
        const data = await apiRequest(`/leaves/${id}/faculty-forward-to-hod`, { method: 'POST' });
        return data.request;
    },

    facultyReject: async (id, reason) => {
        const data = await apiRequest(`/leaves/${id}/faculty-reject`, {
            method: 'POST',
            body: JSON.stringify({ reason: reason || '' }),
        });
        return data.request;
    },

    hodAction: async (id, action, remarks) => {
        const data = await apiRequest(`/leaves/${id}/hod-action`, {
            method: 'POST',
            body: JSON.stringify({ action, remarks: remarks || '' }),
        });
        return data.request;
    },

    uploadOdProof: async (id, proofData) => {
        const formData = new FormData();
        if (proofData.file) {
            formData.append('file', proofData.file);
        }
        // FormData would stringify a plain object to "[object Object]"; send JSON
        // so the stored lat/lng can be parsed back into a map link.
        if (proofData.location) {
            formData.append('location', typeof proofData.location === 'string'
                ? proofData.location
                : JSON.stringify(proofData.location));
        }
        if (proofData.certificate) formData.append('certificate', proofData.certificate);
        if (proofData.prize) formData.append('prize', proofData.prize);

        const data = await apiRequest(`/leaves/${id}/upload-od-proof`, {
            method: 'POST',
            body: formData,
        });
        return data.request;
    },

    uploadMedicalCertificate: async (id, fileData) => {
        const formData = new FormData();
        if (fileData.file) {
            formData.append('file', fileData.file);
        } else if (fileData.fileData) {
            formData.append('file', fileData.fileData);
        }

        const data = await apiRequest(`/leaves/${id}/upload-medical-certificate`, {
            method: 'POST',
            body: formData,
        });
        return data.request;
    },

    uploadOrderCopy: async (id, file) => {
        const formData = new FormData();
        formData.append('file', file);

        const data = await apiRequest(`/leaves/${id}/order-copy`, {
            method: 'POST',
            body: formData,
        });
        return data.request;
    },

    uploadRndDocument: async (id, file) => {
        const formData = new FormData();
        formData.append('file', file);

        const data = await apiRequest(`/leaves/${id}/rnd-document`, {
            method: 'POST',
            body: formData,
        });
        return data.request;
    },

    getOverdueOdProofs: async () => {
        const data = await apiRequest('/leaves/overdue-od-proofs');
        return data.requests;
    },

    getFacultyList: async () => {
        const data = await apiRequest('/leaves/faculty-list');
        return data.faculty;
    },

    getUsersByDepartment: async () => {
        const data = await apiRequest('/users/by-department');
        return data;
    },

    getAllStudents: async (params = {}) => {
        const query = new URLSearchParams(params).toString();
        const endpoint = `/users/all-students${query ? '?' + query : ''}`;
        const data = await apiRequest(endpoint);
        return data;
    },

    getAllFaculty: async (params = {}) => {
        const query = new URLSearchParams(params).toString();
        const endpoint = `/users/all-faculty${query ? '?' + query : ''}`;
        const data = await apiRequest(endpoint);
        return data;
    },

    deleteRequest: async (id) => {
        await apiRequest(`/leaves/${id}`, { method: 'DELETE' });
        return { success: true };
    },

    // ── File Upload ──
    openUpload,

    uploadFile: async (endpoint, file, extraFields = {}) => {
        const formData = new FormData();
        formData.append('file', file);
        Object.entries(extraFields).forEach(([key, value]) => {
            if (value !== undefined && value !== null) formData.append(key, value);
        });

        const data = await apiRequest(endpoint, {
            method: 'POST',
            body: formData,
        });
        return data;
    },

    // ── Notifications ──
    getNotifications: async (userId) => {
        const data = await apiRequest('/notifications');
        return data.notifications;
    },

    addNotification: async (notification) => {
        const data = await apiRequest('/notifications', {
            method: 'POST',
            body: JSON.stringify(notification),
        });
        return data.notification;
    },

    markNotificationRead: async (id) => {
        await apiRequest(`/notifications/${id}/read`, { method: 'PUT' });
    },

    // ── Student Extra ──
    getStudentExtra: async (email) => {
        const data = await apiRequest(`/student-extra/${encodeURIComponent(email)}`);
        return data.data;
    },

    updateStudentExtra: async (email, extraData) => {
        const data = await apiRequest(`/student-extra/${encodeURIComponent(email)}`, {
            method: 'PUT',
            body: JSON.stringify(extraData),
        });
        return data.data;
    },

    generateId: () => Date.now().toString(36) + Math.random().toString(36).substring(2, 11),

    // ── Student 360° (Step 1) ──
    getStudent360: async (email) => {
        const data = await apiRequest(`/student-360/${encodeURIComponent(email)}`);
        return data.data;
    },

    listStudents360: async (params = {}) => {
        const query = new URLSearchParams(params).toString();
        const data = await apiRequest(`/student-360${query ? '?' + query : ''}`);
        return data.students;
    },

    // ── Attendance (Step 2) ──
    getAttendanceRegister: async (params = {}) => {
        const query = new URLSearchParams(params).toString();
        const data = await apiRequest(`/attendance/register${query ? '?' + query : ''}`);
        return data;
    },

    markAttendance: async (date, entries) => {
        const data = await apiRequest('/attendance', {
            method: 'POST',
            body: JSON.stringify({ date, entries }),
        });
        return data;
    },

    getStudentAttendance: async (email, params = {}) => {
        const query = new URLSearchParams(params).toString();
        const data = await apiRequest(`/attendance/student/${encodeURIComponent(email)}${query ? '?' + query : ''}`);
        return data;
    },

    // ── Fees (Step 3, read-only — amounts are maintained in the database) ──
    getStudentFee: async (email) => {
        const data = await apiRequest(`/fees/student/${encodeURIComponent(email)}`);
        return data.data;
    },

    // ── Exams & Results (Step 4, CSV import by register number) ──
    createExam: async (examData) => {
        const data = await apiRequest('/exams', { method: 'POST', body: JSON.stringify(examData) });
        return data.exam;
    },

    listExams: async () => {
        const data = await apiRequest('/exams');
        return data.exams;
    },

    importExamMarks: async (examId, rows, dryRun = false) => {
        const data = await apiRequest(`/exams/${examId}/import`, {
            method: 'POST',
            body: JSON.stringify({ rows, dryRun }),
        });
        return data.summary;
    },

    getExamResults: async (examId) => {
        const data = await apiRequest(`/exams/${examId}/results`);
        return data;
    },

    getStudentResults: async (email) => {
        const data = await apiRequest(`/exams/student/${encodeURIComponent(email)}`);
        return data.results;
    },

    deleteAttendance: async (id) => {
        await apiRequest(`/attendance/${id}`, { method: 'DELETE' });
        return { success: true };
    },
};

export default db;
