/* trades.js - 交易頁邏輯（台股/美股切換、日期篩選、即時試算） */
window.currentMarket = 'TW';
window.editingId = null;
window.allTradesCache = [];

async function renderTrades() {
  currentMarket = 'TW';
  document.getElementById('t-date').value = today();
  // 預設近 7 天
  const t = today();
  const from = new Date();
  from.setDate(from.getDate() - 7);
  document.getElementById('filter-from').value = from.toISOString().slice(0, 10);
  document.getElementById('filter-to').value = t;
  // 取得設定頁匯率作為美股預設
  const s = await GET('/api/settings/');
  document.getElementById('t-exrate').value = s.usdRate || 32;

  // 檢查是否從持股頁跳轉過來
  const preset = window._tradePreset;
  if (preset) {
    window._tradePreset = null; // 清掉，避免下次進入還帶入
    switchMarket(preset.market);
    document.getElementById('t-symbol').value = preset.symbol;
    document.getElementById('t-name').value = preset.name;
    // 讓使用者注意到表單已帶入
    document.getElementById('t-shares')?.focus();
    toast(`已帶入 ${preset.symbol} ${preset.name}`);
  } else {
    switchMarket('TW');
  }
}

/* ── 市場切換 ── */
function switchMarket(market) {
  currentMarket = market;
  document.getElementById('market-tw-btn').classList.toggle('active', market === 'TW');
  document.getElementById('market-us-btn').classList.toggle('active', market === 'US');
  document.getElementById('form-title').textContent = market === 'TW' ? '新增台股交易' : '新增美股交易';
  document.getElementById('list-title').textContent = market === 'TW' ? '台股交易' : '美股交易';

  // 顯示/隱藏欄位
  document.getElementById('t-rate-group').style.display = market === 'US' ? '' : 'none';

  // 表頭
  const thead = document.getElementById('trades-thead');
  if (market === 'TW') {
    thead.innerHTML = `<tr>
      <th>日期</th><th>代號</th><th>名稱</th><th>方向</th>
      <th class="r">股數</th><th class="r">成交價</th><th class="r">金額(TWD)</th>
      <th class="r">損益</th><th class="r">報酬率</th><th></th>
    </tr>`;
  } else {
    thead.innerHTML = `<tr>
      <th>日期</th><th>代號</th><th>名稱</th><th>方向</th>
      <th class="r">股數</th><th class="r">成交價(USD)</th><th class="r">金額(USD)</th>
      <th class="r">金額(TWD)</th>
      <th class="r">損益(TWD)</th><th class="r">報酬率</th><th></th>
    </tr>`;
  }

  onDirChange();
  calcPreview();
  refreshTradeList();
}

/* ── 方向切換：顯示/隱藏證交稅 ── */
function onDirChange() {
  const dir = document.getElementById('t-dir')?.value;
  const taxGroup = document.getElementById('t-tax-group');
  if (!taxGroup) return;
  taxGroup.style.display = (currentMarket === 'TW' && dir === 'sell') ? '' : 'none';
  autoCalcFees();
  calcPreview();
}

/* ── 自動計算費用 ── */
function autoCalcFees() {
  const dir = document.getElementById('t-dir')?.value;
  const shares = parseFloat(document.getElementById('t-shares')?.value) || 0;
  const price = parseFloat(document.getElementById('t-price')?.value) || 0;
  const amount = shares * price;
  if (amount <= 0) return;

  if (currentMarket === 'TW') {
    document.getElementById('t-fee').value = Math.floor(amount * 0.001425 * 0.6);
    if (dir === 'sell') document.getElementById('t-tax').value = Math.floor(amount * 0.003);
  } else {
    // 美股：0.1% 手續費（USD）
    document.getElementById('t-fee').value = (amount * 0.001).toFixed(2);
  }
}

