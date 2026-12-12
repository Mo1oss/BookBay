const express = require('express');
const { getMyOrders, getMyOrder, cancelMyOrder } = require('../controllers/orderController');
const { verifyToken } = require('../middlewares/authMiddlewares');

const orderRouter = express.Router();

orderRouter.use(verifyToken);

orderRouter.get('/', getMyOrders);              // My order history
orderRouter.get('/:id', getMyOrder);            // One of my orders with its timeline
orderRouter.patch('/:id/cancel', cancelMyOrder); // Cancel while pending or paid

module.exports = orderRouter;
