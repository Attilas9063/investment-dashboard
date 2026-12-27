/* ================================================================
   overview.js - 總覽頁邏輯
   ================================================================ */

let pieMode = 'cost';
let overviewData = null;

async function renderOverview() {
  document.getElementById('overview-date').textContent =
    new Date().toLocaleDateString('zh-TW', { year:'numeric', month:'long', day:'numeric', weekday:'long' });

  const [summary, trades] = await Promise.all([
    GET('/api/holdings/summary'),
    GET('/api/trades/')
  ]);
  overviewData = summary;

  renderMetrics(summary);
  renderPieChart(summary);
  renderMiniLine();
  renderRecentTrades(trades.slice(0, 10));

  // 更新股價狀態
  const lastUpdate = summary.lastPriceUpdate;
  if (lastUpdate) setPriceStatus('ok', '上次更新：' + lastUpdate);
}

function renderMetrics(s) {
  // 台股賣出成本（固定0.1425%+0.3%，不打折）
  const TW_SELL_RATE = (0.1425 + 0.3) / 100;
  // 美股賣出成本（0.1%）
  const US_SELL_RATE = 0.1 / 100;
  const sellCost = (s.twVal || 0) * TW_SELL_RATE + (s.usValTWD || 0) * US_SELL_RATE;
  const adjPnl   = (s.unrealizedPnl || 0) - sellCost;
  const adjPct   = s.totalCost > 0 ? adjPnl / s.totalCost * 100 : 0;
  const grid = document.getElementById('overview-metrics');
  grid.innerHTML = `
    <div class="metric">
      <div class="metric-label">總資產（TWD）</div>
      <div class="metric-value">${fmt(s.totalAsset)}</div>
      <div class="metric-sub neu">股票 + 現金</div>
    </div>
    <div class="metric">
      <div class="metric-label">台股市值（TWD）</div>
      <div class="metric-value">${fmt(s.twVal)}</div>
      <div class="metric-sub ${pnlClass(s.twVal - s.twCost - sellCost)}">${fmtPct(s.twCost > 0 ? (s.twVal - s.twCost - sellCost) / s.twCost * 100 : 0)}</div>
    </div>
    <div class="metric">
      <div class="metric-label">美股市值（TWD）</div>
      <div class="metric-value">${fmt(s.usValTWD)}</div>
      <div class="metric-sub ${pnlClass(s.usValTWD - s.usCostTWD - (s.usValTWD||0)*US_SELL_RATE)}">${fmtPct(s.usCostTWD > 0 ? (s.usValTWD - s.usCostTWD - (s.usValTWD||0)*US_SELL_RATE) / s.usCostTWD * 100 : 0)}</div>
    </div>
    <div class="metric">
      <div class="metric-label">未實現損益（TWD）</div>
      <div class="metric-value ${pnlClass(adjPnl)}">${adjPnl >= 0 ? '+' : ''}${fmt(adjPnl)}</div>
      <div class="metric-sub ${pnlClass(adjPnl)}">${fmtPct(adjPct)}</div>
    </div>
    <div class="metric">
      <div class="metric-label">已實現損益（TWD）</div>
      <div class="metric-value ${pnlClass(s.realizedPnl)}">${s.realizedPnl >= 0 ? '+' : ''}${fmt(s.realizedPnl)}</div>
      <div class="metric-sub neu">歷史累計</div>
    </div>
    <div class="metric">
      <div class="metric-label">現金部位（TWD）</div>
      <div class="metric-value ${s.cashBalance < 0 ? 'neg' : ''}">${fmt(s.cashBalance)}</div>
      <div class="metric-sub neu">可用現金</div>
    </div>
    <div class="metric">
      <div class="metric-label">持股數</div>
      <div class="metric-value">${s.holdingsCount}</div>
      <div class="metric-sub neu">台 / 美 ${s.tradesCount} 筆交易</div>
    </div>
    <div class="metric">
      <div class="metric-label">匯率 USD/TWD</div>
      <div class="metric-value">${fmt(s.rate, 2)}</div>
      <div class="metric-sub neu">設定頁可更新</div>
    </div>
    <div class="metric">
      <div class="metric-label">總投入成本</div>
      <div class="metric-value">${fmt(s.totalCost)}</div>
      <div class="metric-sub neu">TWD（美股已換算）</div>
    </div>
    <div class="metric">
      <div class="metric-label">交易筆數</div>
      <div class="metric-value">${s.tradesCount}</div>
      <div class="metric-sub neu">紀錄筆數</div>
    </div>
  `;
}

