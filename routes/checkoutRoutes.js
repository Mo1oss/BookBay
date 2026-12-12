const express = require('express');
const { startCheckout, payForOrder } = require('../controllers/orderController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const checkoutRouter = express.Router();

checkoutRouter.use(verifyToken);

checkoutRouter.post('/', startCheckout);           // Step 1: reserve stock, create a pending order
checkoutRouter.post('/:orderId/pay', payForOrder); // Step 2: mock card payment

module.exports = checkoutRouter;
