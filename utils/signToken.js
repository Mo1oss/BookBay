const jwt = require('jsonwebtoken');
const dotenv = require('dotenv');
dotenv.config();

// Name of the cookie that carries the login token
const TOKEN_COOKIE = 'bb_token';

// Sign the token: it holds only the user id and role
const signToken = (id, role) => {
    return jwt.sign({ id, role }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || '2h'
    });
};

// Cookie settings for the login token
const cookieOptions = {
    httpOnly: true,         // JavaScript in the page can't read it (protects against XSS)
    secure: false,          // set to true when the site runs on HTTPS
    sameSite: 'strict',     // not sent with requests that start on other websites (CSRF)
    maxAge: 2 * 60 * 60 * 1000 // 2 hours, same as the token
};

module.exports = {
    TOKEN_COOKIE,
    signToken,
    cookieOptions
};
