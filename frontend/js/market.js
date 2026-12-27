/* ================================================================
   market.js - 市場總覽：指數行情 + 走勢折線圖 + 我的部位
   ================================================================ */

const INDEX_COLORS = {
  '^TWII':     '#f59e0b',
  '^GTSM':     '#10b981',
  '^GSPC':     '#3b82f6',
  '^IXIC':     '#a855f7',
  '^SOX':      '#f43f5e',
  'portfolio': '#ffffff',
};

let _marketChart = null;
let _currentRange = '1M';

async function renderMarket() {
  loadQuotes();
  loadHistory('1M');
}

/* ── 行情卡片 ── */
async function loadQuotes() {
  try {
    const [quoteData, portData] = await Promise.all([
      GET('/api/market/quotes'),
      GET('/api/market/portfolio?range=1M'),
    ]);

    const el = document.getElementById('market-cards');
    if (!el) return;

    // 指數卡片
    const indexCards = quoteData.map(d => {
      const hasData = d.price !== null;
      const pos   = hasData ? (d.change >= 0) : null;
      const sign  = pos ? '+' : '';
      const cls   = hasData ? (pos ? 'pos' : 'neg') : 'neu';
      const arrow = pos ? '▲' : '▼';
      return `
        <div class="market-card">
          <div class="market-card-region">${d.region}</div>
          <div class="market-card-name">${d.name}</div>
          <div class="market-card-price">${hasData ? fmt(d.price, 2) : '—'}</div>
          <div class="market-card-change ${cls}">
            ${hasData ? `${arrow} ${sign}${fmt(d.change, 2)}　${sign}${d.change_pct.toFixed(2)}%` : '無資料'}
          </div>
        </div>`;
    }).join('');

    // 我的部位卡片
    const hasPnl   = portData.change_pct !== null;
    const pnlPos   = hasPnl && portData.change_pct >= 0;
    const pnlSign  = pnlPos ? '+' : '';
    const pnlCls   = hasPnl ? (pnlPos ? 'pos' : 'neg') : 'neu';
    const pnlArrow = pnlPos ? '▲' : '▼';
    const portCard = `
      <div class="market-card market-card-portfolio">
        <div class="market-card-region">我的</div>
        <div class="market-card-name">投資組合</div>
        <div class="market-card-price">${hasPnl ? fmt(portData.current, 0) : '—'}</div>
        <div class="market-card-change ${pnlCls}">
          ${hasPnl ? `${pnlArrow} ${pnlSign}${portData.change_pct.toFixed(2)}% (近1M)` : '快照不足'}
        </div>
      </div>`;

    el.innerHTML = indexCards + portCard;
  } catch(e) {
    const el = document.getElementById('market-cards');
    if (el) el.innerHTML = '<div class="empty-state">行情載入失敗</div>';
  }
}

/* ── 走勢折線圖 ── */
async function loadHistory(range) {
  _currentRange = range;

  document.querySelectorAll('.market-range-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.range === range);
  });

  if (_marketChart) { _marketChart.destroy(); _marketChart = null; }
  const container = document.getElementById('market-chart-container');
  const loading   = document.getElementById('market-loading');
  if (!container) return;
  container.innerHTML = '';
  container.style.display = 'none';
  loading.style.display = 'flex';
  loading.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><p>載入走勢圖中...</p>';

  try {
    const [indexData, portData] = await Promise.all([
      GET(`/api/market/history?range=${range}`),
      GET(`/api/market/portfolio?range=${range}`),
    ]);

    const symbols   = Object.keys(indexData);
    const allDates  = [...new Set(
      symbols.flatMap(s => indexData[s].data.map(d => d.time))
        .concat(portData.data.map(d => d.time))
    )].sort();

    if (allDates.length === 0) { loading.innerHTML = '<p>無資料</p>'; return; }

    // 指數資料集
    const datasets = symbols.map(symbol => {
      const map = {};
      indexData[symbol].data.forEach(d => map[d.time] = d.value);
      return {
        label: indexData[symbol].name,
        data: allDates.map(date => map[date] ?? null),
        borderColor: INDEX_COLORS[symbol] || '#888',
        backgroundColor: 'transparent',
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.3,
        spanGaps: true,
      };
    });

    // 我的部位資料集
    if (portData.data.length >= 2) {
      const portMap = {};
      portData.data.forEach(d => portMap[d.time] = d.value);
      datasets.push({
        label: '我的部位',
        data: allDates.map(date => portMap[date] ?? null),
        borderColor: '#ffffff',
        backgroundColor: 'transparent',
        borderWidth: 2.5,
        borderDash: [5, 3],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.3,
        spanGaps: true,
      });
    }

    loading.style.display = 'none';
    container.style.display = 'block';

    const canvas = document.createElement('canvas');
    container.appendChild(canvas);

    const cc = chartColors();
    _marketChart = new Chart(canvas, {
      type: 'line',
      data: { labels: allDates, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: { color: cc.text, boxWidth: 16, padding: 16, font: { size: 12 } }
          },
          tooltip: {
            callbacks: {
              label: ctx => ` ${ctx.dataset.label}：${ctx.parsed.y !== null ? (ctx.parsed.y >= 0 ? '+' : '') + ctx.parsed.y.toFixed(2) + '%' : '—'}`
            }
          }
        },
        scales: {
          x: {
            ticks: { color: cc.text, maxTicksLimit: 8, maxRotation: 0 },
            grid: { color: cc.grid },
          },
          y: {
            ticks: {
              color: cc.text,
              callback: v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%'
            },
            grid: { color: cc.grid },
          }
        }
      }
    });

    charts['market'] = _marketChart;

  } catch(e) {
    loading.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i><p>走勢圖載入失敗</p>';
  }
}

/* ── 重新整理 ── */
function refreshMarket() {
  const cards = document.getElementById('market-cards');
  if (cards) cards.innerHTML = `
    <div class="market-card-skeleton"></div>
    <div class="market-card-skeleton"></div>
    <div class="market-card-skeleton"></div>
    <div class="market-card-skeleton"></div>
    <div class="market-card-skeleton"></div>
    <div class="market-card-skeleton"></div>`;
  loadQuotes();
  loadHistory(_currentRange);
}
