const express = require('express');
const router = express.Router();
const feeController = require('../controllers/feeController');
const { authMiddleware } = require('../middleware/auth');

// Fees are read-only in the application by design: amounts are maintained in
// the database (scripts/seedStudentFees.js), never through an endpoint.
// The controller applies canAccessStudent (own record, or staff access).
router.get('/student/:email', authMiddleware, feeController.getStudentFee);

module.exports = router;
