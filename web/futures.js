/* futures.js：期貨交易紀錄、損益統計、警示系統、牛熊判斷、回測 */
const FA = [
    ['buy', '買進（建倉）'],
    ['add', '加碼'],
    ['reduce', '減碼'],
    ['sell', '賣出（平倉）'],
  ],
  FAN = { buy: '買進', add: '加碼', reduce: '減碼', sell: '賣出' };
const fForm = (p, t) =>
  `<div class="form">${fld(p + 'date', '日期', { t: 'date', v: t.date || TODAY })}${fld(p + 'sym', '標的', { v: t.sym, ph: '如 2330' })}${fld(p + 'ct', '合約類型', { opts: Object.entries(CT).map(([k, [l, m]]) => [k, `${l}（×${m}）`]), v: t.ct })}${fld(p + 'act', '操作', { opts: FA, v: t.act })}${fld(p + 'lots', '口數', { t: 'number', step: 1, v: t.lots })}${fld(p + 'price', '成交價／點數', { t: 'number', v: t.price })}${fld(p + 'fee', '手續費', { t: 'number', v: t.fee })}${fld(p + 'tax', '期交稅', { t: 'number', v: t.tax })}${fld(p + 'note', '備註（選填）', { v: t.note })}`;
const readF = (p, id) => ({
  id,
  date: val(p + 'date'),
  sym: val(p + 'sym').toUpperCase(),
  ct: val(p + 'ct'),
  act: val(p + 'act'),
  lots: numv(p + 'lots'),
  price: numv(p + 'price'),
  fee: numv(p + 'fee'),
  tax: numv(p + 'tax'),
  note: val(p + 'note'),
});
function badF(t, l) {
  if (!t.date || !t.sym || !(t.lots > 0) || !(t.price > 0)) return '請填日期、標的、口數和成交價';
  const s = simFut(l);
  if (s.short) return `${s.short.date} 的減碼口數超過當時持有`;
  if (run(S.list, SIM.flow.concat(s.flow)).bad) return '這筆虧損超過期貨專戶的現金，請先轉帳進去';
}
const wireF = (p, out) => {
  const c = () => {
    const g = numv(p + 'lots') * numv(p + 'price') * mult(val(p + 'ct'));
    out.innerHTML = g
      ? `合約總值 <b class="num">${n(g)}</b>　<span class="sub">費用合計 ${n(numv(p + 'fee') + numv(p + 'tax'))}</span>`
      : '';
  };
  document.querySelectorAll(`[id^="${p}"]`).forEach((i) => i.addEventListener('input', c));
  c();
};
V.ftrades = () =>
  frame(
    '期貨交易紀錄',
    '',
    `<section class="pan"><form id="fform">${fForm('f-', {})}<button class="cta">新增</button></div></form><div id="hint" aria-live="polite"></div></section><section class="pan fill"><div class="head"><h2>交易紀錄</h2>${dates('ff', S.ff)}</div>${table(
      ['日期', '標的', '合約', '操作', '>口數', '>成交價', '>合約總值', '>手續費', '>期交稅', '>損益', '備註', ''],
      inDates(S.ftrades, S.ff).map((t) => [
        t.date,
        `<b>${esc(t.sym)}</b>`,
        CT[t.ct][0],
        FAN[t.act],
        n(t.lots),
        n(t.price, 2),
        n(t.lots * t.price * mult(t.ct)),
        n(t.fee),
        n(t.tax),
        FSIM.pnl[t.id] == null ? '—' : sign(FSIM.pnl[t.id]),
        esc(t.note) || '—',
        icons([`fedit:${t.id}`, 'pen', '編輯'], [`fdel:${t.id}`, 'bin', '刪除']),
      ]),
      { label: '期貨交易紀錄', none: '這段期間沒有交易紀錄' },
    )}</section>`,
  );
