// Server-side input validation written in plain JavaScript (no packages).
// Every route that receives data runs one of these rule functions first, then
// handleValidation. Bad input is rejected with 400 before it reaches a controller.
//
// How it works:
//   1. A rule function checks the input (req.body, req.params or req.query).
//   2. Each problem is recorded with addError().
//   3. Each clean value (trimmed, converted to a number...) is stored with save()
//      in req.data. Controllers read their input from req.data.
//   4. handleValidation sends a 400 if there were any errors, otherwise calls next().
const { ORDER_STATUSES } = require('../utils/orderStatus');
const { passesLuhn, isExpiryValid } = require('../utils/card');

const CONDITIONS = ['New', 'Like New', 'Very Good', 'Good', 'Acceptable'];
const SORT_OPTIONS = ['newest', 'price_asc', 'price_desc', 'title'];

const strongPasswordMessage =
  'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a symbol.';

// ----- Small helpers -----

// Records one problem with the input
const addError = (req, field, message) => {
  req.validationErrors = req.validationErrors || [];
  req.validationErrors.push({ field, message });
};

// Adds clean values to req.data (merges, so idParam + body rules can be combined)
const save = (req, values) => {
  req.data = { ...req.data, ...values };
};

// Turns any value into trimmed text ("  hi " -> "hi", undefined -> "")
const text = (value) => (value === undefined || value === null ? '' : String(value).trim());

// True for a whole number between min and max ("5" passes, "5.5" and "abc" fail)
const isInt = (value, min, max) => {
  const s = text(value);
  return /^-?\d+$/.test(s) && Number(s) >= min && Number(s) <= max;
};

// True for any number between min and max ("19.99" passes, "abc" fails)
const isFloat = (value, min, max) => {
  const s = text(value);
  return s !== '' && Number.isFinite(Number(s)) && Number(s) >= min && Number(s) <= max;
};

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// At least 8 characters with a lowercase, an uppercase, a number and a symbol
const isStrongPassword = (value) =>
  value.length >= 8 &&
  /[a-z]/.test(value) &&
  /[A-Z]/.test(value) &&
  /\d/.test(value) &&
  /[^A-Za-z0-9]/.test(value);

// True only for a full https:// address
const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false; // new URL() throws when the text is not a URL at all
  }
};

// Express 5 leaves req.body undefined when no JSON was sent, so never read it directly
const bodyOf = (req) => req.body || {};

// ----- handleValidation -----

// Sends back the first problem found (plus the full list)
const handleValidation = (req, res, next) => {
  const errors = req.validationErrors || [];
  if (errors.length > 0) {
    return res.status(400).json({ status: 'fail', message: errors[0].message, errors });
  }
  req.data = req.data || {}; // controllers can always destructure req.data safely
  next();
};

// A route parameter that must be a positive whole number, e.g. /books/:id
const idParam = (name) => (req, res, next) => {
  if (!isInt(req.params[name], 1, Number.MAX_SAFE_INTEGER)) {
    addError(req, name, 'Invalid id.');
  } else {
    save(req, { [name]: Number(req.params[name]) });
  }
  next();
};

// ----- Auth & account -----

// Shared by register and account: name and email
const checkNameAndEmail = (req, body) => {
  const name = text(body.name);
  if (name === '') addError(req, 'name', 'Name is required.');
  else if (name.length > 100) addError(req, 'name', 'Name is too long.');

  const email = text(body.email).toLowerCase();
  if (!isEmail(email)) addError(req, 'email', 'Please enter a valid email address.');
  else if (email.length > 255) addError(req, 'email', 'Email is too long.');

  save(req, { name, email });
};

// Shared by register and account: a new password
const checkNewPassword = (req, field, password) => {
  if (!isStrongPassword(password)) addError(req, field, strongPasswordMessage);
  else if (password.length > 72) addError(req, field, 'Password is too long.'); // bcrypt only uses 72 bytes
};

const registerRules = (req, res, next) => {
  const body = bodyOf(req);
  checkNameAndEmail(req, body);

  const password = String(body.password ?? ''); // passwords are never trimmed
  checkNewPassword(req, 'password', password);
  save(req, { password });
  next();
};

const loginRules = (req, res, next) => {
  const body = bodyOf(req);
  const email = text(body.email).toLowerCase();
  if (!isEmail(email)) addError(req, 'email', 'Please enter a valid email address.');

  const password = String(body.password ?? '');
  if (password === '') addError(req, 'password', 'Password is required.');

  save(req, { email, password });
  next();
};