/* ── 即時試算 ── */
function calcPreview() {
  autoCalcFees();
  const box = document.getElementById('preview-box');
  const labelEl = document.getElementById('preview-label');
  const amountEl = document.getElementById('preview-amount');
  const detailEl = document.getElementById('preview-detail');
  const shares = parseFloat(document.getElementById('t-shares')?.value) || 0;
  const price = parseFloat(document.getElementById('t-price')?.value) || 0;
  if (shares <= 0 || price <= 0) { box.style.display = 'none'; return; }

  const dir = document.getElementById('t-dir')?.value;
  const adj = parseFloat(document.getElementById('t-adjustment')?.value) || 0;
  const gross = shares * price;

  if (currentMarket === 'TW') {
    const fee = parseFloat(document.getElementById('t-fee')?.value) || 0;
    const tax = parseFloat(document.getElementById('t-tax')?.value) || 0;
    let net, detail;
    if (dir === 'buy') {
      net = gross + fee + adj;
      detail = `${fmt(gross)} + 手續費${fmt(fee)} + 調整${fmt(adj)}`;
      labelEl.textContent = '實際支出：';
    } else {
      net = gross - fee - tax - adj;
      detail = `${fmt(gross)} - 手續費${fmt(fee)} - 證交稅${fmt(tax)} - 調整${fmt(adj)}`;
      labelEl.textContent = '實際收入：';
    }
    amountEl.textContent = 'TWD ' + fmt(Math.floor(net));
    detailEl.textContent = detail;
  } else {
    const rate = parseFloat(document.getElementById('t-exrate')?.value) || 32;
    const fee = parseFloat(document.getElementById('t-fee')?.value) || 0;
    const grossTWD = Math.floor(gross * rate);
    const feeTWD = Math.floor(fee * rate);
    const adjTWD = Math.floor(adj);
    let net, detail;
    if (dir === 'buy') {
      net = grossTWD + feeTWD + adjTWD;
      detail = `USD${fmt(gross,2)} × ${rate} + 手續費USD${fmt(fee,2)} + 調整${fmt(adjTWD)}`;
      labelEl.textContent = '實際支出：';
    } else {
      net = grossTWD - feeTWD - adjTWD;
      detail = `USD${fmt(gross,2)} × ${rate} - 手續費USD${fmt(fee,2)} - 調整${fmt(adjTWD)}`;
      labelEl.textContent = '實際收入：';
    }
    amountEl.textContent = 'TWD ' + fmt(net);
    detailEl.textContent = detail;
  }
  box.style.display = '';
}

/* ── 查詢按鈕觸發 ── */
function queryTrades() {
  const from = document.getElementById('filter-from').value;
  const to = document.getElementById('filter-to').value;
  const errEl = document.getElementById('date-range-err');
  errEl.textContent = '';
  if (from && to) {
    const diff = (new Date(to) - new Date(from)) / (1000 * 60 * 60 * 24);
    if (diff < 0) { errEl.textContent = '結束日期不能早於開始日期'; return; }
    if (diff > 365) { errEl.textContent = '日期區間不能超過 365 天'; return; }
  }
  refreshTradeList();
}

/* ── 損益計算 ── */
function calcSellPnl(allTrades, sellTrade) {
  const map = {};
  const sorted = [...allTrades].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const t of sorted) {
    if (t.id === sellTrade.id) break;
    const k = t.symbol;
    if (!map[k]) map[k] = { shares: 0, totalCost: 0 };
    const h = map[k];
    if (t.dir === 'buy') {
      h.totalCost += t.shares * t.price + (t.fee || 0) + (t.adjustment || 0);
      h.shares += t.shares;
    } else {
      const avg = h.shares > 0 ? h.totalCost / h.shares : 0;
      h.totalCost = Math.max(0, h.totalCost - avg * t.shares);
      h.shares = Math.max(0, h.shares - t.shares);
    }
  }
  const h = map[sellTrade.symbol];
  if (!h || h.shares <= 0) return null;
  const avg = h.totalCost / h.shares;
  const cost = avg * sellTrade.shares;

  if (sellTrade.market === 'TW') {
    const sellAmt = sellTrade.shares * sellTrade.price;
    const pnl = sellAmt - cost - (sellTrade.fee || 0) - (sellTrade.tax || 0) - (sellTrade.adjustment || 0);
    return { pnl: Math.round(pnl), pct: (cost > 0 ? pnl / cost * 100 : 0).toFixed(2) };
  } else {
    const rate = sellTrade.exRate || 32;
    const sellAmtTWD = Math.floor(sellTrade.shares * sellTrade.price * rate);
    const costTWD = cost * rate;
    const adj = Math.floor((sellTrade.adjustment || 0));
    const pnl = sellAmtTWD - costTWD - adj;
    return { pnl: Math.round(pnl), pct: (costTWD > 0 ? pnl / costTWD * 100 : 0).toFixed(2) };
  }
}

