function errorHandler(err, req, res, next) {
    // A response already started (e.g. a failed streamed download) must not be
    // written twice, or Express throws ERR_HTTP_HEADERS_SENT.
    if (res.headersSent) return next(err);

    const requestId = req.headers['x-request-id'] || `req-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    console.error(`[${requestId}] Error:`, err.message);
    if (process.env.NODE_ENV !== 'production') {
        console.error(`[${requestId}] Stack:`, err.stack);
    }

    let statusCode = err.statusCode || 500;

    if (err.name === 'ValidationError') statusCode = 400;
    else if (err.name === 'CastError') statusCode = 400;
    else if (err.code === 11000) statusCode = 409;

    // Internal failures always return a fixed message: err.message can contain
    // file paths, schema names or query details. Validation feedback (4xx) is
    // safe to pass through so forms can explain what is wrong.
    const message = statusCode >= 500
        ? 'Internal server error.'
        : (err.code === 11000 ? 'A record with these details already exists.' : err.message);

    const response = {
        success: false,
        message: message || 'Request failed.',
        requestId,
    };

    // Stack traces are logged server-side only — never sent to the client.
    // Response shape stays { success, message, requestId } for the frontend.

    res.status(statusCode).json(response);
}

module.exports = errorHandler;
