/* fundamental.js - 基本面總覽頁邏輯 */

async function renderFundamental() {
  const grid = document.getElementById('fund-grid');
  const subtitle = document.getElementById('fund-subtitle');
  if (!grid) return;

  try {
    const list = await GET('/api/fundamental/list');

    if (!list || list.length === 0) {
      grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-chart-bar"></i>目前無持股基本面資料</div>';
      subtitle.textContent = '點擊股票卡片查看詳細基本面';
      return;
    }

    subtitle.textContent = `${list.length} 支持股 · 點擊卡片查看詳細基本面`;

    grid.innerHTML = list.map(item => {
      const hasFund = item.has_fundamental;
      const price = item.current_price ? `NT$${fmt(item.current_price)}` : '—';
      const pe = item.forward_pe ? `${item.forward_pe}x` : '—';
      const gradeColor = { A: '#2563eb', B: '#16a34a', C: '#d97706', D: '#9a9a9a' }[item.grade] || '#9a9a9a';

      return `
        <div class="fund-card ${hasFund ? 'fund-card-active' : 'fund-card-inactive'}"
             onclick="${hasFund ? `loadFundamentalDetail('${item.symbol}')` : 'void(0)'}">
          <div class="fund-card-inner">

            <!-- 左：名稱 / 代號 -->
            <div class="fund-card-col fund-card-col-left">
              <div class="fund-card-top">${item.name}</div>
              <div class="fund-card-bottom fund-card-highlight">${item.symbol}</div>
            </div>

            <!-- 中：股價 -->
            <div class="fund-card-col fund-card-col-mid">
              <div class="fund-card-top">股價</div>
              <div class="fund-card-bottom fund-card-highlight">${price}</div>
            </div>

            <!-- 右：前瞻PE -->
            <div class="fund-card-col fund-card-col-right">
              <div class="fund-card-top">前瞻PE</div>
              <div class="fund-card-bottom fund-card-highlight">${hasFund ? pe : '—'}</div>
              ${!hasFund ? '<div class="fund-card-no-data">尚無資料</div>' : ''}
            </div>

            ${item.grade ? `<div class="fund-card-grade" style="background:${gradeColor}">${item.grade}</div>` : ''}
          </div>
          <div class="fund-card-shine"></div>
        </div>
      `;
    }).join('');

  } catch (e) {
    grid.innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>載入失敗</div>';
  }
}

function loadFundamentalDetail(symbol) {
  window._fundSymbol = symbol;
  loadPage('fundamental_detail');
}

async function refreshFundamentals() {
  toast('基本面資料更新中，請稍候…');
  await POST('/api/fundamental/refresh', {});
  logMsg('基本面資料更新已在背景執行', 'info');
}
