const bcrypt = require('bcryptjs');
const User = require('../models/User');
const StudentExtra = require('../models/StudentExtra');

async function seedData() {
    const userCount = await User.countDocuments();
    if (userCount > 0) {
        console.log('  Database already seeded, skipping.');
        return;
    }

    console.log('  Seeding default data...');

    const defaultPassword = await bcrypt.hash('student123', 10);

    const studentNames = [
        'Arun Kumar', 'Deepa R', 'Karthik S', 'Meera Nair', 'Rahul V',
        'Sneha P', 'Alice Mary', 'Bharath K', 'Divya S', 'Ganesh R'
    ];

    const seededStudents = studentNames.map((name, idx) => ({
        name,
        email: `${name.toLowerCase().replace(' ', '.')}@college.edu`,
        password: defaultPassword,
        role: 'student',
        registerNo: `CS24${String(idx + 1).padStart(3, '0')}`,
        department: 'CSE',
        year: 'III',
        phone: `987654321${idx}`,
        parentPhone: `987654322${idx}`,
        accommodation: idx % 2 === 0 ? 'Day Scholar' : 'Hosteler',
        leaveBalance: 12,
        vertical: '',
        address: '',
        guardianName: '',
        guardianPhone: '',
        proctees: [],
        students: [],
    }));

    const studentEmails = seededStudents.map(s => s.email);

    const allUsers = [...seededStudents];
    await User.insertMany(allUsers);

    // Seed extra profile data for students
    const extraProfiles = seededStudents.map((s, idx) => ({
        email: s.email,
        section: idx % 2 === 0 ? 'A' : 'B',
        cgpa: (8.0 + (idx * 0.15)).toFixed(2),
        attendance: (85 + (idx % 10)).toString(),
        bloodGroup: 'O+',
        phone: s.phone || '',
        address: '',
        gender: '',
        parentName: '',
        parentPhone: s.parentPhone || '',
        fatherName: '',
        fatherPhone: '',
        fatherOccupation: '',
        fatherIncome: '',
        motherName: '',
        motherPhone: '',
        motherOccupation: '',
        motherIncome: '',
        siblings: [],
        caste: '',
        community: '',
        sslcSchool: '',
        sslcPlace: '',
        sslcGained: '',
        sslcTotal: '',
        hscSchool: '',
        hscPlace: '',
        hscGained: '',
        hscTotal: '',
        diplomaSchool: '',
        diplomaPlace: '',
        diplomaGained: '',
        diplomaTotal: '',
        diplomaApplicable: false,
        currentSemester: '',
        semesterGPAs: {},
        events: [],
        internships: idx % 3 === 0 ? [{
            company: 'Tech Corp',
            role: 'Intern',
            type: 'Software',
            startDate: '2025-06-01',
            endDate: '2025-08-01',
        }] : [],
        publications: idx % 4 === 0 ? [{
            title: 'Modern AI Systems',
            journal: 'ACM Journal',
            date: '2025-01-15',
        }] : [],
        certifications: {
            nptel: idx % 2 === 0 ? [{ title: 'Cloud Computing', status: 'Passed' }] : [],
            patents: [],
            verticals: [],
        },
        leetcode: '',
        linkedin: '',
        github: '',
        notes: '',
        vertical: '',
    }));

    await StudentExtra.insertMany(extraProfiles);

    console.log(`  Seeded ${allUsers.length} users, ${seededStudents.length} student profiles.`);
}

module.exports = seedData;
