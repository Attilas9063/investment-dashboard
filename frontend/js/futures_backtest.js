/* ================================================================
   futures_backtest.js - 回測系統
   依賴：futures.js 必須先載入
   ================================================================ */

/* ================================================================
   回測系統
   ================================================================ */
function initBacktest() {
  window._btInitialized = true;

  // 注入回測工具的CSS
  if (!document.getElementById('bt-style')) {
    const style = document.createElement('style');
    style.id = 'bt-style';
    style.textContent = BT_STYLE;
    document.head.appendChild(style);
  }

  // 參數面板放到 backtest_params Tab
  const paramsContainer = document.getElementById('futures-tab-backtest_params');
  if (paramsContainer) {
    paramsContainer.innerHTML = BT_PARAMS_BODY;
  }

  // 結果區放到 backtest_result Tab
  const resultContainer = document.getElementById('futures-tab-backtest_result');
  if (resultContainer) {
    resultContainer.innerHTML = '<div id="btResultsArea"><div class="bt-empty">尚未執行回測<br><br><span style=\"color:#3a4f63;font-size:10px\">請至【回測參數】頁面載入數據並執行回測</span></div></div>';
  }

  // 初始化預設減碼階梯 + 載入標的列表 + 指數數據
  setTimeout(async () => {
    if (typeof addCutStep === 'function') {
      // 牛市預設減碼階梯
      // 牛市預設減碼階梯
      addCutStep('bull', 8, 20);
      addCutStep('bull', 16, 50);
      addCutStep('bull', 24, 100);
      // 牛市預設加碼階梯（距季線%/加碼%/間隔天）
      addAddStep('bull', 5, 20, 15);
      addAddStep('bull', 10, 20, 15);
      addAddStep('bull', 15, 20, 15);
      // 牛市預設高乖離階梯
      addHbStep('bull', 25, 40, 20);
      addHbStep('bull', 35, 50, 10);
      // 熊市預設減碼階梯
      addCutStep('bear', 10, 30);
      addCutStep('bear', 20, 50);
      addCutStep('bear', 30, 100);
      // 熊市加碼：無
      // 熊市預設高乖離階梯
      addHbStep('bear', 20, 50, 20);
      addHbStep('bear', 30, 60, 10);
      // 去槓桿預設條件
      addDelev1Step(20);
      addDelev2Step(20, 20);
      // 初始化合約類型（大台積期）
      btSwitchContract('big');
    }
    await btLoadFuturesList();
    await btLoadIndices();
  }, 50);
}

// 載入標的下拉選單
async function btLoadFuturesList() {
  try {
    const res = await fetch('/api/futures_data/futures_list');
    const data = await res.json();
    const sel = document.getElementById('btTargetSelect');
    if (!sel) return;
    if (!data.files || data.files.length === 0) {
      sel.innerHTML = '<option value="">找不到標的CSV</option>';
      return;
    }
    sel.innerHTML = '<option value="">-- 請選擇 --</option>' +
      data.files.map(f => `<option value="${f.filename}">${f.label}</option>`).join('');
  } catch(e) {
    const sel = document.getElementById('btTargetSelect');
    if (sel) sel.innerHTML = '<option value="">載入失敗，請確認伺服器</option>';
  }
}

// 載入選擇的標的數據
async function btLoadTarget(filename) {
  if (!filename) return;
  btShowFileStatus('ok', '載入中...');
  try {
    const res = await fetch('/api/futures_data/target_live/' + filename.replace('.csv',''));
    const data = await res.json();
    if (data.error) { btShowFileStatus('err', data.error); return; }
    window.btPriceData = data.data;
    btShowFileStatus('ok', `✓ ${data.count}筆（${data.data[0]?.date} ~ ${data.data[data.data.length-1]?.date}）`);
    const btn = document.getElementById('btRunBtn');
    if (btn && filename) btn.disabled = false;
  } catch(e) {
    btShowFileStatus('err', '標的數據載入失敗');
  }
}

// 標的選單變更事件
document.addEventListener('change', async function(e) {
  if (e.target && e.target.id === 'btTargetSelect') {
    if (e.target.value) {
      await btLoadTarget(e.target.value);
    } else {
      const btn = document.getElementById('btRunBtn');
      if (btn) btn.disabled = true;
      btShowFileStatus('ok', '');
    }
  }
  if (e.target && e.target.id === 'alTargetSelect') {
    await alLoadTarget(e.target.value);
    await alAutoFillPrice();
  }
});

// 載入4支指數牛熊歷史
async function btLoadIndices() {
  // 鎖定執行按鈕
  const runBtn = document.getElementById('btRunBtn');
  if (runBtn) { runBtn.disabled = true; runBtn.textContent = '⏳ 指數數據載入中...'; }
  try {
    btShowFileStatus('ok', '載入指數數據中（約10-30秒）...');
    const res = await fetch('/api/futures_data/bull_bear_history_live');
    const data = await res.json();
    if (data.error) {
      console.warn('[BullBear] 指數載入失敗：', data.error);
      window.btBullBearHistory = {};
      return;
    }
    window.btBullBearHistory = data;
    const bullDays = Object.values(data).filter(v => (v.state||v) === 'bull').length;
    const bearDays = Object.values(data).filter(v => (v.state||v) === 'bear').length;
    console.log(`[BullBear] 載入完成：牛市${bullDays}天，熊市${bearDays}天`);
    // 重新顯示標的載入狀態
    const sel = document.getElementById('btTargetSelect');
    if (sel && sel.value) await btLoadTarget(sel.value);
    // 恢復執行按鈕
    const btn = document.getElementById('btRunBtn');
    if (btn && sel && sel.value) { btn.disabled = false; btn.textContent = '▶ 執行回測'; }
    else if (btn) { btn.textContent = '▶ 執行回測'; }
  } catch(e) {
    console.warn('[BullBear] 指數載入失敗', e);
    window.btBullBearHistory = {};
    const btn = document.getElementById('btRunBtn');
    if (btn) { btn.textContent = '▶ 執行回測（指數載入失敗，結果僅供參考）'; }
  }
}


/* ================================================================
   回測工具內嵌 CSS / HTML
   ================================================================ */