AFTER.ftrades = () => {
  wireF('f-', $('#hint'));
  $('#fform').onsubmit = async (e) => {
    e.preventDefault();
    const k = val('f-sym').toUpperCase();
    if (/^\d{4}/.test(k)) await need('TW', k);
    if (!$('#f-sym')) return;
    const t = readF('f-', S.next),
      l = S.ftrades.concat(t),
      b = badF(t, l);
    if (b) return void ($('#hint').textContent = b);
    S.ftrades = l;
    S.next++;
    render();
    note(`已新增期貨${FAN[t.act]} ${t.sym} ${n(t.lots)} 口`);
  };
};
ACT.ff = () => setDates('ff');
ACT.fedit = (id) => {
  const t = S.ftrades.find((x) => x.id == id);
  box(`<h2>編輯期貨交易</h2>${fForm('g-', t)}</div><p id="ehint" class="small"></p>`, () => {
    const x = readF('g-', t.id),
      l = S.ftrades.map((o) => (o === t ? x : o)),
      b = badF(x, l);
    if (b) {
      $('#ehint').textContent = b;
      return false;
    }
    S.ftrades = l;
    render();
    toast('交易已更新');
  });
  wireF('g-', $('#ehint'));
};
ACT.fdel = (id) => {
  const t = S.ftrades.find((x) => x.id == id);
  ask(
    `要刪除 ${t.date} ${esc(t.sym)} 的${FAN[t.act]}紀錄嗎？`,
    () => {
      const l = S.ftrades.filter((x) => x !== t),
        s = simFut(l);
      if (s.short) return toast('不能刪：後面減碼的口數會超過持有');
      if (run(S.list, SIM.flow.concat(s.flow)).bad) return toast('不能刪：期貨專戶的現金會變成負數');
      S.ftrades = l;
      render();
      toast('交易已刪除');
    },
    '刪除',
  );
};

/* ── 損益統計 ── */
V.fstats = () => {
  const u = add(FPOS, (h) => h.net),
    syms = [...new Set(S.ftrades.map((t) => t.sym))];
  return frame(
    '期貨損益統計',
    '',
    stats([
      ['已實現損益', signed(FREAL), tone(FREAL)],
      ['未實現損益', signed(u), tone(u)],
      ['總損益', signed(FREAL + u), tone(FREAL + u)],
      ['交易次數', S.ftrades.length + ' 筆'],
      ['持倉標的', new Set(FPOS.map((p) => p.sym)).size + ' 個'],
    ]) +
      `<div class="duo even grow"><section class="pan fill"><h2>各標的損益</h2>${table(
        ['標的', '>已實現', '>未實現', '>合計', '>筆數'],
        syms.map((s) => {
          const r = add(
              FSIM.all.filter((h) => h.sym === s),
              (h) => h.real,
            ),
            x = add(
              FPOS.filter((h) => h.sym === s),
              (h) => h.net,
            );
          return [`<b>${esc(s)}</b>`, sign(r), sign(x), sign(r + x), S.ftrades.filter((t) => t.sym === s).length];
        }),
        { none: '還沒有交易紀錄' },
      )}</section><section class="pan fill"><h2>最近 10 筆交易</h2>${table(
        ['日期', '標的', '操作', '>口數', '>成交價', '>損益'],
        S.ftrades
          .slice()
          .sort((a, b) => -byDate(a, b))
          .slice(0, 10)
          .map((t) => [t.date, esc(t.sym), FAN[t.act], n(t.lots), n(t.price, 2), FSIM.pnl[t.id] == null ? '—' : sign(FSIM.pnl[t.id])]),
      )}</section></div><p class="hintline">未實現損益已先扣掉出場手續費（每口 60 元）和期交稅（十萬分之二），所以會比專戶顯示的未平倉損益少一點。</p>`,
  );
};

