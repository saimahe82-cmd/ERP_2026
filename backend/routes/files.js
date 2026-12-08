const express = require('express');
const router = express.Router();
const fileController = require('../controllers/fileController');
const { authMiddleware } = require('../middleware/auth');

// Authenticated replacement for the old public /uploads static mount.
router.get('/:category/:filename', authMiddleware, fileController.download);

module.exports = router;
