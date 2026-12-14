/**
 * Creates one demo student, one faculty and one HOD for a live demo.
 *
 *   node scripts/seedDemoUsers.js --dry-run   # validate only, no database
 *   node scripts/seedDemoUsers.js             # upsert the three accounts
 *
 * Runnable repeatedly: accounts are matched by email and updated in place, so
 * the password is reset to the demo value on every run.
 *
 * Refuses to run with NODE_ENV=production unless ALLOW_DEMO_SEED=true, so a
 * demo account cannot silently appear on a real deployment.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

const DEPARTMENT = 'CSE';

// One account per role, all in CSE so the HOD's department views include the
// student and faculty. Passwords satisfy the same policy as password reset
// (8+ chars, upper, lower, digit).
const DEMO_USERS = [
    {
        name: 'Demo Student',
        email: 'student.demo@nec.edu',
        password: 'Student@123',
        role: 'student',
        department: DEPARTMENT,
        registerNo: 'DEMO2026001',
        year: '3',
    },
    {
        name: 'Demo Faculty',
        email: 'faculty.demo@nec.edu',
        password: 'Faculty@123',
        role: 'faculty',
        department: DEPARTMENT,
        subject: 'Operating Systems',
        leaveBalance: 12,
    },
    {
        name: 'Demo HOD',
        email: 'hod.demo@nec.edu',
        password: 'Hod@12345',
        role: 'hod',
        department: DEPARTMENT,
        subject: 'Computer Science',
    },
];

const PASSWORD_POLICY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const dryRun = process.argv.includes('--dry-run');

function fail(message) {
    console.error(`ERROR: ${message}`);
    process.exit(1);
}

for (const user of DEMO_USERS) {
    if (!PASSWORD_POLICY.test(user.password)) {
        fail(`${user.email} has a password that violates the app policy: ${user.password}`);
    }
}

if (dryRun) {
    console.log('Dry run — nothing will be written.\n');
    console.log(`department: ${DEPARTMENT}`);
    for (const user of DEMO_USERS) {
        console.log(` ${user.role.padEnd(8)} ${user.email.padEnd(26)} ${user.password}`);
    }
    console.log('\nPasswords satisfy the 8+ char / upper / lower / digit policy.');
    process.exit(0);
}

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    fail('refusing to seed demo accounts with NODE_ENV=production. Set ALLOW_DEMO_SEED=true if you really mean it.');
}

const useLocalMongo = /^(1|true|yes)$/i.test(String(process.env.USE_LOCAL_MONGO || '').trim());
if (!process.env.MONGODB_URI && !useLocalMongo) fail('MONGODB_URI is not set in backend/.env');

// Connect the same way server.js does: MongoDB at MONGODB_URI first, then the
// persistent local database in backend/data/mongo-data. USE_LOCAL_MONGO skips
// the remote probe when the local store is the configured database.
async function connectLikeServer() {
    if (!useLocalMongo) {
        try {
            await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
            console.log('Connected to MongoDB');
            return null;
        } catch (err) {
            console.warn('MongoDB unreachable:', err.message.split('\n')[0].slice(0, 90));
            console.warn('Seeding the persistent local database instead.');
        }
    }

    const { MongoMemoryServer } = require('mongodb-memory-server');
    const dataDir = path.join(__dirname, '..', 'data', 'mongo-data');
    fs.mkdirSync(dataDir, { recursive: true });
    const memoryServer = await MongoMemoryServer.create({
        instance: { dbPath: dataDir, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(memoryServer.getUri());
    console.log('Connected to local MongoDB at', dataDir);
    return memoryServer;
}

(async () => {
    let localServer = null;
    try {
        localServer = await connectLikeServer();

        const facultyEmail = DEMO_USERS.find((u) => u.role === 'faculty').email;
        const studentEmail = DEMO_USERS.find((u) => u.role === 'student').email;

        for (const demo of DEMO_USERS) {
            const { password: plain, ...fields } = demo;
            const update = {
                ...fields,
                email: demo.email.toLowerCase(),
                password: await bcrypt.hash(plain, 10),
            };

            // Let the student show up for the demo faculty's proctee/class lists.
            if (demo.role === 'faculty') {
                update.proctees = [studentEmail];
                update.students = [studentEmail];
            }

            const result = await User.updateOne(
                { email: demo.email.toLowerCase() },
                { $set: update },
                { upsert: true }
            );
            const verb = result.upsertedCount ? 'created' : 'updated';
            console.log(` ${verb.padEnd(8)} ${demo.role.padEnd(8)} ${demo.email}`);
        }

        // Clear any lockout left over from earlier password guessing (both
        // the legacy counter fields and the current per-IP failure list).
        await User.updateMany(
            { email: { $in: DEMO_USERS.map((u) => u.email.toLowerCase()) } },
            { $set: { failedLoginAttempts: 0, lockUntil: null, loginFailures: [] } }
        );

        console.log(`\nDemo logins (department ${DEPARTMENT}):`);
        for (const demo of DEMO_USERS) {
            console.log(` ${demo.role.padEnd(8)} ${demo.email.padEnd(26)} ${demo.password}`);
        }
        console.log(`\nFaculty <-> student link: ${facultyEmail} has ${studentEmail} as proctee and student.`);
    } catch (err) {
        fail(err.message);
    } finally {
        await mongoose.disconnect().catch(() => {});
        // Keep the on-disk data: the server reattaches to this same directory.
        if (localServer) await localServer.stop({ doCleanup: false }).catch(() => {});
    }
})();