/* ── 牛熊判斷：和原程式同一套條件 ── */
const BB = ['S&P 500', '那斯達克', '費城半導體', '台股加權'].map((name) => {
  const c = RD.idx[name].slice(-200).map((x) => x[1]),
    avg = (k) => add(c.slice(-k), (x) => x) / k,
    p = c.at(-1),
    hi = Math.max(...c),
    a = avg(50),
    b = avg(200),
    drop = (p / hi - 1) * 100,
    why = [];
  if (drop <= -20) why.push(`距高點跌 ${Math.abs(drop).toFixed(1)}%`);
  if (a < b) why.push('50 日均線低於 200 日均線');
  return { name, p, hi, a, b, drop, why, bear: why.length > 0 };
});
const bears = BB.filter((x) => x.bear).length,
  isBear = bears >= 2;
V.bullbear = () =>
  frame(
    '牛熊判斷',
    `<span class="sub small">${SRC}</span>` + act('bbref', ic('turn') + '重新整理', 'ghost ico'),
    `<section class="pan head"><div><span class="n1" style="font-family:inherit">${isBear ? '熊市' : '牛市'}</span></div><div class="r"><div>4 個指數有 ${bears} 個走空，建議採用${isBear ? '保守' : '積極'}策略</div><div class="sub small">2 個以上走空就算熊市。走空條件：距 200 日高點跌 20% 以上，或 50 日均線低於 200 日均線</div></div></section><div class="tiles two">${BB.map((x) => `<section class="pan"><div class="head"><h2>${esc(x.name)}</h2><b>${x.bear ? '走空' : '多頭'}</b></div><div class="kv"><div><span class="sub">目前</span><span class="num">${n(x.p, 2)}</span></div><div><span class="sub">200 日高點</span><span class="num">${n(x.hi, 1)}</span></div><div><span class="sub">距高點</span>${signp(x.drop, 1)}</div><div><span class="sub">50 日／200 日</span><span class="num">${n(x.a)}／${n(x.b)}</span></div></div><p class="small ${x.bear ? '' : 'sub'}">${x.bear ? '觸發：' + x.why.join('、') : '沒有觸發走空條件'}</p></section>`).join('')}</div>`,
  );
ACT.bbref = () => again();

/* ── 階梯條件的輸入表，警示和回測共用 ── */
const steps = (root, key, title, cols, rows) =>
  `<fieldset class="steps"><legend>${title}</legend>${rows.map((r, i) => `<div style="--k:${cols.length}">${cols.map((c, j) => `<label><span>${c}</span><input type="number" min="0" step="any" value="${r[j]}" data-step="${root}.${key}.${i}.${j}"></label>`).join('')}${act(`stepdel:${root}:${key}:${i}`, ic('bin'), 'del', ' aria-label="刪除這一階"')}</div>`).join('') || '<p class="sub small">沒有條件，這項不啟用</p>'}${rows.length < 10 ? act(`stepadd:${root}:${key}:${cols.length}`, '新增一階', 'link small') : ''}</fieldset>`;
const CUT = ['跌幅 %', '減碼 %'],
  ADD = ['距季線 %', '加碼 %', '間隔天'],
  HB = ['乖離 %', '減碼 %', '間隔天'];
const baseSteps = () => ({
  bullCut: [
    [8, 20],
    [16, 50],
    [24, 100],
  ],
  bullAdd: [
    [5, 20, 15],
    [10, 20, 15],
    [15, 20, 15],
  ],
  bullHb: [
    [25, 40, 20],
    [35, 50, 10],
  ],
  bearCut: [
    [10, 30],
    [20, 50],
    [30, 100],
  ],
  bearAdd: [],
  bearHb: [
    [20, 50, 20],
    [30, 60, 10],
  ],
});
const wireSteps = () =>
  document.querySelectorAll('[data-step]').forEach(
    (i) =>
      (i.oninput = () => {
        const [r, k, a, b] = i.dataset.step.split('.');
        S[r][k][a][b] = +i.value;
      }),
  );
ACT.stepdel = (r, k, i) => {
  keep();
  S[r][k].splice(i, 1);
  render();
};
ACT.stepadd = (r, k, c) => {
  keep();
  S[r][k].push(
    Array(+c)
      .fill(0)
      .map((_, j) => (j === 2 ? 15 : 10)),
  );
  render();
};
let keep = () => {};

