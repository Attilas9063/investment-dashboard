/* ================================================================
   futures_holdings.js - 期貨持有部位
   ================================================================ */

const FH_FEE_PER_LOT = 60;          // 單邊手續費（元/口）
const FH_TAX_RATE    = 0.00002;     // 期交稅率（十萬分之二）

const FH_MULTIPLIER = {
  large_stock: 2000,
  small_stock: 100,
  tx:          200,
  mtx:         50,
  imtx:        10,
};

const FH_CONTRACT_LABEL = {
  large_stock: '大股期',
  small_stock: '小股期',
  tx:          '大台指',
  mtx:         '小台指',
  imtx:        '微台指',
};

// 預估平倉成本（手續費 + 期交稅）
function fhEstExitCost(lots, price, multiplier) {
  const fee = lots * FH_FEE_PER_LOT;
  const tax = lots * price * multiplier * FH_TAX_RATE;
  return fee + tax;
}

async function renderFuturesHoldings() {
  await fhLoad();
}

async function fhLoad() {
  try {
    const holdings = await GET('/api/futures_trades/holdings');
    // 自動抓即時報價
    await fhFetchLivePrices(holdings);
    fhRender(holdings);
  } catch(e) {
    document.getElementById('fh-body').innerHTML =
      '<tr><td colspan="9" style="text-align:center;color:var(--text3)">載入失敗</td></tr>';
  }
}

// 從 Yahoo Finance 抓即時報價（輕量端點）
async function fhFetchLivePrices(holdings) {
  for (const h of holdings) {
    try {
      const res = await GET(`/api/futures_data/quote/${h.symbol}`);
      if (res && res.price) {
        h.currentPrice = res.price;
        h.priceSource  = 'live';
      } else {
        h.priceSource = 'manual';
      }
    } catch(e) {
      h.priceSource = 'manual';
    }
  }
}

function fhRender(holdings) {
  const body = document.getElementById('fh-body');
  const foot = document.getElementById('fh-foot');
  if (!body) return;

  if (!holdings.length) {
    body.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text3);padding:20px">目前無持倉</td></tr>';
    if (foot) foot.innerHTML = '';
    return;
  }

  let totalVal = 0, totalPnl = 0;

  body.innerHTML = holdings.map(h => {
    const ct         = h.contract_type || 'large_stock';
    const multiplier = FH_MULTIPLIER[ct] || 2000;
    const contractVal = h.lots * h.currentPrice * multiplier;
    const exitCost    = fhEstExitCost(h.lots, h.currentPrice, multiplier);
    const unrealizedPnl = (h.currentPrice - h.avgPrice) * h.lots * multiplier - exitCost;
    const unrealizedPct = h.avgPrice > 0
      ? ((h.currentPrice - h.avgPrice) / h.avgPrice * 100).toFixed(2)
      : '0.00';

    totalVal += contractVal;
    totalPnl += unrealizedPnl;

    const pnlClass = unrealizedPnl >= 0 ? 'pos' : 'neg';
    const pnlSign  = unrealizedPnl >= 0 ? '+' : '';
    const sourceTag = h.priceSource === 'live'
      ? `<span style="font-size:9px;color:var(--green);margin-left:4px">即時</span>`
      : `<span style="font-size:9px;color:var(--text3);margin-left:4px">手動</span>`;

    return `<tr>
      <td>
        <strong>${h.symbol}</strong>
        <span style="font-size:11px;color:var(--text3);margin-left:4px">${FH_CONTRACT_LABEL[ct] || ct}</span>
      </td>
      <td class="r">${h.lots} 口</td>
      <td class="r">${fmt(h.avgPrice, 2)}</td>
      <td class="r">
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:4px">
          <input type="number" value="${h.currentPrice}" step="0.01" data-sym="${h.symbol}"
            style="width:90px;text-align:right;background:transparent;border:1px solid transparent;border-radius:3px;padding:2px 4px;color:inherit;font-size:inherit"
            onkeydown="if(event.key==='Enter') fhUpdatePrice('${h.symbol}', this.value)"
            onfocus="this.style.borderColor='var(--accent)'"
            onblur="this.style.borderColor='transparent'">
          ${sourceTag}
        </div>
      </td>
      <td class="r">${fmt(contractVal)}</td>
      <td class="r"><span class="${pnlClass}">${pnlSign}${fmt(Math.round(unrealizedPnl))}</span></td>
      <td class="r"><span class="${pnlClass}">${pnlSign}${unrealizedPct}%</span></td>
      <td class="r" style="font-size:11px;color:var(--text3)">${fmt(Math.round(exitCost))}</td>
      <td>
        <button class="btn btn-sm btn-primary"
          onclick="fhUpdatePrice('${h.symbol}', document.querySelector('[data-sym=\\'${h.symbol}\\']')?.value)">
          更新
        </button>
      </td>
    </tr>`;
  }).join('');

  if (foot) {
    const totalPnlClass = totalPnl >= 0 ? 'pos' : 'neg';
    const totalPnlSign  = totalPnl >= 0 ? '+' : '';
    foot.innerHTML = `<tr style="font-weight:600;border-top:2px solid var(--border)">
      <td>合計</td>
      <td class="r">${holdings.reduce((s,h) => s + h.lots, 0)} 口</td>
      <td class="r">—</td>
      <td class="r">—</td>
      <td class="r">${fmt(totalVal)}</td>
      <td class="r"><span class="${totalPnlClass}">${totalPnlSign}${fmt(Math.round(totalPnl))}</span></td>
      <td class="r">—</td>
      <td class="r">—</td>
      <td></td>
    </tr>`;
  }
}

async function fhUpdatePrice(symbol, price) {
  if (!price) return;
  try {
    await POST('/api/holdings/prices', { key: 'FUT_' + symbol, price: parseFloat(price) });
    toast('報價已更新');
    await fhLoad();
  } catch(e) { toast('更新失敗'); }
}
