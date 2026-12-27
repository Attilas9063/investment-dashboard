/* ================================================================
   futures_alert.js - 警示系統
   依賴：futures.js 必須先載入
   v2：支援多標的選擇，各標的設定獨立儲存
   ================================================================ */

// 目前選中的標的
window.alCurrentSymbol = null;

/* ================================================================
   第一層：標的選單
   ================================================================ */
function initAlert() {
  window._alInitialized = true;
  const container = document.getElementById('futures-tab-alert');
  if (!container) return;

  if (!document.getElementById('al-style')) {
    const style = document.createElement('style');
    style.id = 'al-style';
    style.textContent = AL_STYLE;
    document.head.appendChild(style);
  }

  // 先顯示標的選單
  alRenderSymbolList(container);
}

async function alRenderSymbolList(container) {
  container.innerHTML = `
    <div style="padding:20px;font-family:'IBM Plex Mono',monospace;color:#dde8f5">
      <div style="margin-bottom:20px;border-bottom:1px solid #1e2d3d;padding-bottom:14px">
        <div style="font-size:14px;font-weight:700;color:#00c8ff;letter-spacing:0.08em;text-transform:uppercase">FUTURES MONITOR</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:3px">選擇標的進入警示儀表板</div>
      </div>
      <div id="alSymbolGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">
        <div style="color:#3a4f63;font-size:11px">載入中...</div>
      </div>
    </div>
  `;

  try {
    const res = await fetch('/api/futures_data/futures_list');
    const data = await res.json();
    const grid = document.getElementById('alSymbolGrid');
    if (!grid) return;

    if (!data.files || data.files.length === 0) {
      grid.innerHTML = '<div style="color:#ff3355;font-size:11px">找不到期貨CSV，請確認 research/market_data/futures/ 資料夾</div>';
      return;
    }

    // 同時撈已儲存的持倉資料
    let savedAlerts = {};
    try {
      const sr = await fetch('/api/settings/futures_alert');
      savedAlerts = await sr.json();
    } catch(e) {}

    grid.innerHTML = data.files.map(f => {
      const sym = f.filename;
      const saved = savedAlerts[sym] || {};
      const pos = saved.position || {};
      const params = saved.params || {};
      const lots    = pos.lots    ? parseInt(pos.lots)       : null;
      const avgCost = pos.avgCost ? parseFloat(pos.avgCost)  : null;
      const cash    = pos.cash    ? parseFloat(pos.cash)     : null;
      const price   = pos.price   ? parseFloat(pos.price)    : null;
      const lotSize = params.lotSize ? parseFloat(params.lotSize) : 2000;

      // 計算槓桿
      let leverageStr = '—';
      if (lots > 0 && cash > 0 && price > 0) {
        const lev = (price * lotSize * lots) / cash;
        leverageStr = lev.toFixed(2) + 'x';
      }

      const summaryHtml = lots !== null ? `
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #1e2d3d;display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px">
          <div style="font-size:9px;color:#3a4f63">口數<br><span style="font-size:12px;color:#dde8f5;font-weight:600">${lots} 口</span></div>
          <div style="font-size:9px;color:#3a4f63">均成本<br><span style="font-size:12px;color:#dde8f5;font-weight:600">${avgCost ? avgCost.toFixed(0) : '—'}</span></div>
          <div style="font-size:9px;color:#3a4f63">槓桿<br><span style="font-size:12px;color:#00d4ff;font-weight:600">${leverageStr}</span></div>
        </div>` : `<div style="margin-top:12px;font-size:10px;color:#3a4f63">尚無儲存資料</div>`;

      return `
      <div onclick="alEnterSymbol('${f.filename}', '${f.label}')"
        style="background:#111318;border:1px solid #1e2d3d;border-radius:8px;padding:16px;cursor:pointer;transition:border-color 0.15s"
        onmouseover="this.style.borderColor='#00c8ff'" onmouseout="this.style.borderColor='#1e2d3d'">
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div style="font-size:18px;font-weight:700;color:#dde8f5">${f.label}</div>
          <div style="font-size:9px;color:#00c8ff;margin-top:4px">進入 →</div>
        </div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">${f.filename}</div>
        ${summaryHtml}
      </div>`;
    }).join('');
  } catch(e) {
    const grid = document.getElementById('alSymbolGrid');
    if (grid) grid.innerHTML = '<div style="color:#ff3355;font-size:11px">載入失敗，請確認伺服器</div>';
  }
}

/* ================================================================
   第二層：進入特定標的的警示儀表板
   ================================================================ */
async function alEnterSymbol(filename, label) {
  window.alCurrentSymbol = filename;
  window.alCurrentLabel  = label;
  window.alPriceData     = [];

  const container = document.getElementById('futures-tab-alert');
  if (!container) return;

  // 取出 symbol（去掉副檔名和路徑）
  const symbol = filename.replace(/\.csv$/i, '').split('_')[0];

  // 先讀db.json，把儲存的params帶入HTML作為預設值
  let _p = {}, _pos = {};
  try {
    const _res = await GET('/api/settings/futures_alert?symbol=' + encodeURIComponent(filename));
    if (_res.params)   _p   = _res.params;
    if (_res.position) _pos = _res.position;
  } catch(e) {}

  container.innerHTML = AL_BODY(label, symbol, _p, _pos);
  window.alLastAnalysisTime = null;

  // 初始化時鐘
  setInterval(() => {
    const cl = document.getElementById('al-clock');
    if (cl) cl.textContent = new Date().toLocaleTimeString('zh-TW');
    const la = document.getElementById('alLastAnalysis');
    if (la && window.alLastAnalysisTime) {
      const mins = Math.floor((new Date() - window.alLastAnalysisTime) / 60000);
      la.textContent = mins === 0 ? '剛剛分析' : `${mins} 分鐘前分析`;
      la.style.color = mins >= 30 ? '#ff3355' : mins >= 10 ? '#ffb800' : '#3a4f63';
    }
  }, 1000);

  checkRollover();
  await alAutoLoadPrice(filename, symbol);
}

