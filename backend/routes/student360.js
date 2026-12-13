const express = require('express');
const router = express.Router();
const student360Controller = require('../controllers/student360Controller');
const { authMiddleware, roleMiddleware } = require('../middleware/auth');

// Staff directory (faculty/HOD only); a single student's 360 is below and
// the controller applies canAccessStudent (owner, proctor/class faculty, HOD dept).
router.get('/', authMiddleware, roleMiddleware('faculty', 'hod'), student360Controller.listStudents);
router.get('/:email', authMiddleware, student360Controller.getStudent360);

module.exports = router;
