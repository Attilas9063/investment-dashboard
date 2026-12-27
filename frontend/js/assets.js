/* assets.js - 資產水位頁邏輯 */

async function renderAssets() {
  document.getElementById('a-date').value = today();
  await refreshAssets();
}

async function refreshAssets() {
  const snapshots = await GET('/api/assets/');
  const tbody = document.getElementById('assets-body');
  if (!snapshots.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><i class="fa-solid fa-water"></i>尚無資產快照</div></td></tr>`;
  } else {
    tbody.innerHTML = snapshots.map(s => `<tr>
      <td>${s.date}</td>
      <td class="r">${fmt(s.tw)}</td>
      <td class="r">${fmt(s.us, 2)}</td>
      <td class="r">${fmt(s.cash)}</td>
      <td class="r">${fmt(s.other||0)}</td>
      <td class="r"><strong>${fmt(s.totalTWD)}</strong></td>
      <td style="font-size:11px;color:var(--text3)">${s.note||'—'}</td>
      <td><button class="btn btn-xs btn-danger" onclick="deleteSnapshot('${s.date}')"><i class="fa-solid fa-trash"></i></button></td>
    </tr>`).join('');
  }
  renderFullChart(snapshots);
}

function renderFullChart(snapshots) {
  if (charts['full']) charts['full'].destroy();
  const ctx = document.getElementById('assetFullChart')?.getContext('2d');
  if (!ctx || !snapshots.length) return;
  const asc = snapshots.slice().sort((a,b)=>a.date.localeCompare(b.date));
  const { text, grid } = chartColors();
  charts['full'] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: asc.map(s => s.date),
      datasets: [
        { label:'台股(TWD)',  data: asc.map(s=>s.tw||0),    borderColor:'#2563eb', tension:0.4, fill:false, borderWidth:2, pointRadius:3 },
        { label:'美股(USD)',  data: asc.map(s=>s.us||0),    borderColor:'#16a34a', tension:0.4, fill:false, borderWidth:2, pointRadius:3, borderDash:[5,3] },
        { label:'現金(TWD)', data: asc.map(s=>s.cash||0),  borderColor:'#d97706', tension:0.4, fill:false, borderWidth:2, pointRadius:3, borderDash:[2,4] },
        { label:'其他(TWD)', data: asc.map(s=>s.other||0), borderColor:'#7c3aed', tension:0.4, fill:false, borderWidth:2, pointRadius:3, borderDash:[6,2] },
      ]
    },
    options: { responsive:true, maintainAspectRatio:false, plugins:{ legend:{ labels:{ boxWidth:10, font:{size:11}, color:text } } }, scales:{ x:{ ticks:{font:{size:11},color:text,maxRotation:45}, grid:{color:grid} }, y:{ ticks:{font:{size:11},color:text,callback:v=>fmt(v)}, grid:{color:grid} } } }
  });
}

async function autoFill() {
  const data = await GET('/api/assets/autofill');
  document.getElementById('a-tw').value   = data.tw   || '';
  document.getElementById('a-us').value   = data.us   || '';
  document.getElementById('a-cash').value = data.cash || '';
  toast('已自動帶入總覽數值，確認後按「記錄快照」');
}

async function addSnapshot() {
  const body = {
    date:  document.getElementById('a-date').value,
    tw:    document.getElementById('a-tw').value   || 0,
    us:    document.getElementById('a-us').value   || 0,
    cash:  document.getElementById('a-cash').value || 0,
    other: document.getElementById('a-other').value|| 0,
    note:  document.getElementById('a-note').value
  };
  if (!body.date) { toast('請選擇日期'); return; }
  const res = await POST('/api/assets/', body);
  if (res.error) { toast(res.error); return; }
  ['a-tw','a-us','a-cash','a-other','a-note'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('a-date').value = today();
  toast('快照已記錄');
  refreshAssets();
}

async function deleteSnapshot(date) {
  if (!confirm('確定刪除此快照？')) return;
  await DELETE(`/api/assets/${date}`);
  toast('快照已刪除');
  refreshAssets();
}