// 自動帶入股價與牛熊狀態
async function alAutoLoadPrice(filename, symbol) {
  // 1. 從持股API抓股價
  try {
    const res = await fetch('/api/holdings/');
    const holdings = await res.json();
    const h = holdings.find(h => h.symbol === symbol);
    if (h && h.currentPrice) {
      const mp = document.getElementById('alPrice');
      if (mp && !mp.value) mp.value = h.currentPrice.toFixed(0);
    }
  } catch(e) {}

  // 2. 載入CSV數據（季線計算用）
  await alLoadCSVData(filename);

  // 3. 抓牛熊狀態
  try {
    const res = await fetch('/api/market/bull_bear');
    const data = await res.json();
    const bbEl = document.getElementById('alBullBearState');
    if (bbEl && data.overall) {
      const isBear = data.overall === 'bear';
      bbEl.dataset.state = data.overall;
      bbEl.textContent = `牛熊狀態：${isBear ? '🐻 熊市（採用熊市策略參數）' : '🐂 牛市（採用牛市策略參數）'}`;
      bbEl.style.color = isBear ? '#ff3355' : '#00ff9d';
      bbEl.style.borderColor = isBear ? 'rgba(255,51,85,0.3)' : 'rgba(0,255,157,0.3)';
    }
  } catch(e) {
    const bbEl = document.getElementById('alBullBearState');
    if (bbEl) { bbEl.textContent = '牛熊狀態：無法載入，預設牛市'; bbEl.style.color = '#ffb800'; }
  }
}

async function alLoadCSVData(filename) {
  try {
    const res = await fetch('/api/futures_data/target_live/' + filename.replace('.csv',''));
    const data = await res.json();
    if (data.error) return;
    // 計算每個日期的60日MA並存入pd
    const raw = data.data;
    window.alPriceData = raw.map((d, i) => {
      const slice = raw.slice(Math.max(0, i - 59), i + 1);
      const ma = slice.length >= 60 ? slice.reduce((s, r) => s + r.close, 0) / 60 : null;
      return { ...d, ma };
    });
    const mp = document.getElementById('alPrice');
    if (mp && !mp.value) {
      const last = data.data[data.data.length - 1];
      if (last) mp.value = last.close.toFixed(0);
    }
    const st = document.getElementById('alDataStatus');
    if (st) {
      const d = data.data;
      st.textContent = `✓ 數據已載入（${d[0]?.date} ~ ${d[d.length-1]?.date}，共${data.count}筆）`;
      st.style.color = '#00ff9d';
    }
  } catch(e) {}
}

/* ================================================================
   工具函數
   ================================================================ */
function alGetN(id) { return parseFloat(document.getElementById(id)?.value) || 0; }

function alCalcMA(data, days, endIdx) {
  if (endIdx < days - 1) return null;
  let sum = 0;
  for (let i = endIdx - days + 1; i <= endIdx; i++) sum += data[i].close;
  return sum / days;
}

function alFmt(n) {
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(1) + '萬';
  return n.toFixed(0);
}

function alShowMsg(msg, type) {
  const el = document.getElementById('alMsg');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
  el.style.color = type === 'err' ? '#ff3355' : '#ffb800';
}

// ── 讀取前台階梯參數 ──
function alReadCutSteps(prefix) {
  const steps = [];
  let i = 0;
  while (true) {
    const drop = parseFloat(document.getElementById(`${prefix}_drop_${i}`)?.value);
    const pct  = parseFloat(document.getElementById(`${prefix}_pct_${i}`)?.value);
    if (isNaN(drop) || isNaN(pct)) break;
    steps.push({ drop: drop / 100, pct: pct / 100 });
    i++;
  }
  return steps.length ? steps : [{drop:0.08,pct:0.20},{drop:0.16,pct:0.50},{drop:0.24,pct:1.00}];
}

function alReadAddSteps(prefix) {
  const steps = [];
  let i = 0;
  while (true) {
    const bias     = parseFloat(document.getElementById(`${prefix}_bias_${i}`)?.value);
    const pct      = parseFloat(document.getElementById(`${prefix}_pct_${i}`)?.value);
    const interval = parseFloat(document.getElementById(`${prefix}_interval_${i}`)?.value);
    if (isNaN(bias) || isNaN(pct) || isNaN(interval)) break;
    steps.push({ bias: bias / 100, pct: pct / 100, interval });
    i++;
  }
  return steps.length ? steps : [{bias:0.05,pct:0.20,interval:15},{bias:0.10,pct:0.20,interval:15},{bias:0.15,pct:0.20,interval:15}];
}

function alReadHbSteps(prefix) {
  const steps = [];
  let i = 0;
  while (true) {
    const trigger  = parseFloat(document.getElementById(`${prefix}_trigger_${i}`)?.value);
    const pct      = parseFloat(document.getElementById(`${prefix}_pct_${i}`)?.value);
    const interval = parseFloat(document.getElementById(`${prefix}_interval_${i}`)?.value);
    if (isNaN(trigger) || isNaN(pct) || isNaN(interval)) break;
    steps.push({ trigger: trigger / 100, pct: pct / 100, interval });
    i++;
  }
  return steps.length ? steps : [{trigger:0.25,pct:0.40,interval:20},{trigger:0.35,pct:0.50,interval:10}];
}

/* ================================================================
   主分析函數
   ================================================================ */
