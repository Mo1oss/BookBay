// Unit tests for the rules that don't need the database. Run with:  npm test
const test = require('node:test');
const assert = require('node:assert');
const {
    calculateLineTotal,
    calculateTotal,
    findStockProblems,
    getAllowedNextStatuses,
    canAdminChangeStatus,
    canCustomerCancel
} = require('../utils/orderRules');

// ---------- Cart maths ----------

test('calculates a line total', () => {
    assert.strictEqual(calculateLineTotal(450, 3), 1350);
    assert.strictEqual(calculateLineTotal(19.99, 3), 59.97);
});

test('calculates the cart total without rounding errors', () => {
    // 0.1 + 0.2 is 0.30000000000000004 in plain JavaScript
    assert.strictEqual(calculateTotal([{ price: 0.1, quantity: 1 }, { price: 0.2, quantity: 1 }]), 0.3);
    assert.strictEqual(calculateTotal([{ price: 1850, quantity: 1 }, { price: 380.5, quantity: 2 }]), 2611);
});

test('an empty cart costs nothing', () => {
    assert.strictEqual(calculateTotal([]), 0);
});

test('reports books that are out of stock or short on stock', () => {
    const problems = findStockProblems([
        { bookId: 1, title: 'Dune', quantity: 1, stock: 0 },
        { bookId: 2, title: '1984', quantity: 3, stock: 1 },
        { bookId: 3, title: 'Sapiens', quantity: 2, stock: 5 }
    ]);
    assert.strictEqual(problems.length, 2);
    assert.strictEqual(problems[0].message, '"Dune" is out of stock.');
    assert.strictEqual(problems[1].message, 'Only 1 copy of "1984" left.');
});

test('no problems when there is enough stock', () => {
    assert.deepStrictEqual(findStockProblems([{ bookId: 1, title: 'Dune', quantity: 2, stock: 2 }]), []);
});

// ---------- Order statuses ----------

test('admin can move an order forward one step at a time', () => {
    assert.strictEqual(canAdminChangeStatus('paid', 'processing'), true);
    assert.strictEqual(canAdminChangeStatus('processing', 'shipped'), true);
    assert.strictEqual(canAdminChangeStatus('shipped', 'delivered'), true);
});

test('admin cannot ship an order that was never paid', () => {
    assert.strictEqual(canAdminChangeStatus('pending', 'processing'), false);
    assert.strictEqual(canAdminChangeStatus('pending', 'paid'), false);
});

test('admin cannot skip steps or go backwards', () => {
    assert.strictEqual(canAdminChangeStatus('paid', 'delivered'), false);
    assert.strictEqual(canAdminChangeStatus('delivered', 'pending'), false);
});

test('orders can be cancelled before they are shipped, but not after', () => {
    assert.strictEqual(canAdminChangeStatus('processing', 'cancelled'), true);
    assert.strictEqual(canAdminChangeStatus('shipped', 'cancelled'), false);
});

test('finished orders have no next status', () => {
    assert.deepStrictEqual(getAllowedNextStatuses('delivered'), []);
    assert.deepStrictEqual(getAllowedNextStatuses('cancelled'), []);
});

test('a customer can cancel an order only while it is pending or paid', () => {
    assert.strictEqual(canCustomerCancel('pending'), true);
    assert.strictEqual(canCustomerCancel('paid'), true);
    assert.strictEqual(canCustomerCancel('processing'), false);
    assert.strictEqual(canCustomerCancel('delivered'), false);
});
