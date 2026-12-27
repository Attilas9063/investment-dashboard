/* ================================================================
   macro.js - 總經指標頁面主邏輯
   包含：選單卡片 + VIX / 美債 / 黃金 / 原油 子頁面
   ================================================================ */

const MACRO_CARDS = [
  {
    key: 'vix',
    page: 'macro_vix',
    label: 'VIX 恐慌指數',
    icon: 'fa-solid fa-bolt',
    desc: '市場波動率/恐慌程度',
    unit: '',
    color: '#d97706',
  },
  {
    key: 'us10y',
    page: 'macro_bonds',
    label: '美債利率',
    icon: 'fa-solid fa-landmark',
    desc: '10年期 & 30年期美國公債殖利率',
    unit: '%',
    color: '#1a5fa8',
  },
  {
    key: 'gold',
    page: 'macro_gold',
    label: '黃金',
    icon: 'fa-solid fa-coins',
    desc: '黃金現貨/期貨報價',
    unit: 'USD/oz',
    color: '#b7882b',
  },
  {
    key: 'oil',
    page: 'macro_oil',
    label: '原油',
    icon: 'fa-solid fa-droplet',
    desc: 'WTI 原油期貨報價',
    unit: 'USD/bbl',
    color: '#4b5563',
  },
];

/* ── 總經選單主渲染 ── */
async function renderMacro() {
  const wrap = document.getElementById('macro-main');
  if (!wrap) return;

  let macroData = {};
  try {
    macroData = await GET('/api/macro/');
  } catch (e) {
    console.warn('macro data fetch failed', e);
  }

  // 更新時間顯示（取最新的一筆）
  let latestUpdate = null;
  for (const c of MACRO_CARDS) {
    const u = macroData[c.key]?.updated;
    if (u && (!latestUpdate || u > latestUpdate)) latestUpdate = u;
  }
  const dot = document.getElementById('macro-dot');
  const txt = document.getElementById('macro-updated-text');
  if (latestUpdate && dot && txt) {
    dot.className = 'dot ok';
    txt.textContent = '更新：' + latestUpdate;
  } else if (dot && txt) {
    dot.className = 'dot';
    txt.textContent = '尚未更新';
  }

  // 渲染卡片選單
  wrap.innerHTML = `
    <div class="macro-card-grid">
      ${MACRO_CARDS.map(c => {
        const d = macroData[c.key];
        const current = d?.current != null ? d.current : null;
        const hist = d?.history || [];
        const prev = hist.length >= 2 ? hist[hist.length - 2].close : null;
        const chg = (current != null && prev != null) ? current - prev : null;
        const chgPct = (chg != null && prev) ? (chg / prev * 100) : null;
        const isPos = chg > 0;
        const isNeg = chg < 0;

        return `
        <div class="macro-menu-card" onclick="loadPage('${c.page}')">
          <div class="macro-menu-card-icon" style="background:${c.color}22;color:${c.color}">
            <i class="${c.icon}"></i>
          </div>
          <div class="macro-menu-card-body">
            <div class="macro-menu-card-label">${c.label}</div>
            <div class="macro-menu-card-desc">${c.desc}</div>
          </div>
          <div class="macro-menu-card-right">
            ${current != null
              ? `<div class="macro-menu-card-value">${fmt(current, c.unit === '%' ? 2 : 1)} <span class="macro-menu-card-unit">${c.unit}</span></div>
                 <div class="macro-menu-card-chg ${isPos ? 'pos' : isNeg ? 'neg' : 'neu'}">
                   ${chg != null ? (isPos ? '+' : '') + fmt(chg, 2) + (chgPct != null ? ` (${isPos ? '+' : ''}${chgPct.toFixed(2)}%)` : '') : '—'}
                 </div>`
              : `<div class="macro-menu-card-value neu">—</div><div class="macro-menu-card-chg neu">尚無資料</div>`
            }
          </div>
          <div class="macro-menu-card-arrow"><i class="fa-solid fa-chevron-right"></i></div>
        </div>`;
      }).join('')}
    </div>

    <style>
      .macro-card-grid { display: flex; flex-direction: column; gap: 10px; max-width: 700px; }
      .macro-menu-card {
        background: var(--surface); border: 0.5px solid var(--border);
        border-radius: var(--radius-lg); padding: 1.1rem 1.2rem;
        display: flex; align-items: center; gap: 1rem;
        cursor: pointer; transition: var(--transition);
      }
      .macro-menu-card:hover { border-color: var(--border2); background: var(--surface2); transform: translateX(3px); }
      .macro-menu-card-icon { width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0; }
      .macro-menu-card-body { flex: 1; min-width: 0; }
      .macro-menu-card-label { font-size: 14px; font-weight: 600; color: var(--text); }
      .macro-menu-card-desc { font-size: 11px; color: var(--text3); margin-top: 2px; }
      .macro-menu-card-right { text-align: right; flex-shrink: 0; min-width: 110px; }
      .macro-menu-card-value { font-size: 16px; font-weight: 700; color: var(--text); }
      .macro-menu-card-unit { font-size: 11px; font-weight: 400; color: var(--text3); }
      .macro-menu-card-chg { font-size: 11px; margin-top: 2px; }
      .macro-menu-card-arrow { color: var(--text3); font-size: 11px; flex-shrink: 0; }
    </style>
  `;
}

