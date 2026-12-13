const Joi = require('joi');

const email = Joi.string()
    .email({ tlds: { allow: false } })
    .max(255)
    .required()
    .messages({
        'string.email': 'Enter a valid email address.',
        'any.required': 'Email is required.',
        'string.empty': 'Email is required.',
    });

const password = Joi.string()
    .max(200)
    .required()
    .messages({
        'any.required': 'Password is required.',
        'string.empty': 'Password is required.',
    });

const login = Joi.object({ email, password });

const forgotPassword = Joi.object({ email });

const resetPassword = Joi.object({
    token: Joi.string().max(200).required(),
    newPassword: Joi.string().max(200).required(),
});

const adminLogin = Joi.object({
    username: Joi.string().max(200).required(),
    password,
});

const adminCreateUser = Joi.object({
    name: Joi.string().max(100).required(),
    email,
    password: Joi.string().min(8).max(200).required(),
    role: Joi.string().valid('student', 'faculty', 'hod', 'od_checker').required(),
    department: Joi.string().max(100).allow('', null),
});

const createLeave = Joi.object({
    fromDate: Joi.string().max(40).required(),
    toDate: Joi.string().max(40).required(),
    leaveType: Joi.string().max(40).allow('', null),
    type: Joi.string().max(100).allow('', null),
    reason: Joi.string().max(5000).allow('', null),
    odType: Joi.string().max(100).allow('', null),
    odTypeLabel: Joi.string().max(100).allow('', null),
});

const hodAction = Joi.object({
    action: Joi.string().valid('approved', 'rejected').required(),
    remarks: Joi.string().max(2000).allow('', null),
});

const checkerAction = Joi.object({
    checkerStatus: Joi.string().valid('approved', 'rejected').required(),
    remarks: Joi.string().max(2000).allow('', null),
});

module.exports = {
    login,
    forgotPassword,
    resetPassword,
    adminLogin,
    adminCreateUser,
    createLeave,
    hodAction,
    checkerAction,
};
