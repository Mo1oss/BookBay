// Authentication and authorisation middleware.
// The login token (JWT) is kept in an HttpOnly cookie, not in localStorage,
// so JavaScript running in the page can never read or steal it.
//
// The token alone is not trusted: on every request we also check that the
// account is still active, so an account deactivated by the admin stops
// working straight away (not only when its token expires).
// These functions are async. Express 5 passes any database error on to errorHandler.
const path = require('path');
const { TOKEN_COOKIE, decodeToken, tokenCookieOptions } = require('../utils/tokens');
const userModel = require('../models/userModel');
const { securityLog } = require('../utils/logger');

// Returns { id, role } for a valid token of an ACTIVE account, otherwise null.
// If the account was deactivated, the login cookie is removed as well.
const getActiveUser = async (req, res) => {
  const user = decodeToken(req.cookies[TOKEN_COOKIE]);
  if (!user) return null;

  if (!(await userModel.isActive(user.id))) {
    securityLog('inactive_session_blocked', { userId: user.id, path: req.originalUrl, ip: req.ip });
    // The cookie must be cleared with the same options it was set with
    const { maxAge, ...options } = tokenCookieOptions();
    res.clearCookie(TOKEN_COOKIE, options);
    return null;
  }
  return user;
};

// --- For API routes (they answer with JSON) ---

const verifyToken = async (req, res, next) => {
  const user = await getActiveUser(req, res);
  if (!user) {
    return res.status(401).json({ status: 'fail', message: 'Please log in to continue.' });
  }
  req.user = user; // { id, role }
  next();
};

const verifyAdmin = (req, res, next) => {
  // "return" passes verifyToken's promise to Express, so its errors are handled
  return verifyToken(req, res, () => {
    if (req.user.role !== 'admin') {
      securityLog('admin_access_denied', { userId: req.user.id, path: req.originalUrl, ip: req.ip });
      return res.status(403).json({ status: 'fail', message: 'Access denied: admins only.' });
    }
    next();
  });
};

// Sets req.user if the visitor is logged in, but lets guests through too
const optionalAuth = async (req, res, next) => {
  req.user = await getActiveUser(req, res);
  next();
};

// --- For page routes (they redirect instead of sending JSON) ---

const requireLoginPage = async (req, res, next) => {
  const user = await getActiveUser(req, res);
  if (!user) {
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  }
  req.user = user;
  next();
};

const requireAdminPage = (req, res, next) => {
  return requireLoginPage(req, res, () => {
    if (req.user.role !== 'admin') {
      securityLog('admin_page_denied', { userId: req.user.id, path: req.originalUrl, ip: req.ip });
      return res.status(403).sendFile(path.join(__dirname, '..', 'views', '403.html'));
    }
    next();
  });
};

module.exports = {
  verifyToken,
  verifyAdmin,
  optionalAuth,
  requireLoginPage,
  requireAdminPage,
};
