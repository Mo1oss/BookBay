# BookBay – Backend (API)

The REST API for BookBay, an online bookstore for new and used books.
Built with Node.js, Express 5 and MySQL. The frontend is on the `frontend` branch.

## Run it

1. In MySQL Workbench, create the database once: `CREATE DATABASE bookbay;`
2. Copy `.env.example` to `.env` and fill in your MySQL password and a JWT secret.
3. Install and start:
   ```
   npm install
   npm run dev
   ```
   On the first start the server creates the tables, adds 20 sample books and two accounts:
   - Admin: `admin@bookbay.com` / `Admin@123`
   - Customer: `sara@example.com` / `Customer@123`
4. The API runs at `http://127.0.0.1:3000/api/v1`. Open the frontend with Live Server
   at `http://127.0.0.1:5500` (use 127.0.0.1 for both, so the login cookie works).

Run the unit tests with `npm test`.

## 3rd party plugins

| Package | Used for |
|---|---|
| express | the web server and the routes |
| mysql2 | connecting to MySQL |
| bcryptjs | hashing passwords |
| jsonwebtoken | creating and checking the login token |
| cookie-parser | reading cookies |
| cors | allowing the frontend to call the API |
| express-rate-limit | limiting failed logins |
| dotenv | reading the `.env` file |
| nodemon (development only) | restarting the server when a file changes |

## Folders

```
server.js          starts the app: creates tables, adds sample data, listens on PORT
index.js           Express app: CORS, JSON, cookies, routers, 404 and error handler
db.js              MySQL pool, CREATE TABLE statements and sample data
routes/            URL + method -> middleware -> controller
controllers/       handle each request and run the SQL (prepared statements)
middlewares/       verifyToken and verifyAdmin
utils/             signToken, validators, orderRules, logger
tests/             unit tests (node:test)
database/          bookbay.sql: the 7 tables and the sample books, to read or import
```

## Endpoints (all start with /api/v1)

| Method | URL | Who |
|---|---|---|
| POST | /auth/register, /auth/login, /auth/logout | everyone |
| GET | /auth/me | everyone (user or null) |
| GET / PUT | /account | customer |
| GET | /books, /books/filters, /books/recent, /books/:id | everyone |
| POST / PUT / DELETE | /books, /books/:id | admin |
| PATCH | /books/:id/stock | admin |
| GET / PUT | /preferences | everyone |
| GET / POST / DELETE | /wishlist, /wishlist/:bookId | customer |
| POST | /wishlist/:bookId/move-to-cart | customer |
| GET / POST / PATCH / DELETE | /cart, /cart/count, /cart/:bookId | customer |
| POST | /checkout, /checkout/:orderId/pay | customer |
| GET | /orders, /orders/:id | customer |
| PATCH | /orders/:id/cancel | customer |
| GET | /admin/orders, /admin/orders/:id | admin |
| PATCH | /admin/orders/:id/status | admin |
| GET | /admin/customers, /admin/customers/:id/orders | admin |
| PATCH | /admin/customers/:id/status | admin |
| GET | /admin/dashboard | admin |

Test cards for the mock payment: `4242 4242 4242 4242` (approved), `4000 0000 0000 0002` (declined).

## Security

- Passwords hashed with bcrypt; login token (JWT) in an HttpOnly, SameSite=Strict cookie (`bb_token`, 2 hours)
- Every SQL query uses `?` placeholders (prevents SQL injection)
- Input checked on the server before it reaches the database
- CORS only allows the frontend's address; login limited to 10 failed attempts per 15 minutes
- Checkout runs in a transaction with `SELECT ... FOR UPDATE`, and totals come from database prices
- Only the last 4 card digits are stored; security events go to `logs/security.log`
