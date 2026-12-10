# BookBay

BookBay is an online bookstore for new and used books. Every used copy is listed by the store admin as its own item, with a condition grade, its own price and a short note about its condition.

Customers can sign up, search and filter the books, keep a wishlist, fill a cart, check out with a simulated card payment, and follow or cancel their orders. The admin manages the books, the stock, the orders and the customer accounts.

## Branches

The frontend and the backend are two separate apps, each on its own branch:

| Branch | What is in it |
|---|---|
| [`backend`](../../tree/backend) | REST API: Node.js, Express 5, MySQL |
| [`frontend`](../../tree/frontend) | The pages: HTML, CSS, JavaScript |
| `main` | This README only |

The `feature/...` branches were merged into `backend` or `frontend` with pull requests, or are kept as history.

## 3rd party plugins

- **Backend:** express, mysql2, bcryptjs, jsonwebtoken, cookie-parser, cors, express-rate-limit, dotenv, nodemon (development only)
- **Frontend:** none

## Run it

1. In MySQL Workbench run `CREATE DATABASE bookbay;`
2. Get the `backend` branch, copy `.env.example` to `.env` and fill in your MySQL password and a JWT secret.
3. Run `npm install`, then `npm run dev`. The API starts on `http://127.0.0.1:3000`.
4. Get the `frontend` branch in another folder, open it in VS Code and open `index.html` with Live Server (`http://127.0.0.1:5500`).

Each branch has its own README with more details.
