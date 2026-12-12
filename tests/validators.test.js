// Unit tests for the input checks. Run with:  npm test
const test = require('node:test');
const assert = require('node:assert');
const {
    cleanEmail,
    validateEmail,
    validatePassword,
    toInt,
    toPrice,
    cleanCardNumber,
    passesLuhn,
    isExpiryValid
} = require('../utils/validators');

// ---------- Card checks ----------

test('accepts valid test card numbers (with or without spaces)', () => {
    assert.strictEqual(passesLuhn('4242 4242 4242 4242'), true);
    assert.strictEqual(passesLuhn('4000000000000002'), true);
});

test('rejects card numbers with a typo or wrong length', () => {
    assert.strictEqual(passesLuhn('4242 4242 4242 4241'), false);
    assert.strictEqual(passesLuhn('1234'), false);
    assert.strictEqual(passesLuhn('abcd efgh ijkl mnop'), false);
});

test('expiry date must be MM/YY and not in the past', () => {
    const today = new Date(2026, 11, 1); // 1 December 2026
    assert.strictEqual(isExpiryValid('12/26', today), true);  // valid until the end of December
    assert.strictEqual(isExpiryValid('11/26', today), false); // already expired
    assert.strictEqual(isExpiryValid('13/30', today), false); // no month 13
    assert.strictEqual(isExpiryValid('1/30', today), false);  // wrong format
});

test('cleanCardNumber removes spaces and dashes', () => {
    assert.strictEqual(cleanCardNumber('4242-4242 4242 4242'), '4242424242424242');
});

// ---------- Sign-up checks ----------

test('emails are trimmed, lower-cased and checked', () => {
    assert.strictEqual(cleanEmail('  Sara@Example.COM '), 'sara@example.com');
    assert.strictEqual(validateEmail('sara@example.com'), null);
    assert.notStrictEqual(validateEmail('not-an-email'), null);
});

test('passwords must be strong', () => {
    assert.strictEqual(validatePassword('Customer@123'), null);
    assert.notStrictEqual(validatePassword('abc'), null);
    assert.notStrictEqual(validatePassword('alllowercase1!'), null);
});

// ---------- Numbers from the request ----------

test('toInt accepts whole numbers in range only', () => {
    assert.strictEqual(toInt('5'), 5);
    assert.strictEqual(toInt('0'), null);       // ids start at 1
    assert.strictEqual(toInt('2.5'), null);
    assert.strictEqual(toInt('abc'), null);
    assert.strictEqual(toInt('21', 1, 20), null);
});

test('toPrice accepts prices from 0 to 100000', () => {
    assert.strictEqual(toPrice('19.99'), 19.99);
    assert.strictEqual(toPrice('-1'), null);
    assert.strictEqual(toPrice('hello'), null);
});

test('ids from the URL can never contain SQL', () => {
    assert.strictEqual(toInt('1 OR 1=1'), null);
    assert.strictEqual(toInt("1'; DROP TABLE books;--"), null);
});
