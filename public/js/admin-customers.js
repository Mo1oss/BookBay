// Admin: list customers with their order count, view one customer's orders,
// and deactivate / activate an account. A deactivated customer can't log in,
// and if they are logged in right now they are logged out on their next request.

let selectedCustomerId = null;

const accountStatusHtml = (isActive) => statusHtml(isActive ? 'active' : 'inactive');

const loadCustomers = async () => {
  const tbody = document.getElementById('customers-table');
  try {
    const result = await apiRequest('/admin/customers');
    const customers = result.data.customers;

    if (customers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No customers yet.</td></tr>';
      return;
    }

    tbody.innerHTML = customers
      .map((customer) => `
        <tr class="${customer.id === selectedCustomerId ? 'selected' : ''}">
          <td>${escapeHtml(customer.name)}<div class="small muted">${escapeHtml(customer.email)}</div></td>
          <td class="small">${formatDate(customer.createdAt)}</td>
          <td>${Number(customer.orderCount)}</td>
          <td>${accountStatusHtml(customer.isActive)}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="btn btn-small btn-outline js-view" data-id="${customer.id}">View</button>
              <button type="button" class="btn btn-small ${customer.isActive ? 'btn-danger' : 'btn-outline'} js-toggle"
                data-id="${customer.id}" data-active="${customer.isActive ? '1' : '0'}">
                ${customer.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </td>
        </tr>`)
      .join('');
  } catch (err) {
    showMessage('page-message', err.message);
  }
};

const renderCustomerDetail = (customer, orders) => {
  const panel = document.getElementById('customer-detail');

  const orderRows = orders.length
    ? orders
        .map((order) => `
          <tr>
            <td><strong>#${order.id}</strong><div class="small muted">${formatDate(order.createdAt)}</div></td>
            <td>${Number(order.itemCount)}</td>
            <td class="price">${formatPrice(order.total)}</td>
            <td>${statusHtml(order.status)}</td>
            <td>${statusHtml(order.paymentStatus)}</td>
          </tr>`)
        .join('')
    : '<tr><td colspan="5" class="empty-state">This customer has no orders.</td></tr>';

  panel.innerHTML = `
    <h2>${escapeHtml(customer.name)} ${accountStatusHtml(customer.isActive)}</h2>
    <dl class="details-grid">
      <div><dt>Email</dt><dd>${escapeHtml(customer.email)}</dd></div>
      <div><dt>Address</dt><dd>${escapeHtml(customer.address || '—')}</dd></div>
      <div><dt>Joined</dt><dd>${formatDate(customer.createdAt)}</dd></div>
    </dl>
    <h3 class="mt">Orders</h3>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Order</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
        <tbody>${orderRows}</tbody>
      </table>
    </div>`;
};

const loadCustomerDetail = async (id) => {
  try {
    const result = await apiRequest(`/admin/customers/${id}/orders`);
    selectedCustomerId = id;
    renderCustomerDetail(result.data.customer, result.data.orders);
  } catch (err) {
    showMessage('page-message', err.message);
  }
};

// Deactivate an active account, or activate an inactive one
const toggleCustomer = async (button) => {
  const id = Number(button.dataset.id);
  const makeActive = button.dataset.active !== '1';

  if (!makeActive && !window.confirm('Deactivate this account? The customer will be logged out and cannot log in again until you activate it.')) {
    return;
  }

  setLoading(button, true, 'Saving...');
  try {
    const result = await apiRequest(`/admin/customers/${id}/status`, {
      method: 'PATCH',
      body: { isActive: makeActive },
    });
    showMessage('page-message', '');
    showToast(result.message); // "Account deactivated." / "Account activated."
    await loadCustomers(); // redraws the table, including this button
    if (selectedCustomerId === id) loadCustomerDetail(id);
  } catch (err) {
    showMessage('page-message', err.message);
    setLoading(button, false);
  }
};

// One listener for every button in the table (rows are redrawn often)
document.getElementById('customers-table').addEventListener('click', (event) => {
  const viewButton = event.target.closest('.js-view');
  if (viewButton) {
    loadCustomerDetail(Number(viewButton.dataset.id)).then(loadCustomers);
    return;
  }
  const toggleButton = event.target.closest('.js-toggle');
  if (toggleButton) toggleCustomer(toggleButton);
});

loadCustomers();
