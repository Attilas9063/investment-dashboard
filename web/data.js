/* data.js：計算。行情來自 feed.js，第一次打開會放一組示範交易 */
const $ = (s) => document.querySelector(s),
  n = (v, d = 0) => (d ? Number(v) : Math.round(v)).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }),
  esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const signed = (v, d = 0) => (v < 0 ? '-' : '+') + n(Math.abs(v), d),
  tone = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : ''),
  sign = (v, d = 0) => `<span class="num ${tone(v)}">${signed(v, d)}</span>`,
  pct = (v, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d) + '%',
  signp = (v, d = 2) => `<span class="num ${tone(v)}">${pct(v, d)}</span>`;
const add = (l, f) => l.reduce((a, x) => a + f(x), 0),
  TODAY = RD.today,
  MINE = '我的部位';
/* 報價：[名稱, 市場, 最新收盤, 前一日收盤, 收盤日] */
const last2 = (h) => [h.at(-1)[1], h.at(-2)[1], h.at(-1)[0]],
  md = (d) => +d.slice(5, 7) + '/' + +d.slice(8, 10),
  TWD = md(RD.tw),
  USD = md(RD.us);
const BOOK = {},
  enter = (k) => {
    const p = RD.px[k];
    BOOK[k] = [p.n, p.mk, p.h.at(-1)[4], p.h.at(-2)[4], p.h.at(-1)[0]];
  };
Object.keys(RD.px).forEach(enter);
BOOK.TX = ['台股加權指數', 'IDX', ...last2(RD.idx['台股加權'])];
const SRC = `台股 ${TWD}、美股 ${USD} 收盤價，資料來源 FinMind`,
  FEE = 0.001425 * 0.6;
