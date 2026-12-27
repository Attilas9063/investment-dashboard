/* settings.js - 設定頁邏輯 */

async function renderSettings() {
  const s = await GET('/api/settings/');
  if (s.dark) document.getElementById('dark-toggle').checked = true;
  const fontMap = { 12:'font-sm', 14:'font-md', 16:'font-lg' };
  document.querySelectorAll('.font-btn').forEach(b => b.classList.remove('active'));
  if (fontMap[s.font]) document.getElementById(fontMap[s.font])?.classList.add('active');
  document.getElementById('usd-rate-input').value = s.usdRate || 32;
  document.getElementById('fee-discount-input').value = s.feeDiscount ?? 6;
  const lastEl = document.getElementById('last-update-time');
  if (lastEl) lastEl.textContent = s.lastPriceUpdate || '尚未更新';
  const webhookEl = document.getElementById('discord-webhook-input');
  if (webhookEl) webhookEl.value = s.discordWebhook || '';
}

async function saveWebhookS() {
  const v = document.getElementById('discord-webhook-input').value.trim();
  await POST('/api/settings/', { discordWebhook: v });
  const msg = document.getElementById('webhook-msg');
  msg.textContent = v ? '✓ 已儲存' : '✓ 已清除';
  msg.style.color = 'var(--green)';
  toast('Discord Webhook 已儲存');
}

async function saveFeeDiscountS() {
  const v = parseFloat(document.getElementById('fee-discount-input').value);
  if (!v || v <= 0 || v > 10) { toast('請輸入 1～10 之間的折扣數字'); return; }
  await POST('/api/settings/', { feeDiscount: v });
  const msg = document.getElementById('fee-discount-msg');
  msg.textContent = `✓ 已儲存：${v} 折（手續費 ${(0.1425 * v / 10).toFixed(4)}%）`;
  msg.style.color = 'var(--green)';
  toast(`手續費折扣已儲存：${v} 折`);
}

async function setThemeS(dark) {
  if (dark) document.documentElement.setAttribute('data-theme','dark');
  else document.documentElement.removeAttribute('data-theme');
  await POST('/api/settings/', { dark });
}

async function setFontS(size) {
  document.documentElement.style.setProperty('--font-size-base', size+'px');
  document.querySelectorAll('.font-btn').forEach(b => b.classList.remove('active'));
  const ids = { 12:'font-sm', 14:'font-md', 16:'font-lg' };
  if (ids[size]) document.getElementById(ids[size])?.classList.add('active');
  await POST('/api/settings/', { font: size });
}

async function fetchRateS() {
  const msg = document.getElementById('rate-msg');
  msg.textContent = '⏳ 抓取中…'; msg.style.color = 'var(--text3)';
  logMsg('開始抓取匯率…', 'info');
  try {
    const yahooUrl = 'https://query1.finance.yahoo.com/v8/finance/chart/USDTWD=X?interval=1d&range=5d';
    const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(yahooUrl)}`;
    const res = await fetch(proxyUrl);
    const outer = await res.json();
    const data = JSON.parse(outer.contents);
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (price) {
      document.getElementById('usd-rate-input').value = price.toFixed(2);
      msg.textContent = `✓ 抓取成功：1 USD = ${price.toFixed(2)} TWD（請按儲存）`;
      msg.style.color = 'var(--green)';
      logMsg(`匯率抓取成功：1 USD = ${price.toFixed(2)} TWD`, 'ok');
    } else throw new Error();
  } catch {
    msg.textContent = '⚠ 無法抓取，請手動輸入';
    msg.style.color = 'var(--red)';
    logMsg('匯率抓取失敗，請手動輸入', 'err');
  }
}

async function saveRateS() {
  const v = parseFloat(document.getElementById('usd-rate-input').value);
  if (!v || v <= 0) { toast('請輸入有效匯率'); return; }
  await POST('/api/settings/', { usdRate: v });
  toast(`匯率已儲存：1 USD = ${v} TWD`);
  logMsg(`匯率已儲存：1 USD = ${v} TWD`, 'ok');
}

async function importDataS(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async e => {
    try {
      const data = JSON.parse(e.target.result);
      if (!confirm('確定要載入備份？目前資料將被覆蓋。')) return;
      const res = await POST('/api/settings/import', data);
      if (res.error) { toast('格式不正確：' + res.error); return; }
      toast('備份載入成功！');
      loadPage('overview');
    } catch { toast('讀取失敗，請確認檔案格式'); }
  };
  reader.readAsText(file);
  input.value = '';
}

async function clearAllS() {
  if (!confirm('確定要清除所有資料？此操作無法還原！')) return;
  if (!confirm('再次確認：所有交易、快照、資金紀錄都會被刪除。')) return;
  await POST('/api/settings/clear', {});
  toast('所有資料已清除');
  loadPage('overview');
}

async function clearCacheS() {
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
  }
  toast('快取已清除，頁面即將重新載入…');
  setTimeout(() => location.reload(true), 1200);
}
