/* fundamental_detail.js - 個股基本面詳細頁邏輯 */

async function renderFundamentalDetail() {
  const symbol = window._fundSymbol;
  const content = document.getElementById('fd-content');
  const title = document.getElementById('fd-title');
  const subtitle = document.getElementById('fd-subtitle');
  if (!content || !symbol) return;

  try {
    const d = await GET(`/api/fundamental/${symbol}`);

    if (!d.has_data) {
      title.textContent = symbol;
      subtitle.textContent = '尚無基本面資料';
      content.innerHTML = `
        <div class="card">
          <div class="empty-state">
            <i class="fa-solid fa-file-circle-xmark"></i>
            尚無基本面資料<br>
            <small style="margin-top:8px;display:block;color:var(--text3)">
              請將 ${symbol}_fundamental.txt 放入 research/fundamentals/ 資料夾
            </small>
          </div>
        </div>`;
      return;
    }

    title.textContent = `${d.symbol} ${d.name}`;
    subtitle.textContent = `${d.exchange_label} · ${d.industry || ''} · 資料截止 ${d.cutoff || '—'} · ${d.version || ''}`;

    const gradeColor = { A: '#2563eb', B: '#16a34a', C: '#d97706', D: '#9a9a9a' }[d.grade] || '#9a9a9a';

    // ── 溫度計估值邏輯 ──
    const anchorKeys = ['cheap', 'fair_low', 'fair', 'fair_high', 'expensive'];
    const anchorLabels = { cheap: '便宜價', fair_low: '偏便宜', fair: '合理價', fair_high: '偏貴', expensive: '昂貴價' };
    const anchorColors = { cheap: '#16a34a', fair_low: '#65a30d', fair: '#d97706', fair_high: '#ea580c', expensive: '#dc2626' };

    function calcThermometerPos(price, anchors) {
      if (!price || !anchors.cheap || !anchors.expensive) return null;
      const minPrice = anchors.cheap.price;
      const maxPrice = anchors.expensive.price;
      return Math.min(100, Math.max(0, (price - minPrice) / (maxPrice - minPrice) * 100));
    }
    const thermPos = calcThermometerPos(d.current_price, d.anchors);

    function anchorPos(key, anchors) {
      if (!anchors.cheap || !anchors.expensive || !anchors[key]) return null;
      const minPrice = anchors.cheap.price;
      const maxPrice = anchors.expensive.price;
      return Math.min(100, Math.max(0, (anchors[key].price - minPrice) / (maxPrice - minPrice) * 100));
    }

    // ── EPS 三情境表格 ──
    const scenarios = d.eps_scenarios || {};
    const forecastYears = d.eps_forecast.map(e => e.year);

    function epsTable() {
      if (Object.keys(scenarios).length > 0) {
        return `
          <table>
            <thead>
              <tr>
                <th>情境</th>
                ${forecastYears.map(y => `<th class="r">${y}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${[['conservative','保守'],['base','基本'],['optimistic','樂觀']].map(([k, label]) => `
                <tr ${k === 'base' ? 'class="total-row"' : ''}>
                  <td>${label} ${k === 'base' ? '★' : ''}</td>
                  ${forecastYears.map(y => {
                    const val = scenarios[y] ? scenarios[y][k] : null;
                    return `<td class="r">${val ? val + '元' : '—'}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
              <tr>
                <td style="font-size:11px;color:var(--text3)">隱含PE（基本）</td>
                ${d.eps_forecast.map(e => `<td class="r" style="font-size:11px;color:var(--text3)">${e.current_pe ? e.current_pe + 'x' : '—'}</td>`).join('')}
              </tr>
            </tbody>
          </table>
        `;
      }
      return `
        <table>
          <thead><tr><th>年度</th>${forecastYears.map(y => `<th class="r">${y}</th>`).join('')}</tr></thead>
          <tbody>
            <tr>
              <td>基本EPS</td>
              ${d.eps_forecast.map(e => `<td class="r">${e.eps}元</td>`).join('')}
            </tr>
            <tr>
              <td style="font-size:11px;color:var(--text3)">隱含PE</td>
              ${d.eps_forecast.map(e => `<td class="r" style="font-size:11px;color:var(--text3)">${e.current_pe ? e.current_pe + 'x' : '—'}</td>`).join('')}
            </tr>
          </tbody>
        </table>
      `;
    }

    // ── 資料處理 ──
    // 完整資料（36筆月營收 / 16筆季EPS）供計算用
    const allRevenue = d.monthly_revenue || [];
    const allEps = d.quarterly_eps || [];

    // 顯示資料（最新12筆 / 最新8筆）
    const displayRevenue = allRevenue.slice(-12);
    const displayEps = allEps.slice(-8);

    // 建立完整月營收查詢 map（用完整36筆）
    const revenueMap = {};
    allRevenue.forEach(r => { revenueMap[`${r.year}/${String(r.month).padStart(2,'0')}`] = r.revenue; });

    // 建立完整季EPS查詢 map（用完整16筆）
    const epsMap = {};
    allEps.forEach(e => { epsMap[`${e.year}Q${e.quarter}`] = e.eps; });

    function getLastYearRevenue(year, month) {
      return revenueMap[`${year-1}/${String(month).padStart(2,'0')}`] ?? null;
    }
    function getLastMonthRevenue(year, month) {
      const lm = month === 1 ? 12 : month - 1;
      const ly = month === 1 ? year - 1 : year;
      return revenueMap[`${ly}/${String(lm).padStart(2,'0')}`] ?? null;
    }
    function getLastYearEps(year, quarter) {
      return epsMap[`${year-1}Q${quarter}`] ?? null;
    }
    function pctChange(cur, prev) {
      if (cur === null || cur === undefined || prev === null || prev === undefined || prev === 0) return null;
      return ((cur - prev) / Math.abs(prev) * 100).toFixed(2);
    }

    // 累計營收：從當年1月累加到當月（用完整36筆資料）
    // 累計營收：從當年1月累加到當月，若1月無資料則從最早有資料的月份開始
    function getCumulativeRevenue(year, month) {
      let total = 0;
      let hasAny = false;
      for (let m = 1; m <= month; m++) {
        const key = `${year}/${String(m).padStart(2,'0')}`;
        const val = revenueMap[key];
        if (val === undefined) {
          if (hasAny) return null; // 中間有缺口
          continue; // 開頭缺口（資料還沒開始），跳過
        }
        total += val;
        hasAny = true;
      }
      return hasAny ? total : null;
    }

    // 累計EPS：從當年Q1累加到當季，若Q1無資料則從最早有資料的季度開始
    function getCumulativeEps(year, quarter) {
      let total = 0;
      let hasAny = false;
      for (let q = 1; q <= quarter; q++) {
        const val = epsMap[`${year}Q${q}`];
        if (val === undefined || val === null) {
          if (hasAny) return null; // 中間有缺口
          continue; // 開頭缺口，跳過
        }
        total += val;
        hasAny = true;
      }
      return hasAny ? Math.round(total * 100) / 100 : null;
    }

    // 季增率（QoQ）：找上一季EPS
    function getLastQuarterEps(year, quarter) {
      const lq = quarter === 1 ? 4 : quarter - 1;
      const ly = quarter === 1 ? year - 1 : year;
      return epsMap[`${ly}Q${lq}`] ?? null;
    }

    // 月營收明細表格（最新12筆，由新到舊）
    function revenueTable() {
      const rows = [...displayRevenue].reverse();
      return `
        <table>
          <thead>
            <tr>
              <th>年度/月份</th>
              <th class="r">當月營收</th>
              <th class="r">月增率%</th>
              <th class="r">去年同月</th>
              <th class="r">年增率%</th>
              <th class="r">累計營收</th>
              <th class="r">去年同期累計</th>
              <th class="r">累計年增率%</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const lastMonth = getLastMonthRevenue(r.year, r.month);
              const lastYear = getLastYearRevenue(r.year, r.month);
              const mom = pctChange(r.revenue, lastMonth);
              const yoy = pctChange(r.revenue, lastYear);
              const cumCur = getCumulativeRevenue(r.year, r.month);
              const cumPrev = getCumulativeRevenue(r.year - 1, r.month);
              const cumYoy = pctChange(cumCur, cumPrev);
              const momClass = mom === null ? '' : parseFloat(mom) >= 0 ? 'pos' : 'neg';
              const yoyClass = yoy === null ? '' : parseFloat(yoy) >= 0 ? 'pos' : 'neg';
              const cumYoyClass = cumYoy === null ? '' : parseFloat(cumYoy) >= 0 ? 'pos' : 'neg';
              return `<tr>
                <td>${r.label}</td>
                <td class="r">${fmt(Math.round(r.revenue/1000))}M</td>
                <td class="r ${momClass}">${mom !== null ? (parseFloat(mom) >= 0 ? '+' : '') + mom + '%' : '—'}</td>
                <td class="r">${lastYear !== null ? fmt(Math.round(lastYear/1000)) + 'M' : '—'}</td>
                <td class="r ${yoyClass}">${yoy !== null ? (parseFloat(yoy) >= 0 ? '+' : '') + yoy + '%' : '—'}</td>
                <td class="r">${cumCur !== null ? fmt(Math.round(cumCur/1000)) + 'M' : '—'}</td>
                <td class="r">${cumPrev !== null ? fmt(Math.round(cumPrev/1000)) + 'M' : '—'}</td>
                <td class="r ${cumYoyClass}">${cumYoy !== null ? (parseFloat(cumYoy) >= 0 ? '+' : '') + cumYoy + '%' : '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    // 季EPS明細表格（最新8筆，由新到舊）
    function epsDetailTable() {
      const rows = [...displayEps].reverse();
      return `
        <table>
          <thead>
            <tr>
              <th>年季</th>
              <th class="r">單季EPS</th>
              <th class="r">季增率%</th>
              <th class="r">去年同季</th>
              <th class="r">年增率%</th>
              <th class="r">累計EPS</th>
              <th class="r">去年同期累計</th>
              <th class="r">累計年增率%</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(e => {
              const lastQuarterEps = getLastQuarterEps(e.year, e.quarter);
              const lastYearEps = getLastYearEps(e.year, e.quarter);
              const qoq = pctChange(e.eps, lastQuarterEps);
              const yoy = pctChange(e.eps, lastYearEps);
              const cumCur = getCumulativeEps(e.year, e.quarter);
              const cumPrev = getCumulativeEps(e.year - 1, e.quarter);
              const cumYoy = pctChange(cumCur, cumPrev);
              const qoqClass = qoq === null ? '' : parseFloat(qoq) >= 0 ? 'pos' : 'neg';
              const yoyClass = yoy === null ? '' : parseFloat(yoy) >= 0 ? 'pos' : 'neg';
              const cumYoyClass = cumYoy === null ? '' : parseFloat(cumYoy) >= 0 ? 'pos' : 'neg';
              return `<tr>
                <td>${e.label}</td>
                <td class="r">${e.eps}</td>
                <td class="r ${qoqClass}">${qoq !== null ? (parseFloat(qoq) >= 0 ? '+' : '') + qoq + '%' : '—'}</td>
                <td class="r">${lastYearEps !== null ? lastYearEps : '—'}</td>
                <td class="r ${yoyClass}">${yoy !== null ? (parseFloat(yoy) >= 0 ? '+' : '') + yoy + '%' : '—'}</td>
                <td class="r">${cumCur !== null ? cumCur : '—'}</td>
                <td class="r">${cumPrev !== null ? cumPrev : '—'}</td>
                <td class="r ${cumYoyClass}">${cumYoy !== null ? (parseFloat(cumYoy) >= 0 ? '+' : '') + cumYoy + '%' : '—'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    content.innerHTML = `

      <!-- ① 基本資訊 -->
      <div class="card">
        <div class="card-title">基本資訊</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0">
          <div class="fd-info-row" style="grid-column:1"><span class="fd-info-label">代號</span><span class="fd-info-val">${d.symbol}</span></div>
          <div class="fd-info-row" style="grid-column:2"><span class="fd-info-label">名稱</span><span class="fd-info-val">${d.name}</span></div>
          <div class="fd-info-row" style="grid-column:3"><span class="fd-info-label">市場</span><span class="fd-info-val">${d.exchange_label}</span></div>
          <div class="fd-info-row" style="grid-column:1"><span class="fd-info-label">產業</span><span class="fd-info-val">${d.industry || '—'}</span></div>
          <div class="fd-info-row" style="grid-column:2"><span class="fd-info-label">成長分級</span><span class="fd-info-val"><span class="fd-grade-badge" style="background:${gradeColor}">${d.grade}</span>${d.grade_name || ''}</span></div>
          <div class="fd-info-row" style="grid-column:3"><span class="fd-info-label">資料截止</span><span class="fd-info-val">${d.cutoff || '—'}</span></div>
        </div>
      </div>

      <!-- ② 估值區間 -->
      <div class="card">
        <div class="card-title">估值區間</div>
        <div style="display:flex;align-items:baseline;gap:16px;margin-bottom:20px">
          <div class="fd-price-big" style="margin-bottom:0">NT$${fmt(d.current_price)}</div>
          <div style="font-size:13px;color:var(--text3)">
            ${d.eps_forecast.length > 0 ? d.eps_forecast.map(e => `${e.year} PE ${e.current_pe ? e.current_pe + 'x' : '—'}`).join('　') : ''}
          </div>
        </div>
        <div class="fd-therm-wrap">
          <div class="fd-therm-track">
            ${anchorKeys.map((k, i) => {
              if (i === anchorKeys.length - 1) return '';
              const nextKey = anchorKeys[i + 1];
              const left = anchorPos(k, d.anchors);
              const right = anchorPos(nextKey, d.anchors);
              if (left === null || right === null) return '';
              return `<div class="fd-therm-segment" style="left:${left}%;width:${right - left}%;background:${anchorColors[k]}22;border-right:1px solid ${anchorColors[nextKey]}44"></div>`;
            }).join('')}
            ${anchorKeys.map(k => {
              const pos = anchorPos(k, d.anchors);
              const a = d.anchors[k];
              if (pos === null || !a) return '';
              return `
                <div class="fd-therm-tick" style="left:${pos}%;border-color:${anchorColors[k]}">
                  <div class="fd-therm-tick-label" style="color:${anchorColors[k]}">${anchorLabels[k]}<br>${a.pe}x<br>NT$${fmt(a.price)}</div>
                </div>
              `;
            }).join('')}
            ${thermPos !== null ? `
              <div class="fd-therm-pointer" style="left:${thermPos}%">
                <div class="fd-therm-pointer-label">▼ NT$${fmt(d.current_price)}</div>
              </div>
            ` : ''}
          </div>
        </div>
        <div style="font-size:11px;color:var(--text3);margin-top:48px">
          ⚠️ 估值錨點需配合投資策略判斷，不應單獨作為買賣依據
        </div>
      </div>

      <!-- ③ EPS 預估 -->
      <div class="card">
        <div class="card-title">前瞻 EPS 預估</div>
        <div class="table-wrap">${epsTable()}</div>
      </div>

      <!-- ④ 月營收圖 -->
      <div class="card">
        <div class="section-header">
          <div class="card-title" style="margin-bottom:0">每月營收</div>
          <div style="display:flex;align-items:center;gap:12px">
            <div class="btn-group">
              <button class="toggle-btn active" id="rev-mode-monthly" onclick="switchRevMode('monthly')">單月</button>
              <button class="toggle-btn" id="rev-mode-cumulative" onclick="switchRevMode('cumulative')">累計</button>
            </div>
            <label style="font-size:11px;color:var(--text3);display:flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" id="rev-yoy-toggle" checked onchange="toggleRevenueYoY(this.checked)" style="width:auto">
              去年同期
            </label>
            <div style="font-size:11px;color:var(--text3)" id="fd-rev-updated"></div>
          </div>
        </div>
        <canvas id="fd-rev-chart" height="80"></canvas>
        ${displayRevenue.length === 0 ? '<div class="empty-state" style="padding:1rem"><i class="fa-solid fa-chart-bar"></i>尚無營收資料</div>' : ''}
        ${displayRevenue.length > 0 ? `
        <div style="margin-top:16px">
          <div onclick="toggleRevenueTable()" style="display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none;font-size:11px;color:var(--text3);padding:4px 0;border-top:0.5px solid var(--border)">
            <i class="fa-solid fa-chevron-right" id="rev-table-icon" style="font-size:9px;transition:transform 0.2s"></i>
            展開營收明細
          </div>
          <div id="rev-table-wrap" style="display:none">
            <div class="table-wrap" style="margin-top:8px">${revenueTable()}</div>
          </div>
        </div>` : ''}
      </div>

      <!-- ⑤ 季EPS圖 -->
      <div class="card">
        <div class="section-header">
          <div class="card-title" style="margin-bottom:0">每季 EPS（單季）</div>
          <div style="display:flex;align-items:center;gap:12px">
            <div class="btn-group">
              <button class="toggle-btn active" id="eps-mode-single" onclick="switchEpsMode('single')">單季</button>
              <button class="toggle-btn" id="eps-mode-cumulative" onclick="switchEpsMode('cumulative')">累計</button>
            </div>
            <label style="font-size:11px;color:var(--text3);display:flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" id="eps-yoy-toggle" checked onchange="toggleEpsYoY(this.checked)" style="width:auto">
              去年同期
            </label>
          </div>
        </div>
        <canvas id="fd-eps-chart" height="80"></canvas>
        ${displayEps.length === 0 ? '<div class="empty-state" style="padding:1rem"><i class="fa-solid fa-chart-line"></i>尚無EPS資料</div>' : ''}
        ${displayEps.length > 0 ? `
        <div style="margin-top:16px">
          <div onclick="toggleEpsTable()" style="display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none;font-size:11px;color:var(--text3);padding:4px 0;border-top:0.5px solid var(--border)">
            <i class="fa-solid fa-chevron-right" id="eps-table-icon" style="font-size:9px;transition:transform 0.2s"></i>
            展開EPS明細
          </div>
          <div id="eps-table-wrap" style="display:none">
            <div class="table-wrap" style="margin-top:8px">${epsDetailTable()}</div>
          </div>
        </div>` : ''}
      </div>

      <!-- ⑥ 估值矩陣 -->
      <div class="card">
        <div class="card-title">估值矩陣（目標股價）</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>PE 倍數</th>
                ${(d.valuation_matrix || []).map(r => `<th class="r">${r.year}<br><small>EPS ${r.eps}元</small></th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${[15, 18, 20, 22, 25].map(pe => `
                <tr ${pe === 20 ? 'class="total-row"' : ''}>
                  <td>${pe}x ${pe === 20 ? '★' : ''}</td>
                  ${(d.valuation_matrix || []).map(r => {
                    const target = r.targets[String(pe)];
                    const isAbove = d.current_price && target && d.current_price >= target;
                    return `<td class="r ${isAbove ? 'neg' : 'pos'}">NT$${fmt(target)}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div style="font-size:11px;color:var(--text3);margin-top:8px">
          綠色 = 當前股價低於目標價（上行空間）｜紅色 = 當前股價高於目標價
        </div>
      </div>

      <!-- ⑦ 完整基本面文字 -->
      <div class="card">
        <div class="card-title">完整基本面資料</div>
        <pre class="fd-full-content">${escapeHtml(d.full_content || '')}</pre>
      </div>
    `;

    // ── 月營收圖初始化（顯示最新12筆）──
    if (displayRevenue.length > 0) {
      const cc = chartColors();
      const revCtx = document.getElementById('fd-rev-chart');
      const yoyData = displayRevenue.map(r => getLastYearRevenue(r.year, r.month));

      if (revCtx) {
        charts['fd-rev'] = new Chart(revCtx, {
          type: 'bar',
          data: {
            labels: displayRevenue.map(r => r.label),
            datasets: [
              {
                label: '當月營收',
                data: displayRevenue.map(r => r.revenue),
                backgroundColor: 'rgba(37,99,235,0.8)',
                borderRadius: 4,
                order: 1,
              },
              {
                label: '去年同月',
                data: yoyData,
                backgroundColor: 'rgba(37,99,235,0.25)',
                borderRadius: 4,
                order: 2,
              }
            ]
          },
          options: {
            responsive: true,
            plugins: {
              legend: { display: true, position: 'top', labels: { color: cc.text, font: { size: 10 }, boxWidth: 12 } },
              tooltip: {
                callbacks: {
                  label: ctx => {
                    const v = ctx.raw;
                    if (v === null || v === undefined) return `${ctx.dataset.label}: —`;
                    return `${ctx.dataset.label}: ${fmt(Math.round(v/1000))}M`;
                  }
                }
              }
            },
            scales: {
              x: { ticks: { color: cc.text, font: { size: 10 } }, grid: { color: cc.grid } },
              y: { ticks: { color: cc.text, font: { size: 10 }, callback: v => (v/1000000).toFixed(0) + 'B' }, grid: { color: cc.grid } }
            }
          }
        });

        charts['fd-rev']._rawData = {
          monthly: displayRevenue,
          yoyMonthly: yoyData,
          getCumulative: getCumulativeRevenue,
          getLastYearRevenue,
        };
      }

      const updEl = document.getElementById('fd-rev-updated');
      if (updEl && d.last_updated) updEl.textContent = `更新：${d.last_updated}`;
    }

    // ── 季EPS圖初始化（顯示最新8筆）──
    if (displayEps.length > 0) {
      const cc = chartColors();
      const epsCtx = document.getElementById('fd-eps-chart');
      const epsYoyData = displayEps.map(e => getLastYearEps(e.year, e.quarter));

      if (epsCtx) {
        charts['fd-eps'] = new Chart(epsCtx, {
          type: 'bar',
          data: {
            labels: displayEps.map(e => e.label),
            datasets: [
              {
                label: '單季EPS',
                data: displayEps.map(e => e.eps),
                backgroundColor: displayEps.map(e => e.eps >= 0 ? 'rgba(22,163,74,0.8)' : 'rgba(220,38,38,0.8)'),
                borderRadius: 4,
                order: 1,
              },
              {
                label: '去年同季',
                data: epsYoyData,
                backgroundColor: 'rgba(22,163,74,0.25)',
                borderRadius: 4,
                order: 2,
              }
            ]
          },
          options: {
            responsive: true,
            plugins: {
              legend: { display: true, position: 'top', labels: { color: cc.text, font: { size: 10 }, boxWidth: 12 } },
              tooltip: {
                callbacks: {
                  label: ctx => {
                    const v = ctx.raw;
                    if (v === null || v === undefined) return `${ctx.dataset.label}: —`;
                    return `${ctx.dataset.label}: ${v}元`;
                  }
                }
              }
            },
            scales: {
              x: { ticks: { color: cc.text, font: { size: 10 } }, grid: { color: cc.grid } },
              y: { ticks: { color: cc.text, font: { size: 10 } }, grid: { color: cc.grid } }
            }
          }
        });

        charts['fd-eps']._rawData = {
          single: displayEps,
          yoySingle: epsYoyData,
          getCumulativeEps,
          getLastYearEps,
        };
      }
    }

  } catch (e) {
    content.innerHTML = '<div class="empty-state"><i class="fa-solid fa-triangle-exclamation"></i>載入失敗</div>';
  }
}

// ── 月營收切換單月/累計 ──
function switchRevMode(mode) {
  const chart = charts['fd-rev'];
  if (!chart) return;
  const raw = chart._rawData;
  const showYoy = document.getElementById('rev-yoy-toggle')?.checked;

  document.getElementById('rev-mode-monthly')?.classList.toggle('active', mode === 'monthly');
  document.getElementById('rev-mode-cumulative')?.classList.toggle('active', mode === 'cumulative');

  if (mode === 'monthly') {
    chart.data.datasets[0].label = '當月營收';
    chart.data.datasets[0].data = raw.monthly.map(r => r.revenue);
    chart.data.datasets[0].backgroundColor = 'rgba(37,99,235,0.8)';
    chart.data.datasets[1].label = '去年同月';
    chart.data.datasets[1].data = raw.yoyMonthly;
    chart.data.datasets[1].backgroundColor = showYoy ? 'rgba(37,99,235,0.25)' : 'rgba(0,0,0,0)';
  } else {
    const cumData = raw.monthly.map(r => raw.getCumulative(r.year, r.month));
    const cumYoyData = raw.monthly.map(r => raw.getCumulative(r.year - 1, r.month));
    chart.data.datasets[0].label = '累計營收';
    chart.data.datasets[0].data = cumData;
    chart.data.datasets[0].backgroundColor = 'rgba(37,99,235,0.8)';
    chart.data.datasets[1].label = '去年同期累計';
    chart.data.datasets[1].data = cumYoyData;
    chart.data.datasets[1].backgroundColor = showYoy ? 'rgba(37,99,235,0.25)' : 'rgba(0,0,0,0)';
  }
  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const v = ctx.raw;
    if (v === null || v === undefined) return `${ctx.dataset.label}: —`;
    return `${ctx.dataset.label}: ${fmt(Math.round(v/1000))}M`;
  };
  chart.update();
}

// ── 季EPS切換單季/累計 ──
function switchEpsMode(mode) {
  const chart = charts['fd-eps'];
  if (!chart) return;
  const raw = chart._rawData;
  const showYoy = document.getElementById('eps-yoy-toggle')?.checked;

  document.getElementById('eps-mode-single')?.classList.toggle('active', mode === 'single');
  document.getElementById('eps-mode-cumulative')?.classList.toggle('active', mode === 'cumulative');

  if (mode === 'single') {
    chart.data.datasets[0].label = '單季EPS';
    chart.data.datasets[0].data = raw.single.map(e => e.eps);
    chart.data.datasets[0].backgroundColor = raw.single.map(e => e.eps >= 0 ? 'rgba(22,163,74,0.8)' : 'rgba(220,38,38,0.8)');
    chart.data.datasets[1].label = '去年同季';
    chart.data.datasets[1].data = raw.yoySingle;
    chart.data.datasets[1].backgroundColor = showYoy ? 'rgba(22,163,74,0.25)' : 'rgba(0,0,0,0)';
  } else {
    const cumData = raw.single.map(e => raw.getCumulativeEps(e.year, e.quarter));
    const cumYoyData = raw.single.map(e => raw.getCumulativeEps(e.year - 1, e.quarter));
    chart.data.datasets[0].label = '累計EPS';
    chart.data.datasets[0].data = cumData;
    chart.data.datasets[0].backgroundColor = cumData.map(v => v !== null && v >= 0 ? 'rgba(22,163,74,0.8)' : 'rgba(220,38,38,0.8)');
    chart.data.datasets[1].label = '去年同期累計';
    chart.data.datasets[1].data = cumYoyData;
    chart.data.datasets[1].backgroundColor = showYoy ? 'rgba(22,163,74,0.25)' : 'rgba(0,0,0,0)';
  }
  chart.update();
}

function toggleRevenueYoY(show) {
  const chart = charts['fd-rev'];
  if (!chart) return;
  chart.data.datasets[1].backgroundColor = show ? 'rgba(37,99,235,0.25)' : 'rgba(0,0,0,0)';
  chart.update();
}

function toggleEpsYoY(show) {
  const chart = charts['fd-eps'];
  if (!chart) return;
  chart.data.datasets[1].backgroundColor = show ? 'rgba(22,163,74,0.25)' : 'rgba(0,0,0,0)';
  chart.update();
}

function toggleRevenueTable() {
  const wrap = document.getElementById('rev-table-wrap');
  const icon = document.getElementById('rev-table-icon');
  if (!wrap) return;
  const isOpen = wrap.style.display !== 'none';
  wrap.style.display = isOpen ? 'none' : 'block';
  if (icon) icon.style.transform = isOpen ? '' : 'rotate(90deg)';
}

function toggleEpsTable() {
  const wrap = document.getElementById('eps-table-wrap');
  const icon = document.getElementById('eps-table-icon');
  if (!wrap) return;
  const isOpen = wrap.style.display !== 'none';
  wrap.style.display = isOpen ? 'none' : 'block';
  if (icon) icon.style.transform = isOpen ? '' : 'rotate(90deg)';
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
