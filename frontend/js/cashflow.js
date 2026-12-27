/* cashflow.js - 資金異動頁邏輯 */

async function renderCashflow() {
  document.getElementById('cf-date').value = today();
  await refreshCashflow();
}

async function refreshCashflow() {
  const data = await GET('/api/cashflow/');
  const { ledger, balance } = data;

  // 指標卡片
  const totalIn  = ledger.filter(e => e.amount > 0 && e.source === '手動').reduce((s,e)=>s+e.amount, 0);
  const totalOut = ledger.filter(e => e.amount < 0 && e.source === '手動').reduce((s,e)=>s+Math.abs(e.amount), 0);
  const buySpend = ledger.filter(e => e.type === '買股支出').reduce((s,e)=>s+Math.abs(e.amount), 0);

  document.getElementById('cash-metrics').innerHTML = `
    <div class="metric"><div class="metric-label">現金餘額（TWD）</div><div class="metric-value ${balance<0?'neg':''}">${fmt(balance)}</div><div class="metric-sub neu">自動計算</div></div>
    <div class="metric"><div class="metric-label">累計存入</div><div class="metric-value pos">+${fmt(totalIn)}</div><div class="metric-sub neu">外部資金投入</div></div>
    <div class="metric"><div class="metric-label">累計提取</div><div class="metric-value neg">-${fmt(totalOut)}</div><div class="metric-sub neu">從帳戶提出</div></div>
    <div class="metric"><div class="metric-label">買股支出</div><div class="metric-value neg">-${fmt(buySpend)}</div><div class="metric-sub neu">含手續費(TWD)</div></div>
  `;

  const tbody = document.getElementById('cashflow-body');
  if (!ledger.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-money-bill-transfer"></i>尚無資金異動紀錄</div></td></tr>`;
    return;
  }
  tbody.innerHTML = ledger.map(e => `<tr>
    <td>${e.date}</td>
    <td><span class="badge ${e.amount>=0?'badge-in':'badge-out'}">${e.type}</span></td>
    <td style="font-size:12px;color:var(--text2)">${e.source}</td>
    <td class="r ${e.amount>=0?'pos':'neg'}">${e.amount>=0?'+':''}${fmt(e.amount)}</td>
    <td class="r">${fmt(e.balance)}</td>
    <td style="font-size:11px;color:var(--text3)">${e.note||'—'}</td>
    <td>${e.deletable ? `<button class="btn btn-xs btn-danger" onclick="deleteCashflow(${e.id})"><i class="fa-solid fa-trash"></i></button>` : ''}</td>
  </tr>`).join('');
}

async function addCashflow() {
  const body = {
    date:   document.getElementById('cf-date').value,
    type:   document.getElementById('cf-type').value,
    amount: document.getElementById('cf-amount').value,
    note:   document.getElementById('cf-note').value.trim()
  };
  const msg = document.getElementById('cf-msg');
  const res = await POST('/api/cashflow/', body);
  if (res.error) { msg.textContent = res.error; msg.className = 'msg err'; return; }
  msg.textContent = `✓ 已記錄 ${body.type==='in'?'存入':'提取'} ${fmt(parseFloat(body.amount))} TWD`;
  msg.className = 'msg ok';
  setTimeout(() => msg.textContent = '', 3000);
  document.getElementById('cf-amount').value = '';
  document.getElementById('cf-note').value = '';
  document.getElementById('cf-date').value = today();
  refreshCashflow();
}

async function deleteCashflow(id) {
  if (!confirm('確定要刪除此筆紀錄？')) return;
  await DELETE(`/api/cashflow/${id}`);
  toast('紀錄已刪除');
  refreshCashflow();
}
