/* capital.js - 資金成分頁邏輯 */

let pledgeRows     = [];  // [{ amount, rate, due, collapsed }]
let collateralRows = [];  // [{ name, amount, shares, collapsed }]
let marginRows     = [];  // [{ amount, rate, collapsed }]

async function renderCapital() {
  try {
    const saved = await GET('/api/settings/capital');
    if (saved && !saved.error) {
      pledgeRows     = (saved.pledgeRows     || []).map(r => ({ ...r, collapsed: true }));
      collateralRows = (saved.collateralRows || []).map(r => ({ ...r, collapsed: true, currentPrice: r.currentPrice || 0 }));
      marginRows     = (saved.marginRows     || []).map(r => ({ ...r, collapsed: true }));
    }
  } catch {}
  if (!pledgeRows.length)     pledgeRows     = [{ amount: '', rate: '', due: '', collapsed: false }];
  if (!collateralRows.length) collateralRows = [];
  if (!marginRows.length)     marginRows     = [{ amount: '', rate: '', collapsed: false }];
  renderPledgeRows();
  renderCollateralRows();
  renderMarginRows();
  await calcCapital();
}

/* ── 質押列 ── */
function renderPledgeRows() {
  document.getElementById('pledge-rows').innerHTML = pledgeRows.map((r, i) => {
    const amt  = parseFloat(r.amount) || 0;
    const rate = parseFloat(r.rate)   || 0;
    const interest = amt > 0 ? Math.round(amt * rate / 100) : 0;
    const summary = amt > 0
      ? `${fmt(amt)} ｜ ${rate.toFixed(2)}% ｜ 到期 ${r.due || '—'} ｜ 年息 ${fmt(interest)}`
      : '（未填寫）';

    if (r.collapsed && amt > 0) {
      return `
        <div style="border-top:1px solid var(--border);padding:8px 0;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:13px;color:var(--text2)">${summary}</span>
          <div style="display:flex;gap:6px">
            <button class="btn btn-xs" onclick="togglePledge(${i})"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removePledgeRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }
    return `
      <div style="border-top:1px solid var(--border);padding:8px 0 4px">
        <div class="form-group" style="margin-bottom:6px">
          <label>借款金額（TWD）</label>
          <input type="number" placeholder="0" value="${r.amount}"
            oninput="pledgeRows[${i}].amount=this.value;calcCapital()">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:end">
          <div class="form-group" style="margin:0">
            <label>年利率（%）</label>
            <input type="number" step="0.01" placeholder="0.00" value="${r.rate}"
              oninput="pledgeRows[${i}].rate=this.value;calcCapital()">
          </div>
          <div class="form-group" style="margin:0">
            <label>到期日</label>
            <input type="date" value="${r.due}"
              oninput="pledgeRows[${i}].due=this.value;calcCapital()">
          </div>
          <div style="display:flex;gap:6px;margin-bottom:2px">
            <button class="btn btn-xs" onclick="togglePledge(${i})"><i class="fa-solid fa-chevron-up"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removePledgeRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function togglePledge(i) {
  pledgeRows[i].collapsed = !pledgeRows[i].collapsed;
  renderPledgeRows();
}

function addPledgeRow() {
  pledgeRows.forEach((r, i) => { if (parseFloat(r.amount) > 0) pledgeRows[i].collapsed = true; });
  pledgeRows.push({ amount: '', rate: '', due: '', collapsed: false });
  renderPledgeRows();
}

function removePledgeRow(i) {
  pledgeRows.splice(i, 1);
  if (!pledgeRows.length) pledgeRows = [{ amount: '', rate: '', due: '', collapsed: false }];
  renderPledgeRows();
  calcCapital();
}

/* ── 擔保品列 ── */
let _holdingsCache = []; // 快取持股資料供擔保品使用

async function ensureHoldingsCache() {
  if (!_holdingsCache.length) {
    _holdingsCache = await GET('/api/holdings/');
  }
}

async function lookupCollateral(i) {
  await ensureHoldingsCache();
  const symbol = collateralRows[i].symbol?.trim();
  if (!symbol) return;
  const h = _holdingsCache.find(h => h.symbol === symbol);
  if (h) {
    collateralRows[i].name         = h.name;
    collateralRows[i].currentPrice = h.currentPrice;
  } else {
    collateralRows[i].name         = '查無此持股';
    collateralRows[i].currentPrice = 0;
  }
  renderCollateralRows();
  calcCapital();
}

function renderCollateralRows() {
  const container = document.getElementById('collateral-rows');
  if (!collateralRows.length) { container.innerHTML = ''; return; }
  container.innerHTML = collateralRows.map((r, i) => {
    const price  = parseFloat(r.currentPrice) || 0;
    const shares = parseFloat(r.shares)       || 0;
    const mktVal = Math.round(price * shares);
    const name   = r.name   || '—';
    const symbol = r.symbol || '—';
    const summary = mktVal > 0
      ? `${name}（${symbol}）｜ ${shares} 股 ｜ 市值 ${fmt(mktVal)}`
      : '（未填寫）';

    if (r.collapsed && mktVal > 0) {
      return `
        <div style="border-top:1px solid var(--border);padding:8px 0;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:13px;color:var(--text2)">${summary}</span>
          <div style="display:flex;gap:6px">
            <button class="btn btn-xs" onclick="toggleCollateral(${i})"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removeCollateralRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }
    if (mktVal > 0 || !r.collapsed) {
      return `
      <div style="border-top:1px solid var(--border);padding:8px 0 4px">
        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:end">
          <div class="form-group" style="margin:0">
            <label>股票代號</label>
            <input type="text" placeholder="如：2330" value="${r.symbol || ''}"
              oninput="collateralRows[${i}].symbol=this.value"
              onblur="lookupCollateral(${i})">
          </div>
          <div class="form-group" style="margin:0">
            <label>名稱</label>
            <input type="text" readonly value="${r.name || ''}"
              style="background:var(--bg2);color:var(--text2);cursor:default">
          </div>
          <div style="display:flex;gap:6px;margin-bottom:2px">
            <button class="btn btn-xs" onclick="toggleCollateral(${i})"><i class="fa-solid fa-chevron-up"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removeCollateralRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">
          <div class="form-group" style="margin:0">
            <label>擔保股數</label>
            <input type="number" placeholder="0" value="${r.shares || ''}"
              oninput="collateralRows[${i}].shares=this.value;calcCapital()">
          </div>
          <div class="form-group" style="margin:0">
            <label>擔保市值（自動）</label>
            <input type="text" readonly value="${mktVal > 0 ? fmt(mktVal) : '—'}"
              style="background:var(--bg2);color:var(--text2);cursor:default">
          </div>
        </div>
      </div>`;
    }
    return '';
  }).join('');
}

function toggleCollateral(i) {
  collateralRows[i].collapsed = !collateralRows[i].collapsed;
  renderCollateralRows();
}

function addCollateralRow() {
  collateralRows.forEach((r, i) => {
    const mktVal = (parseFloat(r.currentPrice) || 0) * (parseFloat(r.shares) || 0);
    if (mktVal > 0) collateralRows[i].collapsed = true;
  });
  collateralRows.push({ symbol: '', name: '', shares: '', currentPrice: 0, collapsed: false });
  renderCollateralRows();
}

function removeCollateralRow(i) {
  collateralRows.splice(i, 1);
  renderCollateralRows();
  calcCapital();
}

/* ── 融資列 ── */
function renderMarginRows() {
  document.getElementById('margin-rows').innerHTML = marginRows.map((r, i) => {
    const amt  = parseFloat(r.amount) || 0;
    const rate = parseFloat(r.rate)   || 0;
    const interest = amt > 0 ? Math.round(amt * rate / 100) : 0;
    const summary = `${fmt(amt)} ｜ ${rate.toFixed(2)}% ｜ 年息 ${fmt(interest)}`;

    if (amt === 0 && r.collapsed) return ''; // 無資料且折疊才隱藏
    if (r.collapsed && amt > 0) {
      return `
        <div style="border-top:1px solid var(--border);padding:8px 0;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:13px;color:var(--text2)">${summary}</span>
          <div style="display:flex;gap:6px">
            <button class="btn btn-xs" onclick="toggleMargin(${i})"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removeMarginRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }
    return `
      <div style="border-top:1px solid var(--border);padding:8px 0 4px">
        <div class="form-group" style="margin-bottom:6px">
          <label>融資金額（TWD）</label>
          <input type="number" placeholder="0" value="${r.amount}"
            oninput="marginRows[${i}].amount=this.value;calcCapital()">
        </div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end">
          <div class="form-group" style="margin:0">
            <label>年利率（%）</label>
            <input type="number" step="0.01" placeholder="0.00" value="${r.rate}"
              oninput="marginRows[${i}].rate=this.value;calcCapital()">
          </div>
          <div style="display:flex;gap:6px;margin-bottom:2px">
            <button class="btn btn-xs" onclick="toggleMargin(${i})"><i class="fa-solid fa-chevron-up"></i></button>
            <button class="btn btn-xs btn-danger" onclick="removeMarginRow(${i})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function toggleMargin(i) {
  marginRows[i].collapsed = !marginRows[i].collapsed;
  renderMarginRows();
}

function addMarginRow() {
  marginRows.forEach((r, i) => { if (parseFloat(r.amount) > 0) marginRows[i].collapsed = true; });
  marginRows.push({ amount: '', rate: '', collapsed: false });
  renderMarginRows();
}

function removeMarginRow(i) {
  marginRows.splice(i, 1);
  if (!marginRows.length) marginRows = [{ amount: '', rate: '', collapsed: false }];
  renderMarginRows();
  calcCapital();
}

/* ── 計算 ── */
async function calcCapital() {
  const summary = await GET('/api/holdings/summary');
  const totalValue = summary.totalVal || 0;
  const totalAsset = summary.totalAsset || 0;

  let totalPledge = 0, totalPledgeInterest = 0;
  pledgeRows.forEach(r => {
    const amt  = parseFloat(r.amount) || 0;
    const rate = parseFloat(r.rate)   || 0;
    totalPledge += amt;
    totalPledgeInterest += amt * rate / 100;
  });

  // 擔保品加總
  let totalCollateral = 0;
  collateralRows.forEach(r => {
    totalCollateral += (parseFloat(r.currentPrice) || 0) * (parseFloat(r.shares) || 0);
  });

  let totalMargin = 0, totalMarginInterest = 0;
  marginRows.forEach(r => {
    const amt  = parseFloat(r.amount) || 0;
    const rate = parseFloat(r.rate)   || 0;
    totalMargin += amt;
    totalMarginInterest += amt * rate / 100;
  });

  const ownFund      = totalAsset - totalPledge - totalMargin;
  const leverage     = totalAsset > 0 && ownFund > 0 ? totalAsset / ownFund : null;
  const pledgeRatio  = totalPledge > 0 && totalCollateral > 0 ? (totalCollateral / totalPledge * 100) : null;
  const marginRatio  = totalMargin > 0 ? (totalValue / totalMargin * 100) : null;
  const totalInterest = totalPledgeInterest + totalMarginInterest;

  document.getElementById('c-total-value').textContent     = fmt(totalAsset);
  document.getElementById('c-pledge-disp').textContent     = totalPledge > 0 ? `-${fmt(totalPledge)}` : '—';
  document.getElementById('c-margin-disp').textContent     = totalMargin > 0 ? `-${fmt(totalMargin)}` : '—';

  const ownEl = document.getElementById('c-own-disp');
  ownEl.textContent = fmt(Math.abs(ownFund)) + (ownFund < 0 ? '（借款超過市值！）' : '');
  ownEl.className   = 'r ' + (ownFund < 0 ? 'neg' : ownFund === 0 ? 'neu' : 'pos');

  document.getElementById('c-leverage').textContent       = leverage ? `${leverage.toFixed(2)}x` : '—';

  const pledgeRatioEl = document.getElementById('c-pledge-ratio');
  if (pledgeRatio !== null) {
    pledgeRatioEl.textContent = `${pledgeRatio.toFixed(2)}%`;
    pledgeRatioEl.className   = pledgeRatio < 130 ? 'r neg' : pledgeRatio < 166 ? 'r' : 'r pos';
  } else {
    pledgeRatioEl.textContent = totalPledge > 0 ? '未設擔保品' : '—';
    pledgeRatioEl.className   = totalPledge > 0 ? 'r' : 'r';
  }
  document.getElementById('c-pledge-interest').textContent = totalPledgeInterest > 0 ? fmt(Math.round(totalPledgeInterest)) : '—';
  document.getElementById('c-margin-interest').textContent = totalMarginInterest > 0 ? fmt(Math.round(totalMarginInterest)) : '—';
  document.getElementById('c-total-interest').textContent  = totalInterest > 0 ? fmt(Math.round(totalInterest)) : '—';

  const ratioEl = document.getElementById('c-margin-ratio');
  if (marginRatio !== null) {
    ratioEl.textContent = `${marginRatio.toFixed(1)}%`;
    ratioEl.className   = marginRatio < 130 ? 'r neg' : marginRatio < 166 ? 'r' : 'r pos';
  } else {
    ratioEl.textContent = '—';
    ratioEl.className   = 'r';
  }

  renderCapitalChart(ownFund, totalPledge, totalMargin, totalAsset);
}

/* ── 圓柱圖 ── */
function renderCapitalChart(own, pledge, margin, total) {
  if (charts['capital']) charts['capital'].destroy();
  const ctx = document.getElementById('capitalChart')?.getContext('2d');
  if (!ctx) return;

  const { text } = chartColors();
  const ownDisplay = own < 0 ? 0 : own;
  const data   = [ownDisplay, pledge, margin];
  const labels = ['自有資金', '質押借款', '融資借款'];
  const colors = ['#2563eb', '#d97706', '#dc2626'];

  charts['capital'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['資金組成'],
      datasets: labels.map((label, i) => ({
        label,
        data: [data[i]],
        backgroundColor: colors[i],
        borderRadius: 4,
        borderSkipped: false,
      }))
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}：${fmt(ctx.raw)}（${total > 0 ? (ctx.raw / total * 100).toFixed(1) : 0}%）`
          }
        }
      },
      scales: {
        x: { stacked: true, ticks: { color: text }, grid: { display: false } },
        y: { stacked: true, ticks: { color: text, callback: v => fmt(v) }, grid: { color: 'rgba(128,128,128,0.1)' } }
      }
    }
  });

  const chartTotal = ownDisplay + pledge + margin;
  const legend = document.getElementById('c-chart-legend');
  legend.innerHTML = labels.map((l, i) => `
    <div style="margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:2px">
        <span style="width:14px;height:14px;border-radius:3px;background:${colors[i]};display:inline-block;flex-shrink:0"></span>
        <span style="color:var(--text2);font-size:12px">${l}</span>
      </div>
      <div style="margin-left:22px">
        <span style="font-size:15px;font-weight:600">${fmt(data[i])}</span>
        <span style="color:var(--text3);font-size:12px;margin-left:4px">${chartTotal > 0 ? (data[i]/chartTotal*100).toFixed(1) : 0}%</span>
      </div>
    </div>
  `).join('');

  // 自有資金為負時加警示
  if (own < 0) {
    legend.innerHTML += `<div style="color:var(--red);font-size:12px;margin-top:4px"><i class="fa-solid fa-triangle-exclamation"></i> 借款超過持股市值</div>`;
  }
}

