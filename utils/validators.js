// Small checks used by the controllers before anything reaches the database.
// Each "validate" function returns an error message, or null when the value is fine.

// Trim text. Anything that is not a string becomes an empty string.
const cleanText = (value) => {
    if (typeof value !== 'string') return '';
    return value.trim();
};

// Emails are compared in lower case
const cleanEmail = (value) => cleanText(value).toLowerCase();

const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return typeof email === 'string' && emailRegex.test(email);
};

const isStrongPassword = (password) => {
    if (typeof password !== 'string') return false;
    const passRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
    return passRegex.test(password);
};

const validateRequired = (fields, requiredKeys) => {
    for (const key of requiredKeys) {
        if (typeof fields[key] !== 'string' || !fields[key].trim()) {
            return `${key} is required`;
        }
    }
    return null;
};

const validateEmail = (email) => {
    if (!email) return 'Email is required.';
    if (!isValidEmail(email) || email.length > 255) return 'Please enter a valid email address.';
    return null;
};

const validatePassword = (password) => {
    if (!password) return 'Password is required.';
    if (!isStrongPassword(password)) {
        return 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a symbol.';
    }
    if (password.length > 72) return 'Password is too long.'; // bcrypt only uses 72 bytes
    return null;
};

// Turns a value into a whole number between min and max, or null if it isn't one.
// Used for ids, quantities, stock and page numbers.
const toInt = (value, min = 1, max = Number.MAX_SAFE_INTEGER) => {
    const number = Number(value);
    if (value === '' || value === null || !Number.isInteger(number)) return null;
    if (number < min || number > max) return null;
    return number;
};

// Turns a value into a price from 0 to 100000, or null
const toPrice = (value) => {
    const number = Number(value);
    if (value === '' || value === null || !Number.isFinite(number)) return null;
    if (number < 0 || number > 100000) return null;
    return Math.round(number * 100) / 100;
};

// ---------- Card checks for the mock payment (nothing is stored) ----------

const cleanCardNumber = (cardNumber) => String(cardNumber || '').replace(/[\s-]/g, '');

// Luhn algorithm: the checksum every real card number passes.
// It catches typing mistakes such as one wrong digit.
const passesLuhn = (cardNumber) => {
    const digits = cleanCardNumber(cardNumber);
    if (!/^\d{13,19}$/.test(digits)) return false;

    let sum = 0;
    let doubleIt = false;
    for (let i = digits.length - 1; i >= 0; i--) { // start from the right-most digit
        let digit = Number(digits[i]);
        if (doubleIt) {
            digit = digit * 2;
            if (digit > 9) digit = digit - 9;
        }
        sum += digit;
        doubleIt = !doubleIt;
    }
    return sum % 10 === 0;
};

// expiry is "MM/YY". The card is valid until the end of that month.
const isExpiryValid = (expiry, today = new Date()) => {
    const match = /^(\d{2})\/(\d{2})$/.exec(String(expiry || '').trim());
    if (!match) return false;

    const month = Number(match[1]);
    const year = 2000 + Number(match[2]);
    if (month < 1 || month > 12) return false;

    // new Date(year, month, 1) is the first day of the NEXT month
    return today < new Date(year, month, 1);
};

module.exports = {
    cleanText,
    cleanEmail,
    isValidEmail,
    isStrongPassword,
    validateRequired,
    validateEmail,
    validatePassword,
    toInt,
    toPrice,
    cleanCardNumber,
    passesLuhn,
    isExpiryValid
};
