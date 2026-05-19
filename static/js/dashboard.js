let selectedType = 'income';
let chartMonthly, chartMonthlyOverview, chartExpCat, chartIncCat;

const INCOME_CATS  = new Set(['Salary', 'Freelance', 'Investment']);
const CAT_ICONS    = {
  Salary: '💼', Freelance: '💻', Investment: '📈', Food: '🍔',
  Transport: '🚌', Shopping: '🛍️', Bills: '💡', Health: '🏥',
  Education: '📚', Entertainment: '🎬', Other: '📦'
};

const PALETTE = ['#00e676','#4488ff','#ffb020','#a78bfa','#ff4d6d','#00bcd4','#ff9800','#e91e63','#8bc34a','#9c27b0','#03a9f4'];

// ── Init ─────────────────────────────────────────────────

window.onload = async function () {
  document.getElementById('today-date').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
  document.getElementById('m-date').value = new Date().toISOString().split('T')[0];
  populateMonthFilter();

  const me = await fetch('/api/auth/me').then(r => r.json()).catch(() => null);
  if (me) {
    document.getElementById('user-name').textContent  = me.name;
    document.getElementById('user-email').textContent = me.email;
    document.getElementById('user-avatar').textContent = me.name.charAt(0).toUpperCase();
  }

  loadSummary();
  loadTransactions();
  loadRecent();
  renderOverviewChart();
};

// ── Tab Switching ──────────────────────────────────────

function switchTab(name, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll('.mobile-tabs button').forEach(b => b.classList.remove('active'));

  document.getElementById('tab-' + name).classList.add('active');

  if (el) {
    el.classList.add('active');
    const twin = document.querySelector(`[data-tab="${name}"]`);
    if (twin && twin !== el) twin.classList.add('active');
  }

  if (name === 'charts') renderCharts();
}

// ── Summary ───────────────────────────────────────────

async function loadSummary() {
  const data = await fetch('/api/summary').then(r => r.json());
  document.getElementById('s-income').textContent  = `₹${fmt(data.income)}`;
  document.getElementById('s-expense').textContent = `₹${fmt(data.expense)}`;
  document.getElementById('s-count').textContent   = data.count;
  const balEl = document.getElementById('s-balance');
  balEl.textContent  = `₹${fmt(Math.abs(data.balance))}`;
  balEl.style.color  = data.balance >= 0 ? 'var(--blue)' : 'var(--red)';
}

// ── Transactions Table ────────────────────────────────

