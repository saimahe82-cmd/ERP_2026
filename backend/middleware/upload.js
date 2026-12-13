const multer = require('multer');
const path = require('path');
const fs = require('fs');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

['od-proofs', 'medical-certificates', 'od-certificates', 'order-copies', 'rnd-documents', 'photos'].forEach(sub => {
    const dir = path.join(UPLOADS_DIR, sub);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

function createStorage(subfolder) {
    return multer.diskStorage({
        destination: (req, file, cb) => {
            const dir = path.join(UPLOADS_DIR, subfolder);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            cb(null, dir);
        },
        filename: (req, file, cb) => {
            const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
            const ext = path.extname(file.originalname);
            cb(null, unique + ext);
        },
    });
}

const fileFilter = (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|pdf|webp/;
    const extname = allowed.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowed.test(file.mimetype);
    if (extname && mimetype) {
        cb(null, true);
    } else {
        cb(new Error('Only images (jpg, png, gif, webp) and PDFs are allowed.'), false);
    }
};

// A MIME type and file extension are both supplied by the client, so neither
// proves what the file actually contains. Every upload is checked against the
// magic bytes of the bytes on disk before the request handler can see it.
const SIGNATURES = [
    {
        type: 'pdf',
        extensions: ['.pdf'],
        matches: (buffer) => buffer.subarray(0, 5).toString('latin1') === '%PDF-',
    },
    {
        type: 'jpeg',
        extensions: ['.jpg', '.jpeg'],
        matches: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    },
    {
        type: 'png',
        extensions: ['.png'],
        matches: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ),
    },
    {
        type: 'gif',
        extensions: ['.gif'],
        matches: (buffer) => {
            const header = buffer.subarray(0, 6).toString('latin1');
            return header === 'GIF87a' || header === 'GIF89a';
        },
    },
    {
        type: 'webp',
        extensions: ['.webp'],
        matches: (buffer) => buffer.length >= 12 &&
            buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
            buffer.subarray(8, 12).toString('latin1') === 'WEBP',
    },
];

// Exported for unit tests: does the file begin with one of the allowed
// signatures, and does that signature agree with the claimed extension?
function identifyFileType(buffer) {
    const match = SIGNATURES.find((signature) => signature.matches(buffer));
    return match ? match.type : null;
}

function isSignatureAllowedForExtension(buffer, originalName) {
    const type = identifyFileType(buffer);
    if (!type) return false;
    const extension = path.extname(String(originalName || '')).toLowerCase();
    const signature = SIGNATURES.find((entry) => entry.type === type);
    return Boolean(signature && signature.extensions.includes(extension));
}

async function readHeader(filePath) {
    const handle = await fs.promises.open(filePath, 'r');
    try {
        const buffer = Buffer.alloc(16);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        return buffer.subarray(0, bytesRead);
    } finally {
        await handle.close();
    }
}

async function verifyUploadedFile(file) {
    let header;
    try {
        header = await readHeader(file.path);
    } catch (err) {
        header = null;
    }

    if (!header || !isSignatureAllowedForExtension(header, file.originalname)) {
        // Never leave a rejected payload on disk.
        await fs.promises.unlink(file.path).catch(() => {});
        const error = new Error('The uploaded file does not contain a valid image or PDF.');
        error.statusCode = 400;
        throw error;
    }
}

const handleUploadError = (err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ success: false, message: 'File too large. Maximum size is 10MB.' });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({ success: false, message: 'Too many files. Only 1 file is allowed.' });
        }
        return res.status(400).json({ success: false, message: err.message });
    }
    if (err) {
        return res.status(400).json({ success: false, message: err.message || 'File upload failed.' });
    }
    next();
};

// Runs multer, then the content check, before the route handler. This keeps the
// existing route shape (`uploadX, handleUploadError, controller`) unchanged.
function withContentCheck(uploadMiddleware) {
    return (req, res, next) => {
        uploadMiddleware(req, res, (err) => {
            if (err) return handleUploadError(err, req, res, next);
            if (!req.file) return next();
            verifyUploadedFile(req.file)
                .then(() => next())
                .catch((fileErr) => handleUploadError(fileErr, req, res, next));
        });
    };
}

const uploadOdProof = withContentCheck(multer({
    storage: createStorage('od-proofs'),
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
}).single('file'));

const uploadMedicalCertificate = withContentCheck(multer({
    storage: createStorage('medical-certificates'),
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
}).single('file'));

const uploadOdCertificate = withContentCheck(multer({
    storage: createStorage('od-certificates'),
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
}).single('file'));

const uploadPhoto = withContentCheck(multer({
    storage: createStorage('photos'),
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
}).single('file'));

// Faculty OD approval order copy (PDF or image scan).
const uploadOrderCopy = withContentCheck(multer({
    storage: createStorage('order-copies'),
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
}).single('file'));

// R&D proof document. The client offers PDFs only, but the shared filter also
// accepts scans so an image copy is not rejected on the server.
const uploadRndDocument = withContentCheck(multer({
    storage: createStorage('rnd-documents'),
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
}).single('file'));

module.exports = {
    uploadOdProof,
    uploadMedicalCertificate,
    uploadOdCertificate,
    uploadOrderCopy,
    uploadRndDocument,
    uploadPhoto,
    handleUploadError,
    UPLOADS_DIR,
    identifyFileType,
    isSignatureAllowedForExtension,
};