/* ── 列表渲染 ── */
async function refreshTradeList() {
  const from = document.getElementById('filter-from').value;
  const to = document.getElementById('filter-to').value;
  let url = `/api/trades/?market=${currentMarket}`;
  if (from) url += `&from=${from}`;
  if (to) url += `&to=${to}`;

  const [trades, allTrades] = await Promise.all([
    GET(url),
    GET(`/api/trades/all?market=${currentMarket}`)
  ]);
  allTradesCache = allTrades;

  const tbody = document.getElementById('trades-body');
  if (!trades.length) {
    const cols = currentMarket === 'TW' ? 14 : 14;
    tbody.innerHTML = `<tr><td colspan="${cols}"><div class="empty-state"><i class="fa-solid fa-inbox"></i>此期間無交易紀錄</div></td></tr>`;
    return;
  }

  tbody.innerHTML = trades.map(t => {
    const amount = t.shares * t.price;
    const fee = t.fee || 0;
    const tax = t.tax || 0;
    const adj = t.adjustment || 0;
    let pnlHtml = '—', pctHtml = '—';
    if (t.dir === 'sell') {
      const result = calcSellPnl(allTradesCache, t);
      if (result) {
        const cls = result.pnl >= 0 ? 'pos' : 'neg';
        const sign = result.pnl >= 0 ? '+' : '';
        pnlHtml = `<span class="${cls}">${sign}${fmt(result.pnl)}</span>`;
        pctHtml = `<span class="${cls}">${sign}${result.pct}%</span>`;
      }
    }

    const dirBadge = `<span class="badge ${t.dir==='buy'?'badge-buy':'badge-sell'}">${t.dir==='buy'?'買入':'賣出'}</span>`;
    const editBtn = `<button class="btn btn-xs" onclick="openEditModal(${t.id})" title="編輯"><i class="fa-solid fa-pen"></i></button>`;
    const delBtn = `<button class="btn btn-xs btn-danger" onclick="deleteTrade(${t.id})" title="刪除"><i class="fa-solid fa-trash"></i></button>`;
    const actionBtns = `<div style="display:flex;gap:4px">${editBtn}${delBtn}</div>`;

    if (currentMarket === 'TW') {
      return `<tr>
        <td>${t.date}</td>
        <td><strong>${t.symbol}</strong></td><td>${t.name}</td>
        <td>${dirBadge}</td>
        <td class="r">${fmt(t.shares,0)}</td>
        <td class="r">${fmt(t.price,2)}</td>
        <td class="r">${fmt(amount,0)}</td>
        <td class="r">${pnlHtml}</td>
        <td class="r">${pctHtml}</td>
        <td>${actionBtns}</td>
      </tr>`;
    } else {
      const rate = t.exRate || 32;
      const amtTWD = Math.floor(amount * rate);
      const adjTWD = Math.floor(adj);
      return `<tr>
        <td>${t.date}</td>
        <td><strong>${t.symbol}</strong></td><td>${t.name}</td>
        <td>${dirBadge}</td>
        <td class="r">${fmt(t.shares,4)}</td>
        <td class="r">${fmt(t.price,2)}</td>
        <td class="r">${fmt(amount,2)}</td>
        <td class="r">${fmt(amtTWD,0)}</td>
        <td class="r">${pnlHtml}</td>
        <td class="r">${pctHtml}</td>
        <td>${actionBtns}</td>
      </tr>`;
    }
  }).join('');
}