/* 某一天（含）以前最近一筆的位置 */
const at = (h, d) => {
  let a = 0,
    b = h.length - 1,
    r = -1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (h[m][0] <= d) {
      r = m;
      a = m + 1;
    } else b = m - 1;
  }
  return r;
};
const CT = { large_stock: ['大股期', 2000], small_stock: ['小股期', 100], tx: ['大台指', 200], mtx: ['小台指', 50], imtx: ['微台指', 10] };
const NM = { 2330: '台積電', 2317: '鴻海', AAPL: 'Apple', 2454: '聯發科', '0050': '元大台灣50' };
const T = (id, date, mk, sym, dir, sh, price) => ({
  id,
  date,
  mk,
  sym,
  name: NM[sym],
  dir,
  sh,
  price,
  fee: mk === 'US' ? +(sh * price * 0.001).toFixed(2) : Math.floor(sh * price * FEE),
  tax: mk === 'TW' && dir === 'sell' ? Math.floor(sh * price * 0.003) : 0,
  adj: 0,
  rate: mk === 'US' ? 31.85 : 0,
  note: '',
});
const F = (id, date, ct, act, lots, price) => ({
  id,
  date,
  sym: '2330',
  ct,
  act,
  lots,
  price,
  fee: 60 * lots,
  tax: Math.round(lots * price * CT[ct][1] * 0.00002),
  note: '',
});
const seed = () => ({
  list: [
    { id: 1, date: '2026-01-05', kind: '存入', acc: 's', amt: 4200000, memo: '' },
    { id: 2, date: '2026-01-05', kind: '存入', acc: 's', amt: 1000000, memo: '質押借款撥入' },
    { id: 3, date: '2026-03-02', kind: '轉帳', acc: 's', amt: 1400000, memo: '' },
  ],
  trades: [
    T(11, '2026-01-08', 'TW', '2330', 'buy', 1000, 1685),
    T(12, '2026-02-11', 'TW', '2317', 'buy', 3000, 227),
    T(13, '2026-03-18', 'US', 'AAPL', 'buy', 62.5, 249.94),
    T(14, '2026-04-09', 'TW', '2454', 'buy', 160, 1575),
    T(15, '2026-05-06', 'TW', '0050', 'buy', 5000, 95.75),
    T(16, '2026-08-20', 'TW', '2454', 'sell', 160, 3700),
  ],
  ftrades: [
    F(21, '2026-03-03', 'large_stock', 'buy', 1, 1935),
    F(22, '2026-04-10', 'small_stock', 'buy', 2, 2000),
    F(23, '2026-06-15', 'small_stock', 'sell', 2, 2375),
  ],
  px: {},
  extra: [],
  gone: [],
  pledge: [
    { amt: 600000, rate: 2.5, due: '2027-05-20' },
    { amt: 400000, rate: 3, due: '2027-08-15' },
  ],
  coll: [{ sym: '2330', sh: 1000 }],
  margin: [],
  watch: ['US:NVDA', 'TW:2308', 'US:MSFT', 'TW:2454'],
  alerts: [
    { id: 31, mk: 'TW', sym: '2330', name: '台積電', cond: 'below', price: 2000, note: '跌破考慮加碼', hit: '' },
    { id: 32, mk: 'US', sym: 'NVDA', name: 'NVIDIA', cond: 'above', price: 140, note: '', hit: '2026-12-29 05:00' },
  ],
  log: [{ t: '12/29', m: '到價提醒：NVIDIA 突破 140（示範）' }],
  est: {},
  docs: {},
  next: 100,
});
const FX0 = Math.round(RD.idx.USD.at(-1)[1] * 100) / 100;
let S = {
  ...seed(),
  rate: FX0,
  rateAuto: true,
  demo: true,
  disc: 6,
  webhook: '',
  light: false,
  font: 1,
  maintRate: 10.35,
  kind: '轉帳',
  dir: 's',
  date: TODAY,
  amt: '',
  memo: '',
  range: '1M',
  sel: '台股加權',
  tab: '總覽',
  pie: '現值',
  arange: 'YTD',
  hmk: '全部',
  tmk: 'TW',
  preset: null,
  tf: [shift(TODAY, -364), TODAY],
  ff: [shift(TODAY, -364), TODAY],
  fund: null,
  ftab: '估值',
  fmode: '單期',
  fyoy: true,
  tech: '2330',
  mas: [10, 20, 50, 200],
  trange: 120,
  macro: 'VIX',
  mrange: '1Y',
  news: null,
  btab: '參數',
  bp: null,
  br: null,
  ap: null,
};

let RATE, LOAN, NOTIONAL, UNREAL, MAINT, DAY_S, DAY_F, REALIZED, FREAL, HOLD, FPOS, TW, US, STOCK, COST, TWC, USC, PNL, AUTO, SIM, FSIM;
const mult = (ct) => CT[ct][1],
  quote = (mk, sym) => {
    const b = BOOK[sym];
    if (!b || (mk && b[1] !== mk)) return null;
    const p = S.px[mk + '_' + sym] ?? b[2];
    return { name: b[0], mk: b[1], price: p, prev: b[3], chg: p - b[3], pc: (p / b[3] - 1) * 100 };
  };
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);

