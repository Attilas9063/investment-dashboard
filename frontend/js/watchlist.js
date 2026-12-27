/* ================================================================
   watchlist.js - 觀察清單
   ================================================================ */

let _dragSrc = null;

async function renderWatchlist() {
  await wlLoad();
}

/* ── 讀取清單並抓股價 ── */
async function wlLoad() {
  const list = document.getElementById('wl-list');
  if (!list) return;
  list.innerHTML = '<div style="color:var(--text-muted,#7a90a8);font-size:12px;text-align:center;padding:40px 0">載入中…</div>';

  try {
    const items = await GET('/api/watchlist/quotes');
    if (!items || items.length === 0) {
      list.innerHTML = '<div style="color:var(--text-muted,#7a90a8);font-size:12px;text-align:center;padding:40px 0">尚無標的，請新增</div>';
      return;
    }
    wlRender(items);
  } catch {
    list.innerHTML = '<div style="color:var(--text-muted,#7a90a8);font-size:12px;text-align:center;padding:40px 0">讀取失敗</div>';
  }
}

/* ── 渲染清單 ── */
function wlRender(items) {
  const list = document.getElementById('wl-list');
  if (!list) return;

  const header = `
    <div style="display:grid;grid-template-columns:24px 1fr 2fr 1fr 1fr 1fr;gap:0;padding:6px 16px;margin-bottom:4px">
      <div></div>
      <div style="font-size:10px;color:var(--text-muted,#7a90a8)">代號</div>
      <div style="font-size:10px;color:var(--text-muted,#7a90a8)">名稱</div>
      <div style="font-size:10px;color:var(--text-muted,#7a90a8);text-align:right">股價</div>
      <div style="font-size:10px;color:var(--text-muted,#7a90a8);text-align:right">漲跌</div>
      <div style="font-size:10px;color:var(--text-muted,#7a90a8);text-align:right">漲跌%</div>
    </div>`;

  const rows = items.map(item => {
    const { symbol, market, name, price, change, change_pct } = item;
    const priceStr  = price  !== null ? price.toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
    const changeStr = change !== null ? (change >= 0 ? '+' : '') + change.toFixed(2) : '—';
    const pctStr    = change_pct !== null ? (change_pct >= 0 ? '+' : '') + change_pct.toFixed(2) + '%' : '—';
    const color     = change_pct === null ? 'var(--text-muted,#7a90a8)' : change_pct > 0 ? '#16a34a' : change_pct < 0 ? '#dc2626' : 'var(--text-muted,#7a90a8)';
    const key       = `${market}:${symbol}`;

    return `
      <div class="wl-row" draggable="true" data-key="${key}"
        style="display:grid;grid-template-columns:24px 1fr 2fr 1fr 1fr 1fr;gap:0;align-items:center;padding:12px 16px;background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;margin-bottom:8px;cursor:grab;transition:opacity 0.15s,border-color 0.15s"
        ondragstart="wlDragStart(event)"
        ondragover="wlDragOver(event)"
        ondrop="wlDrop(event)"
        ondragend="wlDragEnd(event)">
        <div style="color:var(--text-muted,#7a90a8);font-size:14px;cursor:grab">⠿</div>
        <div>
          <div style="font-size:13px;font-weight:700">${symbol}</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8);margin-top:2px">${market}</div>
        </div>
        <div style="font-size:12px;color:var(--text-muted,#7a90a8);padding-right:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${name}</div>
        <div style="font-size:13px;font-weight:700;text-align:right">${priceStr}</div>
        <div style="font-size:13px;color:${color};text-align:right">${changeStr}</div>
        <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px">
          <span style="font-size:13px;color:${color}">${pctStr}</span>
          <button onclick="wlDelete('${market}','${symbol}')"
            style="background:none;border:1px solid var(--border-color,#1e2d3d);color:var(--text-muted,#7a90a8);border-radius:6px;padding:3px 8px;cursor:pointer;font-size:10px;white-space:nowrap"
            onmouseover="this.style.borderColor='#dc2626';this.style.color='#dc2626'"
            onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)';this.style.color='var(--text-muted,#7a90a8)'">刪除</button>
        </div>
      </div>`;
  }).join('');

  list.innerHTML = header + rows;
}

/* ── 拖曳事件 ── */
function wlDragStart(e) {
  _dragSrc = e.currentTarget;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', _dragSrc.dataset.key);
  setTimeout(() => { _dragSrc.style.opacity = '0.4'; }, 0);
}

function wlDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const row = e.currentTarget;
  if (row === _dragSrc) return;
  row.style.borderColor = 'var(--accent,#2563eb)';
}

function wlDrop(e) {
  e.preventDefault();
  const target = e.currentTarget;
  if (!_dragSrc || target === _dragSrc) return;

  const list = document.getElementById('wl-list');
  const rows = [...list.querySelectorAll('.wl-row')];
  const srcIdx = rows.indexOf(_dragSrc);
  const tgtIdx = rows.indexOf(target);

  // DOM 重排
  if (srcIdx < tgtIdx) {
    target.parentNode.insertBefore(_dragSrc, target.nextSibling);
  } else {
    target.parentNode.insertBefore(_dragSrc, target);
  }

  target.style.borderColor = 'var(--border-color,#1e2d3d)';

  // 存回後端
  wlSaveOrder();
}

function wlDragEnd(e) {
  if (_dragSrc) _dragSrc.style.opacity = '1';
  document.querySelectorAll('.wl-row').forEach(r => {
    r.style.borderColor = 'var(--border-color,#1e2d3d)';
  });
  _dragSrc = null;
}

/* ── 儲存排序 ── */
async function wlSaveOrder() {
  const rows = [...document.querySelectorAll('.wl-row')];
  const order = rows.map(r => r.dataset.key);
  try {
    await POST('/api/watchlist/reorder', { order });
  } catch {
    toast('排序儲存失敗');
  }
}

/* ── 新增標的 ── */
async function wlAdd() {
  const symbol = (document.getElementById('wl-input').value || '').trim().toUpperCase();
  const market = document.getElementById('wl-market').value;
  if (!symbol) return;

  try {
    const res = await POST('/api/watchlist/', { symbol, market });
    if (res.error) { toast(res.error); return; }
    document.getElementById('wl-input').value = '';
    toast(`已新增 ${market}:${symbol}`);
    await wlLoad();
  } catch {
    toast('新增失敗');
  }
}

/* ── 刪除標的 ── */
async function wlDelete(market, symbol) {
  try {
    const res = await fetch(`/api/watchlist/${market}/${symbol}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.error) { toast(data.error); return; }
    toast(`已刪除 ${market}:${symbol}`);
    await wlLoad();
  } catch {
    toast('刪除失敗');
  }
}

/* ── 重新整理 ── */
async function wlRefresh() {
  await wlLoad();
}
