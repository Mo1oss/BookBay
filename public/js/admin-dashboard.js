// Admin sales dashboard: total orders, revenue from paid orders,
// best-selling books and books that are running out of stock.

const renderBestSellers = (books) => {
  const tbody = document.getElementById('best-sellers');
  if (books.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="empty-state">No paid orders yet.</td></tr>';
    return;
  }
  tbody.innerHTML = books
    .map((book) => `
      <tr>
        <td>${book.bookId
          ? `<a href="/book?id=${Number(book.bookId)}">${escapeHtml(book.title)}</a>`
          : `${escapeHtml(book.title)} <span class="small muted">(deleted)</span>`}</td>
        <td>${Number(book.unitsSold)}</td>
        <td class="price">${formatPrice(book.revenue)}</td>
      </tr>`)
    .join('');
};

const renderLowStock = (books) => {
  const tbody = document.getElementById('low-stock');
  if (books.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="empty-state">All books are well stocked.</td></tr>';
    return;
  }
  tbody.innerHTML = books
    .map((book) => `
      <tr>
        <td><a href="/admin/books">${escapeHtml(book.title)}</a><div class="small muted">${escapeHtml(book.author)}</div></td>
        <td>${conditionBadgeHtml(book.bookCondition)}</td>
        <td>${stockHtml(Number(book.stock))}</td>
      </tr>`)
    .join('');
};

const loadDashboard = async () => {
  try {
    const result = await apiRequest('/admin/dashboard');
    const data = result.data;

    // textContent (not innerHTML) for plain numbers
    document.getElementById('stat-orders').textContent = data.totalOrders;
    document.getElementById('stat-revenue').textContent = formatPrice(data.revenue);
    document.getElementById('low-stock-title').textContent =
      `Low stock (${data.lowStockThreshold} or fewer left)`;

    renderBestSellers(data.bestSellers);
    renderLowStock(data.lowStock);
    document.getElementById('dashboard-view').classList.remove('hidden');
  } catch (err) {
    showMessage('page-message', err.message);
  }
};

loadDashboard();
