const fs = require('fs');
const path = require('path');

// Security events (logins, failed logins, admin actions...) are saved in
// logs/security.log, one JSON object per line. Passwords are never logged.
const LOG_DIR = path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'security.log');

const securityLog = (event, details = {}) => {
    const line = JSON.stringify({ time: new Date().toISOString(), event, ...details });
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFile(LOG_FILE, line + '\n', (err) => {
        if (err) console.error('Could not write the security log:', err.message);
    });
};

module.exports = {
    securityLog
};
