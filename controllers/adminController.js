const { db } = require('../db');
const { securityLog } = require('../utils/logger');
const { toInt } = require('../utils/validators');

const LOW_STOCK_THRESHOLD = 2; // same rule as the "Only N left" label customers see

// One customer (role = 'user'). Admin accounts are never returned.
const findCustomer = async (id) => {
    const [rows] = await db.query(
        `SELECT id, name, email, role, address, is_active AS isActive, created_at AS createdAt
         FROM users WHERE id = ? AND role = 'user'`,
        [id]
    );
    if (rows.length === 0) return null;
    return { ...rows[0], isActive: rows[0].isActive === 1 };
};

// GET /api/v1/admin/customers  (every customer with how many orders they placed)
const getCustomers = async (req, res) => {
    const [rows] = await db.query(
        `SELECT u.id, u.name, u.email, u.is_active AS isActive, u.created_at AS createdAt,
                COUNT(o.id) AS orderCount
         FROM users u
         LEFT JOIN orders o ON o.user_id = u.id
         WHERE u.role = 'user'
         GROUP BY u.id
         ORDER BY u.created_at DESC, u.id DESC`
    );
    const customers = rows.map((row) => ({ ...row, isActive: row.isActive === 1 }));
    return res.status(200).json({ status: 'success', results: customers.length, data: { customers } });
};

// GET /api/v1/admin/customers/:id/orders
const getCustomerOrders = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const customer = await findCustomer(id);
    if (!customer) {
        return res.status(404).json({ status: 'fail', message: 'Customer not found.' });
    }

    const [orders] = await db.query(
        `SELECT id, status, total, payment_status AS paymentStatus, created_at AS createdAt
         FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
        [id]
    );
    return res.status(200).json({ status: 'success', results: orders.length, data: { customer, orders } });
};

// PATCH /api/v1/admin/customers/:id/status  { isActive: true | false }
const updateCustomerStatus = async (req, res) => {
    const id = toInt(req.params.id);
    const isActive = (req.body || {}).isActive;
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }
    // Only a real JSON true / false is accepted (not the text "true")
    if (typeof isActive !== 'boolean') {
        return res.status(400).json({ status: 'fail', message: 'isActive must be true or false.' });
    }

    if (!(await findCustomer(id))) {
        return res.status(404).json({ status: 'fail', message: 'Customer not found.' });
    }

    // "AND role = 'user'": an admin account can never be deactivated
    await db.query("UPDATE users SET is_active = ? WHERE id = ? AND role = 'user'", [isActive ? 1 : 0, id]);
    securityLog('customer_status_changed', { adminId: req.user.id, customerId: id, isActive });

    const customer = await findCustomer(id);
    return res.status(200).json({
        status: 'success',
        message: isActive ? 'Account activated.' : 'Account deactivated.',
        data: { customer }
    });
};

// GET /api/v1/admin/dashboard
const getDashboard = async (req, res) => {
    // Revenue only counts orders that are really paid (not refunded or unpaid)
    const [summary] = await db.query(
        `SELECT COUNT(*) AS totalOrders,
                COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total END), 0) AS revenue
         FROM orders`
    );

    // The 5 books sold most in paid orders
    const [bestSellers] = await db.query(
        `SELECT oi.book_id AS bookId, oi.title,
                SUM(oi.quantity) AS unitsSold, SUM(oi.quantity * oi.unit_price) AS revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.payment_status = 'paid'
         GROUP BY oi.book_id, oi.title
         ORDER BY unitsSold DESC, revenue DESC
         LIMIT 5`
    );

    const [lowStock] = await db.query(
        `SELECT id, title, author, book_condition AS bookCondition, stock
         FROM books WHERE stock <= ? ORDER BY stock ASC, title ASC`,
        [LOW_STOCK_THRESHOLD]
    );

    return res.status(200).json({
        status: 'success',
        data: {
            totalOrders: Number(summary[0].totalOrders),
            revenue: Number(summary[0].revenue),
            bestSellers: bestSellers.map((book) => ({
                ...book,
                unitsSold: Number(book.unitsSold),
                revenue: Number(book.revenue)
            })),
            lowStock,
            lowStockThreshold: LOW_STOCK_THRESHOLD
        }
    });
};

module.exports = {
    getCustomers,
    getCustomerOrders,
    updateCustomerStatus,
    getDashboard
};