async function loadTransactions() {
  const ftype  = document.getElementById('f-type').value;
  const fcat   = document.getElementById('f-cat').value;
  const fmonth = document.getElementById('f-month').value;

  const params = new URLSearchParams({ type: ftype, category: fcat, month: fmonth });
  const rows   = await fetch('/api/transactions?' + params).then(r => r.json());

  const tbody = document.getElementById('txn-tbody');
  tbody.innerHTML = '';

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No transactions found</td></tr>';
    return;
  }

  rows.forEach(t => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${fmtDate(t.date)}</td>
      <td>${esc(t.desc)}</td>
      <td>${CAT_ICONS[t.category] || '📦'} ${t.category}</td>
      <td><span class="tag tag-${t.type}">${t.type}</span></td>
      <td class="amount-${t.type}">${t.type === 'income' ? '+' : '−'} ₹${fmt(t.amount)}</td>
      <td><button class="del-btn" onclick="deleteTransaction(${t.id})">✕</button></td>
    `;
    tbody.appendChild(tr);
  });
}

async function deleteTransaction(id) {
  if (!confirm('Delete this transaction?')) return;
  await fetch('/api/transactions/' + id, { method: 'DELETE' });
  loadTransactions();
  loadSummary();
  loadRecent();
  renderOverviewChart();
  if (document.getElementById('tab-charts').classList.contains('active')) renderCharts();
}

function resetFilters() {
  document.getElementById('f-type').value  = 'all';
  document.getElementById('f-cat').value   = 'all';
  document.getElementById('f-month').value = 'all';
  loadTransactions();
}

function populateMonthFilter() {
  const sel = document.getElementById('f-month');
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d   = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const lbl = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    sel.innerHTML += `<option value="${val}">${lbl}</option>`;
  }
}

// ── Recent ────────────────────────────────────────────

async function loadRecent() {
  const rows = await fetch('/api/transactions?type=all&category=all&month=all').then(r => r.json());
  const list = document.getElementById('recent-list');
  list.innerHTML = '';
  const recent = rows.slice(0, 6);

  if (!recent.length) {
    list.innerHTML = '<li class="empty-state">No transactions yet</li>';
    return;
  }

  recent.forEach(t => {
    const li = document.createElement('li');
    li.className = 'recent-item';
    li.innerHTML = `
      <div>
        <div class="recent-desc">${esc(t.desc)}</div>
        <div class="recent-meta">${CAT_ICONS[t.category] || ''} ${t.category} · ${fmtDate(t.date)}</div>
      </div>
      <div class="recent-amount amount-${t.type}">${t.type === 'income' ? '+' : '−'}₹${fmt(t.amount)}</div>
    `;
    list.appendChild(li);
  });
}

// ── Modal ─────────────────────────────────────────────

function openModal() {
  document.getElementById('modal-overlay').classList.add('open');
  document.getElementById('m-desc').focus();
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  document.getElementById('modal-msg').textContent = '';
  document.getElementById('m-desc').value   = '';
  document.getElementById('m-amount').value = '';
}

function closeModalOutside(e) {
  if (e.target.id === 'modal-overlay') closeModal();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function setType(type) {
  selectedType = type;
  document.getElementById('btn-income').className  = 'type-btn' + (type === 'income'  ? ' active-income'  : '');
  document.getElementById('btn-expense').className = 'type-btn' + (type === 'expense' ? ' active-expense' : '');
}

async function saveTransaction() {
  const desc     = document.getElementById('m-desc').value.trim();
  const amount   = parseFloat(document.getElementById('m-amount').value);
  const category = document.getElementById('m-category').value;
  const date     = document.getElementById('m-date').value;
  const msg      = document.getElementById('modal-msg');

  if (!desc)              return msg.textContent = 'Please enter a description';
  if (!amount || amount <= 0) return msg.textContent = 'Please enter a valid amount';
  if (!date)              return msg.textContent = 'Please select a date';

  const btn = document.getElementById('save-btn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  const res = await fetch('/api/transactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ desc, amount, category, date, type: selectedType })
  });

  btn.disabled = false;
  btn.textContent = 'Save Transaction';

  if (!res.ok) {
    const d = await res.json();
    return msg.textContent = d.error || 'Something went wrong';
  }

  closeModal();
  loadTransactions();
  loadSummary();
  loadRecent();
  renderOverviewChart();
  if (document.getElementById('tab-charts').classList.contains('active')) renderCharts();
}

// ── Charts ────────────────────────────────────────────

Chart.defaults.color = '#4a5a70';
Chart.defaults.font.family = "'Sora', sans-serif";
Chart.defaults.font.size   = 12;

function chartDefaults() {
  return {
    responsive: true,
    maintainAspectRatio: true,
    plugins: { legend: { labels: { color: '#7a8a9e', boxWidth: 12, padding: 16 } } },
    scales: {
      x: { grid: { color: '#1a2535' }, ticks: { color: '#4a5a70' } },
      y: { grid: { color: '#1a2535' }, ticks: { color: '#4a5a70' } }
    }
  };
}

async function renderOverviewChart() {
  const data = await fetch('/api/charts/monthly').then(r => r.json());
  const ctx  = document.getElementById('chart-monthly-overview').getContext('2d');
  if (chartMonthlyOverview) chartMonthlyOverview.destroy();

  chartMonthlyOverview = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: data.map(d => d.month),
      datasets: [
        { label: 'Income',  data: data.map(d => d.income),  backgroundColor: 'rgba(0,230,118,0.7)',  borderRadius: 6 },
        { label: 'Expense', data: data.map(d => d.expense), backgroundColor: 'rgba(255,77,109,0.7)', borderRadius: 6 }
      ]
    },
    options: { ...chartDefaults(), plugins: { ...chartDefaults().plugins } }
  });
}

async function renderCharts() {
  const monthly    = await fetch('/api/charts/monthly').then(r => r.json());
  const expCatData = await fetch('/api/charts/category?type=expense').then(r => r.json());
  const incCatData = await fetch('/api/charts/category?type=income').then(r => r.json());

  // Monthly bar
  const ctx1 = document.getElementById('chart-monthly').getContext('2d');
  if (chartMonthly) chartMonthly.destroy();
  chartMonthly = new Chart(ctx1, {
    type: 'bar',
    data: {
      labels: monthly.map(d => d.month),
      datasets: [
        { label: 'Income',  data: monthly.map(d => d.income),  backgroundColor: 'rgba(0,230,118,0.7)',  borderRadius: 6 },
        { label: 'Expense', data: monthly.map(d => d.expense), backgroundColor: 'rgba(255,77,109,0.7)', borderRadius: 6 }
      ]
    },
    options: chartDefaults()
  });

  // Expense doughnut
  const ctx2 = document.getElementById('chart-expense-cat').getContext('2d');
  if (chartExpCat) chartExpCat.destroy();
  chartExpCat = new Chart(ctx2, {
    type: 'doughnut',
    data: {
      labels: expCatData.map(d => d.category),
      datasets: [{ data: expCatData.map(d => d.total), backgroundColor: PALETTE, borderWidth: 2, borderColor: '#0f1825' }]
    },
    options: { responsive: true, plugins: { legend: { position: 'bottom', labels: { color: '#7a8a9e', padding: 12, boxWidth: 12 } } } }
  });

  // Income doughnut
  const ctx3 = document.getElementById('chart-income-cat').getContext('2d');
  if (chartIncCat) chartIncCat.destroy();
  chartIncCat = new Chart(ctx3, {
    type: 'doughnut',
    data: {
      labels: incCatData.map(d => d.category),
      datasets: [{ data: incCatData.map(d => d.total), backgroundColor: PALETTE, borderWidth: 2, borderColor: '#0f1825' }]
    },
    options: { responsive: true, plugins: { legend: { position: 'bottom', labels: { color: '#7a8a9e', padding: 12, boxWidth: 12 } } } }
  });
}

// ── Import ────────────────────────────────────────────

async function importCSV(input) {
  const file    = input.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('file', file);

  const res  = await fetch('/api/import/csv', { method: 'POST', body: formData });
  const data = await res.json();
  const el   = document.getElementById('import-result');

  if (res.ok) {
    el.className = 'import-result success';
    el.textContent = `✓ Imported ${data.imported} transactions successfully.` +
      (data.errors.length ? ` (${data.errors.length} rows skipped)` : '');
    loadTransactions();
    loadSummary();
    loadRecent();
    renderOverviewChart();
  } else {
    el.className = 'import-result error';
    el.textContent = data.error || 'Import failed';
  }

  input.value = '';
}

const uploadZone = document.getElementById('upload-zone');
if (uploadZone) {
  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.style.borderColor = 'var(--green)'; });
  uploadZone.addEventListener('dragleave', ()  => uploadZone.style.borderColor = '');
  uploadZone.addEventListener('drop', e => {
    e.preventDefault();
    uploadZone.style.borderColor = '';
    const file = e.dataTransfer.files[0];
    if (file) {
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('csv-file');
      input.files = dt.files;
      importCSV(input);
    }
  });
}

// ── Utils ─────────────────────────────────────────────

function fmt(n)    { return parseFloat(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtDate(s){ return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
function esc(s)    { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
