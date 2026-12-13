const fs = require('fs');
const path = require('path');
const LeaveRequest = require('../models/LeaveRequest');
const { UPLOADS_DIR } = require('../middleware/upload');
const { canAccessStudent } = require('../utils/access');

const ALLOWED_CATEGORIES = new Set(['od-proofs', 'medical-certificates', 'od-certificates', 'order-copies', 'rnd-documents', 'photos']);
const SAFE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

// Every field on a leave request that can hold a stored /uploads path.
const FILE_FIELDS = ['file', 'document', 'orderCopy', 'medicalCertificate', 'odProof', 'odCertificate', 'odPrize'];

const NOT_FOUND = { success: false, message: 'File not found.' };

exports.download = async (req, res) => {
    try {
        const { category, filename } = req.params;

        if (!ALLOWED_CATEGORIES.has(category) || !SAFE_FILENAME.test(filename) || filename.includes('..')) {
            return res.status(404).json(NOT_FOUND);
        }

        const uploadsRoot = path.resolve(UPLOADS_DIR);
        const absolutePath = path.resolve(uploadsRoot, category, filename);
        if (!absolutePath.startsWith(uploadsRoot + path.sep)) {
            return res.status(404).json(NOT_FOUND);
        }

        // The file's owner is the student whose leave request references this path.
        const storedPath = `/uploads/${category}/${filename}`;
        const ownerRequest = await LeaveRequest.findOne({
            $or: FILE_FIELDS.map(field => ({ [field]: storedPath })),
        }).select('studentEmail');

        if (!ownerRequest || !ownerRequest.studentEmail) {
            return res.status(404).json(NOT_FOUND);
        }

        const access = await canAccessStudent(req.user, ownerRequest.studentEmail);
        if (!access.allowed) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
        }

        if (!fs.existsSync(absolutePath)) {
            return res.status(404).json(NOT_FOUND);
        }

        // Always a download, never inline rendering.
        res.attachment(filename);
        return res.sendFile(absolutePath, (err) => {
            if (err && !res.headersSent) {
                res.status(404).json(NOT_FOUND);
            }
        });
    } catch (err) {
        if (!res.headersSent) {
            res.status(500).json({ success: false, message: 'Unable to download file.' });
        }
    }
};
