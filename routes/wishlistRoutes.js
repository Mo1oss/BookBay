const express = require('express');
const {
    getWishlist,
    addToWishlist,
    removeFromWishlist,
    moveToCart
} = require('../controllers/wishlistController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const wishlistRouter = express.Router();

wishlistRouter.use(verifyToken); // every wishlist route needs a login

wishlistRouter.get('/', getWishlist);
wishlistRouter.post('/', addToWishlist);
wishlistRouter.delete('/:bookId', removeFromWishlist);
wishlistRouter.post('/:bookId/move-to-cart', moveToCart);

module.exports = wishlistRouter;
