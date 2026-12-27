/* holdings.js - 持股頁邏輯 */
window.holdingFilter = 'all';

async function renderHoldings() {
  filterHoldings('all');
}

async function filterHoldings(f) {
  holdingFilter = f;
  ['all','TW','US'].forEach(k => document.getElementById('hf-'+k)?.classList.toggle('active', k === f));
  const url = f === 'all' ? '/api/holdings/' : `/api/holdings/?market=${f}`;
  const holdings = await GET(url);
  // 台股賣出成本率：手續費固定0.1425%（不打折，保守估計）+ 證交稅0.3%
  const TW_SELL_RATE = (0.1425 + 0.3) / 100;
  // 美股賣出成本率：手續費0.1%
  const US_SELL_RATE = 0.1 / 100;

  const tbody = document.getElementById('holdings-body');
  const tfoot = document.getElementById('holdings-foot');
  if (!holdings.length) {
    tbody.innerHTML = `<tr><td colspan="11"><div class="empty-state"><i class="fa-solid fa-briefcase"></i>尚無持股<br><span style="font-size:11px">請先在「交易紀錄」新增買入</span></div></td></tr>`;
    tfoot.innerHTML = '';
    return;
  }
  let totValTWD = 0, totCost = 0, totPnlAdj = 0;
  tbody.innerHTML = holdings.map(h => {
    const valOrig = h.shares * h.currentPrice;
    totValTWD += h.valueTWD; totCost += h.costTWD;
    // 含賣出成本的未實現損益
    const sellCost = h.market === 'TW'
      ? h.valueTWD * TW_SELL_RATE
      : h.valueTWD * US_SELL_RATE;
    const pnlAdj = h.unrealizedPnl - sellCost;
    const pctAdj = h.costTWD > 0 ? pnlAdj / h.costTWD * 100 : 0;
    totPnlAdj += pnlAdj;
    return `<tr>
      <td><span class="badge badge-${h.market.toLowerCase()}">${h.market}</span></td>
      <td><strong>${h.symbol}</strong></td>
      <td><a class="holding-name-link" onclick="goToAddTrade('${h.market}','${h.symbol}','${h.name}')" title="點擊新增交易">${h.name}</a></td>
      <td class="r">${fmt(h.shares, h.market==='US'?4:0)}</td>
      <td class="r">${fmt(h.avgPrice, 2)}</td>
      <td class="r"><input class="price-input" type="number" step="0.01" value="${h.currentPrice.toFixed(2)}"
        onchange="updatePrice('${h.market}_${h.symbol}', this.value)"
        onkeydown="if(event.key==='Enter')this.blur()"></td>
      <td class="r">${fmt(valOrig, 2)}</td>
      <td class="r">${fmt(h.valueTWD)}</td>
      <td class="r">${fmt(h.costTWD)}</td>
      <td class="r ${pnlClass(pnlAdj)}">${pnlAdj>=0?'+':''}${fmt(pnlAdj)}</td>
      <td class="r ${pnlClass(pctAdj)}">${fmtPct(pctAdj)}</td>
    </tr>`;
  }).join('');
  tfoot.innerHTML = `<tr class="total-row">
    <td colspan="7">合計</td>
    <td class="r">${fmt(totValTWD)}</td>
    <td class="r">${fmt(totCost)}</td>
    <td class="r ${pnlClass(totPnlAdj)}">${totPnlAdj>=0?'+':''}${fmt(totPnlAdj)}</td>
    <td class="r ${pnlClass(totPnlAdj)}">${fmtPct(totCost>0?totPnlAdj/totCost*100:0)}</td>
  </tr>`;
}

function goToAddTrade(market, symbol, name) {
  window._tradePreset = { market, symbol, name };
  loadPage('trades');
}

async function updatePrice(key, val) {
  const p = parseFloat(val);
  if (isNaN(p) || p <= 0) return;
  await POST('/api/holdings/prices', { key, price: p });
  filterHoldings(holdingFilter);
  toast('股價已更新');
}

async function fetchAllPricesH() {
  const holdings = await GET('/api/holdings/');
  if (!holdings.length) { toast('目前無持股'); return; }

  const btn = document.querySelector('[onclick="fetchAllPricesH()"]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i> 更新中…'; }

  const result = await POST('/api/holdings/fetch_prices', {});

  if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rotate"></i> 更新股價'; }

  const msg = result.failed.length
    ? `✓ ${result.succeeded.join(', ')}　✗ 失敗：${result.failed.join(', ')}`
    : `✓ 全部成功：${result.succeeded.join(', ')}`;
  toast(msg);

  if (result.succeeded.length) logMsg(`股價更新成功：${result.succeeded.join(', ')}`, 'ok');
  if (result.failed.length) logMsg(`股價更新失敗：${result.failed.join(', ')}`, 'err');

  const resultEl = document.getElementById('price-update-result');
  if (resultEl) {
    resultEl.innerHTML = result.failed.length
      ? `<span class="pos">✓ ${result.succeeded.join(', ')}</span>　<span class="neg">✗ 失敗：${result.failed.join(', ')}</span>`
      : `<span class="pos">✓ 全部更新成功：${result.succeeded.join(', ')}</span>`;
  }

  filterHoldings(holdingFilter);
}
