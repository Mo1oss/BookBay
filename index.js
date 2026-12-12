const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const authRouter = require('./routes/authRoutes');
const accountRouter = require('./routes/accountRoutes');
const bookRouter = require('./routes/bookRoutes');
const preferenceRouter = require('./routes/preferenceRoutes');
const wishlistRouter = require('./routes/wishlistRoutes');
const cartRouter = require('./routes/cartRoutes');
const checkoutRouter = require('./routes/checkoutRoutes');
const orderRouter = require('./routes/orderRoutes');
const adminRouter = require('./routes/adminRoutes');

// Create an instance of the Express application
const app = express();

// The frontend runs on Live Server (port 5500). Only these pages may call the API
// with the login cookie. Every other website is blocked by the browser.
app.use(cors({
  origin: [process.env.FRONTEND_URL || 'http://127.0.0.1:5500', 'http://localhost:5500'],
  credentials: true
}));

// Read JSON request bodies (max 10kb) and cookies
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// All API routes start with /api/v1
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/account', accountRouter);
app.use('/api/v1/books', bookRouter);
app.use('/api/v1/preferences', preferenceRouter);
app.use('/api/v1/wishlist', wishlistRouter);
app.use('/api/v1/cart', cartRouter);
app.use('/api/v1/checkout', checkoutRouter);
app.use('/api/v1/orders', orderRouter);
app.use('/api/v1/admin', adminRouter);

// Any other URL
app.use((req, res) => {
  res.status(404).json({ status: 'fail', message: 'Route not found.' });
});

// Last stop for any error. Express 5 sends errors from async controllers here.
// The real error is printed on the server; the user only sees a general message.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ status: 'fail', message: 'The request body is not valid JSON.' });
  }
  console.error(err);
  res.status(500).json({ status: 'error', message: 'Something went wrong on the server.' });
});

module.exports = {
  app,
};
