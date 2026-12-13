/**
 * The ONLY supported way fees enter the system: edit FEES below and run
 *   node scripts/seedStudentFees.js           # upsert into the database
 *   node scripts/seedStudentFees.js --dry-run # print without writing
 *
 * The application itself is read-only for fees (see routes/fees.js), so
 * changing an amount means changing it here (or directly in MongoDB) and
 * re-running this script. Records are matched by studentEmail +
 * academicYear and updated in place.
 *
 * A hosteller example: set isHosteller: true and a hostelFee — the hostel
 * row then appears on the student's fee page and invoice. Day scholars
 * keep hostelFee: 0 and never see a hostel row.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const StudentFee = require('../models/StudentFee');

const FEES = [
    {
        studentEmail: 'student.demo@nec.edu',
        academicYear: '2026-27',
        tuitionFee: 45000,
        isHosteller: false,
        hostelFee: 0,
        dueDate: '',
    },
    // Example hosteller (uncomment/adapt with a real student email):
    // {
    //     studentEmail: 'hosteller@school.edu',
    //     academicYear: '2026-27',
    //     tuitionFee: 45000,
    //     isHosteller: true,
    //     hostelFee: 30000,
    //     dueDate: '2026-08-15',
    // },
];

const dryRun = process.argv.includes('--dry-run');

if (dryRun) {
    console.log('Dry run — nothing will be written.\n');
    for (const fee of FEES) {
        const total = fee.tuitionFee + (fee.isHosteller ? fee.hostelFee : 0);
        console.log(` ${fee.studentEmail} (${fee.academicYear}) tuition ₹${fee.tuitionFee}` +
            `${fee.isHosteller ? ` + hostel ₹${fee.hostelFee}` : ''} = total payable ₹${total}`);
    }
    process.exit(0);
}

const useLocalMongo = /^(1|true|yes)$/i.test(String(process.env.USE_LOCAL_MONGO || '').trim());

// Connect the same way server.js/seedDemoUsers.js do.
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
        instance: { dbPath: dataDir, storageEngine: 'wiredTiger', launchTimeout: 60000 },
    });
    await mongoose.connect(memoryServer.getUri());
    console.log('Connected to local MongoDB at', dataDir);
    return memoryServer;
}

function fail(message) {
    console.error(`ERROR: ${message}`);
    process.exit(1);
}

(async () => {
    let localServer = null;
    try {
        localServer = await connectLikeServer();
        for (const fee of FEES) {
            const result = await StudentFee.updateOne(
                { studentEmail: fee.studentEmail.toLowerCase(), academicYear: fee.academicYear },
                { $set: fee },
                { upsert: true }
            );
            const verb = result.upsertedCount ? 'created' : 'updated';
            console.log(` ${verb.padEnd(8)} ${fee.studentEmail} (${fee.academicYear})`);
        }
        console.log('\nDone. Students now see these amounts on their Fees page.');
    } catch (err) {
        fail(err.message);
    } finally {
        await mongoose.disconnect().catch(() => {});
        if (localServer) await localServer.stop({ doCleanup: false }).catch(() => {});
    }
})();
