const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Tokens carry the user's tokenVersion. Logging out (or resetting a password)
// bumps that number, so every token issued before it stops working. Unlike an
// in-memory deny-list this also holds after a server restart.
async function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'No token provided. Authorization denied.' });
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select('tokenVersion role').lean();
        if (!user) {
            return res.status(401).json({ success: false, message: 'Token is not valid.' });
        }
        if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
            return res.status(401).json({ success: false, message: 'Token has been revoked. Please login again.' });
        }
        // Role comes from the database, not the token claim: if an account's
        // role was changed after login, the stale claim must not lock the
        // user out (or keep privileges they no longer have).
        req.user = { ...decoded, role: user.role };
        next();
    } catch (err) {
        return res.status(401).json({ success: false, message: 'Token is not valid.' });
    }
}

function roleMiddleware(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Not authenticated.' });
        }
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ success: false, message: 'Access denied. Insufficient permissions.' });
        }
        next();
    };
}

function requireOwnership(getOwnerId) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Not authenticated.' });
        }
        const ownerId = getOwnerId(req);
        if (req.user.id !== ownerId) {
            return res.status(403).json({ success: false, message: 'Access denied. You do not own this resource.' });
        }
        next();
    };
}

function requireSelfOrRole(getOwnerId, ...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Not authenticated.' });
        }
        const ownerId = getOwnerId(req);
        if (req.user.id === ownerId || roles.includes(req.user.role)) {
            next();
        } else {
            return res.status(403).json({ success: false, message: 'Access denied. Insufficient permissions.' });
        }
    };
}

module.exports = { authMiddleware, roleMiddleware, requireOwnership, requireSelfOrRole };
