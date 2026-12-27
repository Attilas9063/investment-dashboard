/* ================================================================
   futures.js - 期貨操作頁面主入口
   包含：選單、Tab切換、頁面入口
   子模組：futures_backtest.js / futures_alert.js / futures_bullbear.js
   ================================================================ */

/* ================================================================
   期貨選單（第一層卡片）
   ================================================================ */
function renderFutures() {
  // 不重置已初始化的子系統，保留狀態
  window._bbLoaded      = false;
  window._cutStepCount  = 0;

  const main = document.getElementById('futures-main');
  if (!main) return;

  main.innerHTML = `
    <div style="padding:20px;font-family:var(--font-main,'IBM Plex Mono',monospace);color:var(--text-main,#dde8f5)">
      <div style="margin-bottom:24px;border-bottom:1px solid var(--border-color,#1e2d3d);padding-bottom:14px">
        <div style="font-size:14px;font-weight:700;color:var(--accent,#2563eb);letter-spacing:0.08em;text-transform:uppercase">FUTURES</div>
        <div style="font-size:10px;color:var(--text-muted,#7a90a8);margin-top:3px">期貨操作管理</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">

        <div onclick="futuresEnter('backtest')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">📉</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">回測系統</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">策略參數與績效回測</div>
        </div>

        <div onclick="futuresEnter('alert')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">🔔</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">警示系統</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">即時操作指引</div>
        </div>

        <div onclick="futuresEnter('bullbear')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">🐂</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">牛熊判斷</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">四大指數市場狀態</div>
        </div>

        <div onclick="loadPage('futures_trades')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">📋</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">交易紀錄</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">期貨買賣加減碼紀錄</div>
        </div>

        <div onclick="loadPage('futures_holdings')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">💼</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">持有部位</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">目前持倉與未實現損益</div>
        </div>

        <div onclick="loadPage('futures_overview')"
          style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"
          onmouseover="this.style.borderColor='var(--accent,#2563eb)'" onmouseout="this.style.borderColor='var(--border-color,#1e2d3d)'">
          <div style="font-size:22px;margin-bottom:8px">📊</div>
          <div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">損益統計</div>
          <div style="font-size:10px;color:var(--text-muted,#7a90a8)">已實現與未實現損益總覽</div>
        </div>

      </div>
    </div>
  `;
}

/* ================================================================
   進入子功能
   ================================================================ */
function futuresEnter(section) {
  const main = document.getElementById('futures-main');
  if (!main) return;

  if (section === 'backtest') {
    // 如果已有快取的回測HTML，直接恢復，不重新初始化
    if (window._btInitialized && window._btSavedHTML) {
      main.innerHTML = window._btSavedHTML;
      return;
    }
    main.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;gap:12px;padding:12px 20px 0;border-bottom:1px solid var(--border-color,#1e2d3d);background:var(--card-bg,#0d1117)">
          <button onclick="btSaveAndReturn()" style="background:transparent;border:1px solid var(--border-color,#1e2d3d);border-radius:4px;color:var(--text-muted,#7a90a8);font-size:11px;padding:5px 10px;cursor:pointer;white-space:nowrap">← 返回</button>
          <div class="futures-tabs" style="border-bottom:none;padding:0;flex:1">
            <button class="futures-tab active" data-tab="backtest_params" onclick="switchFuturesTab('backtest_params', this)">
              <i class="fa-solid fa-sliders"></i> 回測參數
            </button>
            <button class="futures-tab" data-tab="backtest_result" onclick="switchFuturesTab('backtest_result', this)">
              <i class="fa-solid fa-chart-line"></i> 回測結果
            </button>
          </div>
        </div>
        <div id="futures-tab-backtest_params" class="futures-tab-content active" style="padding:20px"></div>
        <div id="futures-tab-backtest_result" class="futures-tab-content" style="display:none;padding:20px"></div>
      </div>
    `;
    window._btInitialized = false;
    initBacktest();

  } else if (section === 'alert') {
    // 警示系統每次都重新初始化，確保讀到最新的db.json參數
    main.innerHTML = `<div id="futures-tab-alert" class="futures-tab-content active"></div>`;
    window._alInitialized = false;
    initAlert();

  } else if (section === 'bullbear') {
    main.innerHTML = `
      <div style="padding:12px 20px 0;border-bottom:1px solid var(--border-color,#1e2d3d);background:var(--card-bg,#0d1117)">
        <button onclick="bbSaveAndReturn()" style="background:transparent;border:1px solid var(--border-color,#1e2d3d);border-radius:4px;color:var(--text-muted,#7a90a8);font-size:11px;padding:5px 10px;cursor:pointer">← 返回</button>
      </div>
      <div class="bb-wrap">
        <div class="bb-header">
          <div>
            <div class="bb-title">市場牛熊判斷</div>
            <div class="bb-sub">標普500 · 那斯達克 · 費城半導體 · 台股加權｜2支以上走空 = 熊市</div>
          </div>
          <button class="bb-refresh-btn" onclick="loadBullBear()">
            <i class="fa-solid fa-rotate-right"></i> 重新整理
          </button>
        </div>
        <div class="bb-overall" id="bb-overall"><div class="bb-overall-loading"><i class="fa-solid fa-spinner fa-spin"></i> 載入中...</div></div>
        <div class="bb-cards" id="bb-cards"></div>
        <div class="bb-rules">
          <div class="bb-rules-title">判斷規則</div>
          <div class="bb-rules-item"><span class="bb-rules-dot red"></span>距200日內高點回落 ≥ 20%</div>
          <div class="bb-rules-item"><span class="bb-rules-dot red"></span>50日均線跌破200日均線（死亡交叉）</div>
          <div class="bb-rules-item"><span class="bb-rules-dot green"></span>以上條件均未觸發 → 牛市</div>
        </div>
      </div>
    `;
    window._bbLoaded = false;
    loadBullBear();
  }
}

/* ================================================================
   Tab 切換（回測系統內部使用）
   ================================================================ */
function switchFuturesTab(tab, btn) {
  document.querySelectorAll('.futures-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  document.querySelectorAll('.futures-tab-content').forEach(el => {
    el.style.display = 'none';
    el.classList.remove('active');
  });

  const target = document.getElementById('futures-tab-' + tab);
  if (target) {
    target.style.display = 'block';
    target.classList.add('active');
  }

  if ((tab === 'backtest_result' || tab === 'backtest_params') && !window._btInitialized) initBacktest();
}

/* ================================================================
   子頁面狀態保留輔助函式
   ================================================================ */
function btSaveAndReturn() {
  const main = document.getElementById('futures-main');
  if (main) window._btSavedHTML = main.innerHTML;
  renderFutures();
}

function alSaveAndReturn() {
  const main = document.getElementById('futures-main');
  if (main) window._alSavedHTML = main.innerHTML;
  renderFutures();
}

function bbSaveAndReturn() {
  renderFutures();
}
