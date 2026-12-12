const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { TOKEN_COOKIE, signToken, cookieOptions } = require('../utils/signToken');
const { securityLog } = require('../utils/logger');
const {
    cleanText,
    cleanEmail,
    validateRequired,
    validateEmail,
    validatePassword
} = require('../utils/validators');

// Columns that are safe to send to the browser (never the password hash)
const SAFE_USER_FIELDS = 'id, name, email, role, address, is_active AS isActive, created_at AS createdAt';

const findSafeUser = async (id) => {
    const [users] = await db.query(`SELECT ${SAFE_USER_FIELDS} FROM users WHERE id = ?`, [id]);
    if (users.length === 0) return null;
    return { ...users[0], isActive: users[0].isActive === 1 };
};

// POST /api/v1/auth/register
const registerUser = async (req, res) => {
    const body = req.body || {};

    // 1. Clean input (do NOT trim passwords)
    const name = cleanText(body.name);
    const email = cleanEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    // 2. Check the fields
    const error = validateRequired({ name, email, password }, ['name', 'email', 'password'])
        || (name.length > 100 ? 'Name is too long.' : null)
        || validateEmail(email)
        || validatePassword(password);

    if (error) {
        return res.status(400).json({ status: 'fail', message: error });
    }

    // 3. The email must not be used already
    const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
        return res.status(409).json({ status: 'fail', message: 'An account with this email already exists.' });
    }

    // 4. Hash the password and save the user. New accounts are never admins.
    const hashedPassword = await bcrypt.hash(password, 10);
    const [result] = await db.query(
        'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, hashedPassword, 'user']
    );

    // 5. Log the new user in with the secure cookie
    res.cookie(TOKEN_COOKIE, signToken(result.insertId, 'user'), cookieOptions);
    securityLog('user_registered', { userId: result.insertId, ip: req.ip });

    const user = await findSafeUser(result.insertId);
    return res.status(201).json({
        status: 'success',
        message: 'Registration successful',
        data: { user }
    });
};

// POST /api/v1/auth/login
const loginUser = async (req, res) => {
    const body = req.body || {};
    const email = cleanEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
        return res.status(400).json({ status: 'fail', message: 'Please provide both email and password.' });
    }

    // Parameterized query prevents SQL injection
    const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = users[0];

    // Same message for a wrong email or a wrong password,
    // so attackers can't find out which emails have accounts
    const isMatch = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!isMatch) {
        securityLog('login_failed', { email, ip: req.ip });
        return res.status(401).json({ status: 'fail', message: 'Invalid email or password.' });
    }

    // Checked only AFTER the password is correct
    if (user.is_active !== 1) {
        securityLog('login_blocked_inactive', { userId: user.id, ip: req.ip });
        return res.status(403).json({ status: 'fail', message: 'This account has been deactivated. Please contact BookBay.' });
    }

    res.cookie(TOKEN_COOKIE, signToken(user.id, user.role), cookieOptions);
    securityLog('login_success', { userId: user.id, ip: req.ip });

    return res.status(200).json({
        status: 'success',
        message: 'Login successful',
        data: { user: { id: user.id, name: user.name, email: user.email, role: user.role } }
    });
};

// POST /api/v1/auth/logout
const logoutUser = (req, res) => {
    // The cookie must be cleared with the same options it was set with
    const { maxAge, ...clearOptions } = cookieOptions;
    res.clearCookie(TOKEN_COOKIE, clearOptions);
    return res.status(200).json({ status: 'success', message: 'Logged out' });
};

// GET /api/v1/auth/me  (guests get user: null, so every page can build its menu)
const getMe = async (req, res) => {
    let user = null;
    try {
        const decoded = jwt.verify(req.cookies[TOKEN_COOKIE], process.env.JWT_SECRET);
        user = await findSafeUser(decoded.id);
        if (user && !user.isActive) user = null;
    } catch (error) {
        user = null; // no cookie or an invalid token: a guest
    }
    return res.status(200).json({ status: 'success', data: { user } });
};

// GET /api/v1/account
const getAccount = async (req, res) => {
    const user = await findSafeUser(req.user.id);
    if (!user) {
        return res.status(404).json({ status: 'fail', message: 'Account not found.' });
    }
    return res.status(200).json({ status: 'success', data: { user } });
};

// PUT /api/v1/account  { name, email, address, currentPassword, newPassword }
// The user id always comes from the login token, never from the request.
const updateAccount = async (req, res) => {
    const body = req.body || {};
    const name = cleanText(body.name);
    const email = cleanEmail(body.email);
    const address = cleanText(body.address);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    const error = (!name ? 'Name is required.' : null)
        || (name.length > 100 ? 'Name is too long.' : null)
        || validateEmail(email)
        || (address.length > 500 ? 'Address is too long.' : null)
        || (newPassword ? validatePassword(newPassword) : null);

    if (error) {
        return res.status(400).json({ status: 'fail', message: error });
    }

    const [users] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const user = users[0];
    if (!user) {
        return res.status(404).json({ status: 'fail', message: 'Account not found.' });
    }

    // Changing the email or password needs the current password
    const emailChanged = email !== user.email;
    if (emailChanged || newPassword) {
        if (!currentPassword) {
            return res.status(400).json({ status: 'fail', message: 'Please enter your current password to change your email or password.' });
        }
        const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!isMatch) {
            securityLog('account_update_wrong_password', { userId: user.id, ip: req.ip });
            return res.status(400).json({ status: 'fail', message: 'Your current password is incorrect.' });
        }
    }

    if (emailChanged) {
        const [taken] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (taken.length > 0) {
            return res.status(409).json({ status: 'fail', message: 'That email is already used by another account.' });
        }
    }

    await db.query('UPDATE users SET name = ?, email = ?, address = ? WHERE id = ?',
        [name, email, address || null, user.id]);

    if (newPassword) {
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashedPassword, user.id]);
        securityLog('password_changed', { userId: user.id, ip: req.ip });
    }

    const updated = await findSafeUser(user.id);
    return res.status(200).json({
        status: 'success',
        message: 'Your details have been saved.',
        data: { user: updated }
    });
};

module.exports = {
    registerUser,
    loginUser,
    logoutUser,
    getMe,
    getAccount,
    updateAccount
};