const BT_STYLE = `
  .bt-wrap { font-family: 'IBM Plex Mono', monospace; color: #e8edf5; padding: 20px; overflow-x: hidden; max-width: 100%; box-sizing: border-box; }
  .bt-header { border-bottom: 1px solid #1e2530; padding-bottom: 16px; margin-bottom: 24px; }
  .bt-header h1 { font-size: 15px; font-weight: 700; color: #00d4ff; letter-spacing: 0.1em; text-transform: uppercase; margin-bottom: 3px; }
  .bt-header p { font-size: 11px; color: #3a4f63; letter-spacing: 0.05em; }
  .bt-layout { display: grid; grid-template-columns: minmax(220px, 260px) 1fr; gap: 16px; align-items: start; max-width: 100%; overflow-x: hidden; }
  .bt-panel { background: #111318; border: 1px solid #1e2530; border-radius: 6px; padding: 16px; }
  .bt-panel-title { font-size: 9px; font-weight: 700; color: #00d4ff; letter-spacing: 0.15em; text-transform: uppercase; margin-bottom: 14px; padding-bottom: 8px; border-bottom: 1px solid #1e2530; }
  .bt-sec-label { font-size: 9px; color: #3a4f63; letter-spacing: 0.1em; text-transform: uppercase; margin: 14px 0 8px; }
  .bt-field { margin-bottom: 8px; }
  .bt-field label { display: block; font-size: 10px; color: #7a90a8; margin-bottom: 3px; }
  .bt-field input, .bt-field select { width: 100%; background: #080a0d; border: 1px solid #243444; border-radius: 3px; padding: 6px 8px; color: #dde8f5; font-family: 'IBM Plex Mono', monospace; font-size: 12px; outline: none; box-sizing: border-box; }
  .bt-field input:focus { border-color: #00d4ff; }
  .bt-upload-btn { width: 100%; padding: 8px; background: transparent; border: 1px dashed #243444; border-radius: 4px; color: #7a90a8; font-family: 'IBM Plex Mono', monospace; font-size: 11px; cursor: pointer; text-align: center; margin-bottom: 6px; transition: all 0.15s; box-sizing: border-box; }
  .bt-upload-btn:hover { border-color: #00d4ff; color: #00d4ff; }
  .bt-file-status { font-size: 10px; font-family: 'IBM Plex Mono', monospace; padding: 5px 8px; border-radius: 3px; margin-bottom: 8px; display: none; }
  .bt-file-status.ok { display: block; background: rgba(0,255,157,0.07); color: #00ff9d; border: 1px solid rgba(0,255,157,0.2); }
  .bt-file-status.err { display: block; background: rgba(255,51,85,0.07); color: #ff3355; border: 1px solid rgba(255,51,85,0.2); }
  .bt-btn { width: 100%; padding: 9px; border-radius: 4px; border: none; cursor: pointer; font-family: 'IBM Plex Mono', monospace; font-size: 12px; font-weight: 600; margin-top: 6px; transition: all 0.15s; box-sizing: border-box; }
  .bt-btn-primary { background: #00d4ff; color: #080a0d; }
  .bt-btn-primary:hover { background: #33ddff; }
  .bt-btn-primary:disabled { background: #243444; color: #3a4f63; cursor: not-allowed; }
  .bt-btn-secondary { background: transparent; color: #7a90a8; border: 1px solid #243444; }
  .bt-btn-secondary:hover { border-color: #7a90a8; }
  .bt-results { display: flex; flex-direction: column; gap: 14px; }
  .bt-empty { background: #111318; border: 1px solid #1e2530; border-radius: 8px; padding: 60px 20px; text-align: center; color: #3a4f63; font-size: 11px; }
  .bt-stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
  .bt-stat-card { background: #111318; border: 1px solid #1e2530; border-radius: 6px; padding: 12px 14px; }
  .bt-stat-card .lbl { font-size: 9px; color: #3a4f63; letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 5px; }
  .bt-stat-card .val { font-size: 20px; font-weight: 600; color: #dde8f5; }
  .bt-stat-card .sub { font-size: 10px; color: #3a4f63; margin-top: 2px; }
  .bt-stat-card.good .val { color: #00ff9d; }
  .bt-stat-card.bad .val { color: #ff3355; }
  .bt-stat-card.warn .val { color: #ffb800; }
  .bt-stat-card.info .val { color: #00d4ff; }
  .bt-chart-panel { background: #111318; border: 1px solid #1e2530; border-radius: 6px; padding: 16px; }
  .bt-log-panel { background: #111318; border: 1px solid #1e2530; border-radius: 6px; padding: 16px; }
  .bt-log-table { width: 100%; border-collapse: collapse; font-family: 'IBM Plex Mono', monospace; font-size: 11px; }
  .bt-log-table th { text-align: left; padding: 6px 10px; color: #3a4f63; border-bottom: 1px solid #1e2530; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; font-size: 10px; }
  .bt-log-table td { padding: 6px 10px; border-bottom: 1px solid #1e2530; color: #7a90a8; }
  .bt-log-table tr:last-child td { border-bottom: none; }
  .bt-log-table tr:hover td { background: #181c23; }
  .bt-tag { display: inline-block; padding: 2px 6px; border-radius: 3px; font-size: 10px; font-weight: 600; }
  .bt-tag-buy { background: rgba(0,255,136,0.1); color: #00ff9d; }
  .bt-tag-sell { background: rgba(255,51,85,0.1); color: #ff3355; }
  .bt-tag-add { background: rgba(0,212,255,0.1); color: #00d4ff; }
  .bt-tag-reduce { background: rgba(255,107,53,0.1); color: #ff6b35; }
  .bt-tag-margin { background: rgba(255,51,85,0.15); color: #ff3355; border: 1px solid #ff3355; }
  .bt-pos { color: #00ff9d; }
  .bt-neg { color: #ff3355; }
  .bt-scroll { max-height: 320px; overflow-y: auto; }
  .bt-scroll::-webkit-scrollbar { width: 4px; }
  .bt-scroll::-webkit-scrollbar-track { background: #080a0d; }
  .bt-scroll::-webkit-scrollbar-thumb { background: #243444; border-radius: 2px; }
  .bt-dd-bar { height: 4px; background: #1e2530; border-radius: 2px; margin-top: 6px; overflow: hidden; }
  .bt-dd-fill { height: 100%; border-radius: 2px; }
`;

const BT_PARAMS_BODY = `
<div class="bt-wrap">
  <div class="bt-header">
    <h1>FUTURES STRATEGY BACKTEST</h1>
    <p>個股期貨動態槓桿策略回測工具 — 通用參數版</p>
  </div>

  <!-- 共用參數 -->
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:16px">
    <div class="bt-panel">
      <div class="bt-panel-title">資金設定</div>
      <div class="bt-field">
        <label>合約類型</label>
        <div style="display:flex;gap:6px;margin-top:4px">
          <button id="btn-big" onclick="btSwitchContract('big')"
            style="flex:1;padding:8px;border-radius:4px;border:1px solid #00d4ff;background:#00d4ff;color:#080a0d;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;cursor:pointer;line-height:1.4">
            大台積期<br><span style="font-size:9px;font-weight:400">每口2000股／手續費60元</span>
          </button>
          <button id="btn-small" onclick="btSwitchContract('small')"
            style="flex:1;padding:8px;border-radius:4px;border:1px solid #243444;background:transparent;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;cursor:pointer;line-height:1.4">
            小台積期<br><span style="font-size:9px;font-weight:400">每口100股／手續費30元</span>
          </button>
        </div>
      </div>
      <div class="bt-field"><label>初始本金（元）</label><input type="number" id="capital" value="6000000" step="100000"></div>
      <div class="bt-field"><label>初始建倉口數</label><input type="number" id="initLots" value="1" min="1" max="200"></div>
      <div class="bt-field"><label>每口合約股數</label><input type="number" id="lotSize" value="2000" readonly style="color:#3a4f63"></div>
      <div class="bt-field"><label>單邊手續費（元/口）</label><input type="number" id="feePerLot" value="60" readonly style="color:#3a4f63"></div>
      <div class="bt-field"><label>期交稅率（十萬分之）</label><input type="number" id="taxRate" value="2" step="0.1"></div>
    </div>
    <div class="bt-panel">
      <div class="bt-panel-title">保證金設定</div>
      <div class="bt-field"><label>原始保證金比例（%）</label><input type="number" id="initMarginRate" value="13.5" step="0.1"></div>
      <div class="bt-field"><label>維持保證金比例（%）</label><input type="number" id="maintMarginRate" value="10.35" step="0.1"></div>
    </div>
    <div class="bt-panel">
      <div class="bt-panel-title">回測設定</div>
      <div class="bt-field"><label>起始日期（留空 = 全部）</label><input type="date" id="startDate"></div>
      <div class="bt-field"><label>結束日期（留空 = 全部）</label><input type="date" id="endDate"></div>
      <div class="bt-field"><label>回撤事件門檻（%）</label><input type="number" id="ddThreshold" value="20" min="1" max="100" step="1"></div>
      <div class="bt-field"><label>純利撥入比例（%）</label><input type="number" id="pureProfitPct" value="10" min="0" max="100" step="1"></div>
      <div class="bt-field"><label>建倉豁免期（天，跌幅/高乖離減碼不觸發）</label><input type="number" id="exemptDays" value="30" min="0" step="1"></div>
    </div>
  </div>

  <!-- 牛熊並排策略參數 -->
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px">

    <!-- 牛市參數 -->
    <div class="bt-panel" style="border-color:rgba(0,255,157,0.3)">
      <div class="bt-panel-title" style="color:#00ff9d">🐂 牛市策略參數</div>

      <div class="bt-sec-label">減碼條件（階梯式）</div>
      <div id="bullCutStepsContainer"></div>
      <button onclick="addCutStep('bull')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBullCutBtn">＋ 新增減碼條件</button>

      <div class="bt-sec-label">加碼條件（階梯式）</div>
      <div id="bullAddStepsContainer"></div>
      <button onclick="addAddStep('bull')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBullAddBtn">＋ 新增加碼條件</button>
      <div class="bt-field"><label>槓桿硬上限（倍）</label><input type="number" id="bullLeverageLimit" value="3" min="1" step="0.5"></div>

      <div class="bt-sec-label">高乖離減碼（階梯式）</div>
      <div id="bullHbStepsContainer"></div>
      <button onclick="addHbStep('bull')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBullHbBtn">＋ 新增高乖離條件</button>
    </div>

    <!-- 熊市參數 -->
    <div class="bt-panel" style="border-color:rgba(255,51,85,0.3)">
      <div class="bt-panel-title" style="color:#ff3355">🐻 熊市策略參數</div>

      <div class="bt-sec-label">減碼條件（階梯式）</div>
      <div id="bearCutStepsContainer"></div>
      <button onclick="addCutStep('bear')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBearCutBtn">＋ 新增減碼條件</button>

      <div class="bt-sec-label">加碼條件（階梯式）</div>
      <div id="bearAddStepsContainer"></div>
      <button onclick="addAddStep('bear')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBearAddBtn">＋ 新增加碼條件</button>
      <div class="bt-field"><label>槓桿硬上限（倍）</label><input type="number" id="bearLeverageLimit" value="1" min="1" step="0.5"></div>

      <div class="bt-sec-label">高乖離減碼（階梯式）</div>
      <div id="bearHbStepsContainer"></div>
      <button onclick="addHbStep('bear')" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box" id="addBearHbBtn">＋ 新增高乖離條件</button>
    </div>
  </div>

  <!-- 去槓桿條件 -->
  <div class="bt-panel" style="border-color:rgba(255,184,0,0.3);margin-bottom:16px">
    <div class="bt-panel-title" style="color:#ffb800">⚡ 去槓桿條件（觸發時減碼至1.0倍，留空不啟用）</div>
    <div style="font-size:10px;color:#3a4f63;margin-bottom:12px">任一條件成立即執行去槓桿。條件全刪除則關閉此功能，不影響原本策略。</div>

    <div class="bt-sec-label">條件一：快速觸發（股價跌破季線下方 X%，立刻去槓桿）</div>
    <div id="delev1StepsContainer"></div>
    <button onclick="addDelev1Step()" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box">＋ 新增條件一</button>

    <div class="bt-sec-label" style="margin-top:14px">條件二：緩跌觸發（在季線下方區間游走 N 天，且第N天收盤未超過期間中線）</div>
    <div style="font-size:10px;color:#3a4f63;margin-bottom:8px">區間 = 季線 到 季線下方 X%；N天結束時，收盤 ≤ 這N天（最高+最低）÷2 → 去槓桿</div>
    <div id="delev2StepsContainer"></div>
    <button onclick="addDelev2Step()" style="width:100%;padding:6px;background:transparent;border:1px dashed #243444;border-radius:4px;color:#7a90a8;font-family:'IBM Plex Mono',monospace;font-size:11px;cursor:pointer;margin-top:4px;box-sizing:border-box">＋ 新增條件二</button>
  </div>

  <!-- 標的選擇與執行 -->
  <div class="bt-panel">
    <div class="bt-panel-title">回測標的</div>
    <div class="bt-field">
      <label>選擇標的</label>
      <select id="btTargetSelect" style="width:100%;background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:'IBM Plex Mono',monospace;font-size:12px;outline:none">
        <option value="">載入中...</option>
      </select>
    </div>
    <div class="bt-file-status" id="btFileStatus"></div>
    <button class="bt-btn bt-btn-primary" id="btRunBtn" disabled onclick="runBacktest()">▶ 執行回測</button>
    <button class="bt-btn bt-btn-secondary" onclick="btLoadSampleData()">載入範例數據（測試用）</button>
  </div>
</div>
`;

