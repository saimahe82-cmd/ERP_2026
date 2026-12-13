const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

// Marking and the daily register are staff actions; a student's own history
// goes through the controller's canAccessStudent check.
router.post('/', authMiddleware, roleMiddleware('faculty', 'hod'), attendanceController.markAttendance);
router.get('/register', authMiddleware, roleMiddleware('faculty', 'hod'), attendanceController.getRegister);
router.get('/student/:email', authMiddleware, attendanceController.getStudentAttendance);
router.delete('/:id', authMiddleware, roleMiddleware('faculty', 'hod'), attendanceController.deleteAttendance);

module.exports = router;
