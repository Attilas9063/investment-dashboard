/* ================================================================
   futures_overview.js - 期貨損益統計
   ================================================================ */

const FO_MULTIPLIER = {
  large_stock: 2000,
  small_stock: 100,
  tx:          200,
  mtx:         50,
  imtx:        10,
};

async function renderFuturesOverview() {
  try {
    const [summary, trades, holdings] = await Promise.all([
      GET('/api/futures_trades/summary'),
      GET('/api/futures_trades/'),
      GET('/api/futures_trades/holdings'),
    ]);

    // 抓即時報價補入 holdings 的未實現損益
    await foFetchLivePrices(holdings);

    foRenderMetrics(summary, holdings);
    foRenderDetail(trades, holdings);
    foRenderRecent(trades);
  } catch(e) {
    document.getElementById('fo-metrics').innerHTML =
      '<div class="metric"><div class="metric-label">載入失敗</div></div>';
  }
}

// 抓即時報價，重算未實現損益
async function foFetchLivePrices(holdings) {
  for (const h of holdings) {
    try {
      const res = await GET(`/api/futures_data/quote/${h.symbol}`);
      if (res && res.price) {
        const multiplier = FO_MULTIPLIER[h.contract_type] || 2000;
        const fee = 60;
        const tax = res.price * multiplier * h.lots * 0.00002;
        h.currentPrice   = res.price;
        h.unrealizedPnl  = Math.round((res.price - h.avgPrice) * h.lots * multiplier - fee * h.lots - tax);
      }
    } catch(e) {}
  }
}

function foRenderMetrics(s, holdings) {
  const grid = document.getElementById('fo-metrics');
  if (!grid) return;

  const unrealized = holdings.reduce((sum, h) => sum + (h.unrealizedPnl || 0), 0);
  const realized   = s.realizedPnl   || 0;
  const total      = realized + unrealized;
  const trades     = s.tradesCount   ?? '—';
  const holdCount  = s.holdingsCount ?? '—';

  const cards = [
    { label: '已實現損益',   value: fmt(realized),   cls: pnlClass(realized),   sign: realized >= 0 ? '+' : '' },
    { label: '未實現損益',   value: fmt(unrealized), cls: pnlClass(unrealized), sign: unrealized >= 0 ? '+' : '' },
    { label: '總損益',       value: fmt(total),      cls: pnlClass(total),      sign: total >= 0 ? '+' : '' },
    { label: '交易次數',     value: trades + ' 筆',  cls: '' },
    { label: '目前持倉標的', value: holdCount + ' 個', cls: '' },
  ];

  grid.innerHTML = cards.map(c => `
    <div class="metric">
      <div class="metric-label">${c.label}</div>
      <div class="metric-value ${c.cls}">${c.sign}${c.value}</div>
    </div>
  `).join('');
}

function foRenderDetail(trades, holdings) {
  const body = document.getElementById('fo-body');
  if (!body) return;

  const symbols = [...new Set(trades.map(t => t.symbol))];
  const realizedMap = {};
  const countMap = {};

  for (const sym of symbols) {
    const symTrades = trades.filter(t => t.symbol === sym)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    let lots = 0, totalCost = 0, realized = 0;

    for (const t of symTrades) {
      const ct         = t.contract_type || 'large_stock';
      const multiplier = FO_MULTIPLIER[ct] || 2000;
      const fee = t.fee || 0, tax = t.tax || 0;
      if (t.action === 'buy' || t.action === 'add') {
        totalCost += t.lots * t.price * multiplier + fee;
        lots += t.lots;
      } else {
        const avg = lots > 0 ? totalCost / (lots * multiplier) : 0;
        realized += (t.price - avg) * t.lots * multiplier - fee - tax;
        totalCost = Math.max(0, totalCost - avg * t.lots * multiplier);
        lots = Math.max(0, lots - t.lots);
      }
    }
    realizedMap[sym] = realized;
    countMap[sym] = symTrades.length;
  }

  // 合併未實現損益（依 symbol 加總，同標的可能有不同合約類型）
  const holdingMap = {};
  for (const h of holdings) {
    holdingMap[h.symbol] = (holdingMap[h.symbol] || 0) + (h.unrealizedPnl || 0);
  }

  if (!symbols.length) {
    body.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text3);padding:20px">尚無交易紀錄</td></tr>';
    return;
  }

  body.innerHTML = symbols.map(sym => {
    const realized   = realizedMap[sym] || 0;
    const unrealized = holdingMap[sym]  || 0;
    const total      = realized + unrealized;
    return `<tr>
      <td><strong>${sym}</strong></td>
      <td class="r"><span class="${pnlClass(realized)}">${realized >= 0 ? '+' : ''}${fmt(Math.round(realized))}</span></td>
      <td class="r"><span class="${pnlClass(unrealized)}">${unrealized >= 0 ? '+' : ''}${fmt(Math.round(unrealized))}</span></td>
      <td class="r"><span class="${pnlClass(total)}">${total >= 0 ? '+' : ''}${fmt(Math.round(total))}</span></td>
      <td class="r">${countMap[sym]} 筆</td>
    </tr>`;
  }).join('');
}

function foRenderRecent(trades) {
  const body = document.getElementById('fo-recent-body');
  if (!body) return;

  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const map = {};
  const pnlMap = {};

  for (const t of sorted) {
    const ct         = t.contract_type || 'large_stock';
    const multiplier = FO_MULTIPLIER[ct] || 2000;
    const key        = `${t.symbol}_${ct}`;
    if (!map[key]) map[key] = { lots: 0, totalCost: 0 };
    const h = map[key];
    const fee = t.fee || 0, tax = t.tax || 0;
    if (t.action === 'buy' || t.action === 'add') {
      h.totalCost += t.lots * t.price * multiplier + fee;
      h.lots += t.lots;
    } else {
      const avg = h.lots > 0 ? h.totalCost / (h.lots * multiplier) : 0;
      pnlMap[t.id] = (t.price - avg) * t.lots * multiplier - fee - tax;
      h.totalCost = Math.max(0, h.totalCost - avg * t.lots * multiplier);
      h.lots = Math.max(0, h.lots - t.lots);
    }
  }

  const actionLabel = { buy:'買進', add:'加碼', reduce:'減碼', sell:'賣出' };
  const actionClass = { buy:'pos', add:'pos', reduce:'neg', sell:'neg' };
  const recent = [...trades].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 10);

  body.innerHTML = recent.map(t => {
    const pnl = pnlMap[t.id];
    const pnlHtml = pnl !== undefined
      ? `<span class="${pnlClass(pnl)}">${pnl >= 0 ? '+' : ''}${fmt(Math.round(pnl))}</span>`
      : '—';
    return `<tr>
      <td>${t.date}</td>
      <td>${t.symbol}</td>
      <td><span class="${actionClass[t.action] || ''}">${actionLabel[t.action] || t.action}</span></td>
      <td class="r">${t.lots} 口</td>
      <td class="r">${fmt(t.price, 2)}</td>
      <td class="r">${pnlHtml}</td>
    </tr>`;
  }).join('');
}
