/* ================================================================
   futures_trades.js - 期貨交易紀錄
   ================================================================ */

let ftEditId = null;
let ftAllTrades = [];

// 合約類型對應乘數
const CONTRACT_MULTIPLIER = {
  large_stock: 2000,
  small_stock: 100,
  tx:          200,
  mtx:         50,
  imtx:        10,
};

const CONTRACT_LABEL = {
  large_stock: '大股期',
  small_stock: '小股期',
  tx:          '大台指',
  mtx:         '小台指',
  imtx:        '微台指',
};

function ftGetMultiplier() {
  const ct = document.getElementById('ft-contract-type')?.value || 'large_stock';
  return CONTRACT_MULTIPLIER[ct] || 2000;
}

async function renderFuturesTrades() {
  const d = document.getElementById('ft-date');
  if (d && !d.value) d.value = today();
  await ftLoadTrades();
}

// ── 即時試算 ──
function ftCalcPreview() {
  const lots  = parseFloat(document.getElementById('ft-lots')?.value)  || 0;
  const price = parseFloat(document.getElementById('ft-price')?.value) || 0;
  const fee   = parseFloat(document.getElementById('ft-fee')?.value)   || 0;
  const tax   = parseFloat(document.getElementById('ft-tax')?.value)   || 0;
  const box   = document.getElementById('ft-preview');
  if (!box) return;

  if (!lots || !price) { box.style.display = 'none'; return; }

  const multiplier  = ftGetMultiplier();
  const contractVal = lots * price * multiplier;
  const action = document.getElementById('ft-action')?.value;
  const isSell = action === 'sell' || action === 'reduce';

  box.style.display = 'block';
  document.getElementById('ft-preview-label').textContent = '合約總值：';
  document.getElementById('ft-preview-amount').textContent = fmt(contractVal);
  document.getElementById('ft-preview-detail').textContent =
    `手續費 ${fmt(fee)}${isSell ? `　期交稅 ${fmt(tax)}` : ''}　合計費用 ${fmt(fee + tax)}`;
}

