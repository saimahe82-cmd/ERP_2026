const express = require('express');
const router = express.Router();
const examController = require('../controllers/examController');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

// Creating exams and importing CSV marks are staff actions; the import only
// ever matches students the requester may access (see examController).
// A student's own results go through the controller's access check.
router.post('/', authMiddleware, roleMiddleware('faculty', 'hod'), examController.createExam);
router.get('/', authMiddleware, roleMiddleware('faculty', 'hod'), examController.listExams);
router.post('/:examId/import', authMiddleware, roleMiddleware('faculty', 'hod'), examController.importMarks);
router.get('/:examId/results', authMiddleware, roleMiddleware('faculty', 'hod'), examController.getExamResults);
router.get('/student/:email', authMiddleware, examController.getStudentResults);

module.exports = router;