/* ── 儲存 ── */
async function saveCapital() {
  const body = {
    pledgeRows: pledgeRows.map(r => ({
      amount: parseFloat(r.amount) || 0,
      rate:   parseFloat(r.rate)   || 0,
      due:    r.due || ''
    })),
    collateralRows: collateralRows.map(r => ({
      symbol:       r.symbol || '',
      name:         r.name   || '',
      shares:       parseFloat(r.shares)       || 0,
      currentPrice: parseFloat(r.currentPrice) || 0,
    })),
    marginRows: marginRows.map(r => ({
      amount: parseFloat(r.amount) || 0,
      rate:   parseFloat(r.rate)   || 0,
    }))
  };
  await POST('/api/settings/capital', body);
  pledgeRows.forEach((r, i)     => { if (parseFloat(r.amount) > 0) pledgeRows[i].collapsed     = true; });
  collateralRows.forEach((r, i) => {
    const mktVal = (parseFloat(r.currentPrice) || 0) * (parseFloat(r.shares) || 0);
    if (mktVal > 0) collateralRows[i].collapsed = true;
  });
  marginRows.forEach((r, i)     => { if (parseFloat(r.amount) > 0) marginRows[i].collapsed     = true; });
  renderPledgeRows();
  renderCollateralRows();
  renderMarginRows();
  toast('設定已儲存');
}
