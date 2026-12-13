// Route-level schema validation. Controllers may still apply business rules,
// but malformed or oversized payloads never reach them.
function validate(schema, property = 'body') {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[property], {
            abortEarly: false,
            convert: false,
            allowUnknown: true,
        });
        if (error) {
            const message = error.details
                .map((detail) => detail.message.replace(/"/g, ''))
                .join('; ');
            return res.status(400).json({ success: false, message: `Invalid request: ${message}` });
        }
        req[property] = value;
        next();
    };
}

module.exports = { validate };
