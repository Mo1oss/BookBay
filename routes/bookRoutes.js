const express = require('express');
const {
    listBooks,
    getFilterOptions,
    getRecentlyViewed,
    getBook,
    createBook,
    updateBook,
    updateStock,
    deleteBook
} = require('../controllers/bookController');
const { verifyAdmin } = require('../middlewares/authMiddlewares');

const bookRouter = express.Router();

// Everyone (no login needed)
bookRouter.get('/', listBooks);                // Search, filter, sort, pages
bookRouter.get('/filters', getFilterOptions);  // Genres and authors for the dropdowns
bookRouter.get('/recent', getRecentlyViewed);  // From the bb_recent cookie
bookRouter.get('/:id', getBook);               // One book + other copies (must come after /filters and /recent)

// Admin only
bookRouter.post('/', verifyAdmin, createBook);
bookRouter.put('/:id', verifyAdmin, updateBook);
bookRouter.patch('/:id/stock', verifyAdmin, updateStock);
bookRouter.delete('/:id', verifyAdmin, deleteBook);

module.exports = bookRouter;
