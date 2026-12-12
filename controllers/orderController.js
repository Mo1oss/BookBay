const crypto = require('crypto');
const { db } = require('../db');
const { securityLog } = require('../utils/logger');
const { cleanText, toInt, cleanCardNumber, passesLuhn, isExpiryValid } = require('../utils/validators');
const {
    calculateTotal,
    findStockProblems,
    ORDER_STATUSES,
    getAllowedNextStatuses,
    canAdminChangeStatus,
    canCustomerCancel
} = require('../utils/orderRules');

const ORDER_FIELDS = `o.id, o.user_id AS userId, o.status, o.total,
    o.delivery_address AS deliveryAddress, o.payment_status AS paymentStatus,
    o.payment_ref AS paymentRef, o.card_last4 AS cardLast4,
    o.created_at AS createdAt, o.updated_at AS updatedAt`;



const loadFullOrder = async (id) => {
    const [orders] = await db.query(
        `SELECT ${ORDER_FIELDS}, u.name AS customerName, u.email AS customerEmail
         FROM orders o JOIN users u ON u.id = o.user_id
         WHERE o.id = ?`,
        [id]
    );
    if (orders.length === 0) return null;
    const order = orders[0];

    const [items] = await db.query(
        `SELECT id, book_id AS bookId, title, book_condition AS bookCondition, unit_price AS unitPrice, quantity
         FROM order_items WHERE order_id = ? ORDER BY id`,
        [id]
    );
    const [history] = await db.query(
        `SELECT status, note, changed_at AS changedAt
         FROM order_status_history WHERE order_id = ? ORDER BY changed_at ASC, id ASC`,
        [id]
    );
    order.items = items;
    order.history = history;
    return order;
};

// Saves one line in the status history
const addHistory = async (conn, orderId, status, changedBy, note) => {
    await conn.query(
        'INSERT INTO order_status_history (order_id, status, changed_by, note) VALUES (?, ?, ?, ?)',
        [orderId, status, changedBy, note || null]
    );
};

// Cancels an order inside a running transaction: the books go back into
// stock, and a paid order is marked as refunded.
const cancelOrder = async (conn, order, changedBy, note) => {
    const [items] = await conn.query('SELECT book_id, quantity FROM order_items WHERE order_id = ?', [order.id]);
    for (const item of items) {
        if (item.book_id) { 
            await conn.query('UPDATE books SET stock = stock + ? WHERE id = ?', [item.quantity, item.book_id]);
        }
    }
    await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', order.id]);
    if (order.payment_status === 'paid') {
        await conn.query('UPDATE orders SET payment_status = ? WHERE id = ?', ['refunded', order.id]);
    }
    await addHistory(conn, order.id, 'cancelled', changedBy, note);
};


// 4242 4242 4242 4242 = approved      
// 4000 0000 0000 0002 =declined
const processPayment = async (cardNumber) => {
    await new Promise((resolve) => setTimeout(resolve, 800)); 
    const digits = cleanCardNumber(cardNumber);
    return {
        success: digits !== '4000000000000002',
        reference: 'PAY-' + crypto.randomBytes(6).toString('hex').toUpperCase(),
        last4: digits.slice(-4)
    };
};



