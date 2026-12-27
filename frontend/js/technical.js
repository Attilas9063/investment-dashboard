/* ================================================================
   technical.js - 技術面：K線圖 + MA均線
   ================================================================ */

window._tech = window._tech || {};
_tech.klineChart = null;
_tech.volumeChart = null;
_tech.candleSeries = null;
_tech.volumeSeries = null;
_tech.maSeries = {};
_tech.allData = [];
_tech.currentSymbol = null;
_tech.currentMarket = 'TW';

const MA_CONFIG = {
  10:  { color: '#f59e0b', lineWidth: 1 },
  20:  { color: '#3b82f6', lineWidth: 1 },
  50:  { color: '#10b981', lineWidth: 1.5 },
  200: { color: '#f43f5e', lineWidth: 2 },
};

async function renderTechnical() {
  await loadLightweightCharts();
  await loadHoldings();
}

/* ── 載入 lightweight-charts CDN ── */
function loadLightweightCharts() {
  return new Promise((resolve) => {
    if (window.LightweightCharts) { resolve(); return; }
    const s = document.createElement('script');
    s.src = '/js/lightweight-charts.js';
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
}

/* ── 載入持股清單 ── */
async function loadHoldings() {
  try {
    const data = await GET('/api/technical/holdings');
    const sel = document.getElementById('tech-symbol-select');
    if (!sel) return;

    if (!data || data.length === 0) {
      sel.innerHTML = '<option value="">無持股資料</option>';
      return;
    }

    sel.innerHTML = data.map(h =>
      `<option value="${h.symbol}" data-market="${h.market}">${h.symbol} ${h.name}</option>`
    ).join('');

    // 預設載入第一支
    _tech.currentSymbol = data[0].symbol;
    _tech.currentMarket = data[0].market;
    loadChart(_tech.currentSymbol, _tech.currentMarket);
  } catch(e) {
    showError('無法載入持股清單');
  }
}

/* ── 切換股票 ── */
function onSymbolChange() {
  const sel = document.getElementById('tech-symbol-select');
  if (!sel) return;
  const opt = sel.options[sel.selectedIndex];
  _tech.currentSymbol = opt.value;
  _tech.currentMarket = opt.dataset.market || 'TW';
  if (_tech.currentSymbol) loadChart(_tech.currentSymbol, _tech.currentMarket);
}

/* ── 載入 K 線資料 ── */
async function loadChart(symbol, market) {
  showLoading();
  try {
    const res = await GET(`/api/technical/${symbol}?market=${market}`);
    if (res.error) { showError(res.error); return; }
    _tech.allData = res.data || [];
    if (_tech.allData.length === 0) { showError('查無資料'); return; }
    renderChart();
  } catch(e) {
    showError('資料載入失敗');
  }
}

/* ── 建立圖表 ── */
function renderChart() {
  if (!window.LightweightCharts) { showError('圖表套件載入失敗'); return; }

  const dark = isDark();
  const textColor = dark ? '#9ca3af' : '#6b7280';
  const gridColor = dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
  const bgColor = dark ? '#1a1a1a' : '#ffffff';

  const commonLayout = {
    background: { type: 'solid', color: bgColor },
    textColor,
    fontSize: 11,
  };

  // 清除舊圖表
  const klineEl = document.getElementById('kline-container');
  const volEl = document.getElementById('volume-container');
  klineEl.innerHTML = '';
  volEl.innerHTML = '';
  _tech.maSeries = {};

  // K 線圖
  _tech.klineChart = LightweightCharts.createChart(klineEl, {
    width: klineEl.clientWidth,
    height: 420,
    layout: commonLayout,
    grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true },
    handleScale: true,
    handleScroll: true,
  });

  _tech.candleSeries = _tech.klineChart.addSeries(LightweightCharts.CandlestickSeries, {
    upColor: '#ef4444',
    downColor: '#22c55e',
    borderUpColor: '#ef4444',
    borderDownColor: '#22c55e',
    wickUpColor: '#ef4444',
    wickDownColor: '#22c55e',
  });
  _tech.candleSeries.setData(_tech.allData);

  // MA 均線
  Object.entries(MA_CONFIG).forEach(([period, cfg]) => {
    const maData = calcMA(_tech.allData, parseInt(period));
    const series = _tech.klineChart.addSeries(LightweightCharts.LineSeries, {
      color: cfg.color,
      lineWidth: cfg.lineWidth,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(maData);
    _tech.maSeries[period] = series;

    // 若按鈕是非 active 狀態，隱藏
    const btn = document.querySelector(`.ma-btn[data-ma="${period}"]`);
    if (btn && !btn.classList.contains('active')) {
      series.applyOptions({ visible: false });
    }
  });

  // 成交量圖
  _tech.volumeChart = LightweightCharts.createChart(volEl, {
    width: volEl.clientWidth,
    height: 120,
    layout: commonLayout,
    grid: { vertLines: { color: gridColor }, horzLines: { color: 'transparent' } },
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0 } },
    timeScale: { borderVisible: false, timeVisible: true },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    handleScale: false,
    handleScroll: true,
  });

  _tech.volumeSeries = _tech.volumeChart.addSeries(LightweightCharts.HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: '',
  });
  _tech.volumeSeries.setData(_tech.allData.map(d => ({
    time: d.time,
    value: d.volume,
    color: d.close >= d.open ? 'rgba(239,68,68,0.5)' : 'rgba(34,197,94,0.5)',
  })));

  // 同步時間軸
  _tech.klineChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
    if (range) _tech.volumeChart.timeScale().setVisibleLogicalRange(range);
  });
  _tech.volumeChart.timeScale().subscribeVisibleLogicalRangeChange(range => {
    if (range) _tech.klineChart.timeScale().setVisibleLogicalRange(range);
  });

  // 預設顯示最近 6 個月（約 126 個交易日）
  const total = _tech.allData.length;
  const show = Math.min(126, total);
  _tech.klineChart.timeScale().setVisibleLogicalRange({ from: total - show, to: total - 1 });

  showChart();

  // 隱藏 TradingView logo
  setTimeout(() => {
    document.querySelectorAll('#kline-container a, #volume-container a').forEach(el => {
      el.style.display = 'none';
    });
  }, 100);

  // 視窗 resize 自適應
  const ro = new ResizeObserver(() => {
    _tech.klineChart.applyOptions({ width: klineEl.clientWidth });
    _tech.volumeChart.applyOptions({ width: volEl.clientWidth });
  });
  ro.observe(klineEl);
}

/* ── 計算 MA ── */
function calcMA(data, period) {
  const result = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) continue;
    let sum = 0;
    for (let j = 0; j < period; j++) sum += data[i - j].close;
    result.push({ time: data[i].time, value: parseFloat((sum / period).toFixed(2)) });
  }
  return result;
}

/* ── 切換 MA 顯示 ── */
function toggleMA(btn) {
  const period = btn.dataset.ma;
  const series = _tech.maSeries[period];
  if (!series) return;
  const isActive = btn.classList.toggle('active');
  series.applyOptions({ visible: isActive });
}

/* ── UI 狀態切換 ── */
function showLoading() {
  document.getElementById('tech-loading').style.display = 'flex';
  document.getElementById('tech-error').style.display = 'none';
  document.getElementById('tech-chart').style.display = 'none';
}
function showError(msg) {
  document.getElementById('tech-loading').style.display = 'none';
  document.getElementById('tech-error').style.display = 'flex';
  document.getElementById('tech-error-msg').textContent = msg;
  document.getElementById('tech-chart').style.display = 'none';
}
function showChart() {
  document.getElementById('tech-loading').style.display = 'none';
  document.getElementById('tech-error').style.display = 'none';
  document.getElementById('tech-chart').style.display = 'block';
}