/* ── 新增 ── */
async function addTrade() {
  const dir = document.getElementById('t-dir').value;
  const body = {
    date:       document.getElementById('t-date').value,
    market:     currentMarket,
    symbol:     document.getElementById('t-symbol').value.trim(),
    name:       document.getElementById('t-name').value.trim(),
    dir,
    shares:     document.getElementById('t-shares').value,
    price:      document.getElementById('t-price').value,
    fee:        document.getElementById('t-fee').value || 0,
    tax:        (currentMarket==='TW'&&dir==='sell') ? (document.getElementById('t-tax').value||0) : 0,
    adjustment: document.getElementById('t-adjustment').value||0,
    exRate:     currentMarket==='US' ? (document.getElementById('t-exrate').value||32) : 0,
    note:       document.getElementById('t-note').value.trim()
  };
  const msg = document.getElementById('trade-msg');
  const res = await POST('/api/trades/', body);
  if (res.error) { msg.textContent = res.error; msg.className='msg err'; return; }
  msg.textContent = `✓ 已新增 ${res.trade.symbol} ${res.trade.dir==='buy'?'買入':'賣出'}`;
  msg.className = 'msg ok';
  setTimeout(() => msg.textContent='', 3000);
  ['t-symbol','t-name','t-shares','t-price','t-fee','t-tax','t-adjustment','t-note'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.value='';
  });
  document.getElementById('t-date').value = today();
  document.getElementById('preview-box').style.display = 'none';
  refreshTradeList();
}

/* ── 刪除 ── */
async function deleteTrade(id) {
  if (!confirm('確定要刪除這筆交易？')) return;
  await DELETE(`/api/trades/${id}`);
  toast('交易已刪除');
  refreshTradeList();
}

/* ── 編輯彈窗 ── */
function openEditModal(id) {
  const t = allTradesCache.find(x => x.id === id);
  if (!t) return;
  editingId = id;
  document.getElementById('e-date').value = t.date;
  document.getElementById('e-dir').value = t.dir;
  document.getElementById('e-symbol').value = t.symbol;
  document.getElementById('e-name').value = t.name;
  document.getElementById('e-shares').value = t.shares;
  document.getElementById('e-price').value = t.price;
  document.getElementById('e-fee').value = t.fee||0;
  document.getElementById('e-tax').value = t.tax||0;
  document.getElementById('e-adjustment').value = t.adjustment||0;
  document.getElementById('e-exrate').value = t.exRate||32;
  document.getElementById('e-note').value = t.note||'';

  // 根據市場顯示對應欄位
  document.getElementById('e-rate-group').style.display = t.market === 'US' ? '' : 'none';
  onEditDirChange(t.market);

  document.getElementById('edit-modal').style.display = 'flex';
}

function closeEditModal() {
  document.getElementById('edit-modal').style.display = 'none';
  editingId = null;
}

function onEditDirChange(market) {
  const dir = document.getElementById('e-dir')?.value;
  const taxGroup = document.getElementById('e-tax-group');
  const t = allTradesCache.find(x => x.id === editingId);
  const m = market || (t ? t.market : currentMarket);
  // 只有台股賣出才顯示證交稅
  if (taxGroup) taxGroup.style.display = (m === 'TW' && dir === 'sell') ? '' : 'none';
}

async function saveEdit() {
  if (!editingId) return;
  const t = allTradesCache.find(x => x.id === editingId);
  const market = t ? t.market : currentMarket;
  const dir = document.getElementById('e-dir').value;
  const body = {
    date:       document.getElementById('e-date').value,
    market,
    symbol:     document.getElementById('e-symbol').value.trim(),
    name:       document.getElementById('e-name').value.trim(),
    dir,
    shares:     document.getElementById('e-shares').value,
    price:      document.getElementById('e-price').value,
    fee:        market==='TW'?(document.getElementById('e-fee').value||0):0,
    tax:        (market==='TW'&&dir==='sell')?(document.getElementById('e-tax').value||0):0,
    adjustment: document.getElementById('e-adjustment').value||0,
    exRate:     market==='US'?(document.getElementById('e-exrate').value||32):0,
    note:       document.getElementById('e-note').value.trim()
  };
  const res = await fetch(`/api/trades/${editingId}`, {
    method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await res.json();
  if (data.error) { toast('儲存失敗：'+data.error); return; }
  toast('交易已更新'); closeEditModal(); refreshTradeList();
}

document.addEventListener('click', e => {
  const modal = document.getElementById('edit-modal');
  if (modal && e.target===modal) closeEditModal();
});
