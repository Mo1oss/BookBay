const { db } = require('../db');
const { securityLog } = require('../utils/logger');
const { cleanText, toInt, toPrice } = require('../utils/validators');

const CONDITIONS = ['New', 'Like New', 'Very Good', 'Good', 'Acceptable'];

// Columns renamed to camelCase so the JSON is consistent
const BOOK_FIELDS = `id, title, author, genre, isbn, description,
    book_condition AS bookCondition, condition_note AS conditionNote,
    price, stock, cover_url AS coverUrl, created_at AS createdAt`;

// Only these ORDER BY options are allowed. Column names can't be "?" placeholders,
// so we choose from a fixed list instead of using what the user typed.
const SORT_OPTIONS = {
    newest: 'created_at DESC, id DESC',
    price_asc: 'price ASC, id ASC',
    price_desc: 'price DESC, id DESC',
    title: 'title ASC, id ASC'
};

// "Recently viewed" cookie: the ids of the last 6 books this browser opened
const RECENT_COOKIE = 'bb_recent';
const recentCookieOptions = {
    httpOnly: true,
    secure: false,
    sameSite: 'strict',
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
};

// "Preferences" cookie: the customer's favourite sort order
const PREF_COOKIE = 'bb_prefs';
const prefCookieOptions = {
    httpOnly: true,
    secure: false,
    sameSite: 'strict',
    maxAge: 90 * 24 * 60 * 60 * 1000 // 90 days
};

// Reads the ids from the cookie and throws away anything that isn't a positive number
const readRecentIds = (req) => {
    const raw = req.cookies[RECENT_COOKIE] || '';
    return raw.split('-').map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 6);
};

// Checks the add / edit book form. Returns { error } or { book }.
const readBookForm = (body) => {
    const book = {
        title: cleanText(body.title),
        author: cleanText(body.author),
        genre: cleanText(body.genre),
        isbn: cleanText(body.isbn) || null,
        description: cleanText(body.description) || null,
        bookCondition: body.bookCondition,
        conditionNote: cleanText(body.conditionNote) || null,
        price: toPrice(body.price),
        stock: toInt(body.stock, 0, 10000),
        coverUrl: cleanText(body.coverUrl) || null
    };

    if (!book.title || !book.author || !book.genre) return { error: 'Title, author and genre are required.' };
    if (book.title.length > 255 || book.author.length > 255 || book.genre.length > 100) return { error: 'Title, author or genre is too long.' };
    if (book.isbn && !/^[0-9Xx-]{10,17}$/.test(book.isbn)) return { error: 'ISBN should be 10 or 13 digits.' };
    if (book.description && book.description.length > 2000) return { error: 'Description is too long.' };
    if (!CONDITIONS.includes(book.bookCondition)) return { error: 'Choose a valid condition.' };
    if (book.conditionNote && book.conditionNote.length > 255) return { error: 'Condition note is too long.' };
    if (book.price === null) return { error: 'Price must be a number from 0 to 100000.' };
    if (book.stock === null) return { error: 'Stock must be a whole number from 0 to 10000.' };
    if (book.coverUrl && !book.coverUrl.startsWith('https://')) return { error: 'Cover URL must start with https://' };

    // A new book has no condition note
    if (book.bookCondition === 'New') book.conditionNote = null;
    return { book };
};

// GET /api/v1/books?q=&genre=&author=&condition=&minPrice=&maxPrice=&sort=&page=
const listBooks = async (req, res) => {
    const q = cleanText(req.query.q);
    const genre = cleanText(req.query.genre);
    const author = cleanText(req.query.author);
    const condition = cleanText(req.query.condition);
    const sort = Object.hasOwn(SORT_OPTIONS, req.query.sort) ? req.query.sort : 'newest';
    const page = toInt(req.query.page || 1) || 1;
    const limit = 12;

    // Build the WHERE part step by step. Every value goes in a "?" placeholder.
    const where = [];
    const params = [];

    if (q) {
        where.push('(title LIKE ? OR author LIKE ?)');
        params.push(`%${q}%`, `%${q}%`);
    }
    if (genre) {
        where.push('genre = ?');
        params.push(genre);
    }
    if (author) {
        where.push('author = ?');
        params.push(author);
    }
    if (condition === 'new') {
        where.push("book_condition = 'New'");
    } else if (condition === 'used') {
        where.push("book_condition <> 'New'");
    } else if (CONDITIONS.includes(condition)) {
        where.push('book_condition = ?');
        params.push(condition);
    }
    if (req.query.minPrice) {
        const minPrice = toPrice(req.query.minPrice);
        if (minPrice === null) return res.status(400).json({ status: 'fail', message: 'Min price must be a positive number.' });
        where.push('price >= ?');
        params.push(minPrice);
    }
    if (req.query.maxPrice) {
        const maxPrice = toPrice(req.query.maxPrice);
        if (maxPrice === null) return res.status(400).json({ status: 'fail', message: 'Max price must be a positive number.' });
        where.push('price <= ?');
        params.push(maxPrice);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [books] = await db.query(
        `SELECT ${BOOK_FIELDS} FROM books ${whereSql} ORDER BY ${SORT_OPTIONS[sort]} LIMIT ? OFFSET ?`,
        [...params, limit, (page - 1) * limit]
    );
    const [countRows] = await db.query(`SELECT COUNT(*) AS total FROM books ${whereSql}`, params);
    const total = countRows[0].total;

    return res.status(200).json({
        status: 'success',
        results: books.length,
        data: { books, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) }
    });
};

// GET /api/v1/books/filters  (lists for the genre and author dropdowns)
const getFilterOptions = async (req, res) => {
    const [genres] = await db.query('SELECT DISTINCT genre FROM books ORDER BY genre');
    const [authors] = await db.query('SELECT DISTINCT author FROM books ORDER BY author');
    return res.status(200).json({
        status: 'success',
        data: {
            genres: genres.map((row) => row.genre),
            authors: authors.map((row) => row.author)
        }
    });
};