/* ── 手動更新按鈕 ── */
async function macroRefresh() {
  const btn = document.getElementById('macro-refresh-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 更新中'; }
  try {
    await POST('/api/macro/refresh');
    toast('總經指標已更新');
    await renderMacro();
  } catch (e) {
    toast('更新失敗');
  }
  if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> 更新'; }
}

/* ================================================================
   子頁面共用邏輯
   ================================================================ */

function macroBackBtn() {
  return `<button class="btn" onclick="loadPage('macro')" style="margin-bottom:1.2rem">
    <i class="fa-solid fa-arrow-left"></i> 返回
  </button>`;
}

function macroChartHtml(canvasId) {
  return `<canvas id="${canvasId}" style="width:100%;height:320px"></canvas>`;
}

function renderMacroChart(canvasId, labels, values, label, color) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  const cc = chartColors();
  if (charts[canvasId]) charts[canvasId].destroy();
  charts[canvasId] = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label,
        data: values,
        borderColor: color,
        backgroundColor: color + '18',
        borderWidth: 2,
        pointRadius: 0,
        fill: true,
        tension: 0.3,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          mode: 'index', intersect: false,
          callbacks: { label: ctx => `${label}：${ctx.parsed.y}` }
        }
      },
      scales: {
        x: {
          ticks: { color: cc.text, maxTicksLimit: 8, maxRotation: 0 },
          grid: { color: cc.grid }
        },
        y: {
          ticks: { color: cc.text },
          grid: { color: cc.grid }
        }
      }
    }
  });
}

function macroMetricHtml(items) {
  return `<div class="metric-grid metric-grid-4" style="margin-bottom:1.5rem">
    ${items.map(m => `
      <div class="metric">
        <div class="metric-label">${m.label}</div>
        <div class="metric-value ${m.cls || ''}">${m.value}</div>
        ${m.sub ? `<div class="metric-sub ${m.cls || ''}">${m.sub}</div>` : ''}
      </div>`).join('')}
  </div>`;
}

function macroStatItems(hist, current, unit) {
  if (!hist || hist.length === 0) return [];
  const closes = hist.map(h => h.close);
  const max52 = Math.max(...closes.slice(-252));
  const min52 = Math.min(...closes.slice(-252));
  const prev = hist.length >= 2 ? hist[hist.length - 2].close : null;
  const chg1d = prev != null ? current - prev : null;
  const chgPct1d = (chg1d != null && prev) ? chg1d / prev * 100 : null;
  const start1y = hist.length >= 252 ? hist[hist.length - 252].close : hist[0].close;
  const chg1y = current - start1y;
  const chgPct1y = start1y ? chg1y / start1y * 100 : null;
  const isPos = v => v > 0;
  return [
    { label: '當前', value: `${current?.toFixed(2) ?? '—'} ${unit}` },
    { label: '日變化', value: chg1d != null ? `${isPos(chg1d)?'+':''}${chg1d.toFixed(2)}` : '—', sub: chgPct1d != null ? `${isPos(chgPct1d)?'+':''}${chgPct1d.toFixed(2)}%` : '', cls: chg1d > 0 ? 'pos' : chg1d < 0 ? 'neg' : 'neu' },
    { label: '52週最高', value: max52?.toFixed(2) ?? '—' },
    { label: '52週最低', value: min52?.toFixed(2) ?? '—' },
  ];
}

