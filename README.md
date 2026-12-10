# BookBay – Frontend

The pages of BookBay, an online bookstore for new and used books.
Plain HTML, CSS and JavaScript. Each page is one `.html` file with its own script inside it.
The API is on the `backend` branch.

## Run it

1. Start the backend first (`npm run dev` in the backend folder, port 3000).
2. Open this folder in VS Code, right-click `index.html` and choose **Open with Live Server**.
3. The site opens at `http://127.0.0.1:5500`.

## Files

- `config.js` – the API address and helpers shared by every page (`api()`, `esc()`, the header menu)
- `style.css` – the styles for the whole site
- `index.html` – catalogue with search, filters, sort and recently viewed
- `book.html` – book details and other copies of the same title
- `login.html`, `signup.html`, `account.html`
- `wishlist.html`, `cart.html`, `checkout.html`, `orders.html`, `order.html`
- `admin-books.html`, `admin-orders.html`, `admin-customers.html`, `admin-dashboard.html`

## 3rd party plugins

None in the code: no framework and no CSS library. Live Server (a VS Code extension) is only used to open the pages.