/* ── 警示系統：規則取自原程式（al.js），現金與部位自動帶入期貨專戶 ── */
const apNew = () => {
  const p = FPOS.find((h) => h.ct.endsWith('stock')),
    a = sum();
  return {
    ...baseSteps(),
    alLots: p?.lots ?? 0,
    alAvgCost: Math.round(p?.avg ?? 0),
    alCash: Math.round(a.fut),
    alPrice: p?.price ?? quote('TW', '2330').price,
    alLotSize: p?.u ?? 2000,
    alMaintRate: S.maintRate,
    alCutProtect: 15,
    alPureProfit: 10,
    alExemptDays: 30,
    alBullLev: 2.5,
    alBearLev: 1,
    alDelev1Threshold: 20,
    alDelev2Days: 20,
    alDelev2Range: 20,
    tab: '訊號',
    sym: RD.px[p?.sym]?.mk === 'TW' ? p.sym : '2330',
  };
};
const AF = [
    ['alLots', '口數'],
    ['alAvgCost', '均成本'],
    ['alCash', '帳戶現金'],
    ['alPrice', '今日股價'],
  ],
  AG = [
    ['alLotSize', '每口股數'],
    ['alMaintRate', '維持保證金 %'],
    ['alCutProtect', '均成本保護 %'],
    ['alPureProfit', '純利撥入 %'],
    ['alExemptDays', '建倉豁免期（天）'],
    ['alBullLev', '牛市槓桿上限'],
    ['alBearLev', '熊市槓桿上限'],
    ['alDelev1Threshold', '去槓桿一：跌破季線 %'],
    ['alDelev2Days', '去槓桿二：觀察天數'],
    ['alDelev2Range', '去槓桿二：區間 %'],
  ];