/* 股票：均價法。美股成本用買進當時匯率，已實現損益換算成台幣 */
function simStock(list) {
  const m = {},
    flow = [],
    pnl = {},
    ev = [];
  let real = 0,
    short = null;
  for (const t of list.slice().sort(byDate)) {
    const k = t.mk + '_' + t.sym,
      h = (m[k] ??= { mk: t.mk, sym: t.sym, name: t.name, sh: 0, cost0: 0, cost: 0 }),
      r = t.mk === 'US' ? t.rate || RATE : 1,
      g = t.sh * t.price;
    h.name = t.name;
    if (t.dir === 'buy') {
      const c = g + t.fee + t.adj;
      h.sh += t.sh;
      h.cost0 += c;
      h.cost += c * r;
      ev.push({ date: t.date, held: c * r, us: t.mk === 'US' ? c * r : 0 });
      flow.push({ id: t.id, date: t.date, kind: '買股支出', acc: 's', amt: c * r, memo: `${t.mk} ${t.sym}，${t.name}`, auto: true });
    } else {
      if (t.sh > h.sh + 1e-9) short ??= t;
      const q = Math.min(t.sh, h.sh),
        ac = h.sh ? (h.cost / h.sh) * q : 0,
        a0 = h.sh ? (h.cost0 / h.sh) * q : 0,
        net = (g - t.fee - t.tax - t.adj) * r,
        p = net - ac;
      real += p;
      pnl[t.id] = { p, pc: ac ? (p / ac) * 100 : 0 };
      h.sh -= q;
      h.cost -= ac;
      h.cost0 -= a0;
      ev.push({ date: t.date, held: -ac, us: t.mk === 'US' ? -ac : 0 });
      flow.push({ id: t.id, date: t.date, kind: '賣股收入', acc: 's', amt: net, memo: `${t.mk} ${t.sym}，${t.name}`, auto: true });
    }
  }
  return { hold: Object.values(m).filter((h) => h.sh > 1e-4), flow, pnl, real, short, ev };
}
/* 期貨：均成本含買進手續費，和原程式相同。已實現損益進出期貨專戶 */
const isBuy = (a) => a === 'buy' || a === 'add';
function simFut(list) {
  const m = {},
    flow = [],
    pnl = {};
  let real = 0,
    short = null;
  for (const t of list.slice().sort(byDate)) {
    const k = t.sym + '_' + t.ct,
      u = mult(t.ct),
      h = (m[k] ??= { sym: t.sym, ct: t.ct, lots: 0, cost: 0, real: 0 });
    if (isBuy(t.act)) {
      h.cost += t.lots * t.price * u + t.fee;
      h.lots += t.lots;
    } else {
      if (t.lots > h.lots) short ??= t;
      const av = h.lots ? h.cost / (h.lots * u) : 0,
        p = (t.price - av) * t.lots * u - t.fee - t.tax;
      pnl[t.id] = p;
      real += p;
      h.real += p;
      h.cost = Math.max(0, h.cost - av * t.lots * u);
      h.lots = Math.max(0, h.lots - t.lots);
      flow.push({ id: t.id, date: t.date, kind: '期貨損益', acc: 'f', amt: p, memo: `${t.sym} ${CT[t.ct][0]} ${t.lots} 口`, auto: true });
    }
  }
  return { all: Object.values(m), pos: Object.values(m).filter((h) => h.lots > 0), flow, pnl, real, short };
}
const SELL_TW = 0.004425,
  SELL_US = 0.001;
