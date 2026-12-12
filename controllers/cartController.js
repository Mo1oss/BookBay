const { db } = require('../db');
const { toInt } = require('../utils/validators');
const { calculateLineTotal, calculateTotal, findStockProblems } = require('../utils/orderRules');

const MAX_PER_BOOK = 20;

// GET /api/v1/cart
// The total is always worked out on the server from database prices
const getCart = async (req, res) => {
    const [items] = await db.query(
        `SELECT b.id AS bookId, b.title, b.author, b.isbn, b.book_condition AS bookCondition,
                b.price, b.stock, b.cover_url AS coverUrl, c.quantity
         FROM cart_items c
         JOIN books b ON b.id = c.book_id
         WHERE c.user_id = ?
         ORDER BY c.added_at ASC`,
        [req.user.id]
    );

    return res.status(200).json({
        status: 'success',
        data: {
            items: items.map((item) => ({ ...item, lineTotal: calculateLineTotal(item.price, item.quantity) })),
            total: calculateTotal(items),
            count: items.reduce((sum, item) => sum + item.quantity, 0),
            // Warn the customer if stock dropped after they added a book
            problems: findStockProblems(items)
        }
    });
};

// GET /api/v1/cart/count  (for the badge in the menu)
const getCartCount = async (req, res) => {
    const [rows] = await db.query(
        'SELECT COALESCE(SUM(quantity), 0) AS count FROM cart_items WHERE user_id = ?',
        [req.user.id]
    );
    return res.status(200).json({ status: 'success', data: { count: Number(rows[0].count) } });
};

// POST /api/v1/cart  { bookId, quantity }
const addToCart = async (req, res) => {
    const body = req.body || {};
    const bookId = toInt(body.bookId);
    const quantity = body.quantity === undefined ? 1 : toInt(body.quantity, 1, MAX_PER_BOOK);

    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid book.' });
    }
    if (!quantity) {
        return res.status(400).json({ status: 'fail', message: `Quantity must be between 1 and ${MAX_PER_BOOK}.` });
    }

    const [books] = await db.query('SELECT title, stock FROM books WHERE id = ?', [bookId]);
    if (books.length === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }
    const book = books[0];
    if (book.stock <= 0) {
        return res.status(409).json({ status: 'fail', message: 'Sorry, this book is out of stock.' });
    }

    // The quantity already in the cart counts too
    const [inCart] = await db.query(
        'SELECT quantity FROM cart_items WHERE user_id = ? AND book_id = ?',
        [req.user.id, bookId]
    );
    const newQuantity = (inCart.length ? inCart[0].quantity : 0) + quantity;

    if (newQuantity > book.stock) {
        return res.status(409).json({ status: 'fail', message: `Only ${book.stock} ${book.stock === 1 ? 'copy' : 'copies'} available.` });
    }
    if (newQuantity > MAX_PER_BOOK) {
        return res.status(400).json({ status: 'fail', message: `You can buy at most ${MAX_PER_BOOK} copies of one book.` });
    }

    // New row, or add to the quantity if the book is already in the cart
    await db.query(
        `INSERT INTO cart_items (user_id, book_id, quantity) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = quantity + ?`,
        [req.user.id, bookId, quantity, quantity]
    );
    return res.status(201).json({ status: 'success', message: `"${book.title}" added to your cart.` });
};

// PATCH /api/v1/cart/:bookId  { quantity }
const updateQuantity = async (req, res) => {
    const bookId = toInt(req.params.bookId);
    const quantity = toInt((req.body || {}).quantity, 1, MAX_PER_BOOK);

    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }
    if (!quantity) {
        return res.status(400).json({ status: 'fail', message: `Quantity must be between 1 and ${MAX_PER_BOOK}.` });
    }

    const [books] = await db.query('SELECT stock FROM books WHERE id = ?', [bookId]);
    if (books.length === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }
    if (quantity > books[0].stock) {
        const stock = books[0].stock;
        return res.status(409).json({ status: 'fail', message: `Only ${stock} ${stock === 1 ? 'copy' : 'copies'} available.` });
    }

    const [result] = await db.query(
        'UPDATE cart_items SET quantity = ? WHERE user_id = ? AND book_id = ?',
        [quantity, req.user.id, bookId]
    );
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'That book is not in your cart.' });
    }
    return res.status(200).json({ status: 'success', message: 'Quantity updated.' });
};

// DELETE /api/v1/cart/:bookId
const removeFromCart = async (req, res) => {
    const bookId = toInt(req.params.bookId);
    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const [result] = await db.query(
        'DELETE FROM cart_items WHERE user_id = ? AND book_id = ?',
        [req.user.id, bookId]
    );
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'That book is not in your cart.' });
    }
    return res.status(200).json({ status: 'success', message: 'Removed from your cart.' });
};

module.exports = {
    getCart,
    getCartCount,
    addToCart,
    updateQuantity,
    removeFromCart
};
