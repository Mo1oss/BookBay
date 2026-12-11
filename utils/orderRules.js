// Business rules for money, stock and order statuses.
// They don't touch the database, so they are easy to unit test (see tests/).

// ---------- Money ----------

// Work in cents so that 0.1 + 0.2 style rounding errors can't happen
const toCents = (amount) => Math.round(Number(amount) * 100);

const calculateLineTotal = (price, quantity) => {
    return (toCents(price) * quantity) / 100;
};

// items: [{ price, quantity }]
const calculateTotal = (items) => {
    let totalCents = 0;
    for (const item of items) {
        totalCents += toCents(item.price) * item.quantity;
    }
    return totalCents / 100;
};

// ---------- Stock ----------

// items: [{ bookId, title, quantity, stock }]
// Returns a message for every item that doesn't have enough stock
const findStockProblems = (items) => {
    const problems = [];
    for (const item of items) {
        if (item.stock <= 0) {
            problems.push({ bookId: item.bookId, message: `"${item.title}" is out of stock.` });
        } else if (item.quantity > item.stock) {
            problems.push({
                bookId: item.bookId,
                message: `Only ${item.stock} ${item.stock === 1 ? 'copy' : 'copies'} of "${item.title}" left.`
            });
        }
    }
    return problems;
};

// ---------- Order statuses ----------
// pending -> paid -> processing -> shipped -> delivered   (or cancelled)

const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'];

// Where the ADMIN may move an order from each status.
// "paid" is in no list: only a successful payment makes an order paid,
// so an admin can never ship an order that was never paid.
const ADMIN_TRANSITIONS = {
    pending: ['cancelled'],
    paid: ['processing', 'cancelled'],
    processing: ['shipped', 'cancelled'],
    shipped: ['delivered'],
    delivered: [],
    cancelled: []
};

const getAllowedNextStatuses = (status) => ADMIN_TRANSITIONS[status] || [];

const canAdminChangeStatus = (from, to) => getAllowedNextStatuses(from).includes(to);

// A CUSTOMER may cancel only before the store starts processing the order
const canCustomerCancel = (status) => ['pending', 'paid'].includes(status);

module.exports = {
    calculateLineTotal,
    calculateTotal,
    findStockProblems,
    ORDER_STATUSES,
    getAllowedNextStatuses,
    canAdminChangeStatus,
    canCustomerCancel
};