const f2 = (l, ks) => l.map((r) => Object.fromEntries(ks.map((k, i) => [k, k === 'interval' ? r[i] : r[i] / 100])));
function alGo() {
  const p = S.ap,
    h = stockHist(p.sym),
    m = maOf(h, 60),
    q = {
      ...p,
      bear: isBear,
      pd: h.map((x, i) => ({ ...x, ma: m[i] })),
      alBullCut: f2(p.bullCut, ['drop', 'pct']),
      alBearCut: f2(p.bearCut, ['drop', 'pct']),
      alBullAdd: f2(p.bullAdd, ['bias', 'pct', 'interval']),
      alBullHb: f2(p.bullHb, ['trigger', 'pct', 'interval']),
      alBearHb: f2(p.bearHb, ['trigger', 'pct', 'interval']),
    };
  return alRun(q);
}
function settle() {
  for (let k = 0; k < 2; k++) {
    let c = 0;
    for (let d = 1; d <= 31; d++) {
      const t = new Date(2026, 11 + k, d);
      if (t.getDay() === 3 && ++c === 3) {
        const diff = Math.round((t - new Date(2026, 11, 30)) / 864e5);
        if (diff >= 0) return `下次結算日 ${t.getMonth() + 1}/${t.getDate()}，還有 ${diff} 天${diff <= 2 ? '，請準備轉倉' : ''}`;
        break;
      }
    }
  }
  return '';
}
const SIG = { red: '要處理', yellow: '注意', green: '正常', gray: '觀望' };
V.falert = () => {
  S.ap ??= apNew();
  const p = S.ap,
    r = p.tab === '訊號' ? alGo() : null;
  const inp = (l) => `<div class="form tight">${l.map(([k, t]) => fld('p-' + k, t, { t: 'number', v: p[k] })).join('')}</div>`;
  const right = `<span class="sub small">${settle()}</span>${seg('altab', ['訊號', '策略參數'], p.tab, '內容')}`;
  if (p.tab === '策略參數')
    return frame(
      '警示系統',
      right,
      `<section class="pan fill"><div class="scroll" tabindex="0">${inp(AG)}<div class="duo even" style="margin-top:12px"><div><h2>牛市策略</h2>${steps('ap', 'bullCut', '跌幅減碼', CUT, p.bullCut)}${steps('ap', 'bullAdd', '加碼', ADD, p.bullAdd)}${steps('ap', 'bullHb', '高乖離減碼', HB, p.bullHb)}</div><div><h2>熊市策略</h2>${steps('ap', 'bearCut', '跌幅減碼', CUT, p.bearCut)}${steps('ap', 'bearHb', '高乖離減碼', HB, p.bearHb)}</div></div></div></section>`,
    );
  const o = { red: 0, yellow: 1, green: 2, gray: 3 },
    rk = (s) => (s.color === 'green' && ['add', 'build'].includes(s.id) ? 0.5 : o[s.color]);
  return frame(
    '警示系統',
    right,
    `<section class="pan"><div class="form">${fld('p-sym', '標的', {
      opts: Object.keys(RD.px)
        .filter((k) => RD.px[k].mk === 'TW')
        .map((k) => [k, k + ' ' + RD.px[k].n]),
      v: p.sym,
    })}${AF.map(([k, t]) => fld('p-' + k, t, { t: 'number', v: p[k] })).join('')}<button type="button" class="ghost" data-act="alauto">帶入目前部位</button></div></section>${
      r.error
        ? `<section class="pan"><p class="none">${r.error}</p></section>`
        : stats([
            ['牛熊狀態', isBear ? '熊市' : '牛市'],
            ['季線（60 日）', r.ma ? n(r.ma) : '—'],
            ['距季線', r.biasFromMA == null ? '—' : pct(r.biasFromMA * 100, 1), tone(r.biasFromMA)],
            ['浮動損益', signed(r.floatPnl), tone(r.floatPnl)],
            ['實質槓桿', r.leverage.toFixed(2) + ' 倍'],
            ['保證金倍數', r.safeRatio > 99 ? '—' : r.safeRatio.toFixed(1) + ' 倍'],
          ]) +
          `<section class="pan fill"><div class="scroll" tabindex="0"><ul class="sig">${r.signals
            .slice()
            .sort((a, b) => rk(a) - rk(b))
            .map(
              (s) =>
                `<li class="${s.color === 'green' && ['add', 'build'].includes(s.id) ? 'yellow' : s.color}"><b>${s.color === 'green' && ['add', 'build'].includes(s.id) ? '可操作' : SIG[s.color]}</b><div><h2>${esc(s.title.trim())}</h2><p>${esc(s.action.trim())}</p><p class="sub small">${esc(s.status.trim())}</p></div><p class="sub small pre">${esc(s.detail)}</p></li>`,
            )
            .join('')}</ul></div></section>`
    }`,
  );
};
AFTER.falert = () => {
  wireSteps();
  document.querySelectorAll('[id^="p-"]').forEach(
    (i) =>
      (i.onchange = () => {
        const k = i.id.slice(2);
        S.ap[k] = k === 'sym' ? i.value : +i.value;
        if (k === 'sym') S.ap.alPrice = quote('TW', i.value).price;
        if (S.ap.tab === '訊號') {
          render();
          $('#' + i.id)?.focus();
        }
      }),
  );
};
ACT.altab = (v) => {
  S.ap.tab = v;
  render();
};
ACT.alauto = () => {
  const k = S.ap,
    x = apNew();
  S.ap = { ...k, sym: x.sym, alLots: x.alLots, alAvgCost: x.alAvgCost, alCash: x.alCash, alPrice: x.alPrice, alLotSize: x.alLotSize };
  render();
  toast('已帶入期貨專戶目前的部位和金額');
};