async function renderPieChart(summary) {
  const holdings = await GET('/api/holdings/');
  const { text } = chartColors();

  // 取得現金餘額
  const cash = summary ? summary.cashBalance : 0;

  // 建立資料陣列（持股 + 現金）
  let items = holdings.map(h => ({
    label: h.symbol + ' ' + h.name,
    value: pieMode === 'cost' ? h.costTWD : h.valueTWD,
    isCash: false
  }));

  // 加入現金區塊（現金不分成本/現值，都用同一個數字）
  if (cash > 0) {
    items.push({ label: '現金', value: cash, isCash: true });
  }

  // 依占比大小排序（由大到小）
  items.sort((a, b) => b.value - a.value);

  const total = items.reduce((s, item) => s + item.value, 0);
  const data = items.map(item => item.value);
  const labels = items.map(item => {
    const pct = total > 0 ? (item.value / total * 100).toFixed(1) : '0.0';
    const amount = fmt(item.value);
    return `${item.label}  ${pct}%  $${amount}`;
  });

  // 現金用灰色，持股用色盤
  const colors = items.map((item, i) => {
    if (item.isCash) return isDark() ? '#4a4a4a' : '#aaaaaa';
    const stockIndex = items.filter((it, idx) => !it.isCash && idx <= i).length - 1;
    return PALETTE[stockIndex % PALETTE.length];
  });

  if (charts['pie']) charts['pie'].destroy();
  const ctx = document.getElementById('holdingsChart')?.getContext('2d');
  if (!ctx) return;
  charts['pie'] = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: colors, borderWidth: 2, borderColor: isDark() ? '#1f1f1f' : '#fff' }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: { boxWidth: 12, font: { size: 12 }, color: text, padding: 12 }
        },
        tooltip: {
          callbacks: {
            label: c => {
              const pct = total > 0 ? (c.raw / total * 100).toFixed(1) : 0;
              return ` ${items[c.dataIndex].label}: ${fmt(c.raw)} TWD (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

async function renderMiniLine() {
  const snapshots = await GET('/api/assets/');
  if (!snapshots.length) return;

  const asc = snapshots.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(-12);
  const { text, grid } = chartColors();
  if (charts['mini']) charts['mini'].destroy();
  const ctx = document.getElementById('assetMiniChart')?.getContext('2d');
  if (!ctx) return;
  charts['mini'] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: asc.map(s => s.date.slice(5)),
      datasets: [{ label: '總資產(TWD)', data: asc.map(s => s.totalTWD), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.07)', tension: 0.4, fill: true, borderWidth: 2, pointRadius: 3 }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { font: { size: 11 }, color: text }, grid: { color: grid } }, y: { ticks: { font: { size: 11 }, color: text, callback: v => fmt(v) }, grid: { color: grid } } } }
  });
}

function renderRecentTrades(trades) {
  const tbody = document.getElementById('recent-trades-body');
  if (!tbody) return;
  if (!trades.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><i class="fa-solid fa-inbox"></i>尚無交易紀錄</div></td></tr>`;
    return;
  }
  tbody.innerHTML = trades.map(t => `<tr>
    <td>${t.date}</td>
    <td><span class="badge badge-${t.market.toLowerCase()}">${t.market}</span></td>
    <td><strong>${t.symbol}</strong></td><td>${t.name}</td>
    <td><span class="badge ${t.dir==='buy'?'badge-buy':'badge-sell'}">${t.dir==='buy'?'買入':'賣出'}</span></td>
    <td class="r">${fmt(t.shares, 2)}</td>
    <td class="r">${fmt(t.price, 2)}</td>
    <td class="r">${fmt(t.shares * t.price)}</td>
  </tr>`).join('');
}

function setPieMode(m) {
  pieMode = m;
  document.getElementById('pie-cost-btn')?.classList.toggle('active', m === 'cost');
  document.getElementById('pie-val-btn')?.classList.toggle('active', m === 'value');
  if (overviewData) renderPieChart(overviewData);
}

function setPriceStatus(state, text) {
  const dot = document.getElementById('price-dot');
  const txt = document.getElementById('price-status-text');
  if (dot) dot.className = 'dot ' + state;
  if (txt) txt.textContent = text;
}

async function autoSaveSnapshot() {
  // 自動抓取當前數值並建立今日快照
  try {
    const fill = await GET('/api/assets/autofill');
    const todayStr = new Date().toISOString().slice(0, 10);
    await POST('/api/assets/', {
      date: todayStr,
      tw: fill.tw,
      us: fill.us,
      cash: fill.cash,
      other: fill.other || 0,
      note: '自動更新'
    });
  } catch {}
}

async function fetchAllPrices() {
  const holdings = await GET('/api/holdings/');
  if (!holdings.length) { toast('目前無持股可更新'); logMsg('無持股可更新', 'info'); return; }
  setPriceStatus('loading', '更新中…');
  logMsg('開始更新股價…', 'info');

  // 改由後端統一抓取（避免 CORS 問題）
  const result = await POST('/api/holdings/fetch_prices', {});

  const now = new Date().toLocaleString('zh-TW');
  await POST('/api/settings/', { lastPriceUpdate: now });

  if (result.failed.length === 0) {
    setPriceStatus('ok', `全部更新成功 · ${now}`);
    logMsg(`股價更新成功：${result.succeeded.join(', ')}`, 'ok');
  } else {
    setPriceStatus('err', `${result.succeeded.length} 成功，${result.failed.length} 失敗`);
    if (result.succeeded.length) logMsg(`股價更新成功：${result.succeeded.join(', ')}`, 'ok');
    logMsg(`股價更新失敗：${result.failed.join(', ')}`, 'err');
  }

  await autoSaveSnapshot();
  renderOverview();
}