// ── 新增交易 ──
async function ftAddTrade() {
  const body = {
    date:          document.getElementById('ft-date')?.value,
    symbol:        document.getElementById('ft-symbol')?.value?.trim(),
    contract_type: document.getElementById('ft-contract-type')?.value || 'large_stock',
    action:        document.getElementById('ft-action')?.value,
    lots:          document.getElementById('ft-lots')?.value,
    price:         document.getElementById('ft-price')?.value,
    fee:           document.getElementById('ft-fee')?.value   || 0,
    tax:           document.getElementById('ft-tax')?.value   || 0,
    note:          document.getElementById('ft-note')?.value  || '',
  };

  const msg = document.getElementById('ft-msg');
  if (!body.date || !body.symbol || !body.lots || !body.price) {
    if (msg) { msg.textContent = '請填寫日期、標的、口數、成交價'; msg.style.color = 'var(--red)'; }
    return;
  }

  try {
    await POST('/api/futures_trades/', body);
    if (msg) { msg.textContent = '✓ 新增成功'; msg.style.color = 'var(--green)'; }
    ['ft-symbol','ft-lots','ft-price','ft-fee','ft-tax','ft-note'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    document.getElementById('ft-preview').style.display = 'none';
    await ftLoadTrades();
  } catch(e) {
    if (msg) { msg.textContent = '新增失敗'; msg.style.color = 'var(--red)'; }
  }
}

// ── 載入交易列表 ──
async function ftLoadTrades() {
  try {
    ftAllTrades = await GET('/api/futures_trades/');
    ftRenderTable(ftAllTrades);
  } catch(e) {
    document.getElementById('ft-trades-body').innerHTML =
      '<tr><td colspan="12" style="text-align:center;color:var(--text3)">載入失敗</td></tr>';
  }
}

// ── 查詢篩選 ──
async function ftQueryTrades() {
  const from = document.getElementById('ft-filter-from')?.value;
  const to   = document.getElementById('ft-filter-to')?.value;
  let url = '/api/futures_trades/?';
  if (from) url += `from=${from}&`;
  if (to)   url += `to=${to}&`;
  try {
    const trades = await GET(url);
    ftRenderTable(trades);
  } catch(e) {}
}

// ── 渲染表格 ──
function ftRenderTable(trades) {
  const body = document.getElementById('ft-trades-body');
  if (!body) return;

  const pnlMap = ftCalcPnl(ftAllTrades);

  if (!trades.length) {
    body.innerHTML = '<tr><td colspan="12" style="text-align:center;color:var(--text3);padding:20px">尚無交易紀錄</td></tr>';
    return;
  }

  const actionLabel = { buy:'買進', add:'加碼', reduce:'減碼', sell:'賣出' };
  const actionClass = { buy:'pos', add:'pos', reduce:'neg', sell:'neg' };

  body.innerHTML = trades.map(t => {
    const ct         = t.contract_type || 'large_stock';
    const multiplier = CONTRACT_MULTIPLIER[ct] || 2000;
    const contractVal = t.lots * t.price * multiplier;
    const pnl = pnlMap[t.id];
    const pnlHtml = pnl !== undefined
      ? `<span class="${pnl >= 0 ? 'pos' : 'neg'}">${pnl >= 0 ? '+' : ''}${fmt(pnl)}</span>`
      : '—';

    return `<tr>
      <td>${t.date}</td>
      <td>${t.symbol}</td>
      <td style="color:var(--text2);font-size:11px">${CONTRACT_LABEL[ct] || ct}</td>
      <td><span class="${actionClass[t.action] || ''}">${actionLabel[t.action] || t.action}</span></td>
      <td class="r">${t.lots} 口</td>
      <td class="r">${fmt(t.price, 2)}</td>
      <td class="r">${fmt(contractVal)}</td>
      <td class="r">${fmt(t.fee)}</td>
      <td class="r">${fmt(t.tax)}</td>
      <td class="r">${pnlHtml}</td>
      <td>${t.note || '—'}</td>
      <td>
        <button class="btn btn-sm" onclick="ftOpenEdit(${t.id})"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-sm btn-danger" onclick="ftDelete(${t.id})" style="margin-left:4px"><i class="fa-solid fa-trash"></i></button>
      </td>
    </tr>`;
  }).join('');
}

// ── 計算各筆損益 ──
function ftCalcPnl(trades) {
  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const map = {};
  const pnlMap = {};

  for (const t of sorted) {
    const ct         = t.contract_type || 'large_stock';
    const multiplier = CONTRACT_MULTIPLIER[ct] || 2000;
    const key        = `${t.symbol}_${ct}`;

    if (!map[key]) map[key] = { lots: 0, totalCost: 0 };
    const h   = map[key];
    const fee = t.fee || 0;
    const tax = t.tax || 0;

    if (t.action === 'buy' || t.action === 'add') {
      h.totalCost += t.lots * t.price + fee;
      h.lots += t.lots;
    } else {
      const avg = h.lots > 0 ? h.totalCost / h.lots : 0;
      pnlMap[t.id] = (t.price - avg) * t.lots * multiplier - fee - tax;
      h.totalCost = Math.max(0, h.totalCost - avg * t.lots);
      h.lots = Math.max(0, h.lots - t.lots);
    }
  }
  return pnlMap;
}

// ── 編輯 ──
function ftOpenEdit(id) {
  const t = ftAllTrades.find(t => t.id === id);
  if (!t) return;
  ftEditId = id;
  document.getElementById('fe-date').value          = t.date;
  document.getElementById('fe-symbol').value        = t.symbol;
  document.getElementById('fe-contract-type').value = t.contract_type || 'large_stock';
  document.getElementById('fe-action').value        = t.action;
  document.getElementById('fe-lots').value          = t.lots;
  document.getElementById('fe-price').value         = t.price;
  document.getElementById('fe-fee').value           = t.fee   || 0;
  document.getElementById('fe-tax').value           = t.tax   || 0;
  document.getElementById('fe-note').value          = t.note  || '';
  document.getElementById('ft-edit-modal').style.display = 'flex';
}

function ftCloseModal() {
  document.getElementById('ft-edit-modal').style.display = 'none';
  ftEditId = null;
}

async function ftSaveEdit() {
  if (!ftEditId) return;
  const body = {
    date:          document.getElementById('fe-date')?.value,
    symbol:        document.getElementById('fe-symbol')?.value,
    contract_type: document.getElementById('fe-contract-type')?.value || 'large_stock',
    action:        document.getElementById('fe-action')?.value,
    lots:          document.getElementById('fe-lots')?.value,
    price:         document.getElementById('fe-price')?.value,
    fee:           document.getElementById('fe-fee')?.value   || 0,
    tax:           document.getElementById('fe-tax')?.value   || 0,
    note:          document.getElementById('fe-note')?.value  || '',
  };
  try {
    await PUT(`/api/futures_trades/${ftEditId}`, body);
    ftCloseModal();
    await ftLoadTrades();
  } catch(e) { alert('儲存失敗'); }
}

// ── 刪除 ──
async function ftDelete(id) {
  if (!confirm('確定刪除這筆交易？')) return;
  try {
    await DELETE(`/api/futures_trades/${id}`);
    await ftLoadTrades();
  } catch(e) { alert('刪除失敗'); }
}
