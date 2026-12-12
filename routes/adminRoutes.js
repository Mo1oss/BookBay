const express = require('express');
const { getAllOrders, getOrderForAdmin, updateOrderStatus } = require('../controllers/orderController');
const {
    getCustomers,
    getCustomerOrders,
    updateCustomerStatus,
    getDashboard
} = require('../controllers/adminController');
const { verifyAdmin } = require('../middlewares/authMiddlewares');

const adminRouter = express.Router();

adminRouter.use(verifyAdmin); // every route here is admin only

// Orders
adminRouter.get('/orders', getAllOrders);
adminRouter.get('/orders/:id', getOrderForAdmin);
adminRouter.patch('/orders/:id/status', updateOrderStatus);

// Customers
adminRouter.get('/customers', getCustomers);
adminRouter.get('/customers/:id/orders', getCustomerOrders);
adminRouter.patch('/customers/:id/status', updateCustomerStatus);

// Sales dashboard
adminRouter.get('/dashboard', getDashboard);

module.exports = adminRouter;