/* ================================================================
   回測工具核心邏輯（從 futures_backtest.html 移植）
   ================================================================ */

// 以下為回測工具的完整JS邏輯
window.btPriceData = [];

function btGetP(id) { return parseFloat(document.getElementById(id)?.value) || 0; }

/* ── 合約類型切換 ── */
function btSwitchContract(type) {
  const isBig = type === 'big';
  const lotSizeEl   = document.getElementById('lotSize');
  const feeEl       = document.getElementById('feePerLot');
  const btnBig      = document.getElementById('btn-big');
  const btnSmall    = document.getElementById('btn-small');
  if (lotSizeEl) lotSizeEl.value = isBig ? 2000 : 100;
  if (feeEl)     feeEl.value     = isBig ? 60   : 30;
  if (btnBig) {
    btnBig.style.border     = isBig ? '1px solid #00d4ff' : '1px solid #243444';
    btnBig.style.background = isBig ? '#00d4ff' : 'transparent';
    btnBig.style.color      = isBig ? '#080a0d' : '#7a90a8';
  }
  if (btnSmall) {
    btnSmall.style.border     = !isBig ? '1px solid #00d4ff' : '1px solid #243444';
    btnSmall.style.background = !isBig ? '#00d4ff' : 'transparent';
    btnSmall.style.color      = !isBig ? '#080a0d' : '#7a90a8';
  }
}

/* ── 去槓桿條件 UI ── */
function addDelev1Step(threshold='') {
  const container = document.getElementById('delev1StepsContainer');
  if (!container) return;
  const id = 'delev1_' + Date.now();
  const div = document.createElement('div');
  div.id = id;
  div.style.cssText = 'display:grid;grid-template-columns:1fr 28px;gap:4px;margin-bottom:6px;align-items:center';
  const inp = document.createElement('input');
  inp.type='number'; inp.placeholder='跌破季線下方%'; inp.value=threshold;
  inp.min=1; inp.max=50; inp.step=1; inp.title='股價跌破季線下方X%時立刻去槓桿至1.0倍';
  inp.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';
  const btn = document.createElement('button');
  btn.textContent='－'; btn.style.cssText='background:transparent;border:1px solid #243444;border-radius:3px;color:#ff3355;font-size:14px;cursor:pointer;padding:0;height:28px;line-height:1;width:28px';
  btn.addEventListener('click', () => document.getElementById(id)?.remove());
  div.appendChild(inp); div.appendChild(btn);
  container.appendChild(div);
}

function addDelev2Step(days='', range='') {
  const container = document.getElementById('delev2StepsContainer');
  if (!container) return;
  const id = 'delev2_' + Date.now();
  const div = document.createElement('div');
  div.id = id;
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 28px;gap:4px;margin-bottom:6px;align-items:center';
  const inp1 = document.createElement('input');
  inp1.type='number'; inp1.placeholder='觀察天數N'; inp1.value=days;
  inp1.min=5; inp1.max=60; inp1.step=1; inp1.title='股價在區間內游走的天數';
  inp1.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';
  const inp2 = document.createElement('input');
  inp2.type='number'; inp2.placeholder='區間下限%'; inp2.value=range;
  inp2.min=1; inp2.max=30; inp2.step=1; inp2.title='季線下方X%為區間下限';
  inp2.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';
  const btn = document.createElement('button');
  btn.textContent='－'; btn.style.cssText='background:transparent;border:1px solid #243444;border-radius:3px;color:#ff3355;font-size:14px;cursor:pointer;padding:0;height:28px;line-height:1;width:28px';
  btn.addEventListener('click', () => document.getElementById(id)?.remove());
  div.appendChild(inp1); div.appendChild(inp2); div.appendChild(btn);
  container.appendChild(div);
}

function getDelev1Steps() {
  const container = document.getElementById('delev1StepsContainer');
  if (!container) return [];
  const steps = [];
  container.querySelectorAll('div[id^="delev1_"]').forEach(row => {
    const val = parseFloat(row.querySelector('input').value);
    if (!isNaN(val) && val > 0) steps.push({ threshold: val/100 });
  });
  return steps;
}

function getDelev2Steps() {
  const container = document.getElementById('delev2StepsContainer');
  if (!container) return [];
  const steps = [];
  container.querySelectorAll('div[id^="delev2_"]').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const days  = parseFloat(inputs[0].value);
    const range = parseFloat(inputs[1].value);
    if (!isNaN(days) && !isNaN(range) && days > 0 && range > 0)
      steps.push({ days: Math.round(days), range: range/100 });
  });
  return steps;
}

// 減碼階梯管理
window._cutStepCount = 0;
const BT_MAX_CUT_STEPS = 10;

// ── 加碼階梯式 UI ──────────────────────────────────
window._bullAddStepCount = 0;
window._bearAddStepCount = 0;

function addAddStep(market = 'bull', trigger = '', pct = '', interval = 30) {
  const countKey = market === 'bear' ? '_bearAddStepCount' : '_bullAddStepCount';
  if ((window[countKey] || 0) >= 10) return;
  const containerId = market === 'bear' ? 'bearAddStepsContainer' : 'bullAddStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return;
  const id = Date.now() + Math.random();
  const div = document.createElement('div');
  div.id = 'addStep_' + market + '_' + id;
  div.dataset.market = market;
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 1fr 28px;gap:4px;margin-bottom:6px;align-items:center';

  const inp1 = document.createElement('input');
  inp1.type='number'; inp1.placeholder='乖離%'; inp1.value=trigger;
  inp1.min=0; inp1.max=100; inp1.step=1; inp1.title='距季線以內（%），0代表只要在季線上方即可';
  inp1.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const inp2 = document.createElement('input');
  inp2.type='number'; inp2.placeholder='加碼%'; inp2.value=pct;
  inp2.min=1; inp2.max=100; inp2.step=1; inp2.title='加碼比例（%，當下持倉）';
  inp2.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const inp3 = document.createElement('input');
  inp3.type='number'; inp3.placeholder='間隔天'; inp3.value=interval;
  inp3.min=1; inp3.step=1; inp3.title='觸發間隔（天）';
  inp3.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const btn = document.createElement('button');
  btn.textContent='－';
  btn.dataset.target='addStep_' + market + '_' + id;
  btn.style.cssText='background:transparent;border:1px solid #243444;border-radius:3px;color:#ff3355;font-size:14px;cursor:pointer;padding:0;height:28px;line-height:1;width:28px';
  btn.addEventListener('click', function(){ removeAddStep(this.dataset.target); });

  div.appendChild(inp1); div.appendChild(inp2); div.appendChild(inp3); div.appendChild(btn);
  container.appendChild(div);
  window[countKey]++;
}

function removeAddStep(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const market = el.dataset.market || 'bull';
  const countKey = market === 'bear' ? '_bearAddStepCount' : '_bullAddStepCount';
  el.remove();
  window[countKey] = Math.max(0, (window[countKey]||1)-1);
}