function runAnalysis() {
  const lots    = alGetN('alLots');
  const avgCost = alGetN('alAvgCost');
  const cash    = alGetN('alCash');
  const price   = alGetN('alPrice');

  if (!price) { alShowMsg('請輸入今日股價', 'err'); return; }
  if (!cash)  { alShowMsg('請輸入帳戶現金', 'err'); return; }

  // 從合約規格欄位讀取（可手動調整）
  const LOT_SIZE   = parseFloat(document.getElementById('alLotSize')?.value)   || 2000;
  const MAINT_RATE = parseFloat(document.getElementById('alMaintRate')?.value)  / 100 || 0.1035;
  const MA_DAYS    = 60;

  // 讀取策略參數
  const BULL_CUT      = alReadCutSteps('alBullCut');
  const BEAR_CUT      = alReadCutSteps('alBearCut');
  const BULL_ADD      = alReadAddSteps('alBullAdd');
  const BULL_HB       = alReadHbSteps('alBullHb');
  const BEAR_HB       = alReadHbSteps('alBearHb');
  const CUT_PROTECT   = (parseFloat(document.getElementById('alCutProtect')?.value) || 15) / 100;
  const BULL_LEV_MAX  = parseFloat(document.getElementById('alBullLev')?.value) || 2.5;
  const BEAR_LEV_MAX  = parseFloat(document.getElementById('alBearLev')?.value) || 1;
  const DELEV1_THRESHOLD = parseFloat(document.getElementById('alDelev1Threshold')?.value) || null;
  const DELEV2_DAYS      = parseFloat(document.getElementById('alDelev2Days')?.value) || null;
  const DELEV2_RANGE     = parseFloat(document.getElementById('alDelev2Range')?.value) || null;
  const PURE_PROFIT_R = (parseFloat(document.getElementById('alPureProfit')?.value) || 10) / 100;
  const EXEMPT_DAYS   = parseInt(document.getElementById('alExemptDays')?.value) || 30;
  const MAX_LOTS      = 99;

  // 計算基本數值
  const maintMargin = price * LOT_SIZE * MAINT_RATE * lots;
  const leverage    = cash > 0 ? (price * LOT_SIZE * lots) / cash : 0;
  const safeRatio   = lots > 0 && maintMargin > 0 ? cash / maintMargin : 999;
  const floatPnl    = (price - avgCost) * lots * LOT_SIZE;
  const costDrop    = avgCost > 0 ? (price - avgCost) / avgCost : null;

  // 季線計算
  let ma = null, biasFromMA = null, aboveDays = 0, maTrendUpDays = 0;
  const pd = window.alPriceData || [];
  if (pd.length >= MA_DAYS) {
    ma = alCalcMA(pd, MA_DAYS, pd.length - 1);
    if (ma) {
      biasFromMA = (price - ma) / ma;
      for (let i = pd.length - 1; i >= 0; i--) {
        const iMa = alCalcMA(pd, MA_DAYS, i);
        if (iMa && pd[i].close > iMa) aboveDays++; else break;
      }
      for (let i = pd.length - 1; i >= 1; i--) {
        const maCur  = alCalcMA(pd, MA_DAYS, i);
        const maPrev = alCalcMA(pd, MA_DAYS, i - 1);
        if (maCur && maPrev && maCur > maPrev) maTrendUpDays++; else break;
      }
    }
  }

  // 牛熊狀態
  const bbEl   = document.getElementById('alBullBearState');
  const isBear = bbEl ? bbEl.dataset.state === 'bear' : false;
  const cutSteps = isBear ? BEAR_CUT : BULL_CUT;
  const hbSteps  = isBear ? BEAR_HB  : BULL_HB;

  const signals = [];

  // 1. 建倉訊號（空倉時）
  if (lots === 0) {
    const canBuild = ma && maTrendUpDays >= 5 && price > ma;
    const initLots = ma ? Math.floor(cash / price / LOT_SIZE) : 0;
    signals.push({
      id: 'build', title: '建倉條件',
      color: canBuild ? 'green' : 'gray',
      status: canBuild ? '▲ 條件達標，可建倉' : '等待建倉條件',
      action: canBuild ? `建議建倉 ${initLots} 口（1倍槓桿）` : '尚未滿足：季線連續5天向上 + 股價在季線上方',
      detail: ma
        ? `季線 ${ma.toFixed(0)} 元　股價 ${price.toFixed(0)} 元\n季線連續向上 ${maTrendUpDays} 天（需5天）\n股價${price > ma ? '在' : '低於'}季線上方\n可建倉口數：${initLots} 口`
        : '數據不足，無法計算季線'
    });
    alRenderDashboard({lots,avgCost,cash,price,floatPnl,leverage,safeRatio,maintMargin,ma,biasFromMA,aboveDays,maTrendUpDays,isBear,signals,LOT_SIZE,MAINT_RATE,BULL_LEV_MAX,BEAR_LEV_MAX});
    return;
  }

  // 2. 熊市強制砍半
  if (isBear) {
    const reduceTarget = Math.ceil(lots / 2);
    signals.push({
      id: 'bear_force', title: '熊市狀態', color: 'red',
      status: '🐻 目前為熊市',
      action: lots > 1 ? `若剛切入熊市：強制減至 ${lots - reduceTarget} 口（砍 ${reduceTarget} 口）` : '持倉已低，繼續觀察',
      detail: `熊市策略：只減不加，槓桿上限${BEAR_LEV_MAX}倍\n當前槓桿 ${leverage.toFixed(2)}x（上限${BEAR_LEV_MAX}x）`
    });
  }

  // 3. 主動減碼保護
  if (costDrop !== null && costDrop <= -CUT_PROTECT) {
    signals.push({
      id: 'cut_protect', title: '主動減碼保護', color: 'red',
      status: `▼ 跌幅 ${(costDrop*100).toFixed(1)}% 觸發`,
      action: '立即減碼 1 口',
      detail: `均成本 ${avgCost.toFixed(0)} 元 → 當前 ${price.toFixed(0)} 元\n跌幅門檻 -${(CUT_PROTECT*100).toFixed(0)}%`
    });
  } else if (costDrop !== null && costDrop <= -CUT_PROTECT * 0.8) {
    signals.push({
      id: 'cut_protect', title: '主動減碼保護', color: 'yellow',
      status: `● 接近門檻（${(costDrop*100).toFixed(1)}%）`,
      action: '密切注意，接近 -15% 減碼線',
      detail: `均成本 ${avgCost.toFixed(0)} 元 → 當前 ${price.toFixed(0)} 元`
    });
  }

  // 4. 跌幅減碼（階梯式）
  if (costDrop !== null && avgCost > 0) {
    const triggered = cutSteps.filter(s => costDrop <= -s.drop);
    const highest = triggered.length > 0 ? triggered[triggered.length - 1] : null;
    if (highest) {
      const reduceLots = Math.max(1, Math.round(lots * highest.pct));
      const afterLots  = highest.pct >= 1 ? 0 : lots - reduceLots;
      signals.push({
        id: 'cut_step', title: `跌幅減碼（${isBear?'熊市':'牛市'}）`, color: 'red',
        status: `▼ 跌幅 ${(costDrop*100).toFixed(1)}% 觸發第${triggered.length}階`,
        action: highest.pct >= 1 ? '清倉（跌幅達40%）' : `減碼 ${reduceLots} 口 → 剩 ${afterLots} 口`,
        detail: cutSteps.map((s,i) => {
          const hit = costDrop <= -s.drop;
          return `${hit?'✓':'○'} 跌${(s.drop*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%${s.pct>=1?' (清倉)':''}`;
        }).join('\n')
      });
    } else if (costDrop < 0) {
      const next = cutSteps.find(s => costDrop > -s.drop);
      if (next) {
        signals.push({
          id: 'cut_step', title: `跌幅狀況（${isBear?'熊市':'牛市'}）`,
          color: Math.abs(costDrop) >= next.drop * 0.8 ? 'yellow' : 'gray',
          status: `當前跌幅 ${(costDrop*100).toFixed(1)}%`,
          action: `距 -${(next.drop*100).toFixed(0)}% 減碼線還有 ${((next.drop + costDrop)*100).toFixed(1)}%`,
          detail: cutSteps.map(s => `○ 跌${(s.drop*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%${s.pct>=1?' (清倉)':''}`).join('\n')
        });
      }
    } else {
      signals.push({
        id: 'cut_step', title: '跌幅狀況', color: 'green',
        status: `浮盈 +${(costDrop*100).toFixed(1)}%`,
        action: '無減碼壓力',
        detail: cutSteps.map(s => `○ 跌${(s.drop*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%${s.pct>=1?' (清倉)':''}`).join('\n')
      });
    }
  }

  // 5. 高乖離減碼
  if (ma && biasFromMA !== null) {
    const triggered = hbSteps.filter(s => biasFromMA >= s.trigger);
    const highest = triggered.length > 0 ? triggered[triggered.length - 1] : null;
    if (highest) {
      const reduceLots = Math.max(1, Math.round(lots * highest.pct));
      signals.push({
        id: 'hb', title: `高乖離減碼（${isBear?'熊市':'牛市'}）`, color: 'red',
        status: `▼ 正乖離 +${(biasFromMA*100).toFixed(1)}% 超標`,
        action: `減碼 ${reduceLots} 口 → 剩 ${lots - reduceLots} 口`,
        detail: `季線 ${ma.toFixed(0)} 元，當前乖離 +${(biasFromMA*100).toFixed(1)}%\n` +
          hbSteps.map((s,i) => `${biasFromMA>=s.trigger?'✓':'○'} 乖離+${(s.trigger*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%`).join('\n')
      });
    } else if (biasFromMA > 0) {
      const next = hbSteps.find(s => biasFromMA < s.trigger);
      signals.push({
        id: 'hb', title: '高乖離狀況',
        color: next && biasFromMA >= next.trigger * 0.8 ? 'yellow' : 'gray',
        status: `正乖離 +${(biasFromMA*100).toFixed(1)}%`,
        action: next ? `距 +${(next.trigger*100).toFixed(0)}% 減碼線還有 ${((next.trigger - biasFromMA)*100).toFixed(1)}%` : '乖離正常',
        detail: hbSteps.map(s => `○ 乖離+${(s.trigger*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%`).join('\n')
      });
    } else {
      signals.push({
        id: 'hb', title: '高乖離狀況', color: 'gray',
        status: `負乖離 ${(biasFromMA*100).toFixed(1)}%`,
        action: '無高乖離減碼壓力',
        detail: hbSteps.map(s => `○ 乖離+${(s.trigger*100).toFixed(0)}% 減${(s.pct*100).toFixed(0)}%`).join('\n')
      });
    }
  }

  // 6. 加碼條件（牛市才有）
  if (!isBear && ma && biasFromMA !== null) {
    if (price > ma) {
      const eligible = BULL_ADD.filter(s => biasFromMA <= s.bias);
      const best = eligible.length > 0 ? eligible[eligible.length - 1] : null;
      if (best && lots < MAX_LOTS) {
        const addLots  = Math.max(1, Math.round(lots * best.pct));
        const addAfter = Math.min(lots + addLots, MAX_LOTS);
        const ready    = aboveDays >= best.interval;
        signals.push({
          id: 'add', title: '加碼條件',
          color: ready ? 'green' : 'yellow',
          status: ready ? `▲ 加碼條件達標` : `● 接近加碼（站穩中）`,
          action: ready
            ? `可加碼 ${addLots} 口 → 共 ${addAfter} 口`
            : `站穩季線 ${aboveDays} 天（需 ${best.interval} 天）`,
          detail: `距季線 ${(biasFromMA*100).toFixed(1)}%（門檻 ${(best.bias*100).toFixed(0)}% 以內）\n站穩 ${aboveDays} 天（需 ${best.interval} 天）\n加碼 ${(best.pct*100).toFixed(0)}% 持倉 = ${addLots} 口`
        });
      } else if (lots >= MAX_LOTS) {
        signals.push({ id:'add', title:'加碼條件', color:'gray', status:`已達最大倉位 ${MAX_LOTS} 口`, action:'無需加碼', detail:`最大持倉上限 ${MAX_LOTS} 口` });
      } else {
        signals.push({ id:'add', title:'加碼條件', color:'gray', status:`股價距季線 ${(biasFromMA*100).toFixed(1)}%`, action:`等待靠近季線（距離需在15%以內）`, detail:`季線 ${ma.toFixed(0)} 元，當前乖離 +${(biasFromMA*100).toFixed(1)}%` });
      }
    } else {
      const negBias = Math.abs(biasFromMA);
      const isPriceRising = pd.length >= 2 && price > pd[pd.length - 2]?.close;
      if (negBias > 0.10 && isPriceRising && lots < MAX_LOTS) {
        signals.push({ id:'add', title:'均值回歸加碼（情境C）', color:'yellow', status:`● 負乖離 ${(biasFromMA*100).toFixed(1)}%，股價回升中`, action:`可考慮加碼 1 口，押注均值回歸（失敗即減回）`, detail:`季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元\n負乖離 ${(negBias*100).toFixed(1)}%，今日收紅\n若加碼後漲不破季線 → 立即減回` });
      } else {
        signals.push({ id:'add', title:'加碼條件', color:'gray', status:`股價在季線下方（${(biasFromMA*100).toFixed(1)}%）`, action:'不加碼，等待站回季線上方', detail:`季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元` });
      }
    }
  }

  // 7. 去槓桿條件
  if (lots > 0 && ma) {
    const targetLots1x = Math.max(1, Math.floor(cash / (price * LOT_SIZE)));
    const needDelev = lots > targetLots1x;

    // 條件一：快速觸發
    if (DELEV1_THRESHOLD && biasFromMA <= -DELEV1_THRESHOLD / 100) {
      signals.push({
        id: 'delev', title: '⚡ 去槓桿（條件一）',
        color: 'red',
        status: `⚠ 股價跌破季線下方 ${Math.abs(biasFromMA * 100).toFixed(1)}%（門檻 ${DELEV1_THRESHOLD}%）`,
        action: needDelev ? `立刻減碼至 ${targetLots1x} 口（1.0倍槓桿）` : '已在1.0倍以下，無需操作',
        detail: `季線 ${ma.toFixed(0)} 元，當前 ${price.toFixed(0)} 元
跌破季線 ${Math.abs(biasFromMA * 100).toFixed(1)}%，觸發去槓桿`
      });
    }

    // 條件二：緩跌觸發（需要歷史資料判斷）
    if (DELEV2_DAYS && DELEV2_RANGE) {
      const rangeLimit = -DELEV2_RANGE / 100;
      // 找出最近連續在季線下方RANGE%區間內的天數
      let daysInZone = 0;
      let zoneHigh = -Infinity, zoneLow = Infinity;
      for (let k = pd.length - 1; k >= 0 && daysInZone < DELEV2_DAYS; k--) {
        if (!pd[k]?.ma) break;
        const kb = (pd[k].close - pd[k].ma) / pd[k].ma;
        if (kb < 0 && kb >= rangeLimit) {
          daysInZone++;
          if (pd[k].close > zoneHigh) zoneHigh = pd[k].close;
          if (pd[k].close < zoneLow)  zoneLow  = pd[k].close;
        } else { break; }
      }
      if (daysInZone >= DELEV2_DAYS) {
        const midLine = (zoneHigh + zoneLow) / 2;
        if (price <= midLine) {
          signals.push({
            id: 'delev2', title: '⚡ 去槓桿（條件二）',
            color: 'red',
            status: `⚠ 在季線下方區間游走 ${daysInZone} 天，收盤 ${price.toFixed(0)} ≤ 中線 ${midLine.toFixed(0)}`,
            action: needDelev ? `立刻減碼至 ${targetLots1x} 口（1.0倍槓桿）` : '已在1.0倍以下，無需操作',
            detail: `觀察期間最高 ${zoneHigh.toFixed(0)}，最低 ${zoneLow.toFixed(0)}，中線 ${midLine.toFixed(0)}
連續 ${daysInZone} 天在季線下方${DELEV2_RANGE}%以內`
          });
        }
      }
    }
  }

  // 8. 保證金安全
  signals.push({
    id: 'margin', title: '保證金安全',
    color: safeRatio >= 3 ? 'green' : safeRatio >= 1.5 ? 'yellow' : 'red',
    status: safeRatio >= 3 ? `✓ 充裕（${safeRatio.toFixed(1)}x）` : safeRatio >= 1.5 ? `● 尚可（${safeRatio.toFixed(1)}x）` : `⚠ 偏低（${safeRatio.toFixed(1)}x）`,
    action: safeRatio >= 3 ? '安全' : safeRatio >= 1.5 ? '注意現金水位' : '考慮減碼，勿補保證金',
    detail: `現金 ${alFmt(cash)}\n維持保證金 ${alFmt(maintMargin)}\n安全倍數 ${safeRatio.toFixed(2)}x`
  });

  window.alLastAnalysisTime = new Date();
  alRenderDashboard({lots,avgCost,cash,price,floatPnl,leverage,safeRatio,maintMargin,ma,biasFromMA,aboveDays,maTrendUpDays,isBear,signals,LOT_SIZE,MAINT_RATE,BULL_LEV_MAX,BEAR_LEV_MAX});
}

