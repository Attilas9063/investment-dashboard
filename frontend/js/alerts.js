/* ================================================================
   alerts.js - 到價通知頁面
   ================================================================ */

window._alertMarket = 'TW';
window._alertCond = 'below';

async function renderAlerts() {
  await loadAlerts();
}

/* ── 載入清單 ── */
async function loadAlerts() {
  const el = document.getElementById('alerts-list');
  if (!el) return;
  try {
    const data = await GET('/api/alerts/');
    if (!Array.isArray(data)) { el.innerHTML = '<div class="empty-state">載入失敗</div>'; return; }
    if (data.length === 0) {
      el.innerHTML = `<div class="empty-state"><i class="fa-solid fa-bell-slash"></i><p>尚無到價通知設定</p></div>`;
      return;
    }

    const rows = data.map(a => {
      const triggered = a.triggered;
      const cond = a.condition === 'below' ? '跌破' : '突破';
      const condCls = a.condition === 'below' ? 'neg' : 'pos';
      const statusBadge = triggered
        ? `<span class="alert-badge triggered">已觸發</span>`
        : `<span class="alert-badge active">監控中</span>`;

      return `
        <div class="alert-row ${triggered ? 'alert-triggered' : ''}">
          <div class="alert-info">
            <div class="alert-name">${a.name} <span class="alert-symbol">${a.symbol}</span> <span class="alert-market-tag">${a.market}</span></div>
            <div class="alert-condition">
              <span class="${condCls}">${cond}</span>
              <strong>${fmt(a.price, 2)}</strong>
              ${a.note ? `<span class="alert-note">・${a.note}</span>` : ''}
            </div>
            ${triggered ? `<div class="alert-time">觸發時間：${a.triggered_at}</div>` : ''}
          </div>
          <div class="alert-actions">
            ${statusBadge}
            ${triggered ? `<button class="btn btn-sm" onclick="resetAlert(${a.id})"><i class="fa-solid fa-rotate-left"></i> 重置</button>` : ''}
            <button class="btn btn-sm btn-danger" onclick="deleteAlert(${a.id})"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>`;
    }).join('');

    el.innerHTML = `<div class="alerts-wrap">${rows}</div>`;
  } catch(e) {
    el.innerHTML = '<div class="empty-state">載入失敗</div>';
  }
}

/* ── Modal ── */
function openAlertModal() {
  _alertMarket = 'TW';
  _alertCond   = 'below';
  document.getElementById('alert-symbol').value = '';
  document.getElementById('alert-name').value   = '';
  document.getElementById('alert-price').value  = '';
  document.getElementById('alert-note').value   = '';
  document.getElementById('alert-market-tw').classList.add('active');
  document.getElementById('alert-market-us').classList.remove('active');
  document.getElementById('alert-cond-below').classList.add('active');
  document.getElementById('alert-cond-above').classList.remove('active');
  document.getElementById('alert-modal').style.display = 'flex';
}

function closeAlertModal(e) {
  if (!e || e.target.id === 'alert-modal') {
    document.getElementById('alert-modal').style.display = 'none';
  }
}

function setAlertMarket(m) {
  _alertMarket = m;
  document.getElementById('alert-market-tw').classList.toggle('active', m === 'TW');
  document.getElementById('alert-market-us').classList.toggle('active', m === 'US');
}

function setAlertCond(c) {
  _alertCond = c;
  document.getElementById('alert-cond-below').classList.toggle('active', c === 'below');
  document.getElementById('alert-cond-above').classList.toggle('active', c === 'above');
}

async function submitAlert() {
  const symbol = document.getElementById('alert-symbol').value.trim();
  const name   = document.getElementById('alert-name').value.trim();
  const price  = parseFloat(document.getElementById('alert-price').value);
  const note   = document.getElementById('alert-note').value.trim();

  if (!symbol) { toast('請輸入股票代號'); return; }
  if (!name)   { toast('請輸入股票名稱'); return; }
  if (!price || price <= 0) { toast('請輸入有效目標價'); return; }

  const res = await POST('/api/alerts/', {
    market: _alertMarket, symbol, name,
    condition: _alertCond, price, note,
  });

  if (res.error) { toast(res.error); return; }
  closeAlertModal();
  toast('通知已新增');
  loadAlerts();
}

/* ── 刪除 / 重置 ── */
async function deleteAlert(id) {
  if (!confirm('確定刪除這筆通知？')) return;
  await DELETE(`/api/alerts/${id}`);
  toast('已刪除');
  loadAlerts();
}

async function resetAlert(id) {
  await POST(`/api/alerts/${id}/reset`, {});
  toast('已重置，繼續監控');
  loadAlerts();
}
