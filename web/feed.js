/* feed.js：向 FinMind 拿收盤資料，記在瀏覽器裡，再載入其他程式。
   股價只在使用者的瀏覽器裡讀取，不存進 GitHub。只用已經收盤的日資料，不顯示即時股價。 */
const API = 'https://api.finmindtrade.com/api/v4/data';
const STORE = 'investment-dashboard';
const HOUR = 36e5;

/* 頁面會用到的行情：px 個股、idx 指數與總經、fd 基本面、news 新聞、long 回測用的長歷史 */
const RD = { px: {}, idx: {}, fd: {}, news: {}, long: null };
const FEED = { stale: false, asked: 0 };

/* ── 時間：判斷哪一天已經收盤 ── */
const clock = (zone) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const shift = (d, days) => new Date(Date.parse(d) + days * 864e5).toISOString().slice(0, 10);
const closed = (zone, at) => {
  const c = clock(zone);
  return c.time >= at ? c.date : shift(c.date, -1);
};
RD.today = clock('Asia/Taipei').date;
const doneTW = closed('Asia/Taipei', '14:00');
const doneUS = closed('America/New_York', '16:15');
const START = `${+RD.today.slice(0, 4) - 4}-${RD.today.slice(5, 7)}-01`;

/* ── 瀏覽器裡的小倉庫（IndexedDB）。不能用時就只留在記憶體 ── */
const memo = new Map();
const db = new Promise((ok) => {
  try {
    const r = indexedDB.open(STORE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('feed');
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => ok(null);
  } catch {
    ok(null);
  }
});
const box1 = async (mode, fn) => {
  const d = await db;
  if (!d) return undefined;
  return new Promise((ok) => {
    try {
      const q = fn(d.transaction('feed', mode).objectStore('feed'));
      q.onsuccess = () => ok(q.result);
      q.onerror = () => ok(undefined);
    } catch {
      ok(undefined);
    }
  });
};
const load = async (k) => memo.get(k) ?? (await box1('readonly', (s) => s.get(k)));
const keep1 = (k, v) => {
  memo.set(k, v);
  return box1('readwrite', (s) => s.put(v, k));
};
const mark = (() => {
  try {
    return +localStorage.getItem(STORE + '.renew') || 0;
  } catch {
    return 0;
  }
})();

/* ── 連線：最多同時 6 個，失敗會再試 ── */
let busy = 0;
const line = [];
const turn = () =>
  new Promise((go) => {
    busy < 6 ? (busy++, go()) : line.push(go);
  });
const done = () => {
  const n = line.shift();
  n ? n() : busy--;
};
async function ask1(params) {
  await turn();
  try {
    for (let i = 0; ; i++) {
      try {
        FEED.asked++;
        const r = await fetch(API + '?' + new URLSearchParams(params), { signal: AbortSignal.timeout(30000) });
        const j = await r.json();
        if (j.msg === 'success' && Array.isArray(j.data)) return j.data;
        throw new Error(String(j.msg || r.status));
      } catch (e) {
        if (i >= 3) throw e;
        await new Promise((ok) => setTimeout(ok, 900 * (i + 1)));
      }
    }
  } finally {
    done();
  }
}
/* 先看倉庫有沒有夠新的，沒有才連線；連不上就用舊的，並標記起來 */
const flying = new Map();
function get(key, hours, params, shape) {
  if (flying.has(key)) return flying.get(key);
  const job = (async () => {
    const old = await load(key);
    if (old && Date.now() - old.t < hours * HOUR && old.t >= mark) return old.v;
    try {
      const v = shape(await ask1(params));
      keep1(key, { t: Date.now(), v });
      return v;
    } catch (e) {
      if (!old) throw e;
      FEED.stale = true;
      return old.v;
    }
  })().finally(() => flying.delete(key));
  flying.set(key, job);
  return job;
}

/* ── 各種資料 ── */
const byDay = (rows) => {
  const m = new Map(rows.map((r) => [r[0], r]));
  return [...m.keys()].sort().map((k) => m.get(k));
};
const six = (v) => +Number(v).toPrecision(6);
const barsTW = (rows) =>
  byDay(
    rows
      .filter((r) => r.date <= doneTW && r.open > 0 && r.close > 0)
      .map((r) => [r.date, r.open, r.max, r.min, r.close, Math.round(r.Trading_Volume / 1000)]),
  );
const priceTW = (id, start = START) => get(`tw:${id}:${start}`, 3, { dataset: 'TaiwanStockPrice', data_id: id, start_date: start }, barsTW);
const priceUS = (id, start = START) =>
  get(`us:${id}:${start}`, 3, { dataset: 'USStockPrice', data_id: id, start_date: start }, (rows) => {
    const ok = rows.filter((r) => r.date <= doneUS && r.Open > 0 && r.Close > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
    const ev = [];
    let last = null;
    for (const r of ok) {
      const k = r.Adj_Close / r.Close;
      if (last == null) last = k;
      else if (Math.abs(k / last - 1) > 3e-4) {
        ev.push([r.date, last / k]);
        last = k;
      }
    }
    return { h: byDay(ok.map((r) => [r.date, six(r.Open), six(r.High), six(r.Low), six(r.Close), Math.round(r.Volume / 1000)])), ev };
  });
const cutOf = (rows) =>
  rows.filter((r) => r.before_price > 0 && r.after_price > 0).map((r) => [r.date, r.after_price / r.before_price, r.stock_id]);
const splits = () => get('split', 12, { dataset: 'TaiwanStockSplitPrice', start_date: '2015-01-01' }, cutOf);
const dividends = (id) => get('div:' + id, 12, { dataset: 'TaiwanStockDividendResult', data_id: id, start_date: '2015-01-01' }, cutOf);
const nameOf = (mk, id) =>
  get(
    `name:${mk}:${id}`,
    24 * 14,
    { dataset: mk === 'TW' ? 'TaiwanStockInfo' : 'USStockInfo', data_id: id },
    (r) => r.at(-1)?.stock_name || id,
  )
    .then((s) =>
      s.replace(/\s+(Common Stock|Common Shares|Class [A-C].*|Ordinary Shares).*$/i, '').replace(/,? (Inc|Corporation|Corp)\.?$/i, ''),
    )
    .catch(() => id);

/* 載入一檔股票。找不到就回傳 false */
async function need(mk, sym) {
  if (RD.px[sym]) return RD.px[sym].mk === mk;
  try {
    let h, ev;
    if (mk === 'TW') {
      const [a, b, c] = await Promise.all([priceTW(sym), dividends(sym), splits()]);
      h = a;
      ev = b.concat(c.filter((x) => x[2] === sym));
    } else ({ h, ev } = await priceUS(sym));
    if (h.length < 2) return false;
    const end = h.at(-1)[0];
    RD.px[sym] = {
      n: await nameOf(mk, sym),
      mk,
      h,
      ev: ev
        .filter((x) => x[0] > h[0][0] && x[0] <= end)
        .map((x) => [x[0], x[1]])
        .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    };
    window.onNewStock?.(sym);
    return true;
  } catch {
    return false;
  }
}

/* 指數和總經：[日期, 收盤] */
const IDX = {
  台股加權: (s) => priceTW('TAIEX', s),
  櫃買指數: (s) => priceTW('TPEx', s),
  'S&P 500': (s) => priceUS('^GSPC', s).then((r) => r.h),
  那斯達克: (s) => priceUS('^IXIC', s).then((r) => r.h),
  費城半導體: (s) => priceUS('^SOX', s).then((r) => r.h),
  VIX: (s) => priceUS('^VIX', s).then((r) => r.h),
  黃金: (s) => priceUS('GLD', s).then((r) => r.h),
};
const pair = (h) => h.map((r) => [r[0], r[4]]);
const macro = (key, dataset, id, col) =>
  get(`macro:${key}:${START}`, 6, { dataset, data_id: id, start_date: START }, (rows) =>
    byDay(rows.filter((r) => r.date <= doneUS && r[col] > 0).map((r) => [r.date, r[col]])),
  );

async function core(syms) {
  const one = (k, job, must) =>
    job
      .then((h) => {
        if (h.length < 2) throw new Error(k);
        RD.idx[k] = h;
      })
      .catch((e) => {
        if (must) throw e;
      });
  await Promise.all([
    ...Object.entries(IDX).map(([k, f]) => one(k, f(START).then(pair), k !== '黃金')),
    one('原油', macro('oil', 'CrudeOilPrices', 'WTI', 'price')),
    one('美債', macro('t10', 'GovernmentBondsYield', 'United States 10-Year', 'value')),
    one('T30', macro('t30', 'GovernmentBondsYield', 'United States 30-Year', 'value')),
    one(
      'USD',
      get(`macro:usd:${START}`, 3, { dataset: 'TaiwanExchangeRate', data_id: 'USD', start_date: START }, (rows) =>
        byDay(rows.filter((r) => r.spot_buy > 0 && r.spot_sell > 0).map((r) => [r.date, +((r.spot_buy + r.spot_sell) / 2).toFixed(3)])),
      ),
      true,
    ),
    ...syms.map(([mk, s]) => need(mk, s)),
  ]);
  RD.tw = RD.idx['台股加權'].at(-1)[0];
  RD.us = RD.idx['S&P 500'].at(-1)[0];
}

/* 基本面：月營收、每季 EPS、每天的本益比。ETF 沒有財報，記成 null */
async function needFund(sym) {
  const five = `${+RD.today.slice(0, 4) - 5}-${RD.today.slice(5, 7)}-01`;
  const [rev, eps, per] = await Promise.all([
    get('rev:' + sym, 12, { dataset: 'TaiwanStockMonthRevenue', data_id: sym, start_date: five }, (rows) =>
      rows.map((r) => [r.revenue_year, r.revenue_month, +(r.revenue / 1e8).toFixed(3)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    ),
    get('eps:' + sym, 12, { dataset: 'TaiwanStockFinancialStatements', data_id: sym, start_date: five }, (rows) =>
      rows
        .filter((r) => r.type === 'EPS')
        .map((r) => [+r.date.slice(0, 4), +r.date.slice(5, 7) / 3, r.value])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    ),
    get('per:' + sym, 6, { dataset: 'TaiwanStockPER', data_id: sym, start_date: five }, (rows) => {
      const v = rows
          .map((r) => r.PER)
          .filter((x) => x > 0)
          .sort((a, b) => a - b),
        end = rows.at(-1);
      return end
        ? {
            pe: v.length ? [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => +v[Math.floor((v.length - 1) * t)].toFixed(1)) : null,
            pbr: end.PBR,
            dy: end.dividend_yield,
          }
        : null;
    }),
  ]);
  RD.fd[sym] = eps.length && rev.length && per ? { rev, eps, ...per } : null;
}

/* 新聞標題：最近三天。論壇貼文不放 */
const FORUM = /爆料同學會|CMoney|PTT|Dcard|vocus|方格子|Facebook|YouTube|Threads/i;
async function needNews(sym) {
  const days = [0, -1, -2].map((d) => shift(RD.today, d));
  const all = await Promise.all(
    days.map((d) =>
      get(`news:${sym}:${d}`, d === RD.today ? 1 : 12, { dataset: 'TaiwanStockNews', data_id: sym, start_date: d }, (rows) =>
        rows.map((r) => [r.date.slice(0, 16), r.source || '', r.title || '', r.link || '']),
      ),
    ),
  );
  const seen = new Set();
  RD.news[sym] = all
    .flat()
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([t, s, ti, u]) => [t, s, s && ti.endsWith(' - ' + s) ? ti.slice(0, -s.length - 3) : ti, u])
    .filter(([, s, ti, u]) => u.startsWith('https://') && !FORUM.test(s + ti) && !seen.has(ti) && seen.add(ti))
    .slice(0, 25);
}

/* 回測用：台積電和四個指數從 2018 年起 */
async function needLong() {
  const from = '2018-01-01',
    [h, div, cut, a, b, c, d] = await Promise.all([
      priceTW('2330', from),
      dividends('2330'),
      splits(),
      ...['S&P 500', '那斯達克', '費城半導體', '台股加權'].map((k) => IDX[k](from).then(pair)),
    ]);
  RD.long = {
    h,
    ev: div
      .concat(cut.filter((x) => x[2] === '2330'))
      .filter((x) => x[0] > h[0][0] && x[0] <= h.at(-1)[0])
      .map((x) => [x[0], x[1]])
      .sort((x, y) => (x[0] < y[0] ? -1 : 1)),
    idx: { 'S&P 500': a, 那斯達克: b, 費城半導體: c, 台股加權: d },
  };
}

/* 重新向 FinMind 要一次 */
function renew() {
  if (Date.now() - mark < 5 * 6e4) return false;
  try {
    localStorage.setItem(STORE + '.renew', Date.now());
  } catch {
    return false;
  }
  location.reload();
  return true;
}

/* ── 使用者自己的資料：只存在這個瀏覽器 ── */
const SAVED = (() => {
  try {
    const o = JSON.parse(localStorage.getItem(STORE + '.data'));
    return o && Array.isArray(o.trades) && Array.isArray(o.ftrades) && Array.isArray(o.list) ? o : null;
  } catch {
    return null;
  }
})();
const wanted = () => {
  const m = new Map([['2330', 'TW']]),
    put = (mk, s) => {
      if (/^[A-Z0-9.\-]{1,10}$/.test(s) && m.size < 40) m.set(s, mk);
    };
  if (!SAVED) for (const s of ['2317', '0050', '2454', '2308', 'AAPL', 'NVDA', 'MSFT']) put(/^\d/.test(s) ? 'TW' : 'US', s);
  else {
    SAVED.trades.forEach((t) => put(t.mk, t.sym));
    SAVED.ftrades.forEach((t) => /^\d{4}/.test(t.sym) && put('TW', t.sym));
    (SAVED.watch || []).forEach((k) => put(...String(k).split(':')));
    (SAVED.alerts || []).forEach((a) => put(a.mk, a.sym));
  }
  return [...m].map(([s, mk]) => [mk, s]);
};

const PARTS = ['icons', 'data', 'ui', 'home', 'assets', 'pages', 'stocks', 'bt', 'al', 'futures', 'more', 'app'];
(async () => {
  const view = document.getElementById('view'),
    say = (html) => {
      view.innerHTML = `<div class="wait">${html}</div>`;
    };
  say('<p>正在讀取最新收盤價</p><p class="sub small">資料來源 FinMind，第一次會久一點</p>');
  try {
    await core(wanted());
    for (const p of PARTS)
      await new Promise((ok, no) => {
        const s = document.createElement('script');
        s.src = p + '.js';
        s.onload = ok;
        s.onerror = no;
        document.body.append(s);
      });
  } catch (e) {
    console.error(e);
    say(
      `<p>現在拿不到股價資料</p><p class="sub small">${/upper limit/.test(e.message) ? '這個網路在一小時內查詢太多次，請過一會再試。' : '可能是網路不穩，或 FinMind 暫時沒有回應。'}你的交易紀錄還在瀏覽器裡，不受影響。</p><button type="button" class="cta" id="again">再試一次</button>`,
    );
    document.getElementById('again').onclick = () => location.reload();
  }
})();