function filterHistByRange(hist, range) {
  if (!hist || hist.length === 0) return hist;
  const days = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, 'ALL': 99999 };
  const d = days[range] || 365;
  return hist.slice(-d);
}

function renderMacroSubChart(containerId, hist, current, title, unit, color, key) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  let range = '1Y';
  function draw(r) {
    range = r;
    const filtered = filterHistByRange(hist, r);
    const labels = filtered.map(h => h.date);
    const values = filtered.map(h => h.close);
    renderMacroChart('macro-chart-' + key, labels, values, title, color);
    // 更新按鈕狀態
    document.querySelectorAll('.macro-range-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.range === r);
    });
  }
  const statItems = macroStatItems(hist, current, unit);
  wrap.innerHTML = `
    ${macroMetricHtml(statItems)}
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;flex-wrap:wrap;gap:8px">
        <div class="card-title" style="margin:0">${title} 歷史走勢</div>
        <div style="display:flex;gap:4px">
          ${['1M','3M','6M','1Y','ALL'].map(r =>
            `<button class="toggle-btn macro-range-btn ${r === range ? 'active' : ''}" data-range="${r}" onclick="macroRangeSwitch('${key}','${r}')">${r}</button>`
          ).join('')}
        </div>
      </div>
      <div style="height:320px;position:relative">${macroChartHtml('macro-chart-'+key)}</div>
    </div>
  `;
  draw(range);
}

// 供 HTML 呼叫的全域切換函式
function macroRangeSwitch(key, range) {
  const hist = window._macroHist?.[key] || [];
  const meta = MACRO_CARDS.find(c => c.key === key) || {};
  const data = window._macroData?.[key] || {};
  renderMacroSubChart('macro-sub-chart', hist, data.current, meta.label, meta.unit || '', meta.color || '#2563eb', key);
  // 重新切換 range
  const filtered = filterHistByRange(hist, range);
  renderMacroChart('macro-chart-' + key, filtered.map(h => h.date), filtered.map(h => h.close), meta.label, meta.color || '#2563eb');
  document.querySelectorAll('.macro-range-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.range === range);
  });
}

async function _macroSubPageBase(key) {
  const wrap = document.getElementById('macro-sub-page');
  if (!wrap) return;
  wrap.innerHTML = macroBackBtn() + `<div class="loading-placeholder"><i class="fa-solid fa-spinner fa-spin"></i><p>載入中…</p></div>`;
  let data = {};
  try { data = await GET('/api/macro/'); } catch {}
  window._macroData = data;
  window._macroHist = {};
  for (const k of Object.keys(data)) {
    window._macroHist[k] = data[k]?.history || [];
  }
  return data;
}

/* ── VIX 子頁面 ── */
async function renderMacroVix() {
  const data = await _macroSubPageBase('vix');
  const wrap = document.getElementById('macro-sub-page');
  if (!wrap) return;
  const d = data?.vix;
  const hist = d?.history || [];
  const current = d?.current ?? null;

  wrap.innerHTML = `
    ${macroBackBtn()}
    <div class="page-header" style="margin-bottom:1rem">
      <div>
        <div class="page-title">VIX 恐慌指數</div>
        <div class="page-subtitle">CBOE Volatility Index・市場波動率與恐慌程度指標</div>
      </div>
    </div>
    <div class="card" style="margin-bottom:1rem;padding:0.8rem 1.2rem">
      <div style="font-size:12px;color:var(--text2);line-height:1.7">
        VIX < 20：市場平靜　　VIX 20–30：波動上升　　VIX > 30：高度恐慌　　VIX > 40：極端恐慌
      </div>
    </div>
    <div id="macro-sub-chart"></div>
  `;
  renderMacroSubChart('macro-sub-chart', hist, current, 'VIX', '', '#d97706', 'vix');
}