/* ================================================================
   渲染儀表板
   ================================================================ */
function alRenderDashboard({lots,avgCost,cash,price,floatPnl,leverage,safeRatio,maintMargin,ma,biasFromMA,aboveDays,maTrendUpDays,isBear,signals,LOT_SIZE,BULL_LEV_MAX=2.5,BEAR_LEV_MAX=1}) {
  const dash = document.getElementById('alDashboard');
  if (!dash) return;

  const sigColors = {green:'#00ff9d', red:'#ff3355', yellow:'#ffb800', gray:'#3a4f63'};
  const sigBg     = {green:'rgba(0,255,157,0.08)', red:'rgba(255,51,85,0.08)', yellow:'rgba(255,184,0,0.08)', gray:'rgba(58,79,99,0.1)'};
  const sigBorder = {green:'rgba(0,255,157,0.25)', red:'rgba(255,51,85,0.25)', yellow:'rgba(255,184,0,0.25)', gray:'#1e2d3d'};

  dash.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:16px">
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;color:#3a4f63;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:5px">當前股價</div>
        <div style="font-size:22px;font-weight:700;color:${price>(avgCost||0)?'#00ff9d':'#ff3355'}">${price.toFixed(0)}</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">${avgCost>0?(price>avgCost?'▲ 高於均成本':'▼ 低於均成本'):'—'}</div>
      </div>
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;color:#3a4f63;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:5px">季線（60日）</div>
        <div style="font-size:22px;font-weight:700;color:${ma?(price>ma?'#00ff9d':'#ff3355'):'#3a4f63'}">${ma?ma.toFixed(0):'--'}</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">${biasFromMA!==null?(biasFromMA>=0?'▲ +':'▼ ')+(biasFromMA*100).toFixed(1)+'% 乖離':'數據不足'}</div>
      </div>
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;color:#3a4f63;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:5px">浮動損益</div>
        <div style="font-size:18px;font-weight:700;color:${floatPnl>=0?'#00ff9d':'#ff3355'}">${floatPnl>=0?'+':''}${alFmt(floatPnl)}</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">${lots}口 × ${avgCost>0?avgCost.toFixed(0):'--'}元均成本</div>
      </div>
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;color:#3a4f63;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:5px">實質槓桿</div>
        <div style="font-size:22px;font-weight:700;color:${leverage>BULL_LEV_MAX?'#ff3355':leverage>2?'#ffb800':'#00d4ff'}">${leverage.toFixed(2)}x</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">上限 ${isBear?BEAR_LEV_MAX+'x（熊市）':BULL_LEV_MAX+'x（牛市）'}</div>
      </div>
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;color:#3a4f63;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:5px">保證金倍數</div>
        <div style="font-size:22px;font-weight:700;color:${safeRatio>=3?'#00ff9d':safeRatio>=1.5?'#ffb800':'#ff3355'}">${safeRatio>99?'∞':safeRatio.toFixed(1)}x</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:2px">現金 ${alFmt(cash)}</div>
      </div>
    </div>
    <div style="font-size:9px;font-weight:700;color:#3a4f63;letter-spacing:0.15em;text-transform:uppercase;margin-bottom:10px">操作訊號</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
      ${signals.map(s => `
        <div style="background:${sigBg[s.color]||sigBg.gray};border:1px solid ${sigBorder[s.color]||sigBorder.gray};border-radius:6px;padding:14px;position:relative;overflow:hidden">
          <div style="position:absolute;top:0;left:0;right:0;height:2px;background:${sigColors[s.color]||'#3a4f63'}"></div>
          <div style="font-size:9px;color:#3a4f63;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:6px">${s.title}</div>
          <div style="font-size:13px;font-weight:600;color:${sigColors[s.color]||'#3a4f63'};margin-bottom:6px">${s.status}</div>
          <div style="font-size:11px;font-weight:600;color:${sigColors[s.color]||'#3a4f63'};background:${sigColors[s.color]||'#3a4f63'}18;padding:5px 8px;border-radius:3px;margin-bottom:8px">${s.action}</div>
          <div style="font-size:10px;color:#7a90a8;line-height:1.7">${s.detail.replace(/\n/g,'<br>')}</div>
        </div>
      `).join('')}
    </div>
  `;
}

/* ================================================================
   儲存 / 載入（以標的為 key，各自獨立）
   ================================================================ */
async function alSavePosition() {
  const sym = window.alCurrentSymbol;
  if (!sym) return;
  const body = {
    symbol: sym,
    position: {
      lots:    document.getElementById('alLots')?.value,
      avgCost: document.getElementById('alAvgCost')?.value,
      cash:    document.getElementById('alCash')?.value,
      price:   document.getElementById('alPrice')?.value,
    }
  };
  try {
    await POST('/api/settings/futures_alert', body);
    alShowMsg('持倉已儲存', 'ok'); toast('持倉已儲存');
  } catch(e) { alShowMsg('儲存失敗', 'err'); toast('儲存失敗'); }
}

async function alSaveParams() {
  const sym = window.alCurrentSymbol;
  if (!sym) return;
  const getVal = id => document.getElementById(id)?.value;
  const body = {
    symbol: sym,
    params: {
      lotSize:    getVal('alLotSize'),
      maintRate:  getVal('alMaintRate'),
      cutProtect: getVal('alCutProtect'),
      pureProfit: getVal('alPureProfit'),
      exemptDays: getVal('alExemptDays'),
      bullLev:    getVal('alBullLev'),
      bearLev:    getVal('alBearLev'),
      bullCut:  [0,1,2].map(i => ({ drop: getVal(`alBullCut_drop_${i}`), pct: getVal(`alBullCut_pct_${i}`) })).filter(s => s.drop),
      bearCut:  [0,1,2].map(i => ({ drop: getVal(`alBearCut_drop_${i}`), pct: getVal(`alBearCut_pct_${i}`) })).filter(s => s.drop),
      bullAdd:  [0,1,2].map(i => ({ bias: getVal(`alBullAdd_bias_${i}`), pct: getVal(`alBullAdd_pct_${i}`), interval: getVal(`alBullAdd_interval_${i}`) })).filter(s => s.bias),
      bullHb:   [0,1].map(i => ({ trigger: getVal(`alBullHb_trigger_${i}`), pct: getVal(`alBullHb_pct_${i}`), interval: getVal(`alBullHb_interval_${i}`) })).filter(s => s.trigger),
      bearHb:   [0,1].map(i => ({ trigger: getVal(`alBearHb_trigger_${i}`), pct: getVal(`alBearHb_pct_${i}`), interval: getVal(`alBearHb_interval_${i}`) })).filter(s => s.trigger),
      delev1Threshold: getVal('alDelev1Threshold') || null,
      delev2Days:      getVal('alDelev2Days') || null,
      delev2Range:     getVal('alDelev2Range') || null,
    }
  };
  try {
    await POST('/api/settings/futures_alert', body);
    alShowMsg('參數已儲存', 'ok'); toast('參數已儲存');
  } catch(e) { alShowMsg('儲存失敗', 'err'); toast('儲存失敗'); }
}

async function alLoadSaved(filename) {
  try {
    const res = await GET('/api/settings/futures_alert?symbol=' + encodeURIComponent(filename));
    const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined && v !== null) el.value = v; };
    if (res.position) {
      const p = res.position;
      setVal('alLots', p.lots); setVal('alAvgCost', p.avgCost);
      setVal('alCash', p.cash); setVal('alPrice', p.price);
    }
    if (res.params) {
      const q = res.params;
      setVal('alLotSize',   q.lotSize);
      setVal('alMaintRate', q.maintRate);
      setVal('alCutProtect', q.cutProtect); setVal('alPureProfit', q.pureProfit);
      setVal('alExemptDays', q.exemptDays); setVal('alBullLev', q.bullLev); setVal('alBearLev', q.bearLev);
      (q.bullCut || []).forEach((s, i) => { setVal(`alBullCut_drop_${i}`, s.drop); setVal(`alBullCut_pct_${i}`, s.pct); });
      (q.bearCut || []).forEach((s, i) => { setVal(`alBearCut_drop_${i}`, s.drop); setVal(`alBearCut_pct_${i}`, s.pct); });
      (q.bullAdd || []).forEach((s, i) => { setVal(`alBullAdd_bias_${i}`, s.bias); setVal(`alBullAdd_pct_${i}`, s.pct); setVal(`alBullAdd_interval_${i}`, s.interval); });
      (q.bullHb  || []).forEach((s, i) => { setVal(`alBullHb_trigger_${i}`, s.trigger); setVal(`alBullHb_pct_${i}`, s.pct); setVal(`alBullHb_interval_${i}`, s.interval); });
      (q.bearHb  || []).forEach((s, i) => { setVal(`alBearHb_trigger_${i}`, s.trigger); setVal(`alBearHb_pct_${i}`, s.pct); setVal(`alBearHb_interval_${i}`, s.interval); });
      if (q.delev1Threshold) setVal('alDelev1Threshold', q.delev1Threshold);
      if (q.delev2Days)      setVal('alDelev2Days', q.delev2Days);
      if (q.delev2Range)     setVal('alDelev2Range', q.delev2Range);
    }
  } catch(e) {}
}

function alResetAll() {
  window.alPriceData = [];
  const mp = document.getElementById('alPrice'); if (mp) mp.value = '';
  const msg = document.getElementById('alMsg'); if (msg) msg.style.display = 'none';
  const dash = document.getElementById('alDashboard');
  if (dash) dash.innerHTML = '<div style="background:#111318;border:1px solid #1e2d3d;border-radius:8px;padding:60px 20px;text-align:center;color:#3a4f63;font-family:\'IBM Plex Mono\',monospace;font-size:11px">輸入持倉資料後執行分析</div>';
  const st = document.getElementById('alDataStatus'); if (st) { st.textContent = '數據未載入'; st.style.color = '#3a4f63'; }
}

function checkRollover() {
  const today = new Date(), yr = today.getFullYear(), mo = today.getMonth();
  let cnt = 0, thirdWed = null;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(yr, mo, d);
    if (dt.getMonth() !== mo) break;
    if (dt.getDay() === 3) { cnt++; if (cnt === 3) { thirdWed = dt; break; } }
  }
  if (!thirdWed) return;
  // 計算今天距離結算日的天數（負數表示已過結算日）
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((thirdWed - todayMidnight) / (1000 * 60 * 60 * 24));
  const badge = document.getElementById('rolloverBadge');
  if (!badge) return;
  // 只在結算日前 1~2 天（週一、週二）提醒，其他時間不顯示
  if (diff === 0)        { badge.textContent = '⚠ 今日到期結算'; badge.className = 'rollover-badge urgent'; }
  else if (diff === 1)   { badge.textContent = '⚠ 明日到期，請轉倉'; badge.className = 'rollover-badge urgent'; }
  else if (diff === 2)   { badge.textContent = '⚠ 後天到期，準備轉倉'; badge.className = 'rollover-badge warn'; }
  else                   { badge.style.display = 'none'; }
}

/* ================================================================
   HTML 模板（函數形式，帶入標的名稱）
   ================================================================ */
function AL_BODY(label, symbol, p={}, pos={}) {
  return `
<div style="padding:20px;font-family:'IBM Plex Mono',monospace;color:#dde8f5">
  <!-- 標題列 -->
  <div style="border-bottom:1px solid #1e2d3d;padding-bottom:14px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:flex-end">
    <div style="display:flex;align-items:center;gap:12px">
      <button onclick="alSaveAndReturn()" style="background:transparent;border:1px solid #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;padding:5px 10px;cursor:pointer">← 返回</button>
      <div>
        <div style="font-size:14px;font-weight:700;color:#00c8ff;letter-spacing:0.08em;text-transform:uppercase">${label} FUTURES MONITOR</div>
        <div style="font-size:10px;color:#3a4f63;margin-top:3px">即時操作指引 — 條件達標即告訴你做什麼</div>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:14px">
      <div id="alDataStatus" style="font-size:10px;color:#3a4f63">數據載入中...</div>
      <div id="alLastAnalysis" style="font-size:10px;color:#3a4f63">尚未分析</div>
      <div style="font-size:11px;color:#7a90a8" id="al-clock">--:--:--</div>
      <div class="rollover-badge" id="rolloverBadge" style="font-family:'IBM Plex Mono',monospace;font-size:10px;padding:4px 10px;border-radius:3px;border:1px solid #1e2d3d;color:#3a4f63;display:none">⚠ 轉倉提醒</div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:minmax(220px,260px) 1fr;gap:16px;align-items:start">
    <!-- 左側輸入 -->
    <div style="background:#111318;border:1px solid #1e2d3d;border-radius:6px;padding:14px">
      <div style="font-size:9px;font-weight:700;color:#3a4f63;letter-spacing:0.15em;text-transform:uppercase;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid #1e2d3d">持倉輸入</div>
      <div style="margin-bottom:10px">
        <label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">當前口數</label>
        <input type="number" id="alLots" value="${pos.lots||0}" value="0" min="0" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;outline:none;box-sizing:border-box">
      </div>
      <div style="margin-bottom:10px">
        <label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">均成本（元）</label>
        <input type="number" id="alAvgCost" value="${pos.avgCost||0}" value="0" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;outline:none;box-sizing:border-box">
      </div>
      <div style="margin-bottom:10px">
        <label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">帳戶現金（元）</label>
        <input type="number" id="alCash" value="${pos.cash||6000000}" value="6000000" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;outline:none;box-sizing:border-box">
      </div>
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">今日股價（元）<span style="color:#3a4f63">自動帶入</span></label>
        <input type="number" id="alPrice" placeholder="自動帶入中..." style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;outline:none;box-sizing:border-box">
      </div>
      <div id="alBullBearState" data-state="bull" style="margin-bottom:10px;padding:8px 10px;border-radius:4px;background:#080a0d;border:1px solid #243444;font-size:11px;color:#7a90a8">
        牛熊狀態：載入中...
      </div>
      <div id="alMsg" style="display:none;font-size:11px;padding:6px 8px;border-radius:3px;margin-bottom:8px"></div>
      <button onclick="runAnalysis()" style="width:100%;padding:10px;border-radius:4px;border:none;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:12px;font-weight:700;background:#00c8ff;color:#080a0d;letter-spacing:0.05em">▶ 執行分析</button>
      <button onclick="alSavePosition()" style="width:100%;padding:8px;border-radius:4px;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:11px;background:transparent;color:#00ff9d;border:1px solid rgba(0,255,157,0.3);margin-top:6px">💾 儲存持倉</button>
      <button onclick="alResetAll()" style="width:100%;padding:8px;border-radius:4px;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:11px;background:transparent;color:#7a90a8;border:1px solid #243444;margin-top:6px">重置</button>
    </div>

    <!-- 右側儀表板 -->
    <div id="alDashboard">
      <div style="background:#111318;border:1px solid #1e2d3d;border-radius:8px;padding:60px 20px;text-align:center;color:#3a4f63;font-family:'IBM Plex Mono',monospace;font-size:11px">輸入持倉資料後執行分析</div>
    </div>
  </div>

  <!-- 策略參數設定（可收合）-->
  <div style="margin:16px 0 0;border:1px solid #1e2d3d;border-radius:6px;overflow:hidden">
    <div onclick="const b=document.getElementById('alParamsBody');const a=document.getElementById('alParamsArrow');b.style.display=b.style.display==='none'?'block':'none';a.textContent=b.style.display==='none'?'▶':'▼';"
      style="background:#111318;padding:10px 14px;cursor:pointer;display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:9px;font-weight:700;color:#3a4f63;letter-spacing:0.15em;text-transform:uppercase">策略參數設定</span>
      <span id="alParamsArrow" style="color:#3a4f63;font-size:11px">▼</span>
    </div>
    <div id="alParamsBody" style="display:block;padding:16px;background:#0a0c10">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px">

        <!-- 合約規格 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#ffb800;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">合約規格</div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">每口股數</label>
            <input type="number" id="alLotSize" value="${p.lotSize||2000}" min="1" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">維持保證金比率（%）</label>
            <input type="number" id="alMaintRate" value="${p.maintRate||10.35}" min="0" step="0.01" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
        </div>

        <!-- 共用參數 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#3a4f63;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">共用參數</div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">均成本保護減碼門檻（%）</label>
            <input type="number" id="alCutProtect" value="${p.cutProtect||15}" min="1" max="50" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">純利撥入比例（%）</label>
            <input type="number" id="alPureProfit" value="${p.pureProfit||10}" min="0" max="100" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">建倉豁免期（天）</label>
            <input type="number" id="alExemptDays" value="${p.exemptDays||30}" min="0" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">牛市槓桿上限（倍）</label>
            <input type="number" id="alBullLev" value="${p.bullLev||2.5}" min="1" max="10" step="0.5" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
          <div style="margin-bottom:8px"><label style="display:block;font-size:10px;color:#7a90a8;margin-bottom:3px">熊市槓桿上限（倍）</label>
            <input type="number" id="alBearLev" value="${p.bearLev||1}" min="0.5" max="5" step="0.5" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;box-sizing:border-box;outline:none"></div>
        </div>

        <!-- 牛市減碼 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#00c8ff;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">🐂 牛市減碼（跌幅% / 減碼%）</div>
          ${[{d:8,p:20},{d:16,p:50},{d:24,p:100}].map((v,i)=>`
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
            <input type="number" id="alBullCut_drop_${i}" value="${v.d}" placeholder="跌幅%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
            <input type="number" id="alBullCut_pct_${i}" value="${v.p}" placeholder="減碼%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
          </div>`).join('')}
        </div>

        <!-- 熊市減碼 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#ff3355;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">🐻 熊市減碼（跌幅% / 減碼%）</div>
          ${[{d:10,p:30},{d:20,p:50},{d:30,p:100}].map((v,i)=>`
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
            <input type="number" id="alBearCut_drop_${i}" value="${v.d}" placeholder="跌幅%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
            <input type="number" id="alBearCut_pct_${i}" value="${v.p}" placeholder="減碼%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
          </div>`).join('')}
        </div>

        <!-- 牛市加碼 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#00c8ff;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">🐂 牛市加碼（距季線% / 加碼% / 間隔天）</div>
          ${[{b:5,p:20,iv:15},{b:10,p:20,iv:15},{b:15,p:20,iv:15}].map((v,i)=>`
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px">
            <input type="number" id="alBullAdd_bias_${i}" value="${v.b}" placeholder="距線%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBullAdd_pct_${i}" value="${v.p}" placeholder="加碼%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBullAdd_interval_${i}" value="${v.iv}" placeholder="間隔天" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
          </div>`).join('')}
        </div>

        <!-- 牛市高乖離 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#00c8ff;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">🐂 牛市高乖離（乖離% / 減碼% / 間隔天）</div>
          ${[{t:25,p:40,iv:20},{t:35,p:50,iv:10}].map((v,i)=>`
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px">
            <input type="number" id="alBullHb_trigger_${i}" value="${v.t}" placeholder="乖離%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBullHb_pct_${i}" value="${v.p}" placeholder="減碼%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBullHb_interval_${i}" value="${v.iv}" placeholder="間隔天" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
          </div>`).join('')}
        </div>

        <!-- 熊市高乖離 -->
        <div>
          <div style="font-size:9px;font-weight:700;color:#ff3355;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px;padding-bottom:6px;border-bottom:1px solid #1e2d3d">🐻 熊市高乖離（乖離% / 減碼% / 間隔天）</div>
          ${[{t:20,p:50,iv:20},{t:30,p:60,iv:10}].map((v,i)=>`
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:6px">
            <input type="number" id="alBearHb_trigger_${i}" value="${v.t}" placeholder="乖離%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBearHb_pct_${i}" value="${v.p}" placeholder="減碼%" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
            <input type="number" id="alBearHb_interval_${i}" value="${v.iv}" placeholder="間隔天" style="background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:11px;outline:none">
          </div>`).join('')}
        </div>

      </div>
      <!-- 去槓桿條件 -->
      <div style="margin-top:14px;border:1px solid rgba(255,184,0,0.3);border-radius:6px;padding:12px 14px">
        <div style="font-size:9px;font-weight:700;color:#ffb800;letter-spacing:0.15em;text-transform:uppercase;margin-bottom:10px">⚡ 去槓桿條件（觸發時減碼至1.0倍，留空不啟用）</div>
        <div style="font-size:10px;color:#3a4f63;margin-bottom:10px">任一條件成立即執行去槓桿，不影響原策略加減碼。</div>

        <div style="font-size:10px;color:#7a90a8;margin-bottom:6px">條件一：跌破季線下方 X%，立刻去槓桿</div>
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:10px;flex-wrap:wrap">
          <span style="font-size:10px;color:#7a90a8;white-space:nowrap">跌破季線下方</span>
          <input type="number" id="alDelev1Threshold" value="20" min="1" max="50" step="1"
            style="width:70px;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
          <span style="font-size:10px;color:#7a90a8">%（留空停用）</span>
        </div>

        <div style="font-size:10px;color:#7a90a8;margin-bottom:6px">條件二：在季線下方區間游走 N 天，且第N天收盤未超過期間中線</div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-size:10px;color:#7a90a8;white-space:nowrap">觀察</span>
          <input type="number" id="alDelev2Days" value="20" min="5" max="60" step="1"
            style="width:60px;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
          <span style="font-size:10px;color:#7a90a8;white-space:nowrap">天，區間下限</span>
          <input type="number" id="alDelev2Range" value="20" min="1" max="30" step="1"
            style="width:60px;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:5px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
          <span style="font-size:10px;color:#7a90a8;white-space:nowrap">%（留空停用）</span>
        </div>
      </div>

      <div style="margin-top:14px;text-align:right">
        <button onclick="alSaveParams()" style="padding:8px 20px;border-radius:4px;cursor:pointer;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;background:transparent;color:#00ff9d;border:1px solid rgba(0,255,157,0.3)">💾 儲存參數</button>
      </div>
    </div>
  </div>
</div>
`;
}

const AL_STYLE = `
  .rollover-badge.warn { border-color: #ffb800 !important; color: #ffb800 !important; display: block !important; }
  .rollover-badge.urgent { border-color: #ff3355 !important; color: #ff3355 !important; display: block !important; animation: al-pulse 1.5s infinite; }
  @keyframes al-pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
`;