/* ── 回測：計算核心取自原程式（bt.js），價格是台積電真實收盤價（還原除權息） ── */
const bpNew = () => ({
  ...baseSteps(),
  ct: 'big',
  capital: 6000000,
  initLots: 1,
  taxRate: 2,
  initMarginRate: 13.5,
  maintMarginRate: 10.35,
  startDate: '',
  endDate: '',
  ddThreshold: 20,
  pureProfitPct: 10,
  exemptDays: 30,
  bullLeverageLimit: 3,
  bearLeverageLimit: 1,
  delev1: [[20]],
  delev2: [[20, 20]],
});
const BF = [
  ['capital', '初始本金'],
  ['initLots', '初始口數'],
  ['taxRate', '期交稅（十萬分之）'],
  ['initMarginRate', '原始保證金 %'],
  ['maintMarginRate', '維持保證金 %'],
  ['startDate', '起始日期', 'date'],
  ['endDate', '結束日期', 'date'],
  ['ddThreshold', '回撤門檻 %'],
  ['pureProfitPct', '純利撥入 %'],
  ['exemptDays', '建倉豁免期（天）'],
  ['bullLeverageLimit', '牛市槓桿上限'],
  ['bearLeverageLimit', '熊市槓桿上限'],
];
/* 每天的牛熊狀態，和原程式相同：A 四個指數有兩個以上走空，B 台股加權跌破 200 日均線 */
let BTD;
const btData = () =>
  (BTD ??= (() => {
    const d = adjusted(RD.long),
      K = ['S&P 500', '那斯達克', '費城半導體', '台股加權'].map((k) => {
        const h = RD.long.idx[k],
          c = [0];
        h.forEach((x, i) => c.push(c[i] + x[1]));
        return { h, c };
      }),
      bb = {};
    for (const x of d) {
      let cnt = 0,
        B = false;
      K.forEach(({ h, c }, j) => {
        const i = at(h, x.date);
        if (i < 49) return;
        const L = Math.min(200, i + 1),
          p = h[i][1];
        let hi = 0;
        for (let k = i - L + 1; k <= i; k++) hi = Math.max(hi, h[k][1]);
        const a = (c[i + 1] - c[i - 49]) / 50,
          b = i >= 199 ? (c[i + 1] - c[i - 199]) / 200 : null;
        if (p / hi - 1 <= -0.2 || (b && a < b)) cnt++;
        if (j === 3 && b && p < b) B = true;
      });
      const t = cnt >= 2 ? 'A' : B ? 'B' : null;
      bb[x.date] = { state: t ? 'bear' : 'bull', trigger: t };
    }
    return { d, bb };
  })());
