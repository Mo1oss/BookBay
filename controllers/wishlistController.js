const { db } = require('../db');
const { toInt } = require('../utils/validators');

// GET /api/v1/wishlist
const getWishlist = async (req, res) => {
    const [items] = await db.query(
        `SELECT b.id AS bookId, b.title, b.author, b.isbn, b.book_condition AS bookCondition,
                b.price, b.stock, b.cover_url AS coverUrl, w.added_at AS addedAt
         FROM wishlist_items w
         JOIN books b ON b.id = w.book_id
         WHERE w.user_id = ?
         ORDER BY w.added_at DESC`,
        [req.user.id]
    );
    return res.status(200).json({ status: 'success', results: items.length, data: { items } });
};

// POST /api/v1/wishlist  { bookId }
const addToWishlist = async (req, res) => {
    const bookId = toInt((req.body || {}).bookId);
    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid book.' });
    }

    const [books] = await db.query('SELECT title FROM books WHERE id = ?', [bookId]);
    if (books.length === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }

    // INSERT IGNORE means if the book is already in her wishlist, it just skips it, so there's no duplicate and no error.
    await db.query('INSERT IGNORE INTO wishlist_items (user_id, book_id) VALUES (?, ?)', [req.user.id, bookId]);
    return res.status(201).json({ status: 'success', message: `"${books[0].title}" saved to your wishlist.` });
};

// DELETE /api/v1/wishlist/:bookId
const removeFromWishlist = async (req, res) => {
    const bookId = toInt(req.params.bookId);
    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const [result] = await db.query(
        'DELETE FROM wishlist_items WHERE user_id = ? AND book_id = ?',
        [req.user.id, bookId]
    );
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'That book is not in your wishlist.' });
    }
    return res.status(200).json({ status: 'success', message: 'Removed from your wishlist.' });
};

// POST /api/v1/wishlist/:bookId/move-to-cart
const moveToCart = async (req, res) => {
    const bookId = toInt(req.params.bookId);
    const userId = req.user.id;
    if (!bookId) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const [saved] = await db.query('SELECT id FROM wishlist_items WHERE user_id = ? AND book_id = ?', [userId, bookId]);
    if (saved.length === 0) {
        return res.status(404).json({ status: 'fail', message: 'That book is not in your wishlist.' });
    }

    const [books] = await db.query('SELECT title, stock FROM books WHERE id = ?', [bookId]);
    if (books.length === 0 || books[0].stock <= 0) {
        return res.status(409).json({ status: 'fail', message: 'Sorry, this book is out of stock.' });
    }
    const book = books[0];

    const [inCart] = await db.query('SELECT quantity FROM cart_items WHERE user_id = ? AND book_id = ?', [userId, bookId]);
    const quantityInCart = inCart.length ? inCart[0].quantity : 0;
    if (quantityInCart + 1 > book.stock) {
        return res.status(409).json({ status: 'fail', message: `You already have all ${book.stock} available copies in your cart.` });
    }

    await db.query(
        `INSERT INTO cart_items (user_id, book_id, quantity) VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE quantity = quantity + 1`,
        [userId, bookId]
    );
    await db.query('DELETE FROM wishlist_items WHERE user_id = ? AND book_id = ?', [userId, bookId]);

    return res.status(200).json({ status: 'success', message: `"${book.title}" moved to your cart.` });
};

module.exports = {
    getWishlist,
    addToWishlist,
    removeFromWishlist,
    moveToCart
};