function getAddSteps(market = 'bull') {
  const containerId = market === 'bear' ? 'bearAddStepsContainer' : 'bullAddStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return [];
  const steps = [];
  container.querySelectorAll('div[id^="addStep_"]').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const trigger  = parseFloat(inputs[0].value);
    const pct      = parseFloat(inputs[1].value);
    const interval = parseFloat(inputs[2].value) || 30;
    if (!isNaN(pct) && pct > 0)
      steps.push({ trigger: isNaN(trigger) ? 999 : trigger/100, pct: pct/100, interval });
  });
  // 依trigger由大到小排序（最寬鬆的排最前，最難觸發的最後）
  return steps.sort((a,b) => b.trigger - a.trigger);
}

// ── 高乖離階梯式減碼 UI ──────────────────────────
window._bullHbStepCount = 0;
window._bearHbStepCount = 0;

function addHbStep(market = 'bull', trigger = '', pct = '', interval = 30) {
  const countKey = market === 'bear' ? '_bearHbStepCount' : '_bullHbStepCount';
  if ((window[countKey] || 0) >= 10) return;
  const containerId = market === 'bear' ? 'bearHbStepsContainer' : 'bullHbStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return;
  const id = Date.now() + Math.random();
  const div = document.createElement('div');
  div.id = 'hbStep_' + market + '_' + id;
  div.dataset.market = market;
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 1fr 28px;gap:4px;margin-bottom:6px;align-items:center';

  const inp1 = document.createElement('input');
  inp1.type='number'; inp1.placeholder='門檻%'; inp1.value=trigger;
  inp1.min=1; inp1.max=100; inp1.step=1; inp1.title='正乖離門檻（%）';
  inp1.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const inp2 = document.createElement('input');
  inp2.type='number'; inp2.placeholder='減碼%'; inp2.value=pct;
  inp2.min=1; inp2.max=100; inp2.step=1; inp2.title='減碼比例（%，當下持倉）';
  inp2.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const inp3 = document.createElement('input');
  inp3.type='number'; inp3.placeholder='間隔天'; inp3.value=interval;
  inp3.min=1; inp3.step=1; inp3.title='觸發間隔（天）';
  inp3.style.cssText='background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:11px;outline:none';

  const btn = document.createElement('button');
  btn.textContent='－';
  btn.dataset.target='hbStep_' + market + '_' + id;
  btn.style.cssText='background:transparent;border:1px solid #243444;border-radius:3px;color:#ff3355;font-size:14px;cursor:pointer;padding:0;height:28px;line-height:1;width:28px';
  btn.addEventListener('click', function(){ removeHbStep(this.dataset.target); });

  div.appendChild(inp1); div.appendChild(inp2); div.appendChild(inp3); div.appendChild(btn);
  container.appendChild(div);
  window[countKey]++;
}

function removeHbStep(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const market = el.dataset.market || 'bull';
  const countKey = market === 'bear' ? '_bearHbStepCount' : '_bullHbStepCount';
  el.remove();
  window[countKey] = Math.max(0, (window[countKey]||1)-1);
}

function getHbSteps(market = 'bull') {
  const containerId = market === 'bear' ? 'bearHbStepsContainer' : 'bullHbStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return [];
  const steps = [];
  container.querySelectorAll('div[id^="hbStep_"]').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const trigger  = parseFloat(inputs[0].value);
    const pct      = parseFloat(inputs[1].value);
    const interval = parseFloat(inputs[2].value) || 30;
    if (!isNaN(trigger) && !isNaN(pct) && trigger > 0 && pct > 0)
      steps.push({ trigger: trigger/100, pct: pct/100, interval });
  });
  return steps.sort((a,b) => a.trigger - b.trigger);
}

function addCutStep(market = 'bull', trigger = '', pct = '') {
  const countKey = market === 'bear' ? '_bearCutStepCount' : '_bullCutStepCount';
  if ((window[countKey] || 0) >= BT_MAX_CUT_STEPS) return;
  const containerId = market === 'bear' ? 'bearCutStepsContainer' : 'bullCutStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return;
  const id = Date.now() + Math.random();
  const div = document.createElement('div');
  div.id = 'cutStep_' + market + '_' + id;
  div.dataset.market = market;
  div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 28px;gap:4px;margin-bottom:6px;align-items:center';

  const inp1 = document.createElement('input');
  inp1.type = 'number'; inp1.placeholder = '跌幅%'; inp1.value = trigger;
  inp1.min = 1; inp1.max = 100; inp1.step = 1; inp1.title = '從均成本跌幅（%）';
  inp1.style.cssText = 'background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:12px;outline:none';

  const inp2 = document.createElement('input');
  inp2.type = 'number'; inp2.placeholder = '減碼%'; inp2.value = pct;
  inp2.min = 1; inp2.max = 100; inp2.step = 1; inp2.title = '減碼比例（%，當下持倉）';
  inp2.style.cssText = 'background:#080a0d;border:1px solid #243444;border-radius:3px;padding:6px 8px;color:#dde8f5;font-family:"IBM Plex Mono",monospace;font-size:12px;outline:none';

  const btn = document.createElement('button');
  btn.textContent = '－';
  btn.dataset.target = 'cutStep_' + market + '_' + id;
  btn.style.cssText = 'background:transparent;border:1px solid #243444;border-radius:3px;color:#ff3355;font-size:14px;cursor:pointer;padding:0;height:28px;line-height:1;width:28px';
  btn.addEventListener('click', function() { removeCutStep(this.dataset.target); });

  div.appendChild(inp1); div.appendChild(inp2); div.appendChild(btn);
  container.appendChild(div);
  window._cutStepCount++;
  btUpdateAddBtn();
}

function removeCutStep(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const market = el.dataset.market || 'bull';
  const countKey = market === 'bear' ? '_bearCutStepCount' : '_bullCutStepCount';
  el.remove();
  window[countKey] = Math.max(0, (window[countKey] || 1) - 1);
  btUpdateAddBtn(market);
}

function btUpdateAddBtn(market = 'bull') {
  const btnId = market === 'bear' ? 'addBearCutBtn' : 'addBullCutBtn';
  const countKey = market === 'bear' ? '_bearCutStepCount' : '_bullCutStepCount';
  const btn = document.getElementById(btnId);
  if (btn) btn.style.opacity = (window[countKey] || 0) >= BT_MAX_CUT_STEPS ? '0.3' : '1';
}

function getCutSteps(market = 'bull') {
  const containerId = market === 'bear' ? 'bearCutStepsContainer' : 'bullCutStepsContainer';
  const container = document.getElementById(containerId);
  if (!container) return [];
  const steps = [];
  container.querySelectorAll('div[id^="cutStep_"]').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const trigger = parseFloat(inputs[0].value);
    const pct = parseFloat(inputs[1].value);
    if (!isNaN(trigger) && !isNaN(pct) && trigger > 0 && pct > 0)
      steps.push({ trigger: trigger / 100, pct: pct / 100 });
  });
  return steps.sort((a, b) => a.trigger - b.trigger);
}

// CSV 解析
document.addEventListener('click', function(e) {
  if (e.target && e.target.id === 'btFileInput') return;
}, false);

window.addEventListener('load', function() {
  const fi = document.getElementById('btFileInput');
  if (fi) fi.addEventListener('change', e => { const f = e.target.files[0]; if (f) btParseCSV(f); });
});

// 用MutationObserver監聽btFileInput加入DOM
const btObserver = new MutationObserver(() => {
  const fi = document.getElementById('btFileInput');
  if (fi && !fi._btBound) {
    fi._btBound = true;
    fi.addEventListener('change', e => { const f = e.target.files[0]; if (f) btParseCSV(f); });
  }
});
btObserver.observe(document.body, { childList: true, subtree: true });