function btGo() {
  const p = S.bp,
    { d, bb } = btData(),
    big = p.ct === 'big',
    srt = (l, s) => l.sort((a, b) => s * (a.trigger - b.trigger)),
    A = (l) =>
      srt(
        f2(
          l.filter((r) => r[1] > 0),
          ['trigger', 'pct', 'interval'],
        ),
        -1,
      ),
    C = (l) =>
      srt(
        f2(
          l.filter((r) => r[0] > 0 && r[1] > 0),
          ['trigger', 'pct'],
        ),
        1,
      ),
    Hh = (l) =>
      srt(
        f2(
          l.filter((r) => r[0] > 0 && r[1] > 0),
          ['trigger', 'pct', 'interval'],
        ),
        1,
      );
  return btRun(d, {
    ...p,
    lotSize: big ? 2000 : 100,
    feePerLot: big ? 60 : 30,
    bullCut: C(p.bullCut),
    bearCut: C(p.bearCut),
    bullAdd: A(p.bullAdd),
    bearAdd: A(p.bearAdd),
    bullHb: Hh(p.bullHb),
    bearHb: Hh(p.bearHb),
    delev1: p.delev1.filter((r) => r[0] > 0).map((r) => ({ threshold: r[0] / 100 })),
    delev2: p.delev2.filter((r) => r[0] > 0 && r[1] > 0).map((r) => ({ days: Math.round(r[0]), range: r[1] / 100 })),
    bb,
  });
}
const ACN = { BUY: '建倉', ADD: '加碼', REDUCE: '減碼', SELL: '平倉', MARGIN: '追繳' };
V.backtest = () => {
  if (!RD.long) {
    lazy('long', needLong());
    return frame('回測', '', '<section class="pan"><p class="none">正在讀取台積電和四個指數 2018 年起的歷史收盤價</p></section>');
  }
  S.bp ??= bpNew();
  const p = S.bp,
    tabs = ['參數', '結果', '操作紀錄'],
    right = seg('btab', tabs, S.btab, '內容') + act('btrun', '執行回測', 'cta');
  if (S.btab === '參數')
    return frame(
      '回測',
      right,
      `<section class="pan fill"><div class="scroll" tabindex="0"><div class="form tight">${fld('b-ct', '合約類型', {
        opts: [
          ['big', '大股期（每口 2000 股，手續費 60）'],
          ['small', '小股期（每口 100 股，手續費 30）'],
        ],
        v: p.ct,
      })}${BF.map(([k, t, ty]) => fld('b-' + k, t, { t: ty || 'number', v: p[k] })).join('')}</div><div class="duo even" style="margin-top:12px"><div><h2>牛市策略</h2>${steps('bp', 'bullCut', '跌幅減碼', CUT, p.bullCut)}${steps('bp', 'bullAdd', '加碼', ADD, p.bullAdd)}${steps('bp', 'bullHb', '高乖離減碼', HB, p.bullHb)}${steps('bp', 'delev1', '去槓桿一：跌破季線就減到 1 倍', ['跌破季線 %'], p.delev1)}</div><div><h2>熊市策略</h2>${steps('bp', 'bearCut', '跌幅減碼', CUT, p.bearCut)}${steps('bp', 'bearAdd', '加碼', ADD, p.bearAdd)}${steps('bp', 'bearHb', '高乖離減碼', HB, p.bearHb)}${steps('bp', 'delev2', '去槓桿二：在季線下方太久', ['觀察天數', '區間 %'], p.delev2)}</div></div></div></section>`,
    );
  const r = S.br ? btGo() : null;
  if (!r || r.error)
    return frame(
      '回測',
      right,
      `<section class="pan"><p class="none">${r?.error || '還沒有執行回測。設定好參數後，按右上角的「執行回測」。'}</p></section>`,
    );
  if (S.btab === '操作紀錄')
    return frame(
      '回測',
      right,
      `<section class="pan fill"><h2>操作紀錄　<span class="sub small">${r.trades.filter((t) => t.action !== 'MARGIN').length} 筆</span></h2>${table(
        ['日期', '操作', '>股價', '>均成本', '>持倉', '>損益', '>槓桿', '>現金餘額', '>純利餘額', '>安全倍數', '說明'],
        r.trades.map((t) => [
          t.date,
          ACN[t.action],
          n(t.price),
          t.avgCost ? n(t.avgCost) : '—',
          t.lots + ' 口',
          t.pnl === undefined ? '—' : `<span class="${tone(t.pnl)}">${t.pnl >= 0 ? '+' : ''}${btFmt(t.pnl)}</span>`,
          t.lev.toFixed(2),
          btFmt(t.equity),
          t.pureProfitSnap > 0 ? btFmt(t.pureProfitSnap) : '—',
          t.maint > 0 ? (t.equity / t.maint).toFixed(1) : '—',
          `<span class="small">${esc(t.note.trim())}</span>`,
        ]),
        { none: '這段期間沒有任何操作' },
      )}</section>`,
    );
  const cl = r.trades.filter((t) => (t.action === 'REDUCE' || t.action === 'SELL') && t.pnl !== undefined),
    win = cl.filter((t) => t.pnl > 0),
    los = cl.filter((t) => t.pnl < 0),
    gp = add(win, (t) => t.pnl),
    gl = Math.abs(add(los, (t) => t.pnl)),
    dd = r.maxDrawdown * r.capital0,
    ds = r.drawdownEvents.slice().sort((a, b) => b.depth - a.depth),
    g = r.finalEquity - r.capital0,
    mx = Math.max(...r.yearlyReturns.map((y) => Math.abs(y.ret)), 0.01);
  const pl = gl && win.length ? gp / win.length / (gl / los.length) : 0;
  return frame(
    '回測',
    right,
    stats([
      ['總報酬', pct(r.totalReturn * 100, 1), tone(r.totalReturn)],
      ['年化報酬', pct(r.cagr * 100, 1), tone(r.cagr)],
      ['最大回撤', '-' + (r.maxDrawdown * 100).toFixed(1) + '%', 'down'],
      ['追繳次數', r.marginCalls + ' 次'],
      ['期末淨值', btFmt(r.finalEquity)],
      ['已鎖定純利', btFmt(r.pureProfit)],
    ]) +
      `<div class="duo grow"><section class="pan fill"><h2>淨值曲線　<span class="sub small" id="bcap"></span></h2><div class="plot" id="beq"></div></section><section class="pan fill"><div class="scroll" tabindex="0"><h2>各年度報酬</h2><div class="years">${r.yearlyReturns.map((y) => `<div><span class="num">${y.year}</span><i style="width:${(Math.abs(y.ret) / mx) * 100}%;background:var(--${y.ret >= 0 ? 'up' : 'down'})"></i>${signp(y.ret * 100, 1)}</div>`).join('')}</div><h2 style="margin-top:10px">細節</h2><div class="kv one">${[
        ['獲利因子（毛利 ÷ 毛損）', gl ? (gp / gl).toFixed(2) : gp ? '沒有虧損' : '—'],
        ['勝率', cl.length ? ((win.length / cl.length) * 100).toFixed(1) + '%（' + win.length + ' 勝 ' + los.length + ' 敗）' : '—'],
        ['賺賠比', pl ? pl.toFixed(2) : '—'],
        ['風報比（淨利 ÷ 最大回撤）', dd ? (g / dd).toFixed(2) : '—'],
        ['期末持倉', `${r.lots} 口，槓桿 ${(r.finalEquity > 0 ? (r.lastPrice * r.lotSize * r.lots) / r.finalEquity : 0).toFixed(2)} 倍`],
        ['均成本／末日價', `${n(r.avgCost)}／${n(r.lastPrice)}`],
        ['操作次數', r.trades.filter((t) => t.action !== 'MARGIN').length + ' 筆'],
      ]
        .map(([a, b]) => `<div><span class="sub">${a}</span><span class="num">${b}</span></div>`)
        .join(
          '',
        )}</div><h2 style="margin-top:10px">回撤超過 ${p.ddThreshold}% 的時期</h2>${ds.length ? ds.map((e) => `<p class="small">${e.peakDate} 到 ${e.troughDate}，<span class="num down">-${(e.depth * 100).toFixed(1)}%</span>，${e.days} 天</p>`).join('') : '<p class="sub small">沒有</p>'}</div></section></div>`,
  );
};
AFTER.backtest = () => {
  if (!RD.long) return;
  wireSteps();
  document.querySelectorAll('[id^="b-"]').forEach(
    (i) =>
      (i.oninput = () => {
        const k = i.id.slice(2);
        S.bp[k] = i.type === 'number' ? +i.value : i.value;
      }),
  );
  const el = $('#beq');
  if (!el) return;
  const r = btGo(),
    q = r.equityCurve.filter((_, i, a) => i % 5 === 0 || i === a.length - 1);
  lineChart(el, {
    labels: q.map((x) => x.date),
    lines: [{ v: q.map((x) => x.equity) }],
    area: true,
    fmt: btFmt,
    label: '淨值曲線',
    on: (i) =>
      ($('#bcap').textContent =
        i == null ? '台積電 2018 年起的收盤價，已還原除權息' : `${q[i].date}　${btFmt(q[i].equity)}　${q[i].lots} 口`),
  });
};
ACT.btab = (v) => {
  S.btab = v;
  render();
};
ACT.btrun = () => {
  const r = btGo();
  if (r.error) return toast(r.error);
  S.br = true;
  S.btab = '結果';
  render();
  note(`回測完成：總報酬 ${pct(r.totalReturn * 100, 1)}`);
};
