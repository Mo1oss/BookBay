const express = require('express');
const rateLimit = require('express-rate-limit');
const {
    registerUser,
    loginUser,
    logoutUser,
    getMe
} = require('../controllers/authController');
const { securityLog } = require('../utils/logger');

const authRouter = express.Router();

// Brute-force protection: at most 10 failed login attempts per IP every 15 minutes.
// Successful logins are not counted.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 10,
    skipSuccessfulRequests: true,
    handler: (req, res) => {
        securityLog('login_rate_limited', { ip: req.ip });
        res.status(429).json({ status: 'fail', message: 'Too many login attempts. Please try again in 15 minutes.' });
    }
});

authRouter.post('/register', registerUser);        // Create an account
authRouter.post('/login', loginLimiter, loginUser); // Log in
authRouter.post('/logout', logoutUser);            // Log out
authRouter.get('/me', getMe);                      // Who is logged in (or null)

module.exports = authRouter;