function btParseCSV(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const lines = e.target.result.trim().split('\n');
    const header = lines[0].split(',').map(h => h.trim().replace(/"/g,'').toLowerCase());
    const dateIdx  = header.findIndex(h => h.includes('date') || h.includes('日期'));
    const closeIdx = header.findIndex(h => h === 'close' || h === 'adj close' || h.includes('收盤'));
    if (dateIdx === -1 || closeIdx === -1) { btShowFileStatus('err', `找不到欄位：${header.join(', ')}`); return; }
    const data = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.trim().replace(/"/g,''));
      const price = parseFloat(cols[closeIdx].replace(/,/g,''));
      if (!cols[dateIdx] || isNaN(price) || price <= 0) continue;
      data.push({ date: cols[dateIdx].replace(/\//g,'-'), close: price });
    }
    data.sort((a,b) => new Date(a.date) - new Date(b.date));
    if (data.length < 70) { btShowFileStatus('err', `數據不足（${data.length}筆）`); return; }
    window.btPriceData = data;
    btShowFileStatus('ok', `✓ ${data.length}筆（${data[0].date} ~ ${data[data.length-1].date}）`);
    const btn = document.getElementById('btRunBtn');
    if (btn) btn.disabled = false;
  };
  reader.readAsText(file, 'UTF-8');
}

function btShowFileStatus(type, msg) {
  const el = document.getElementById('btFileStatus');
  if (!el) return;
  el.className = 'bt-file-status ' + type;
  el.textContent = msg;
}

function btLoadSampleData() {
  const data = [];
  let price = 500;
  const d = new Date('2020-01-02');
  const scenarios = [
    {days:60,trend:1.002,vol:0.015},{days:40,trend:0.993,vol:0.018},
    {days:80,trend:1.003,vol:0.012},{days:50,trend:1.004,vol:0.01},
    {days:60,trend:0.988,vol:0.02},{days:100,trend:1.005,vol:0.013},
    {days:60,trend:1.002,vol:0.01},{days:50,trend:0.994,vol:0.016},
    {days:80,trend:1.004,vol:0.012},
  ];
  for (const s of scenarios) {
    for (let i = 0; i < s.days; i++) {
      while (d.getDay()===0||d.getDay()===6) d.setDate(d.getDate()+1);
      price = price*s.trend*(1+(Math.random()-0.5)*s.vol);
      price = Math.max(price,100);
      data.push({date:d.toISOString().split('T')[0],close:Math.round(price)});
      d.setDate(d.getDate()+1);
    }
  }
  window.btPriceData = data;
  btShowFileStatus('ok', `✓ 範例數據：${data.length}筆`);
  const btn = document.getElementById('btRunBtn');
  if (btn) btn.disabled = false;
}

function btFmt(n) {
  if (Math.abs(n) >= 1e6) return (n/1e6).toFixed(2)+'M';
  if (Math.abs(n) >= 1e4) return (n/1e4).toFixed(1)+'萬';
  return n.toFixed(0);
}

function runBacktest() {
  const data = window.btPriceData;
  if (!data || data.length < 70) return;

  const startDateVal = document.getElementById('startDate')?.value;
  const endDateVal   = document.getElementById('endDate')?.value;
  let filteredData = data;
  if (startDateVal) filteredData = filteredData.filter(d => d.date >= startDateVal);
  if (endDateVal)   filteredData = filteredData.filter(d => d.date <= endDateVal);
  if (filteredData.length < 70) { alert('區間內數據不足（至少需要70個交易日）。'); return; }

  const capital0      = btGetP('capital');
  const initLots      = btGetP('initLots');
  const lotSize       = btGetP('lotSize');
  const initMR        = btGetP('initMarginRate') / 100;
  const maintMR       = btGetP('maintMarginRate') / 100;
  const bullCutSteps  = getCutSteps('bull');
  const bearCutSteps  = getCutSteps('bear');

  const bullLeverageLimit = btGetP('bullLeverageLimit');
  const bearLeverageLimit = btGetP('bearLeverageLimit');

  // 牛熊參數
  const bullAddSteps = getAddSteps('bull');
  const bearAddSteps = getAddSteps('bear');
  const bbHistory           = window.btBullBearHistory || {};

  const bullHbSteps = getHbSteps('bull');
  const bearHbSteps = getHbSteps('bear');
  const feePerLot   = btGetP('feePerLot');
  const taxRate     = btGetP('taxRate') / 100000;
  const delev1Steps = getDelev1Steps();
  const delev2Steps = getDelev2Steps();

  function getDayParams(date) {
    const entry = bbHistory[date];
    const state = entry ? (entry.state || entry) : 'bull';
    const trigger = entry ? (entry.trigger || null) : null;
    return {
      addSteps:      state === 'bear' ? bearAddSteps      : bullAddSteps,
      leverageLimit: state === 'bear' ? bearLeverageLimit : bullLeverageLimit,
      cutSteps:      state === 'bear' ? bearCutSteps      : bullCutSteps,
      hbSteps:       state === 'bear' ? bearHbSteps       : bullHbSteps,
      state,
      trigger,
    };
  }

  const mas = filteredData.map((_, i) => {
    if (i < 59) return null;
    let sum = 0;
    for (let k = i-59; k <= i; k++) sum += filteredData[k].close;
    return sum / 60;
  });

  let lots = 0, avgCost = 0, cash = capital0, prevClose = 0;
  let cutTriggeredArr = [];
  let hbLastTriggered = [];
  let addLastTriggered = [];
  let entryDayIdx = -9999;    // 最近一次建倉的日期索引（用於豁免期）
  let maTrendUpDays = 0;      // 季線連續向上天數（用於空倉重新建倉判斷）
  let prevMaValue = null;     // 前一天的季線值
  let prevDayState = 'bull';      // 前一天的牛熊狀態
  let bearSwitchReduceDone = false; // 本次熊市切換是否已執行強制減倉 // 每個高乖離條件上次觸發的日期索引
  const pureProfitRate = btGetP('pureProfitPct') / 100;
  const exemptDays    = btGetP('exemptDays');
  let pureProfit = 0; // 純利區累計金額（只進不出） // 每天動態從dayP.cutSteps長度初始化
  const equityCurve = [], trades = [];
  let marginCalls = 0, maxDrawdown = 0, peakCash = capital0;

  const initMarginPerLot  = (p) => p * lotSize * initMR;
  const maintMarginPerLot = (p) => p * lotSize * maintMR;
  const totalMaintMargin  = (p, n) => maintMarginPerLot(p) * n;
  const calcLots = (pct, n) => Math.max(1, Math.ceil(n * pct));

  let started = false;

  for (let i = 0; i < filteredData.length; i++) {
    const { date, close } = filteredData[i];
    const ma = mas[i];

    if (!started && i >= 59) {
      // 等待季線連續5天向上才建倉
      if (ma && prevMaValue !== null) {
        if (ma > prevMaValue) maTrendUpDays++;
        else maTrendUpDays = 0;
      }
      prevMaValue = ma;

      // 建倉條件：季線連續5天向上 + 股價在季線上方
      const canEnter = ma && close > ma && maTrendUpDays >= 5;
      if (!canEnter) { equityCurve.push({date,equity:cash,lots:0,price:close,ma}); continue; }

      // 1倍槓桿建倉口數
      const onexLots = Math.floor(cash / (close * lotSize));
      lots = Math.max(1, onexLots);
      if (lots === 0) { equityCurve.push({date,equity:cash,lots,price:close,ma}); continue; }
      const buyCost0 = (feePerLot + close * lotSize * taxRate) * lots;
      cash -= buyCost0;
      avgCost = close; prevClose = close; started = true;
      entryDayIdx = i; // 記錄建倉日期索引（豁免期起點）
      cutTriggeredArr = []; hbLastTriggered = []; addLastTriggered = [];
      trades.push({date,action:'BUY',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`初始建倉 ${lots}口 @${close.toFixed(0)}（1倍槓桿，季線連續${maTrendUpDays}天向上，手續費+稅${btFmt(buyCost0)}）`});
      equityCurve.push({date,equity:cash,lots,price:close,ma}); continue;
    }
    if (!started) { equityCurve.push({date,equity:capital0,lots:0,price:close,ma}); continue; }

    if (lots > 0 && prevClose > 0) cash += (close - prevClose) * lots * lotSize;
    prevClose = close;

    // 季線趨勢追蹤（空倉重新建倉用）
    if (ma && prevMaValue !== null) {
      if (ma > prevMaValue) maTrendUpDays++;
      else maTrendUpDays = 0;
    }
    prevMaValue = ma;

    // 空倉重新建倉（清倉後）
    if (lots === 0 && started && ma && close > ma && maTrendUpDays >= 5) {
      const onexLots = Math.floor(cash / (close * lotSize));
      if (onexLots >= 1) {
        const rebuyCost = (feePerLot + close * lotSize * taxRate) * onexLots;
        cash -= rebuyCost;
        lots = onexLots; avgCost = close;
        entryDayIdx = i;
        cutTriggeredArr = []; hbLastTriggered = []; addLastTriggered = [];
        trades.push({date,action:'BUY',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`重新建倉 ${lots}口 @${close.toFixed(0)}（1倍槓桿，季線連續${maTrendUpDays}天向上，手續費+稅${btFmt(rebuyCost)}）`});
      }
    }

    const maint = totalMaintMargin(close, lots);
    if (lots > 0 && cash < maint) {
      marginCalls++;
      trades.push({date,action:'MARGIN',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint,lev:cash>0?(close*lotSize*lots)/cash:0,note:`⚠ 追繳！現金${btFmt(cash)} < 維持保證金${btFmt(maint)}，強制減倉`});
      const surviveLots = Math.floor(cash / maintMarginPerLot(close));
      if (surviveLots <= 0) {
        trades.push({date,action:'SELL',price:close,lots:0,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:0,lev:0,note:`強制全平倉`,pnl:(close-avgCost)*lots*lotSize});
        lots = 0;
      } else {
        const reduce = lots - surviveLots;
        trades.push({date,action:'REDUCE',price:close,lots:surviveLots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,surviveLots),lev:cash>0?(close*lotSize*surviveLots)/cash:0,note:`強制減至${surviveLots}口`,pnl:(close-avgCost)*reduce*lotSize});
        lots = surviveLots;
      }
    }



    // 取得當日牛熊參數
    const dayP = getDayParams(date);


    // 動態口數上限
    const maxLots = Math.max(initLots, Math.floor(cash * dayP.leverageLimit / (close * lotSize)));

    // 豁免期判斷
    const inExempt = (i - entryDayIdx) < exemptDays;

    // 同步cutTriggeredArr長度
    if (cutTriggeredArr.length !== dayP.cutSteps.length) {
      cutTriggeredArr = new Array(dayP.cutSteps.length).fill(false);
    }
    for (let si = 0; si < dayP.cutSteps.length; si++) {
      const step = dayP.cutSteps[si];
      if (!inExempt && !cutTriggeredArr[si] && lots > 0 && avgCost > 0 && close < avgCost * (1 - step.trigger)) {
        const canReduce = Math.min(calcLots(step.pct, lots), lots - 1);
        if (canReduce > 0) {
          const pnl = (close - avgCost) * canReduce * lotSize;
          if (pnl > 0) { pureProfit += pnl * pureProfitRate; cash -= pnl * pureProfitRate; }
          lots -= canReduce; cutTriggeredArr[si] = true;
          const cutNote = lots === 0 ? `跌幅-${(step.trigger*100).toFixed(0)}%清倉（持倉${(step.pct*100).toFixed(0)}%）` : `跌幅-${(step.trigger*100).toFixed(0)}%減碼 ${canReduce}口（持倉${(step.pct*100).toFixed(0)}%）`;
          const cutFee = (feePerLot + close * lotSize * taxRate) * canReduce;
          cash -= cutFee;
          trades.push({date,action:'REDUCE',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:cutNote+`${pnl>0?' ✦純利+'+btFmt(pnl*pureProfitRate):''}（手續費+稅${btFmt(cutFee)}）`,pnl});
          if (lots === 0) { maTrendUpDays = 0; } // 清倉後重置季線趨勢計數
        }
      }
    }


    if (close > avgCost) { cutTriggeredArr = cutTriggeredArr.map(() => false); }
    // 牛熊切換時重置追蹤陣列長度
    if (hbLastTriggered.length !== dayP.hbSteps.length) {
      hbLastTriggered = new Array(dayP.hbSteps.length).fill(-9999);
    }
    if (addLastTriggered.length !== dayP.addSteps.length) {
      addLastTriggered = new Array(dayP.addSteps.length).fill(-9999);
    }

    // ── 熊市切換強制減倉（牛→熊當天，隔交易日執行）──
    const currentState = dayP.state;
    if (prevDayState === 'bull' && currentState === 'bear') {
      // 剛切換到熊市，標記需要強制減倉
      bearSwitchReduceDone = false;
    }
    if (currentState === 'bear' && !bearSwitchReduceDone && prevDayState === 'bear' && lots > 0) {
      // 熊市切換後第一個交易日，強制減倉50%
      const forceReduce = Math.max(1, Math.ceil(lots * 0.5));
      const canReduce = Math.min(forceReduce, lots - 1);
      if (canReduce > 0) {
        const pnl = (close - avgCost) * canReduce * lotSize;
        if (pnl > 0) { pureProfit += pnl * pureProfitRate; cash -= pnl * pureProfitRate; }
        lots -= canReduce;
        bearSwitchReduceDone = true;
        const triggerLabel = dayP.trigger === 'B' ? 'TWII跌破200MA' : '指數走空';
        const bearFee = (feePerLot + close * lotSize * taxRate) * canReduce;
        cash -= bearFee;
        trades.push({date,action:'REDUCE',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`🐻進入熊市（${triggerLabel}）強制減倉50%，減${canReduce}口${pnl>0?' ✦純利+'+btFmt(pnl*pureProfitRate):''}（手續費+稅${btFmt(bearFee)}）`,pnl});
      }
    }
    // 回到牛市時重置旗標
    if (currentState === 'bull') { bearSwitchReduceDone = false; }
    prevDayState = currentState;

    // 高乖離階梯減碼（同天只執行門檻最高的條件，豁免期內不觸發）
    if (!inExempt && ma && lots > 1) {
      const bias = (close - ma) / ma;
      const hbSteps = dayP.hbSteps;
      if (hbLastTriggered.length !== hbSteps.length) {
        hbLastTriggered = new Array(hbSteps.length).fill(-9999);
      }
      // 找出同天所有滿足條件的步驟，只執行trigger最大（最難觸發）的那個
      let bestHbStep = null, bestHbIdx = -1;
      for (let hi = 0; hi < hbSteps.length; hi++) {
        const step = hbSteps[hi];
        const daysSinceLast = i - hbLastTriggered[hi];
        if (bias >= step.trigger && daysSinceLast >= step.interval) {
          if (bestHbStep === null || step.trigger > bestHbStep.trigger) {
            bestHbStep = step; bestHbIdx = hi;
          }
        }
      }
      if (bestHbStep && bestHbIdx >= 0 && lots > 1) {
        const canReduce = Math.min(calcLots(bestHbStep.pct, lots), lots - 1);
        if (canReduce > 0) {
          const pnl = (close - avgCost) * canReduce * lotSize;
          if (pnl > 0) { pureProfit += pnl * pureProfitRate; cash -= pnl * pureProfitRate; }
          lots -= canReduce;
          hbLastTriggered[bestHbIdx] = i;
          const hbFee = (feePerLot + close * lotSize * taxRate) * canReduce;
          cash -= hbFee;
          trades.push({date,action:'REDUCE',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`正乖離${(bias*100).toFixed(1)}%減碼 ${canReduce}口（門檻${(bestHbStep.trigger*100).toFixed(0)}%，間隔${bestHbStep.interval}天）${pnl>0?' ✦純利+'+btFmt(pnl*pureProfitRate):''}（手續費+稅${btFmt(hbFee)}）`,pnl});
        }
      }
    }

    // 加碼階梯（可重複觸發，依間隔天數控制，同天只執行最難觸發的條件）
    if (ma && close > ma && lots < maxLots) {
      const bias = (close - ma) / ma;
      const addSteps = dayP.addSteps;
      // 同步addLastTriggered長度
      if (addLastTriggered.length !== addSteps.length) {
        addLastTriggered = new Array(addSteps.length).fill(-9999);
      }
      // 找出同天所有滿足條件的步驟，只執行trigger最小（最難觸發）的那個
      let bestStep = null, bestIdx = -1;
      for (let ai = 0; ai < addSteps.length; ai++) {
        const step = addSteps[ai];
        const daysSinceLast = i - addLastTriggered[ai];
        if (bias <= step.trigger && daysSinceLast >= step.interval) {
          if (bestStep === null || step.trigger < bestStep.trigger) {
            bestStep = step; bestIdx = ai;
          }
        }
      }
      if (bestStep && bestIdx >= 0) {
        const rawWant = calcLots(bestStep.pct, lots);
        const want = Math.min(rawWant, maxLots - lots);
        if (want > 0) {
          const newMaint = totalMaintMargin(close, lots + want);
          const newLeverage = (close * lotSize * (lots + want)) / cash;
          if (cash > newMaint * 1.5 && newLeverage <= dayP.leverageLimit) {
            const newAvgCost = (avgCost * lots + close * want) / (lots + want);
            lots += want; avgCost = newAvgCost;
            addLastTriggered[bestIdx] = i;
            const addFee = (feePerLot + close * lotSize * taxRate) * want;
            cash -= addFee;
            trades.push({date,action:'ADD',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`加碼 ${want}口（乖離${(bias*100).toFixed(1)}%≤${(bestStep.trigger*100).toFixed(0)}%，間隔${bestStep.interval}天，持倉${(bestStep.pct*100).toFixed(0)}%，槓桿${newLeverage.toFixed(2)}x，${dayP.state==='bear'?'🐻熊市':'🐂牛市'}，手續費+稅${btFmt(addFee)}）`});
          }
        }
      }
    }

    // ── 去槓桿條件判斷 ──
    if (ma && lots > 0) {
      const bias = (close - ma) / ma;

      // 條件一：快速觸發（跌破季線下方X%）
      for (const s of delev1Steps) {
        if (bias <= -s.threshold) {
          const targetLots = Math.max(1, Math.floor(cash / (close * lotSize)));
          if (lots > targetLots) {
            const reduce = lots - targetLots;
            const pnl = (close - avgCost) * reduce * lotSize;
            if (pnl > 0) { pureProfit += pnl * pureProfitRate; cash -= pnl * pureProfitRate; }
            const d1Fee = (feePerLot + close * lotSize * taxRate) * reduce;
            cash -= d1Fee;
            lots = targetLots;
            trades.push({date,action:'REDUCE',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`⚡去槓桿（跌破季線下方${(s.threshold*100).toFixed(0)}%）減至${lots}口（1.0倍）${pnl>0?' ✦純利+'+btFmt(pnl*pureProfitRate):''}（手續費+稅${btFmt(d1Fee)}）`,pnl});
          }
          break;
        }
      }

      // 條件二：緩跌觸發
      for (const s of delev2Steps) {
        if (bias < 0 && bias >= -s.range) {
          let daysInZone = 0;
          let zoneHigh = -Infinity, zoneLow = Infinity;
          for (let k = i; k >= 0 && daysInZone < s.days; k--) {
            const kb = (filteredData[k].close - mas[k]) / mas[k];
            if (mas[k] && kb < 0 && kb >= -s.range) {
              daysInZone++;
              if (filteredData[k].close > zoneHigh) zoneHigh = filteredData[k].close;
              if (filteredData[k].close < zoneLow)  zoneLow  = filteredData[k].close;
            } else { break; }
          }
          if (daysInZone >= s.days) {
            const midLine = (zoneHigh + zoneLow) / 2;
            if (close <= midLine) {
              const targetLots = Math.max(1, Math.floor(cash / (close * lotSize)));
              if (lots > targetLots) {
                const reduce = lots - targetLots;
                const pnl = (close - avgCost) * reduce * lotSize;
                if (pnl > 0) { pureProfit += pnl * pureProfitRate; cash -= pnl * pureProfitRate; }
                const d2Fee = (feePerLot + close * lotSize * taxRate) * reduce;
                cash -= d2Fee;
                lots = targetLots;
                trades.push({date,action:'REDUCE',price:close,lots,avgCost,equity:cash,pureProfitSnap:pureProfit,maint:totalMaintMargin(close,lots),lev:cash>0?(close*lotSize*lots)/cash:0,note:`⚡去槓桿（緩跌${s.days}天，收盤${close.toFixed(0)}≤中線${midLine.toFixed(0)}）減至${lots}口（1.0倍）${pnl>0?' ✦純利+'+btFmt(pnl*pureProfitRate):''}（手續費+稅${btFmt(d2Fee)}）`,pnl});
              }
            }
          }
        }
      }
    }

    if (cash > peakCash) peakCash = cash;
    const dd = peakCash > 0 ? (peakCash - cash) / peakCash : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push({date,equity:cash,lots,price:close,ma});
  }

  const lastPrice   = filteredData[filteredData.length-1].close;
  const finalEquity = cash;
  const totalReturn = (finalEquity - capital0) / capital0;
  const years = (new Date(filteredData[filteredData.length-1].date) - new Date(filteredData[59].date)) / (365.25*86400000);
  const cagr  = years > 0 ? (Math.pow(Math.max(finalEquity/capital0,0.0001),1/years)-1) : 0;

  const yearlyMap = {};
  equityCurve.forEach(c => {
    const y = c.date.slice(0,4);
    if (!yearlyMap[y]) yearlyMap[y] = {start:c.equity,end:c.equity};
    yearlyMap[y].end = c.equity;
  });
  const yearlyReturns = Object.entries(yearlyMap).map(([y,v]) => ({year:y,ret:(v.end-v.start)/Math.abs(v.start)}));

  const ddThreshold = btGetP('ddThreshold') / 100;
  const drawdownEvents = [];
  let ddPeak = equityCurve[0]?.equity || capital0, ddPeakDate = equityCurve[0]?.date || '';
  let inDrawdown = false, ddStart = null, ddStartEquity = 0;
  for (const c of equityCurve) {
    if (c.equity > ddPeak) {
      if (inDrawdown && ddStart) {
        const dep = (ddPeak - ddStartEquity) / ddPeak;
        if (dep >= ddThreshold) drawdownEvents.push({peakDate:ddPeakDate,peakEquity:ddPeak,troughDate:ddStart.date,troughEquity:ddStartEquity,depth:dep,days:Math.round((new Date(ddStart.date)-new Date(ddPeakDate))/86400000)});
      }
      ddPeak = c.equity; ddPeakDate = c.date; inDrawdown = false; ddStart = null;
    } else {
      const dd2 = (ddPeak - c.equity) / ddPeak;
      if (!inDrawdown || c.equity < (ddStart?.equity||Infinity)) { inDrawdown = true; ddStart = {date:c.date,equity:c.equity}; ddStartEquity = c.equity; }
    }
  }
  if (inDrawdown && ddStart) {
    const dep = (ddPeak - ddStartEquity) / ddPeak;
    if (dep >= ddThreshold) drawdownEvents.push({peakDate:ddPeakDate,peakEquity:ddPeak,troughDate:ddStart.date,troughEquity:ddStartEquity,depth:dep,days:Math.round((new Date(ddStart.date)-new Date(ddPeakDate))/86400000)});
  }

  btRenderResults({equityCurve,trades,marginCalls,maxDrawdown,totalReturn,finalEquity,capital0,lots,lastPrice,avgCost,lotSize,cagr,yearlyReturns,drawdownEvents,pureProfit});
}

function btRenderResults({equityCurve,trades,marginCalls,maxDrawdown,totalReturn,finalEquity,capital0,lots,lastPrice,avgCost,lotSize,cagr,yearlyReturns,drawdownEvents,pureProfit}) {
  const area = document.getElementById('btResultsArea');
  if (!area) return;

  const returnColor = totalReturn >= 0 ? 'good' : 'bad';
  const cagrColor   = cagr >= 0.1 ? 'good' : cagr >= 0 ? 'info' : 'bad';
  const ddColor     = maxDrawdown < 0.3 ? 'good' : maxDrawdown < 0.5 ? 'warn' : 'bad';
  const marginColor = marginCalls === 0 ? 'good' : 'bad';
  const leverage    = finalEquity > 0 ? (lastPrice*lotSize*lots/finalEquity).toFixed(2) : '0.00';

  // ── 計算四個新指標 ──
  const reduceTrades = trades.filter(t => (t.action === 'REDUCE' || t.action === 'SELL') && t.pnl !== undefined);
  const winTrades    = reduceTrades.filter(t => t.pnl > 0);
  const lossTrades   = reduceTrades.filter(t => t.pnl < 0);
  const grossProfit  = winTrades.reduce((s, t) => s + t.pnl, 0);
  const grossLoss    = Math.abs(lossTrades.reduce((s, t) => s + t.pnl, 0));
  const winRate      = reduceTrades.length > 0 ? winTrades.length / reduceTrades.length : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 999 : 0;
  const avgWin       = winTrades.length > 0 ? grossProfit / winTrades.length : 0;
  const avgLoss      = lossTrades.length > 0 ? grossLoss / lossTrades.length : 0;
  const plRatio      = avgLoss > 0 ? avgWin / avgLoss : 0;
  const maxDdAmt     = maxDrawdown * capital0;
  const recoveryFactor = maxDdAmt > 0 ? (finalEquity - capital0) / maxDdAmt : 0;

  const pfColor  = profitFactor >= 1.5 ? 'good' : profitFactor >= 1.0 ? 'warn' : 'bad';
  const wrColor  = winRate >= 0.6 ? 'good' : winRate >= 0.4 ? 'info' : 'warn';
  const plrColor = plRatio >= 2 ? 'good' : plRatio >= 1 ? 'info' : 'warn';
  const rfColor  = recoveryFactor >= 3 ? 'good' : recoveryFactor >= 1 ? 'info' : 'bad';

  const yearBars = yearlyReturns.map(({year,ret}) => {
    const color = ret >= 0 ? '#00ff9d' : '#ff3355';
    const barW  = Math.min(Math.abs(ret)*200,100);
    return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:#3a4f63;width:36px">${year}</span>
      <div style="flex:1;background:#1e2530;border-radius:2px;height:14px;position:relative;overflow:hidden">
        <div style="position:absolute;${ret>=0?'left:0':'right:0'};width:${barW}%;height:100%;background:${color};opacity:0.7;border-radius:2px"></div>
      </div>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:${color};width:52px;text-align:right">${ret>=0?'+':''}${(ret*100).toFixed(1)}%</span>
    </div>`;
  }).join('');

  const ddThresholdPct = btGetP('ddThreshold');

  area.innerHTML = `
    <div class="bt-stats-grid" style="margin-bottom:10px">
      <div class="bt-stat-card" style="border-color:rgba(255,215,0,0.4);background:rgba(255,215,0,0.05);grid-column:span 4">
        <div class="lbl" style="color:#ffd700">✦ 純利區（已鎖定獲利，不再動用）</div>
        <div class="val" style="color:#ffd700;font-size:24px">${btFmt(pureProfit)}</div>
        <div class="sub">每次獲利了結 10% 自動撥入，累計不出場</div>
      </div>
    </div>
    <div class="bt-stats-grid">
      <div class="bt-stat-card ${returnColor}"><div class="lbl">總報酬</div><div class="val">${(totalReturn*100).toFixed(1)}%</div><div class="sub">${totalReturn>=0?'+':''}${btFmt(finalEquity-capital0)}</div></div>
      <div class="bt-stat-card ${cagrColor}"><div class="lbl">年化報酬 CAGR</div><div class="val">${(cagr*100).toFixed(1)}%</div><div class="sub">複利年化</div></div>
      <div class="bt-stat-card ${ddColor}"><div class="lbl">最大回撤</div><div class="val">${(maxDrawdown*100).toFixed(1)}%</div><div class="bt-dd-bar"><div class="bt-dd-fill" style="width:${Math.min(maxDrawdown*100,100)}%;background:${maxDrawdown<0.3?'#00ff9d':maxDrawdown<0.5?'#ffb800':'#ff3355'}"></div></div></div>
      <div class="bt-stat-card ${marginColor}"><div class="lbl">追繳觸發次數</div><div class="val">${marginCalls}</div><div class="sub">${marginCalls===0?'未觸及追繳線':'⚠ 需注意'}</div></div>
    </div>
    <div class="bt-stats-grid">
      <div class="bt-stat-card ${pfColor}"><div class="lbl">獲利因子</div><div class="val">${profitFactor > 99 ? '∞' : profitFactor.toFixed(2)}</div><div class="sub">毛利÷毛損，>1.5及格</div></div>
      <div class="bt-stat-card ${wrColor}"><div class="lbl">勝率</div><div class="val">${(winRate*100).toFixed(1)}%</div><div class="sub">${winTrades.length}勝 / ${lossTrades.length}敗</div></div>
      <div class="bt-stat-card ${plrColor}"><div class="lbl">賺賠比</div><div class="val">${plRatio.toFixed(2)}</div><div class="sub">平均獲利÷平均虧損</div></div>
      <div class="bt-stat-card ${rfColor}"><div class="lbl">風報比</div><div class="val">${recoveryFactor.toFixed(2)}</div><div class="sub">總淨利÷最大回撤金額</div></div>
    </div>
    <div class="bt-stats-grid">
      <div class="bt-stat-card"><div class="lbl">期末淨值</div><div class="val" style="font-size:16px">${btFmt(finalEquity)}</div><div class="sub">初始 ${btFmt(capital0)}</div></div>
      <div class="bt-stat-card info"><div class="lbl">當前槓桿</div><div class="val">${leverage}x</div><div class="sub">持倉 ${lots} 口</div></div>
      <div class="bt-stat-card"><div class="lbl">交易次數</div><div class="val">${trades.filter(t=>t.action!=='MARGIN').length}</div><div class="sub">加減碼操作</div></div>
      <div class="bt-stat-card"><div class="lbl">均成本 / 末日價</div><div class="val" style="font-size:14px">${avgCost.toFixed(0)} / ${lastPrice.toFixed(0)}</div><div class="sub">${lastPrice>avgCost?'▲':'▼'} ${(((lastPrice-avgCost)/avgCost)*100).toFixed(1)}%</div></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="bt-chart-panel"><div class="bt-panel-title">淨值曲線</div><canvas id="btEquityChart" height="300"></canvas></div>
      <div class="bt-chart-panel">
        <div class="bt-panel-title">各年度報酬</div>
        <div style="padding:4px 0;max-height:300px;overflow-y:auto">${yearBars}</div>
      </div>
    </div>
    <div class="bt-log-panel">
      <div class="bt-panel-title">操作紀錄（${trades.filter(t=>t.action!=='MARGIN').length} 筆）</div>
      <div class="bt-scroll">
        <table class="bt-log-table">
          <thead><tr><th>日期</th><th>操作</th><th>股價</th><th>均成本</th><th>持倉</th><th>損益</th><th>當前槓桿</th><th>現金餘額</th><th>純利餘額</th><th>安全倍數</th><th>說明</th></tr></thead>
          <tbody>
            ${trades.map(t => {
              const ratio = t.maint > 0 ? t.equity / t.maint : 999;
              const rc = ratio < 1.0 ? '#ff3355' : ratio < 2.0 ? '#ff8c42' : ratio < 3.0 ? '#ffb800' : '#00ff9d';
              return `<tr>
                <td>${t.date}</td>
                <td><span class="bt-tag bt-tag-${t.action.toLowerCase()}">${t.action}</span></td>
                <td>${t.price.toFixed(0)}</td>
                <td>${t.avgCost?t.avgCost.toFixed(0):'—'}</td>
                <td>${t.lots} 口</td>
                <td class="${(t.pnl||0)>=0?'bt-pos':'bt-neg'}">${t.pnl!==undefined?((t.pnl>=0?'+':'')+btFmt(t.pnl)):'—'}</td>
                <td style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:${t.lev>=3?'#ff3355':t.lev>=2?'#ffb800':'#00ff9d'};font-weight:600">${t.lev!==undefined?t.lev.toFixed(2)+'x':'—'}</td>
                <td style="font-family:'IBM Plex Mono',monospace;font-size:11px">${btFmt(t.equity)}</td>
                <td style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#ffd700">${t.pureProfitSnap!==undefined&&t.pureProfitSnap>0?btFmt(t.pureProfitSnap):'—'}</td>
                <td style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:${rc};font-weight:600">${ratio<900?ratio.toFixed(2)+'x':'—'}</td>
                <td>${t.note}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // 回撤事件表格
  const ddEl = document.createElement('div');
  ddEl.className = 'bt-log-panel';
  const sorted = [...drawdownEvents].sort((a,b)=>b.depth-a.depth);
  if (sorted.length === 0) {
    ddEl.innerHTML = `<div class="bt-panel-title">回撤事件（超過 ${ddThresholdPct}%）</div><div style="padding:16px;font-family:'IBM Plex Mono',monospace;font-size:11px;color:#3a4f63;text-align:center">無超過門檻的回撤事件</div>`;
  } else {
    ddEl.innerHTML = `<div class="bt-panel-title">回撤事件（超過 ${ddThresholdPct}%，共 ${sorted.length} 次）</div>
      <div class="bt-scroll"><table class="bt-log-table"><thead><tr><th>峰值日期</th><th>峰值淨值</th><th>低點日期</th><th>低點淨值</th><th>回撤幅度</th><th>持續天數</th></tr></thead>
      <tbody>${sorted.map(e=>`<tr><td>${e.peakDate}</td><td>${btFmt(e.peakEquity)}</td><td>${e.troughDate}</td><td>${btFmt(e.troughEquity)}</td><td class="bt-neg">-${(e.depth*100).toFixed(1)}%</td><td>${e.days} 天</td></tr>`).join('')}</tbody></table></div>`;
  }
  area.appendChild(ddEl);

  btDrawChart(equityCurve);

  // 跳到回測結果Tab
  const resultTab = document.querySelector('.futures-tab[data-tab="backtest_result"]');
  switchFuturesTab('backtest_result', resultTab);
}

function btDrawChart(curve) {
  // 等容器渲染完再畫
  requestAnimationFrame(() => {
  const canvas = document.getElementById('btEquityChart');
  if (!canvas) return;
  const panel = canvas.closest('.bt-chart-panel') || canvas.parentElement;
  const W = Math.max(400, panel.offsetWidth - 32);
  const H = 300;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const equities = curve.map(c=>c.equity);
  const minE = Math.min(...equities)*0.98, maxE = Math.max(...equities)*1.02;
  const pad = {top:10,right:20,bottom:30,left:70};
  const cW = W-pad.left-pad.right, cH = H-pad.top-pad.bottom;
  ctx.clearRect(0,0,W,H);
  ctx.strokeStyle='#1a2230'; ctx.lineWidth=1;
  [0,0.5,1].forEach(t=>{
    const y=pad.top+t*cH;
    ctx.beginPath(); ctx.moveTo(pad.left,y); ctx.lineTo(W-pad.right,y); ctx.stroke();
    ctx.fillStyle='#3a4f63'; ctx.font='10px IBM Plex Mono,monospace'; ctx.textAlign='right';
    ctx.fillText(btFmt(maxE-t*(maxE-minE)),pad.left-6,y+3);
  });
  const step=Math.max(1,Math.floor(curve.length/6));
  for(let i=0;i<curve.length;i+=step){
    ctx.fillStyle='#3a4f63'; ctx.font='9px IBM Plex Mono,monospace'; ctx.textAlign='center';
    ctx.fillText(curve[i].date.slice(0,7),pad.left+(i/(curve.length-1))*cW,H-8);
  }
  const xOf=i=>pad.left+(i/(curve.length-1))*cW;
  const yOf=v=>pad.top+cH-((v-minE)/(maxE-minE))*cH;
  const grad=ctx.createLinearGradient(0,pad.top,0,H-pad.bottom);
  grad.addColorStop(0,'rgba(0,212,255,0.25)'); grad.addColorStop(1,'rgba(0,212,255,0)');
  ctx.beginPath();
  curve.forEach((c,i)=>i===0?ctx.moveTo(xOf(i),yOf(c.equity)):ctx.lineTo(xOf(i),yOf(c.equity)));
  ctx.strokeStyle='#00d4ff'; ctx.lineWidth=1.5; ctx.stroke();
  ctx.lineTo(xOf(curve.length-1),H-pad.bottom); ctx.lineTo(pad.left,H-pad.bottom);
  ctx.closePath(); ctx.fillStyle=grad; ctx.fill();
  }); // requestAnimationFrame
}