function recalc() {
  const first =
      S.list
        .concat(S.trades, S.ftrades)
        .map((x) => x.date)
        .filter(Boolean)
        .sort()[0] || RD.tw,
    near30 = shift(RD.tw, -29);
  D0 = Date.parse(first > near30 ? near30 : first < shift(RD.tw, -1460) ? shift(RD.tw, -1460) : first);
  DN = Math.round((Date.parse(RD.tw) - D0) / 864e5) + 1;
  RATE = S.rate;
  LOAN = add(S.pledge, (r) => +r.amt || 0) + add(S.margin, (r) => +r.amt || 0);
  SIM = simStock(S.trades);
  FSIM = simFut(S.ftrades);
  AUTO = SIM.flow.concat(FSIM.flow);
  REALIZED = SIM.real;
  FREAL = FSIM.real;
  HOLD = SIM.hold.map((h) => {
    const q = quote(h.mk, h.sym),
      r = h.mk === 'US' ? RATE : 1,
      price = q ? q.price : (S.px[h.mk + '_' + h.sym] ?? h.cost0 / h.sh),
      val = h.sh * price * r,
      out = val * (h.mk === 'US' ? SELL_US : SELL_TW);
    return { ...h, avg: h.cost0 / h.sh, price, val, pnl: val - h.cost - out, day: q ? (price - q.prev) * h.sh * r : 0 };
  });
  const tw = HOLD.filter((h) => h.mk === 'TW'),
    us = HOLD.filter((h) => h.mk === 'US');
  TW = add(tw, (h) => h.val);
  US = add(us, (h) => h.val);
  TWC = add(tw, (h) => h.cost);
  USC = add(us, (h) => h.cost);
  STOCK = TW + US;
  COST = TWC + USC;
  PNL = add(HOLD, (h) => h.pnl);
  DAY_S = add(HOLD, (h) => h.day);
  FPOS = FSIM.pos.map((h) => {
    const u = mult(h.ct),
      av = h.cost / (h.lots * u),
      q = quote('TW', h.sym) || quote('IDX', h.sym),
      price = S.px['FUT_' + h.sym] ?? q?.price ?? av,
      val = price * h.lots * u,
      exit = 60 * h.lots + val * 0.00002;
    return {
      ...h,
      u,
      avg: av,
      price,
      val,
      gross: val - h.cost,
      exit,
      net: val - h.cost - exit,
      live: S.px['FUT_' + h.sym] == null && !!q,
      day: q ? (price - q.prev) * h.lots * u : 0,
    };
  });
  NOTIONAL = add(FPOS, (h) => h.val);
  UNREAL = add(FPOS, (h) => h.gross);
  DAY_F = add(FPOS, (h) => h.day);
  MAINT = (NOTIONAL * S.maintRate) / 100;
}
const plus = (k) => k === '存入' || k === '賣股收入' || k === '期貨損益';
/* 兩個帳戶的現金流水：手動紀錄加上交易自動產生的 */
function run(list, auto = AUTO) {
  let s = 0,
    f = 0,
    inn = 0,
    out = 0,
    buy = 0,
    bad = false;
  const rows = list
    .concat(auto)
    .sort(byDate)
    .map((e) => {
      const X = e.acc === 'f';
      if (e.kind === '轉帳') {
        s += X ? e.amt : -e.amt;
        f += X ? -e.amt : e.amt;
      } else {
        const v = plus(e.kind) ? e.amt : -e.amt;
        if (X) f += v;
        else s += v;
        if (e.kind === '存入') inn += e.amt;
        if (e.kind === '提取') out += e.amt;
        if (e.kind === '買股支出') buy += e.amt;
      }
      if (s < -0.5 || f < -0.5) bad = true;
      return { ...e, s, f };
    });
  return { rows: rows.reverse(), s, f, inn, out, buy, bad };
}
function sum() {
  const r = run(S.list),
    fut = r.f + UNREAL,
    total = STOCK + r.s + fut;
  return { ...r, fut, total, own: total - LOAN, pos: STOCK + NOTIONAL, day: DAY_S + DAY_F };
}
const lev = (v) => (v > 0 ? (NOTIONAL / v).toFixed(2) : '—'),
  state = (v) => (!MAINT ? '無部位' : v / MAINT >= 3 ? '充裕' : v / MAINT >= 1.5 ? '尚可' : '偏低');

