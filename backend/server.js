require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const helmet = require('helmet');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const userRoutes = require('./routes/users');
const leaveRoutes = require('./routes/leaves');
const notificationRoutes = require('./routes/notifications');
const studentExtraRoutes = require('./routes/studentExtra');
const student360Routes = require('./routes/student360');
const attendanceRoutes = require('./routes/attendance');
const feeRoutes = require('./routes/fees');
const examRoutes = require('./routes/exams');
const fileRoutes = require('./routes/files');

const app = express();
const PORT = process.env.PORT || 5000;

// Behind a reverse proxy the per-IP limiters must read the real client address
// from X-Forwarded-For, otherwise every request shares the proxy's bucket.
// Opt in with TRUST_PROXY (hop count or address list); the default ignores the
// header, so a directly connected client cannot spoof its address.
const { parseTrustProxy } = require('./utils/proxy');
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy !== false) {
    app.set('trust proxy', trustProxy);
    console.log(`Trust proxy enabled: ${JSON.stringify(trustProxy)}`);
}

// Validate required environment variables
if (!process.env.JWT_SECRET) {
    console.error('ERROR: JWT_SECRET not set in .env file');
    process.exit(1);
}

const mailer = require('./utils/mailer');
if (!mailer.canSend()) {
    console.warn(
        'WARNING: email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS in backend/.env ' +
        'so password reset links can be emailed; until then /auth/forgot-password answers 503 and sends nothing.'
    );
} else {
    // One real connection at boot: catches a wrong host, port, user or password
    // straight away. Not fatal — the API still serves without email.
    mailer.verify()
        .then(() => console.log(
            mailer.isConfigured()
                ? '[EMAIL] SMTP connection verified.'
                : '[EMAIL] Using the Ethereal test inbox (development only) — reset emails are previewed, not delivered.'
        ))
        .catch((err) => console.error(
            `[EMAIL] SMTP check failed: ${err.message}. Password reset emails will not be sent until this is fixed.`
        ));
}

// Security middleware
app.use(helmet());

// CORS
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
}));

// Rate limiting — all limits, including the tighter login and reset ones, are
// defined in utils/rateLimits.js.
const { generalLimiter } = require('./utils/rateLimits');
app.use('/api/', generalLimiter);

// Request timeout
app.use((req, res, next) => {
    req.setTimeout(30000, () => {
        res.status(408).json({ success: false, message: 'Request timeout' });
    });
    next();
});

// Request logging
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});

// Body parsing — files use the upload routes, so JSON stays small.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Uploaded files are private: authenticated, attachment-only downloads (no static mount)
app.use('/uploads', fileRoutes);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/users', userRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/student-extra', studentExtraRoutes);
app.use('/api/student-360', student360Routes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/fees', feeRoutes);
app.use('/api/exams', examRoutes);

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'College Leave System API is running',
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString()
    });
});

// Unknown API paths answer JSON, so the frontend never gets an HTML 404 page.
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: 'API endpoint not found.' });
});

// Error handler
app.use(errorHandler);

// Graceful shutdown
async function shutdown(signal) {
    console.log(`${signal} received. Shutting down gracefully...`);
    // The persistent local database must be closed properly, or its lock file
    // stays behind and the next start cannot open the data directory.
    if (localMongo) {
        await localMongo.stop().catch((err) => console.error('Local database stop failed:', err.message));
    }
    await mongoose.connection.close();
    process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Set only when the persistent local MongoDB fallback is in use.
let localMongo = null;

// Reads the PID mongod writes into its lock file. Returns null when there is
// no lock, or the lock is not in the documented numeric format.
function readMongodLockPid(lockPath) {
    try {
        const raw = fs.readFileSync(lockPath, 'utf8').trim();
        return /^\d+$/.test(raw) ? Number(raw) : null;
    } catch {
        return null;
    }
}

function readProcessCommandLine(pid) {
    try {
        if (process.platform === 'win32') {
            const output = execFileSync(
                'powershell.exe',
                ['-NoProfile', '-NonInteractive', '-Command',
                    `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`],
                { encoding: 'utf8', timeout: 15000, windowsHide: true }
            );
            return output.trim();
        }
        return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
    } catch {
        return '';
    }
}

function isProcessRunning(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

// A node process that is force-killed leaves its mongod child running, and the
// next start then fails with "DBPathInUse" (which the memory server reports as
// an unreadable JSON parse error). Terminate only a mongod that is using this
// exact data directory, so an unrelated database is never touched.
async function releaseOrphanedLocalDatabase(dataDir) {
    const lockPath = path.join(dataDir, 'mongod.lock');
    if (!fs.existsSync(lockPath)) return;

    const pid = readMongodLockPid(lockPath);
    if (!pid || !isProcessRunning(pid)) return;

    const commandLine = readProcessCommandLine(pid);
    if (!/mongod/i.test(commandLine) || !commandLine.includes(dataDir)) return;

    console.warn(`Releasing local database held by orphaned mongod (PID ${pid})...`);
    try {
        process.kill(pid);
    } catch (err) {
        console.warn('Unable to stop the orphaned mongod:', err.message);
        return;
    }
    for (let attempt = 0; attempt < 40 && isProcessRunning(pid); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
}

// Start server
async function start() {
    console.log('College Leave System Backend');
    console.log('============================');

    // Mongoose global config: convert _id to id in JSON output
    mongoose.set('toJSON', {
        transform: (doc, ret) => {
            ret.id = ret._id;
            delete ret._id;
            delete ret.__v;
            return ret;
        }
    });

    const mongoURI = process.env.MONGODB_URI;
    const useLocalMongo = /^(1|true|yes)$/i.test(String(process.env.USE_LOCAL_MONGO || '').trim());

    if (!mongoURI && !useLocalMongo) {
        console.error('ERROR: MONGODB_URI not set in .env file. Refusing to start without a database.');
        process.exit(1);
    }

    // USE_LOCAL_MONGO treats the persistent local database as the configured
    // store, so a demo machine without a MongoDB service starts cleanly instead
    // of logging a failed connection on every boot. Without the flag the server
    // tries MONGODB_URI first and falls back to the same local store.
    let connected = false;
    if (!useLocalMongo) {
        try {
            await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });
            console.log('Connected to MongoDB');
            connected = true;
        } catch (err) {
            console.warn('MongoDB connection failed:', err.message);
            console.warn('Falling back to a persistent local MongoDB (data survives restarts).');
        }
    }

    if (!connected) {
        try {
            const dataDir = path.join(__dirname, 'data', 'mongo-data');
            fs.mkdirSync(dataDir, { recursive: true });
            await releaseOrphanedLocalDatabase(dataDir);
            const memoryServer = await MongoMemoryServer.create({
                instance: { dbPath: dataDir, storageEngine: 'wiredTiger', launchTimeout: 60000 },
            });
            localMongo = memoryServer;
            await mongoose.connect(memoryServer.getUri());
            console.log('Connected to local MongoDB (persistent):', dataDir);
        } catch (localErr) {
            console.error('ERROR: Unable to start any database:', localErr.message);
            process.exit(1);
        }
    }

    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
        console.log(`API base URL: http://localhost:${PORT}/api`);
    });
}

// A single failed request must not take the whole API down. Node exits on an
// unhandled rejection by default, which turned one upload bug into a full
// outage during a live demo. Log it and keep serving.
process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection:', reason);
});

start();
