const jwt = require('jsonwebtoken');
const { db } = require('../db');
const { TOKEN_COOKIE, cookieOptions } = require('../utils/signToken');
const { securityLog } = require('../utils/logger');

// Checks the login cookie. If it is valid, req.user = { id, role }.
const verifyToken = async (req, res, next) => {
    const token = req.cookies[TOKEN_COOKIE];

    if (!token) {
        return res.status(401).json({
            status: 'fail',
            message: 'Please log in first.'
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            status: 'fail',
            message: 'Your session has expired. Please log in again.'
        });
    }

    // The account must still exist and be active. This means a customer the
    // admin deactivates is logged out straight away, even with a valid token.
    const [users] = await db.query('SELECT is_active FROM users WHERE id = ?', [decoded.id]);
    if (users.length === 0 || users[0].is_active !== 1) {
        const { maxAge, ...clearOptions } = cookieOptions;
        res.clearCookie(TOKEN_COOKIE, clearOptions);
        return res.status(401).json({
            status: 'fail',
            message: 'Your session has ended. Please log in again.'
        });
    }

    req.user = {
        id: decoded.id,
        role: decoded.role
    };
    next();
};

// Logged in AND role = admin
const verifyAdmin = (req, res, next) => {
    // "return" passes verifyToken's promise to Express, so a database error still reaches the error handler
    return verifyToken(req, res, () => {
        if (req.user.role !== 'admin') {
            securityLog('admin_access_denied', { userId: req.user.id, path: req.originalUrl, ip: req.ip });
            return res.status(403).json({
                status: 'fail',
                message: 'Access denied: admins only.'
            });
        }
        next();
    });
};

module.exports = {
    verifyToken,
    verifyAdmin
};