// GET /api/v1/books/recent
const getRecentlyViewed = async (req, res) => {
    const ids = readRecentIds(req);
    if (ids.length === 0) {
        return res.status(200).json({ status: 'success', data: { books: [] } });
    }
    const [books] = await db.query(`SELECT ${BOOK_FIELDS} FROM books WHERE id IN (?)`, [ids]);
    books.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); // most recent first
    return res.status(200).json({ status: 'success', data: { books } });
};

// GET /api/v1/books/:id
const getBook = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const [books] = await db.query(`SELECT ${BOOK_FIELDS} FROM books WHERE id = ?`, [id]);
    if (books.length === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }
    const book = books[0];

    // Other listings of the same book (e.g. the new copy and the used copies)
    const [otherCopies] = await db.query(
        `SELECT ${BOOK_FIELDS} FROM books WHERE title = ? AND author = ? AND id <> ? ORDER BY price ASC`,
        [book.title, book.author, book.id]
    );

    // Put this book at the front of the "recently viewed" cookie
    const recentIds = [id, ...readRecentIds(req).filter((recentId) => recentId !== id)].slice(0, 6);
    res.cookie(RECENT_COOKIE, recentIds.join('-'), recentCookieOptions);

    return res.status(200).json({ status: 'success', data: { book, otherCopies } });
};

// POST /api/v1/books  (admin)
const createBook = async (req, res) => {
    const { error, book } = readBookForm(req.body || {});
    if (error) {
        return res.status(400).json({ status: 'fail', message: error });
    }

    const [result] = await db.query(
        `INSERT INTO books (title, author, genre, isbn, description, book_condition, condition_note, price, stock, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [book.title, book.author, book.genre, book.isbn, book.description,
            book.bookCondition, book.conditionNote, book.price, book.stock, book.coverUrl]
    );

    securityLog('book_created', { adminId: req.user.id, bookId: result.insertId });
    const [created] = await db.query(`SELECT ${BOOK_FIELDS} FROM books WHERE id = ?`, [result.insertId]);
    return res.status(201).json({ status: 'success', message: 'Book added', data: { book: created[0] } });
};

// PUT /api/v1/books/:id  (admin)
const updateBook = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }
    const { error, book } = readBookForm(req.body || {});
    if (error) {
        return res.status(400).json({ status: 'fail', message: error });
    }

    const [result] = await db.query(
        `UPDATE books SET title = ?, author = ?, genre = ?, isbn = ?, description = ?,
            book_condition = ?, condition_note = ?, price = ?, stock = ?, cover_url = ?
         WHERE id = ?`,
        [book.title, book.author, book.genre, book.isbn, book.description,
            book.bookCondition, book.conditionNote, book.price, book.stock, book.coverUrl, id]
    );
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }

    securityLog('book_updated', { adminId: req.user.id, bookId: id });
    const [updated] = await db.query(`SELECT ${BOOK_FIELDS} FROM books WHERE id = ?`, [id]);
    return res.status(200).json({ status: 'success', message: 'Book updated', data: { book: updated[0] } });
};

// PATCH /api/v1/books/:id/stock  { stock }  (admin)
const updateStock = async (req, res) => {
    const id = toInt(req.params.id);
    const stock = toInt((req.body || {}).stock, 0, 10000);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }
    if (stock === null) {
        return res.status(400).json({ status: 'fail', message: 'Stock must be a whole number from 0 to 10000.' });
    }

    const [result] = await db.query('UPDATE books SET stock = ? WHERE id = ?', [stock, id]);
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }

    securityLog('stock_updated', { adminId: req.user.id, bookId: id, stock });
    const [updated] = await db.query(`SELECT ${BOOK_FIELDS} FROM books WHERE id = ?`, [id]);
    return res.status(200).json({ status: 'success', message: 'Stock updated', data: { book: updated[0] } });
};

// DELETE /api/v1/books/:id  (admin)
const deleteBook = async (req, res) => {
    const id = toInt(req.params.id);
    if (!id) {
        return res.status(400).json({ status: 'fail', message: 'Invalid id.' });
    }

    const [result] = await db.query('DELETE FROM books WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
        return res.status(404).json({ status: 'fail', message: 'Book not found.' });
    }

    securityLog('book_deleted', { adminId: req.user.id, bookId: id });
    return res.status(200).json({ status: 'success', message: 'Book deleted' });
};

// GET /api/v1/preferences
const getPreferences = (req, res) => {
    let preferences = { sort: 'newest' };
    try {
        const saved = JSON.parse(req.cookies[PREF_COOKIE] || '{}');
        if (Object.hasOwn(SORT_OPTIONS, saved.sort)) preferences.sort = saved.sort;
    } catch (error) {
        // the cookie was edited or broken: use the default
    }
    return res.status(200).json({ status: 'success', data: { preferences } });
};

// PUT /api/v1/preferences  { sort }
const updatePreferences = (req, res) => {
    const sort = (req.body || {}).sort;
    if (!Object.hasOwn(SORT_OPTIONS, sort)) {
        return res.status(400).json({ status: 'fail', message: 'Unknown sort option.' });
    }
    const preferences = { sort };
    res.cookie(PREF_COOKIE, JSON.stringify(preferences), prefCookieOptions);
    return res.status(200).json({ status: 'success', data: { preferences } });
};

module.exports = {
    listBooks,
    getFilterOptions,
    getRecentlyViewed,
    getBook,
    createBook,
    updateBook,
    updateStock,
    deleteBook,
    getPreferences,
    updatePreferences
};