/* 每日總資產：用當天的持股、真實收盤價和匯率算 */
let D0, DN;
const dayStr = (i) => new Date(D0 + i * 864e5).toISOString().slice(0, 10);
const closeOn = (sym, d) => {
  const h = RD.px[sym]?.h;
  if (!h) return null;
  const i = at(h, d);
  return i < 0 ? null : h[i][4];
};
function series() {
  const ev = run(S.list).rows.slice().reverse(),
    out = [],
    T = S.trades.slice().sort(byDate),
    G = S.ftrades.slice().sort(byDate),
    fx = RD.idx.USD,
    F1 = fx.at(-1)[1];
  let k = 0,
    s = 0,
    f = 0,
    nt = -1,
    ng = -1,
    H = [],
    Q = [];
  for (let i = 0; i < DN; i++) {
    const d = dayStr(i),
      end = i === DN - 1;
    for (; k < ev.length && (end || ev[k].date <= d); k++) {
      s = ev[k].s;
      f = ev[k].f;
    }
    const a = end ? T.length : T.filter((t) => t.date <= d).length,
      b = end ? G.length : G.filter((t) => t.date <= d).length;
    if (a !== nt) {
      nt = a;
      H = simStock(T.slice(0, a)).hold;
    }
    if (b !== ng) {
      ng = b;
      Q = simFut(G.slice(0, b)).pos;
    }
    const r = end ? RATE : (RATE * fx[Math.max(0, at(fx, d))][1]) / F1;
    let tw = 0,
      us = 0,
      g = 0;
    if (end) {
      tw = TW;
      us = US / RATE;
      g = UNREAL;
    } else {
      for (const h of H) {
        const v = h.sh * (closeOn(h.sym, d) ?? h.cost0 / h.sh);
        if (h.mk === 'US') us += v;
        else tw += v;
      }
      for (const h of Q) {
        const p = closeOn(h.sym, d);
        if (p) g += p * h.lots * mult(h.ct) - h.cost;
      }
    }
    out.push({ date: d, tw, us, cash: s, fut: f + g, total: tw + us * r + s + f + g });
  }
  return out;
}
function snaps() {
  const auto = series()
    .filter((d, i) => i >= DN - 2 || new Date(Date.parse(d.date) + 864e5).getUTCDate() === 1)
    .filter((d) => d.total)
    .map((d) => ({ ...d, other: 0, note: '自動紀錄' }));
  const own = S.extra.map((e) => ({ ...e, total: e.tw + e.us * RATE + e.cash + e.fut + e.other, mine: true }));
  return own
    .concat(auto.filter((a) => !S.gone.includes(a.date) && !own.some((o) => o.date === a.date)))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
/* 真實日 K。技術面、警示、回測用還原股價：除權息與分割前的價格乘上係數，和原程式的作法相同 */
const HC = {};
const stockHist = (sym) => (RD.px[sym] ? (HC[sym] ??= adjusted(RD.px[sym])) : null);
function adjusted(p) {
  const e = p.ev.slice();
  let f = 1;
  const o = [];
  for (let i = p.h.length - 1; i >= 0; i--) {
    const [date, a, b, c, z, v] = p.h[i];
    while (e.length && e.at(-1)[0] > date) f *= e.pop()[1];
    o.push({ time: date, date, open: a * f, high: b * f, low: c * f, close: z * f, volume: v });
  }
  return o.reverse();
}
const maOf = (d, p) => {
  let s = 0;
  return d.map((x, i) => {
    s += x.close;
    if (i >= p) s -= d[i - p].close;
    return i >= p - 1 ? s / p : null;
  });
};
let tt;
const toast = (m) => {
  const t = $('#toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('on'), 2800);
};
const note = (m) => {
  S.log.unshift({ t: new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }), m });
  S.log.length = Math.min(30, S.log.length);
  toast(m);
};
const V = {},
  AFTER = {},
  ACT = {};
/* 新載入一檔股票後，更新報價表 */
window.onNewStock = enter;
/* 存到瀏覽器。有行情的股票不存手動改過的價格，下次打開用新的收盤價 */
const DATA = ['list', 'trades', 'ftrades', 'px', 'extra', 'gone', 'pledge', 'coll', 'margin', 'watch', 'alerts', 'next', 'est', 'docs'],
  PREF = ['rate', 'rateAuto', 'disc', 'maintRate', 'webhook', 'light', 'font', 'demo', 'log', 'mas'];
const persist = () => {
  try {
    const o = Object.fromEntries(DATA.concat(PREF).map((k) => [k, S[k]]));
    o.px = Object.fromEntries(Object.entries(S.px).filter(([k]) => !BOOK[k.replace(/^(TW|US|FUT)_/, '')]));
    localStorage.setItem(STORE + '.data', JSON.stringify(o));
    return true;
  } catch {
    return false;
  }
};