const accountRules = (req, res, next) => {
  const body = bodyOf(req);
  checkNameAndEmail(req, body);

  // Address is optional: only checked when it was sent
  if (body.address !== undefined && body.address !== null) {
    const address = text(body.address);
    if (address.length > 500) addError(req, 'address', 'Address is too long.');
    else save(req, { address });
  }

  // Password change is optional: only checked when filled in
  if (body.currentPassword) {
    if (typeof body.currentPassword !== 'string') addError(req, 'currentPassword', 'Invalid value.');
    else save(req, { currentPassword: body.currentPassword });
  }
  if (body.newPassword) {
    const newPassword = String(body.newPassword);
    checkNewPassword(req, 'newPassword', newPassword);
    save(req, { newPassword });
  }
  next();
};

// ----- Books -----

// Search filters from the URL, e.g. /books?q=dune&minPrice=5. Every one is optional.
const bookQueryRules = (req, res, next) => {
  const query = req.query || {};

  // Free-text filters: trimmed and limited in length
  const textLimits = { q: 100, genre: 100, author: 255 };
  for (const [field, max] of Object.entries(textLimits)) {
    if (query[field] !== undefined) {
      const value = text(query[field]);
      if (value.length > max) addError(req, field, `${field} is too long.`);
      else save(req, { [field]: value });
    }
  }

  if (query.condition) {
    if (!['new', 'used', ...CONDITIONS].includes(query.condition)) {
      addError(req, 'condition', 'Unknown condition.');
    } else {
      save(req, { condition: query.condition });
    }
  }

  if (query.minPrice) {
    if (!isFloat(query.minPrice, 0, Infinity)) addError(req, 'minPrice', 'Min price must be a positive number.');
    else save(req, { minPrice: Number(query.minPrice) });
  }
  if (query.maxPrice) {
    if (!isFloat(query.maxPrice, 0, Infinity)) addError(req, 'maxPrice', 'Max price must be a positive number.');
    else save(req, { maxPrice: Number(query.maxPrice) });
  }

  if (query.sort) {
    if (!SORT_OPTIONS.includes(query.sort)) addError(req, 'sort', 'Unknown sort option.');
    else save(req, { sort: query.sort });
  }

  if (query.page !== undefined) {
    if (!isInt(query.page, 1, Number.MAX_SAFE_INTEGER)) addError(req, 'page', 'Invalid page.');
    else save(req, { page: Number(query.page) });
  }
  if (query.limit !== undefined) {
    if (!isInt(query.limit, 1, 100)) addError(req, 'limit', 'Limit must be between 1 and 100.');
    else save(req, { limit: Number(query.limit) });
  }
  next();
};

// Shared stock check (used by bookRules and stockRules)
const checkStock = (req, stock) => {
  if (!isInt(stock, 0, 10000)) addError(req, 'stock', 'Stock must be a whole number from 0 to 10000.');
  else save(req, { stock: Number(stock) });
};

// The add / edit book form (admin)
const bookRules = (req, res, next) => {
  const body = bodyOf(req);

  // Required text fields
  const required = [
    ['title', 'Title', 255],
    ['author', 'Author', 255],
    ['genre', 'Genre', 100],
  ];
  for (const [field, label, max] of required) {
    const value = text(body[field]);
    if (value === '') addError(req, field, `${label} is required.`);
    else if (value.length > max) addError(req, field, `${label} is too long.`);
    else save(req, { [field]: value });
  }

  // Optional fields: only checked when filled in
  if (body.isbn) {
    const isbn = text(body.isbn);
    if (!/^[0-9Xx-]{10,17}$/.test(isbn)) addError(req, 'isbn', 'ISBN should be 10 or 13 digits.');
    else save(req, { isbn });
  }
  if (body.description) {
    const description = text(body.description);
    if (description.length > 2000) addError(req, 'description', 'Description is too long.');
    else save(req, { description });
  }
  if (body.conditionNote) {
    const conditionNote = text(body.conditionNote);
    if (conditionNote.length > 255) addError(req, 'conditionNote', 'Condition note is too long.');
    else save(req, { conditionNote });
  }
  if (body.coverUrl) {
    const coverUrl = text(body.coverUrl);
    if (!isHttpsUrl(coverUrl)) addError(req, 'coverUrl', 'Cover URL must start with https://');
    else save(req, { coverUrl });
  }

  if (!CONDITIONS.includes(body.bookCondition)) addError(req, 'bookCondition', 'Choose a valid condition.');
  else save(req, { bookCondition: body.bookCondition });

  if (!isFloat(body.price, 0, 100000)) addError(req, 'price', 'Price must be a number from 0 to 100000.');
  else save(req, { price: Number(body.price) });

  checkStock(req, body.stock);
  next();
};

