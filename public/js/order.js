// Order tracking page: /order?id=12
// Shows the order's current status, timeline and history when the page loads.
// To see a newer status, the customer reloads the page.

const orderId = Number(getQueryParam('id'));
const TIMELINE_STEPS = ['pending', 'paid', 'processing', 'shipped', 'delivered'];

const renderTimeline = (order) => {
  // When was each status reached? (taken from the history)
  const reachedAt = {};
  order.history.forEach((entry) => {
    reachedAt[entry.status] = entry.changedAt;
  });

  let steps = TIMELINE_STEPS.map((status) => {
    let className = '';
    if (reachedAt[status]) className = 'done';
    if (order.status === status) className = 'done current';
    const time = reachedAt[status] ? `<span class="step-time">${formatDate(reachedAt[status])}</span>` : '';
    return `<li class="${className}">${STATUS_LABELS[status]}${time}</li>`;
  });

  if (order.status === 'cancelled') {
    // Only show the steps the order actually reached, then "Cancelled"
    steps = steps.filter((step, index) => reachedAt[TIMELINE_STEPS[index]]);
    steps.push(`<li class="cancelled">Cancelled<span class="step-time">${formatDate(reachedAt.cancelled)}</span></li>`);
  }

  document.getElementById('timeline').innerHTML = steps.join('');
};

const renderOrder = (order) => {
  document.title = `Order #${order.id} – BookBay`;
  document.getElementById('order-title').innerHTML = `Order #${order.id} ${statusHtml(order.status)}`;
  document.getElementById('order-date').textContent = 'Placed on ' + formatDate(order.createdAt);

  // The server decides if the order can still be cancelled ("pending" or "paid")
  document.getElementById('cancel-order-button').classList.toggle('hidden', !order.canCancel);

  renderTimeline(order);

  document.getElementById('order-items').innerHTML = order.items
    .map((item) => `
      <tr>
        <td>${item.bookId ? `<a href="/book?id=${item.bookId}">${escapeHtml(item.title)}</a>` : escapeHtml(item.title)}</td>
        <td>${conditionBadgeHtml(item.bookCondition)}</td>
        <td>${formatPrice(item.unitPrice)}</td>
        <td>${item.quantity}</td>
        <td>${formatPrice(item.unitPrice * item.quantity)}</td>
      </tr>`)
    .join('');
  document.getElementById('order-total').textContent = 'Total: ' + formatPrice(order.total);

  document.getElementById('order-details').innerHTML = `
    <div><dt>Delivery address</dt><dd>${escapeHtml(order.deliveryAddress)}</dd></div>
    <div><dt>Payment</dt><dd>${statusHtml(order.paymentStatus)}</dd></div>
    <div><dt>Payment reference</dt><dd>${escapeHtml(order.paymentRef || '—')}</dd></div>
    <div><dt>Card</dt><dd>${order.cardLast4 ? '•••• ' + escapeHtml(order.cardLast4) : '—'}</dd></div>`;

  document.getElementById('order-history').innerHTML = order.history
    .slice()
    .reverse() // newest first
    .map((entry) => `
      <li>
        <span>${statusHtml(entry.status)} ${escapeHtml(entry.note || '')}</span>
        <span class="small muted">${formatDate(entry.changedAt)}</span>
      </li>`)
    .join('');

  document.getElementById('order-view').classList.remove('hidden');
};

const loadOrder = async () => {
  try {
    const result = await apiRequest(`/orders/${orderId}`);
    renderOrder(result.data.order);
    return true;
  } catch (err) {
    document.getElementById('order-view').classList.add('hidden');
    showMessage('page-message', err.message);
    return false;
  }
};

// Customer clicks "Cancel order"
const cancelOrder = async (event) => {
  const button = event.currentTarget;
  if (!window.confirm('Cancel this order? If you already paid, the payment will be refunded.')) {
    return;
  }

  setLoading(button, true, 'Cancelling...');
  try {
    const result = await apiRequest(`/orders/${orderId}/cancel`, { method: 'PATCH' });
    showMessage('page-message', ''); // clear any old error
    showToast(result.message); // "Your order has been cancelled."
    await loadOrder(); // re-renders the page and hides the button
  } catch (err) {
    // e.g. 409: the store started processing the order in the meantime
    showMessage('page-message', err.message);
    await loadOrder();
  } finally {
    setLoading(button, false);
  }
};

const initOrderPage = async () => {
  if (!orderId) {
    showMessage('page-message', 'No order was selected.');
    return;
  }
  // Attached once here (not in renderOrder, which runs again after a cancel)
  document.getElementById('cancel-order-button').addEventListener('click', cancelOrder);
  await loadOrder();
};

initOrderPage();
