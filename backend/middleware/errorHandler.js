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

    const response = {
        success: false,
        message: err.message || 'Internal Server Error',
        requestId,
    };

    // Stack traces are logged server-side only — never sent to the client.
    // Response shape stays { success, message, requestId } for the frontend.

    res.status(statusCode).json(response);
}

module.exports = errorHandler;
