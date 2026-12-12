const express = require('express');
const {
    getCart,
    getCartCount,
    addToCart,
    updateQuantity,
    removeFromCart
} = require('../controllers/cartController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const cartRouter = express.Router();

cartRouter.use(verifyToken); // every cart route needs a login

cartRouter.get('/', getCart);
cartRouter.get('/count', getCartCount);
cartRouter.post('/', addToCart);
cartRouter.patch('/:bookId', updateQuantity);
cartRouter.delete('/:bookId', removeFromCart);

module.exports = cartRouter;
