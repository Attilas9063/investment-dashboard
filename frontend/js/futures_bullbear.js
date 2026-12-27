/* ================================================================
   futures_bullbear.js - 牛熊判斷
   依賴：futures.js 必須先載入
   ================================================================ */

window._bbLoaded = false;

async function loadBullBear() {
  window._bbLoaded = true;

  const overallEl = document.getElementById('bb-overall');
  const cardsEl   = document.getElementById('bb-cards');
  if (!overallEl || !cardsEl) return;

  overallEl.innerHTML = '<div class="bb-overall-loading"><i class="fa-solid fa-spinner fa-spin"></i> 載入中，約需10-20秒...</div>';
  cardsEl.innerHTML = '';

  try {
    const data = await GET('/api/market/bull_bear');

    const isBear = data.overall === 'bear';
    overallEl.className = 'bb-overall ' + (isBear ? 'bb-overall-bear' : 'bb-overall-bull');
    overallEl.innerHTML = `
      <div class="bb-overall-status ${data.overall}">
        ${isBear ? '🐻 熊市' : '🐂 牛市'}
      </div>
      <div class="bb-overall-desc">${data.overall_label}　·　建議採用${isBear ? '保守' : '積極'}策略</div>
    `;

    cardsEl.innerHTML = data.indices.map(idx => {
      const dropClass = idx.drop_from_high !== null ? (idx.drop_from_high <= -20 ? 'neg' : idx.drop_from_high <= -10 ? '' : 'pos') : '';
      const maClass   = (idx.ma50 && idx.ma200) ? (idx.ma50 < idx.ma200 ? 'neg' : 'pos') : '';
      const triggers  = idx.triggers.length > 0
        ? `<div class="bb-card-triggers">${idx.triggers.map(t => `<div class="bb-trigger-item">${t}</div>`).join('')}</div>`
        : '';

      return `
        <div class="bb-card ${idx.status}">
          <div class="bb-card-header">
            <div class="bb-card-name">${idx.name}</div>
            <div class="bb-card-badge ${idx.status}">${idx.status_label}</div>
          </div>
          <div class="bb-card-stats">
            <div class="bb-card-stat">當前價格<span>${idx.current_price !== null ? idx.current_price.toLocaleString() : '—'}</span></div>
            <div class="bb-card-stat">200日高點<span>${idx.high_200d !== null ? idx.high_200d.toLocaleString() : '—'}</span></div>
            <div class="bb-card-stat">距高點跌幅<span class="${dropClass}">${idx.drop_from_high !== null ? (idx.drop_from_high >= 0 ? '+' : '') + idx.drop_from_high.toFixed(1) + '%' : '—'}</span></div>
            <div class="bb-card-stat">MA50 / MA200<span class="${maClass}">${idx.ma50 !== null ? idx.ma50.toLocaleString() : '—'} / ${idx.ma200 !== null ? idx.ma200.toLocaleString() : '—'}</span></div>
          </div>
          ${triggers}
        </div>
      `;
    }).join('');

  } catch(e) {
    overallEl.innerHTML = '<div class="bb-overall-loading"><i class="fa-solid fa-triangle-exclamation"></i> 載入失敗，請確認伺服器連線</div>';
  }
}
