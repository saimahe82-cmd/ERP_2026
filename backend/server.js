require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const helmet = require('helmet');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const userRoutes = require('./routes/users');
const leaveRoutes = require('./routes/leaves');
const notificationRoutes = require('./routes/notifications');
const studentExtraRoutes = require('./routes/studentExtra');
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
    await mongoose.connection.close();
    process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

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
    if (!mongoURI) {
        console.error('ERROR: MONGODB_URI not set in .env file. Refusing to start without a database.');
        process.exit(1);
    }

    try {
        await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 10000 });
        console.log('Connected to MongoDB Atlas');
    } catch (err) {
        console.error('ERROR: MongoDB connection failed:', err.message);
        process.exit(1);
    }

    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
        console.log(`API base URL: http://localhost:${PORT}/api`);
    });
}

start();
