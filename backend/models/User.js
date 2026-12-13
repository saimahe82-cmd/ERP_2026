const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 255 },
    password: { type: String, required: true },
    role: { type: String, enum: ['student', 'faculty', 'hod', 'od_checker'], required: true },
    registerNo: { type: String, default: '' },
    department: { type: String, default: '' },
    year: { type: String, default: '' },
    semester: { type: String, default: '' },
    phone: { type: String, default: '' },
    parentPhone: { type: String, default: '' },
    accommodation: { type: String, default: '' },
    vertical: { type: String, default: '' },
    address: { type: String, default: '' },
    guardianName: { type: String, default: '' },
    guardianPhone: { type: String, default: '' },
    subject: { type: String, default: '' },
    leaveBalance: { type: Number, default: 12 },
    proctees: [{ type: String }],
    students: [{ type: String }],
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    refreshToken: { type: String, default: null },
    passwordResetToken: { type: String, default: null },
    passwordResetExpires: { type: Date, default: null },
    // Bumped on logout / password reset so old tokens stop working.
    tokenVersion: { type: Number, default: 0 },
}, { timestamps: true });

// Hash here as well as in the controllers, so a plain password can never be
// stored by a future `user.save()`. Already-hashed values are left alone.
userSchema.pre('save', async function hashPassword() {
    if (!this.isModified('password')) return;
    if (/^\$2[aby]\$/.test(this.password)) return;
    this.password = await bcrypt.hash(this.password, 10);
});

userSchema.index({ role: 1 });

module.exports = mongoose.model('User', userSchema);