/* ── 美債子頁面 ── */
async function renderMacroBonds() {
  const data = await _macroSubPageBase('us10y');
  const wrap = document.getElementById('macro-sub-page');
  if (!wrap) return;
  const d10 = data?.us10y;
  const d30 = data?.us30y;
  const hist10 = d10?.history || [];
  const hist30 = d30?.history || [];
  const cur10 = d10?.current ?? null;
  const cur30 = d30?.current ?? null;

  // 計算利差
  const spread = (cur10 != null && cur30 != null) ? (cur30 - cur10).toFixed(2) : '—';

  wrap.innerHTML = `
    ${macroBackBtn()}
    <div class="page-header" style="margin-bottom:1rem">
      <div>
        <div class="page-title">美債利率</div>
        <div class="page-subtitle">美國公債殖利率・貨幣政策與市場流動性指標</div>
      </div>
    </div>
    <div class="metric-grid metric-grid-4" style="margin-bottom:1.5rem">
      <div class="metric"><div class="metric-label">10年期</div><div class="metric-value">${cur10 != null ? cur10.toFixed(2) + '%' : '—'}</div></div>
      <div class="metric"><div class="metric-label">30年期</div><div class="metric-value">${cur30 != null ? cur30.toFixed(2) + '%' : '—'}</div></div>
      <div class="metric"><div class="metric-label">利差 (30Y-10Y)</div><div class="metric-value">${spread !== '—' ? spread + '%' : '—'}</div></div>
      <div class="metric"><div class="metric-label">更新時間</div><div class="metric-value" style="font-size:13px">${d10?.updated?.slice(0,16) ?? '—'}</div></div>
    </div>
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;flex-wrap:wrap;gap:8px">
        <div class="card-title" style="margin:0">10年期美債殖利率 歷史走勢</div>
        <div style="display:flex;gap:4px">
          ${['1M','3M','6M','1Y','ALL'].map(r =>
            `<button class="toggle-btn macro-range-btn ${r==='1Y'?'active':''}" data-range="${r}" onclick="macroRangeSwitch('us10y','${r}')">${r}</button>`
          ).join('')}
        </div>
      </div>
      <div style="height:320px;position:relative">${macroChartHtml('macro-chart-us10y')}</div>
    </div>
  `;
  window._macroHist['us10y'] = hist10;
  const filtered = filterHistByRange(hist10, '1Y');
  renderMacroChart('macro-chart-us10y', filtered.map(h => h.date), filtered.map(h => h.close), '10年期美債', '#1a5fa8');
}

/* ── 黃金子頁面 ── */
async function renderMacroGold() {
  const data = await _macroSubPageBase('gold');
  const wrap = document.getElementById('macro-sub-page');
  if (!wrap) return;
  const d = data?.gold;
  const hist = d?.history || [];
  const current = d?.current ?? null;

  wrap.innerHTML = `
    ${macroBackBtn()}
    <div class="page-header" style="margin-bottom:1rem">
      <div>
        <div class="page-title">黃金</div>
        <div class="page-subtitle">黃金期貨 (GC=F)・避險資產與通膨指標</div>
      </div>
    </div>
    <div id="macro-sub-chart"></div>
  `;
  renderMacroSubChart('macro-sub-chart', hist, current, '黃金 USD/oz', 'USD/oz', '#b7882b', 'gold');
}

/* ── 原油子頁面 ── */
async function renderMacroOil() {
  const data = await _macroSubPageBase('oil');
  const wrap = document.getElementById('macro-sub-page');
  if (!wrap) return;
  const d = data?.oil;
  const hist = d?.history || [];
  const current = d?.current ?? null;

  wrap.innerHTML = `
    ${macroBackBtn()}
    <div class="page-header" style="margin-bottom:1rem">
      <div>
        <div class="page-title">原油</div>
        <div class="page-subtitle">WTI 原油期貨 (CL=F)・全球經濟景氣與能源需求指標</div>
      </div>
    </div>
    <div id="macro-sub-chart"></div>
  `;
  renderMacroSubChart('macro-sub-chart', hist, current, '原油 USD/bbl', 'USD/bbl', '#4b5563', 'oil');
}
