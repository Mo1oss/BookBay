// Shared settings and helpers, loaded by every page before its own script.

// Use the SAME hostname as the page so the login cookie is sent.
// Page at http://127.0.0.1:5500  ->  API at http://127.0.0.1:3000/api/v1
const API = `http://${window.location.hostname || '127.0.0.1'}:3000/api/v1`;

// Escape text before putting it in innerHTML (prevents XSS)
function esc(value) {
  const d = document.createElement('div');
  d.textContent = value ?? '';
  return d.innerHTML;
}

// Calls the backend and returns the JSON. Throws an Error with the server's message.
// credentials: 'include' sends the login cookie with the request.
async function api(path, method = 'GET', body) {
  const options = { method, credentials: 'include', headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(API + path, options);
  } catch (err) {
    throw new Error('Cannot connect to server. Is the backend running?');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.message || 'Something went wrong. Please try again.');
    error.status = res.status;
    throw error;
  }
  return data;
}

// ---------- Display helpers ----------

function money(amount) {
  return 'EGP ' + Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function getParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// Book cover: the admin's cover URL, otherwise Open Library's free cover by ISBN
function coverImg(book, className = 'cover') {
  let src = 'no-cover.svg';
  if (book.coverUrl) src = book.coverUrl;
  else if (book.isbn) src = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(String(book.isbn).replace(/[^0-9Xx]/g, ''))}-M.jpg?default=false`;
  return `<img class="${className}" src="${esc(src)}" alt="Cover of ${esc(book.title)}" loading="lazy" onerror="this.onerror=null; this.src='no-cover.svg'">`;
}

function conditionBadge(condition) {
  if (condition === 'New') return '<span class="badge badge--new">New</span>';
  return `<span class="badge badge--used">Used · ${esc(condition)}</span>`;
}

function stockText(stock) {
  if (stock <= 0) return '<span class="stock stock--out">Out of Stock</span>';
  if (stock <= 2) return `<span class="stock stock--low">Only ${stock} left</span>`;
  return '<span class="stock stock--in">In stock</span>';
}

function statusBadge(status) {
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return `<span class="status status--${esc(status)}">${esc(label)}</span>`;
}

// Shows a message in a box such as <div id="message" class="hidden"></div>
function showMessage(id, text, type = 'error') {
  const box = document.getElementById(id);
  if (!text) {
    box.className = 'hidden';
    box.textContent = '';
    return;
  }
  box.className = `message message--${type}`;
  box.textContent = text;
}

// Small pop-up message in the corner
function toast(text, type = 'success') {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    document.body.appendChild(box);
  }
  box.className = `toast toast--${type} show`;
  box.textContent = text;
  clearTimeout(box.timer);
  box.timer = setTimeout(() => box.classList.remove('show'), 3000);
}

// ---------- Header menu (same on every page) ----------

// Builds the menu for a guest, a customer or an admin and returns the user (or null).
// The menu only makes the site easy to use: the backend checks every request anyway.
async function loadHeader() {
  let user = null;
  try {
    const result = await api('/auth/me');
    user = result.data.user;
  } catch (err) {
    user = null;
  }

  const page = window.location.pathname.split('/').pop() || 'index.html';
  const link = (href, text, extra = '') =>
    `<a href="${href}" class="${extra}${page === href ? ' active' : ''}">${text}</a>`;

  let links = link('index.html', 'Browse');
  if (user) {
    links += link('wishlist.html', 'Wishlist');
    links += link('cart.html', 'Cart <span class="cart-badge" id="cart-count">0</span>');
    links += link('orders.html', 'My orders');
    links += link('account.html', 'Account');
    if (user.role === 'admin') {
      links += '<span class="divider"></span>';
      links += link('admin-books.html', 'Manage books', 'nav-admin');
      links += link('admin-orders.html', 'Manage orders', 'nav-admin');
      links += link('admin-customers.html', 'Customers', 'nav-admin');
      links += link('admin-dashboard.html', 'Dashboard', 'nav-admin');
    }
    links += '<button type="button" id="logout-button">Log out</button>';
  } else {
    links += link('login.html', 'Log in');
    links += link('signup.html', 'Sign up');
  }

  document.getElementById('site-header').innerHTML = `
    <div class="container header-inner">
      <a class="logo" href="index.html">Book<span>Bay</span></a>
      <nav class="nav">${links}</nav>
    </div>`;

  if (user) {
    document.getElementById('logout-button').addEventListener('click', async () => {
      await api('/auth/logout', 'POST').catch(() => {});
      window.location.href = 'index.html';
    });
    refreshCartCount();
  }
  return user;
}

async function refreshCartCount() {
  const badge = document.getElementById('cart-count');
  if (!badge) return;
  try {
    const result = await api('/cart/count');
    badge.textContent = result.data.count;
  } catch (err) {
    badge.textContent = '0';
  }
}

// Pages that need a login call this first. Guests are sent to the login page,
// and on admin pages a customer is sent to the home page.
async function requireLogin(adminOnly = false) {
  const user = await loadHeader();
  if (!user) {
    window.location.href = 'login.html';
    return null;
  }
  if (adminOnly && user.role !== 'admin') {
    window.location.href = 'index.html';
    return null;
  }
  return user;
}
