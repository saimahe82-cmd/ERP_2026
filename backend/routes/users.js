const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

router.get('/', authMiddleware, roleMiddleware('faculty', 'hod'), userController.getUsers);
router.get('/by-email/:email', authMiddleware, userController.getUserByEmail);
router.get('/proctor/:email', authMiddleware, roleMiddleware('faculty', 'hod'), userController.getProctorForStudent);
router.get('/class-faculty/:email', authMiddleware, roleMiddleware('faculty', 'hod'), userController.getClassFacultyForStudent);
// Any signed-in user may reach this route; the controller allows only the
// account owner or staff with access to that student.
router.put('/:id', authMiddleware, userController.updateUser);
router.post('/link-student', authMiddleware, roleMiddleware('faculty', 'hod'), userController.linkStudentByEmail);
router.get('/students/:facultyEmail/:type', authMiddleware, roleMiddleware('faculty', 'hod'), userController.getStudentsForFaculty);
router.get('/by-department', authMiddleware, roleMiddleware('hod'), userController.getUsersByDepartment);
router.get('/all-students', authMiddleware, roleMiddleware('hod'), userController.getAllStudents);
router.get('/all-faculty', authMiddleware, roleMiddleware('hod'), userController.getAllFaculty);

module.exports = router;