// POST /api/v1/checkout  { address }
// Step 1: reserve the stock and create a "pending" order.
const startCheckout = async (req, res) => {
    const userId = req.user.id;
    const address = cleanText((req.body || {}).address);

    if (!address) {
        return res.status(400).json({ status: 'fail', message: 'Please enter a delivery address.' });
    }
    if (address.length < 10 || address.length > 500) {
        return res.status(400).json({ status: 'fail', message: 'Please enter the full delivery address (at least 10 characters).' });
    }

    
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        // An earlier checkout that was never paid is cancelled, so its stock comes back first
        const [oldOrders] = await conn.query(
            "SELECT id, payment_status FROM orders WHERE user_id = ? AND status = 'pending' FOR UPDATE",
            [userId]
        );
        for (const oldOrder of oldOrders) {
            await cancelOrder(conn, oldOrder, userId, 'Replaced by a new checkout');
        }

        const [cartItems] = await conn.query(
            'SELECT book_id AS bookId, quantity FROM cart_items WHERE user_id = ?',
            [userId]
        );
        if (cartItems.length === 0) {
            await conn.rollback();
            return res.status(400).json({ status: 'fail', message: 'Your cart is empty.' });
        }

        // Lock the books and read the REAL price and stock from the database.
        // Two customers can't buy the last copy at the same time, and any price
        const [books] = await conn.query(
            'SELECT id, title, price, stock, book_condition FROM books WHERE id IN (?) FOR UPDATE',
            [cartItems.map((item) => item.bookId)]
        );
       
        const items = cartItems.map((cartItem) => {
            const book = books.find((b) => b.id === cartItem.bookId) || { id: cartItem.bookId, title: 'A book', price: 0, stock: 0 };
            return {
                bookId: book.id,
                title: book.title,
                bookCondition: book.book_condition,
                price: book.price,
                stock: book.stock,
                quantity: cartItem.quantity
            };
        });

        const problems = findStockProblems(items);
        if (problems.length > 0) {
            await conn.rollback();
            return res.status(409).json({ status: 'fail', message: problems.map((p) => p.message).join(' '), problems });
        }

        const total = calculateTotal(items);
        const [result] = await conn.query(
            'INSERT INTO orders (user_id, total, delivery_address) VALUES (?, ?, ?)',
            [userId, total, address]
        );
        const orderId = result.insertId;

        for (const item of items) {
            await conn.query(
                `INSERT INTO order_items (order_id, book_id, title, book_condition, unit_price, quantity)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [orderId, item.bookId, item.title, item.bookCondition, item.price, item.quantity]
            );
            
            await conn.query('UPDATE books SET stock = stock - ? WHERE id = ? AND stock >= ?',
                [item.quantity, item.bookId, item.quantity]);
        }

        await addHistory(conn, orderId, 'pending', userId, 'Order placed, waiting for payment');
        await conn.commit();

        return res.status(201).json({
            status: 'success',
            message: 'Order created. Please complete the payment.',
            data: {
                orderId,
                total,
                items: items.map(({ stock, ...item }) => item)
            }
        });
    } catch (error) {
        await conn.rollback();
        throw error; 
    } finally {
        conn.release();
    }
};

// POST /api/v1/checkout/:orderId/pay  { cardName, cardNumber, expiry, cvv }
// Step 2: success = "paid" and the cart is emptied.
// declined = "cancelled", the stock comes back and the cart is kept.
const payForOrder = async (req, res) => {
    const userId = req.user.id;
    const orderId = toInt(req.params.orderId);
    const body = req.body || {};
    const cardName = cleanText(body.cardName);

    if (!orderId) return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    if (!cardName || cardName.length > 100) return res.status(400).json({ status: 'fail', message: 'Name on card is required.' });
    if (!passesLuhn(body.cardNumber)) return res.status(400).json({ status: 'fail', message: 'Card number is not valid.' });
    if (!isExpiryValid(body.expiry)) return res.status(400).json({ status: 'fail', message: 'Expiry date must be MM/YY and not in the past.' });
    if (!/^\d{3,4}$/.test(String(body.cvv ?? ''))) return res.status(400).json({ status: 'fail', message: 'CVV must be 3 or 4 digits.' });

    
    const [orders] = await db.query('SELECT id, user_id, status, total FROM orders WHERE id = ?', [orderId]);
    if (orders.length === 0 || orders[0].user_id !== userId) {
        return res.status(404).json({ status: 'fail', message: 'Order not found.' });
    }
    if (orders[0].status !== 'pending') {
        return res.status(409).json({ status: 'fail', message: 'This order can no longer be paid. Please check out again.' });
    }

    
    const payment = await processPayment(body.cardNumber);

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        // Lock the order and check again: the admin may have cancelled it meanwhile
        const [locked] = await conn.query('SELECT id, status, payment_status FROM orders WHERE id = ? FOR UPDATE', [orderId]);
        if (locked[0].status !== 'pending') {
            await conn.rollback();
            return res.status(409).json({ status: 'fail', message: 'This order was cancelled. Please check out again.' });
        }

        await conn.query('UPDATE orders SET payment_status = ?, payment_ref = ?, card_last4 = ? WHERE id = ?',
            [payment.success ? 'paid' : 'failed', payment.reference, payment.last4, orderId]);

        if (payment.success) {
            await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['paid', orderId]);
            await addHistory(conn, orderId, 'paid', userId, `Payment ${payment.reference} received`);
            await conn.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
        } else {
            await cancelOrder(conn, { id: orderId, payment_status: 'failed' }, userId, 'Payment failed');
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    if (!payment.success) {
        return res.status(402).json({ status: 'fail', message: 'Payment failed, please try again. Your cart has been kept.' });
    }
    return res.status(200).json({
        status: 'success',
        message: 'Payment successful. Thank you for your order!',
        data: {
            orderId,
            status: 'paid',
            paymentRef: payment.reference,
            cardLast4: payment.last4,
            total: orders[0].total
        }
    });
};


// GET /api/v1/orders
const getMyOrders = async (req, res) => {
    const [orders] = await db.query(
        `SELECT ${ORDER_FIELDS},
            (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) AS itemCount
         FROM orders o
         WHERE o.user_id = ?
         ORDER BY o.created_at DESC, o.id DESC`,
        [req.user.id]
    );
    return res.status(200).json({ status: 'success', results: orders.length, data: { orders } });
};

// GET /api/v1/orders/:id
const getMyOrder = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const order = await loadFullOrder(id);
    // 404 (not 403) for someone else's order, so nobody can find out which order numbers exist
    if (!order || order.userId !== req.user.id) {
        return res.status(404).json({ status: 'fail', message: 'Order not found.' });
    }
    order.canCancel = canCustomerCancel(order.status); // shows or hides the "Cancel order" button
    return res.status(200).json({ status: 'success', data: { order } });
};

// PATCH /api/v1/orders/:id/cancel
const cancelMyOrder = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        // Lock the row so the admin or a payment can't change it at the same time
        const [orders] = await conn.query('SELECT id, user_id, status, payment_status FROM orders WHERE id = ? FOR UPDATE', [id]);
        const order = orders[0];

        if (!order || order.user_id !== req.user.id) {
            await conn.rollback();
            return res.status(404).json({ status: 'fail', message: 'Order not found.' });
        }
        if (!canCustomerCancel(order.status)) {
            await conn.rollback();
            return res.status(409).json({ status: 'fail', message: 'This order can no longer be cancelled.' });
        }

        await cancelOrder(conn, order, req.user.id, 'Cancelled by the customer');
        await conn.commit();
        securityLog('order_cancelled_by_customer', { userId: req.user.id, orderId: id, from: order.status });
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    const updated = await loadFullOrder(id);
    return res.status(200).json({ status: 'success', message: 'Your order has been cancelled.', data: { order: updated } });
};

// ---------- Manage orders (admin) ----------

// GET /api/v1/admin/orders?status=paid
const getAllOrders = async (req, res) => {
    const status = req.query.status;
    if (status && !ORDER_STATUSES.includes(status)) {
        return res.status(400).json({ status: 'fail', message: 'Unknown status.' });
    }

    const [orders] = await db.query(
        `SELECT ${ORDER_FIELDS}, u.name AS customerName, u.email AS customerEmail,
            (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = o.id) AS itemCount
         FROM orders o JOIN users u ON u.id = o.user_id
         ${status ? 'WHERE o.status = ?' : ''}
         ORDER BY o.created_at DESC, o.id DESC`,
        status ? [status] : []
    );
    return res.status(200).json({ status: 'success', results: orders.length, data: { orders } });
};

// GET /api/v1/admin/orders/:id
const getOrderForAdmin = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const order = await loadFullOrder(id);
    if (!order) {
        return res.status(404).json({ status: 'fail', message: 'Order not found.' });
    }
    order.allowedNextStatuses = getAllowedNextStatuses(order.status);
    return res.status(200).json({ status: 'success', data: { order } });
};

// PATCH /api/v1/admin/orders/:id/status  { status }
const updateOrderStatus = async (req, res) => {
    const id = toInt(req.params.id);
    const newStatus = (req.body || {}).status;
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }
    if (!ORDER_STATUSES.includes(newStatus)) {
        return res.status(400).json({ status: 'fail', message: 'Unknown status.' });
    }

    const conn = await db.getConnection();
    let oldStatus;
    try {
        await conn.beginTransaction();
        const [orders] = await conn.query('SELECT id, status, payment_status FROM orders WHERE id = ? FOR UPDATE', [id]);
        const order = orders[0];

        if (!order) {
            await conn.rollback();
            return res.status(404).json({ status: 'fail', message: 'Order not found.' });
        }
        // The status rules: only one step forward, or cancel before shipping
        if (!canAdminChangeStatus(order.status, newStatus)) {
            await conn.rollback();
            return res.status(400).json({ status: 'fail', message: `An order cannot go from "${order.status}" to "${newStatus}".` });
        }

        if (newStatus === 'cancelled') {
            await cancelOrder(conn, order, req.user.id, 'Cancelled by the store');
        } else {
            await conn.query('UPDATE orders SET status = ? WHERE id = ?', [newStatus, id]);
            await addHistory(conn, id, newStatus, req.user.id, null);
        }
        await conn.commit();
        oldStatus = order.status;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }

    securityLog('order_status_changed', { adminId: req.user.id, orderId: id, from: oldStatus, to: newStatus });

    const order = await loadFullOrder(id);
    order.allowedNextStatuses = getAllowedNextStatuses(order.status);
    return res.status(200).json({
        status: 'success',
        message: `Status updated to "${order.status}".`,
        data: { order }
    });
};

module.exports = {
    startCheckout,
    payForOrder,
    getMyOrders,
    getMyOrder,
    cancelMyOrder,
    getAllOrders,
    getOrderForAdmin,
    updateOrderStatus
};
