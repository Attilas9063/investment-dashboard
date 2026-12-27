/* ================================================================
   app.js - 主邏輯（頁面切換、共用工具函式、API 呼叫）
   ================================================================ */

const PAGES = ['stock', 'futures', 'cashflow', 'assets', 'capital', 'settings', 'notifications', 'futures_trades', 'macro', 'news'];
let currentPage = null;
let charts = {};

/* ── 頁面載入 ── */
async function loadPage(page) {
  currentPage = page;

  // 更新側邊欄 active 狀態（fundamental_detail 也高亮 fundamental）
  const stockPages = ['overview','holdings','trades','fundamental','fundamental_detail','technical','market','alerts','cashflow','assets','capital','watchlist'];
  const futuresPages = ['futures_trades','futures_holdings','futures_overview'];
  const macroPages = ['macro_vix','macro_bonds','macro_gold','macro_oil'];
  const activeKey = stockPages.includes(page) ? 'stock' : futuresPages.includes(page) ? 'futures' : macroPages.includes(page) ? 'macro' : page;

  document.querySelectorAll('.nav-item').forEach((el, i) => {
    el.classList.toggle('active', PAGES[i] === activeKey);
  });

  // 載入 HTML 片段
  const main = document.getElementById('main-content');
  try {
    const res = await fetch(`/pages/${page}.html`);
    const html = await res.text();
    main.innerHTML = `<div class="page-content">${html}</div>`;
  } catch {
    main.innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>頁面載入失敗</div>';
    return;
  }

  // 銷毀舊圖表
  Object.values(charts).forEach(c => c.destroy());
  charts = {};

  // JS 模組名稱對應
  const scriptMap = {
    overview:           '/js/overview.js',
    holdings:           '/js/holdings.js',
    trades:             '/js/trades.js',
    cashflow:           '/js/cashflow.js',
    assets:             '/js/assets.js',
    settings:           '/js/settings.js',
    notifications:      '/js/notifications.js',
    fundamental:        '/js/fundamental.js',
    fundamental_detail: '/js/fundamental_detail.js',
    technical:          '/js/technical.js',
    market:             '/js/market.js',
    alerts:             '/js/alerts.js',
    stock:              '/js/stock.js',
    futures_trades:     '/js/futures_trades.js',
    futures_holdings:   '/js/futures_holdings.js',
    futures_overview:   '/js/futures_overview.js',
    futures:            '/js/futures.js',
    capital:            '/js/capital.js',
    watchlist:          '/js/watchlist.js',
    news:               '/js/news.js',
    macro:              '/js/macro.js',
    macro_vix:          '/js/macro.js',
    macro_bonds:        '/js/macro.js',
    macro_gold:         '/js/macro.js',
    macro_oil:          '/js/macro.js',
  };

  // render 函式名稱對應
  const renderMap = {
    overview:           'renderOverview',
    holdings:           'renderHoldings',
    trades:             'renderTrades',
    cashflow:           'renderCashflow',
    assets:             'renderAssets',
    settings:           'renderSettings',
    notifications:      'renderNotifications',
    fundamental:        'renderFundamental',
    fundamental_detail: 'renderFundamentalDetail',
    technical:          'renderTechnical',
    market:             'renderMarket',
    alerts:             'renderAlerts',
    stock:              'renderStock',
    futures_trades:     'renderFuturesTrades',
    futures_holdings:   'renderFuturesHoldings',
    futures_overview:   'renderFuturesOverview',
    futures:            'renderFutures',
    capital:            'renderCapital',
    watchlist:          'renderWatchlist',
    news:               'renderNews',
    macro:              'renderMacro',
    macro_vix:          'renderMacroVix',
    macro_bonds:        'renderMacroBonds',
    macro_gold:         'renderMacroGold',
    macro_oil:          'renderMacroOil',
  };

  const src = scriptMap[page];
  const fnName = renderMap[page];
  if (src && fnName) {
    await loadScript(src);
    // 等一個 tick 確保 script 內的函式已註冊到全域
    setTimeout(() => {
      if (typeof window[fnName] === 'function') {
        window[fnName]();
      }
    }, 0);
  }
}

/* ── 動態載入 JS ── */
function loadScript(src) {
  return new Promise((resolve) => {
    const existing = document.querySelector(`script[data-page-script="${src}"]`);
    if (existing) existing.remove();
    const s = document.createElement('script');
    s.src = src + '?v=' + Date.now();
    s.setAttribute('data-page-script', src);
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
}

/* ── API 工具 ── */
async function api(method, url, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  return res.json();
}
const GET    = (url)        => api('GET', url);
const POST   = (url, body)  => api('POST', url, body);
const PUT    = (url, body)  => api('PUT', url, body);
const DELETE = (url)        => api('DELETE', url);

/* ── 格式化工具 ── */
function fmt(n, dec = 0) {
  if (n === undefined || n === null || isNaN(n)) return '—';
  return Number(n).toLocaleString('zh-TW', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
function fmtPct(n) {
  if (isNaN(n) || n === null) return '—';
  return (n >= 0 ? '+' : '') + Number(n).toFixed(2) + '%';
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function pnlClass(n) {
  return n > 0 ? 'pos' : n < 0 ? 'neg' : 'neu';
}

/* ── Toast 通知 ── */
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

/* ── 通知儲存（記憶體）── */
const MSG_MAX = 30;
let _notifications = [];

function logMsg(text, type = 'info') {
  const now = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  _notifications.unshift({ text, type, time: now });
  if (_notifications.length > MSG_MAX) _notifications.pop();
}

function getNotifications() {
  return _notifications;
}

function clearNotificationStore() {
  _notifications = [];
}

/* ── 左側邊欄收放 ── */
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const icon = document.getElementById('sidebar-toggle-icon');
  const main = document.getElementById('main-content');
  const collapsed = sidebar.classList.toggle('collapsed');
  icon.className = collapsed ? 'fa-solid fa-chevron-right' : 'fa-solid fa-chevron-left';
  main.style.marginLeft = collapsed ? 'var(--sidebar-collapsed-w)' : 'var(--sidebar-w)';
}

/* ── 設定：主題與字體 ── */
async function applyStoredSettings() {
  try {
    const s = await GET('/api/settings/');
    if (s.dark) document.documentElement.setAttribute('data-theme', 'dark');
    if (s.font) document.documentElement.style.setProperty('--font-size-base', s.font + 'px');
  } catch {}
}

/* ── 圖表色盤 ── */
const PALETTE = ['#2563eb','#16a34a','#d97706','#dc2626','#7c3aed','#0891b2','#be185d','#65a30d','#ea580c','#0d9488'];
function chartColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return { text: dark ? '#9a9a9a' : '#888', grid: dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' };
}
function isDark() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

/* ── 啟動 ── */
applyStoredSettings();