const stockRules = [
  idParam('id'),
  (req, res, next) => {
    checkStock(req, bodyOf(req).stock);
    next();
  },
];

// ----- Wishlist & cart -----

// Shared: a bookId in the body
const checkBookId = (req, bookId) => {
  if (!isInt(bookId, 1, Number.MAX_SAFE_INTEGER)) addError(req, 'bookId', 'Invalid book.');
  else save(req, { bookId: Number(bookId) });
};

// Shared: a quantity from 1 to 20
const checkQuantity = (req, quantity) => {
  if (!isInt(quantity, 1, 20)) addError(req, 'quantity', 'Quantity must be between 1 and 20.');
  else save(req, { quantity: Number(quantity) });
};

const bookIdBodyRules = (req, res, next) => {
  checkBookId(req, bodyOf(req).bookId);
  next();
};

const addToCartRules = (req, res, next) => {
  const body = bodyOf(req);
  checkBookId(req, body.bookId);
  // Quantity is optional here (the controller uses 1 when it is missing)
  if (body.quantity !== undefined) checkQuantity(req, body.quantity);
  next();
};

const cartQuantityRules = [
  idParam('bookId'),
  (req, res, next) => {
    checkQuantity(req, bodyOf(req).quantity);
    next();
  },
];

// ----- Checkout -----

const checkoutRules = (req, res, next) => {
  const address = text(bodyOf(req).address);
  if (address === '') {
    addError(req, 'address', 'Please enter a delivery address.');
  } else if (address.length < 10 || address.length > 500) {
    addError(req, 'address', 'Please enter the full delivery address (at least 10 characters).');
  } else {
    save(req, { address });
  }
  next();
};

const paymentRules = [
  idParam('orderId'),
  (req, res, next) => {
    const body = bodyOf(req);

    const cardName = text(body.cardName);
    if (cardName === '') addError(req, 'cardName', 'Name on card is required.');
    else if (cardName.length > 100) addError(req, 'cardName', 'Name on card is too long.');

    if (!passesLuhn(body.cardNumber)) addError(req, 'cardNumber', 'Card number is not valid.');
    if (!isExpiryValid(body.expiry)) addError(req, 'expiry', 'Expiry date must be MM/YY and not in the past.');
    if (!/^\d{3,4}$/.test(String(body.cvv ?? ''))) addError(req, 'cvv', 'CVV must be 3 or 4 digits.');

    save(req, { cardName, cardNumber: body.cardNumber, expiry: body.expiry, cvv: body.cvv });
    next();
  },
];

// ----- Orders -----

const orderStatusRules = [
  idParam('id'),
  (req, res, next) => {
    const { status } = bodyOf(req);
    if (!ORDER_STATUSES.includes(status)) addError(req, 'status', 'Unknown status.');
    else save(req, { status });
    next();
  },
];

// Optional ?status= filter on the admin orders list
const orderListRules = (req, res, next) => {
  const status = (req.query || {}).status;
  if (status) {
    if (!ORDER_STATUSES.includes(status)) addError(req, 'status', 'Unknown status.');
    else save(req, { status });
  }
  next();
};

// ----- Admin: customers -----

// PATCH /admin/customers/:id/status  { isActive: true | false }
// Only a real JSON boolean is accepted (not "true", 1 or "yes").
const customerStatusRules = [
  idParam('id'),
  (req, res, next) => {
    const { isActive } = bodyOf(req);
    if (typeof isActive !== 'boolean') addError(req, 'isActive', 'isActive must be true or false.');
    else save(req, { isActive });
    next();
  },
];

// ----- Preferences -----

const preferenceRules = (req, res, next) => {
  const { sort } = bodyOf(req);
  if (!SORT_OPTIONS.includes(sort)) addError(req, 'sort', 'Unknown sort option.');
  else save(req, { sort });
  next();
};

module.exports = {
  CONDITIONS,
  handleValidation,
  idParam,
  registerRules,
  loginRules,
  accountRules,
  bookQueryRules,
  bookRules,
  stockRules,
  bookIdBodyRules,
  addToCartRules,
  cartQuantityRules,
  checkoutRules,
  paymentRules,
  orderStatusRules,
  orderListRules,
  customerStatusRules,
  preferenceRules,
};