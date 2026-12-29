/* more.js：資金成分、總經指標、新聞、設定、通知 */
V.capital = () => {
  const a = sum(),
    pl = add(S.pledge, (r) => +r.amt || 0),
    mg = add(S.margin, (r) => +r.amt || 0),
    cv = (c) => {
      const h = HOLD.find((x) => x.sym === c.sym);
      return h ? (h.val / h.sh) * (+c.sh || 0) : 0;
    },
    co = add(S.coll, cv),
    pi = add(S.pledge, (r) => (r.amt * r.rate) / 100),
    mi = add(S.margin, (r) => (r.amt * r.rate) / 100),
    lv = (x) => (x < 130 ? '偏低' : x < 166 ? '注意' : '安全'),
    mx = Math.max(a.total, 1),
    w = (v, c) => `<i class="${c}" style="width:${Math.max(0, (v / mx) * 100)}%"></i>`;
  const row = (k, i, f) =>
    `<div class="lend">${f.map(([key, l, t, v, ro]) => `<label><span>${l}</span>${ro ? `<output class="num">${v}</output>` : `<input type="${t}" value="${esc(v)}"${t === 'number' ? ' min="0" step="any"' : ''} data-cap="${k}.${i}.${key}">`}</label>`).join('')}${act(`capdel:${k}:${i}`, ic('bin'), 'del', ' aria-label="刪除這筆"')}</div>`;
  const sec = (k, t, rows) =>
    `<fieldset class="steps"><legend>${t}</legend>${rows || '<p class="sub small">沒有資料</p>'}${act('capadd:' + k, '新增一筆', 'link small')}</fieldset>`;
  return frame(
    '資金成分',
    '',
    stats([
      ['總資產', n(a.total)],
      ['自有資金', n(a.own)],
      ['借款槓桿', a.own > 0 ? (a.total / a.own).toFixed(2) + ' 倍' : '—'],
      ['含期貨的整體槓桿', a.own > 0 ? (a.pos / a.own).toFixed(2) + ' 倍' : '—'],
      ['合計年利息', n(pi + mi)],
    ]) +
      `<div class="duo grow"><section class="pan fill"><div class="scroll" tabindex="0">${sec(
        'pledge',
        '質押借款',
        S.pledge
          .map((r, i) =>
            row('pledge', i, [
              ['amt', '借款金額', 'number', r.amt],
              ['rate', '年利率 %', 'number', r.rate],
              ['due', '到期日', 'date', r.due],
              ['', '年息', '', n((r.amt * r.rate) / 100), 1],
            ]),
          )
          .join(''),
      )}${sec(
        'coll',
        '擔保品',
        S.coll
          .map((r, i) =>
            row('coll', i, [
              ['sym', '股票代號', 'text', r.sym],
              ['sh', '擔保股數', 'number', r.sh],
              ['', '名稱', '', esc(HOLD.find((h) => h.sym === r.sym)?.name || '查無持股'), 1],
              ['', '擔保市值', '', n(cv(r)), 1],
            ]),
          )
          .join(''),
      )}${sec(
        'margin',
        '融資借款',
        S.margin
          .map((r, i) =>
            row('margin', i, [
              ['amt', '融資金額', 'number', r.amt],
              ['rate', '年利率 %', 'number', r.rate],
              ['', '年息', '', n((r.amt * r.rate) / 100), 1],
            ]),
          )
          .join(''),
      )}</div></section>
<section class="pan fill"><h2>資金組成</h2><div class="strip tall" aria-hidden="true">${w(a.own, 'own')}${w(pl, 'owe')}${w(mg, 'hatch')}</div><p class="small">自有 ${n(a.own)}　質押 ${n(pl)}（虛線）　融資 ${n(mg)}（斜線）</p><div class="kv one">${[
        ['質押維持率', pl && co ? `${((co / pl) * 100).toFixed(1)}%，${lv((co / pl) * 100)}` : pl ? '未設擔保品' : '—'],
        ['融資維持率', mg ? `${((STOCK / mg) * 100).toFixed(1)}%，${lv((STOCK / mg) * 100)}` : '—'],
        ['質押年利息', n(pi)],
        ['融資年利息', n(mi)],
      ]
        .map(([x, y]) => `<div><span class="sub">${x}</span><span class="num">${y}</span></div>`)
        .join(
          '',
        )}</div><p class="hintline">維持率 166% 以上標示安全，低於 130% 標示偏低。改動借款後，主畫面和我的資產的自有資金會一起變。</p></section></div>`,
  );
};
AFTER.capital = () =>
  document.querySelectorAll('[data-cap]').forEach(
    (i) =>
      (i.onchange = () => {
        const [k, j, f] = i.dataset.cap.split('.');
        S[k][j][f] = i.type === 'number' ? Math.max(0, +i.value) : i.value.trim().toUpperCase();
        render();
        $(`[data-cap="${i.dataset.cap}"]`)?.focus();
      }),
  );
ACT.capadd = (k) => {
  S[k].push(k === 'coll' ? { sym: '', sh: 0 } : { amt: 0, rate: 0, due: '' });
  render();
};
ACT.capdel = (k, i) => {
  S[k].splice(i, 1);
  render();
};

/* ── 總經 ── */
const MC = Object.fromEntries(
    [
      ['VIX', 'VIX 恐慌指數', ''],
      ['美債', '美國 10 年期公債殖利率', '%'],
      ['黃金', '黃金 ETF（GLD）', ' 美元'],
      ['原油', 'WTI 原油現貨', ' 美元'],
    ]
      .filter(([k]) => RD.idx[k])
      .map(([k, t, u]) => [k, [t, ...last2(RD.idx[k]).slice(0, 2), u, RD.idx[k].at(-1)[0]]]),
  ),
  T30 = last2(
    RD.idx.T30 || [
      ['', 0],
      ['', 0],
    ],
  ),
  MD = { '1M': 22, '3M': 64, '6M': 126, '1Y': 252, ALL: 9999 };
V.macro = () => {
  const k = S.macro,
    [name, cur, prev, u] = MC[k],
    y = RD.idx[k].slice(-252).map((x) => x[1]);
  return frame(
    '總經指標',
    `<span class="sub small">資料來源 FinMind</span>` + act('mref', ic('turn') + '更新', 'ghost ico'),
    `<div class="tiles four">${Object.entries(MC)
      .map(
        ([key, [nm, c, p, un, dt]]) =>
          `<button type="button" class="pan tile" data-act="macro:${key}" aria-pressed="${key === k}"><span class="sub">${nm}</span><b class="num">${n(c, 2)}${un}</b><span class="small">${sign(c - p, 2)}　${key === '美債' ? '' : signp((c / p - 1) * 100)}　<span class="sub">${md(dt)}</span></span></button>`,
      )
      .join('')}</div>` +
      `<section class="pan fill"><div class="head"><h2>${name}　<span class="sub small" id="macap"></span></h2>${seg('mrange', Object.keys(MD), S.mrange, '時間範圍')}</div><div class="res small">${k === '美債' ? `<span>10 年期 <b class="num">${n(cur, 2)}%</b></span><span>30 年期 <b class="num">${n(T30[0], 2)}%</b></span><span>利差（30 年減 10 年） <b class="num">${n(T30[0] - cur, 2)}%</b></span>` : `<span>近一年最高 <b class="num">${n(Math.max(...y), 2)}</b></span><span>近一年最低 <b class="num">${n(Math.min(...y), 2)}</b></span>${k === 'VIX' ? '<span class="sub">低於 20 平靜，20 到 30 波動上升，高於 30 高度恐慌，高於 40 極端恐慌</span>' : ''}`}</div><div class="plot" id="mplot"></div></section>`,
  );
};
AFTER.macro = () => {
  const k = S.macro,
    u = MC[k][3],
    h = RD.idx[k].slice(-MD[S.mrange]);
  lineChart('#mplot', {
    labels: h.map((x) => x[0]),
    lines: [{ v: h.map((x) => x[1]) }],
    area: true,
    fmt: (x) => n(x, x < 1000 ? 2 : 0),
    label: MC[k][0],
    on: (i) => ($('#macap').textContent = i == null ? `最新 ${h.at(-1)[0]}` : `${h[i][0]}　${n(h[i][1], 2)}${u}`),
  });
};
ACT.macro = (v) => {
  S.macro = v;
  render();
};
ACT.mrange = (v) => {
  S.mrange = v;
  render();
};
ACT.mref = again;

/* ── 新聞：真實新聞標題，點了會開原始網頁。時間由 UTC 換成台灣時間 ── */
const nt = (t) => {
  const d = new Date(Date.parse(t.replace(' ', 'T') + ':00Z') + 288e5).toISOString();
  return md(d.slice(0, 10)) + ' ' + d.slice(11, 16);
};
V.news = () => {
  const l = HOLD;
  if (!l.some((h) => h.sym === S.news)) S.news = l[0]?.sym;
  const h = l.find((x) => x.sym === S.news),
    N = RD.news[h?.sym] || [];
  if (h?.mk === 'TW' && !RD.news[h.sym]) lazy('news' + h.sym, needNews(h.sym));
  return frame(
    '新聞',
    act('nref', ic('turn') + '重新整理', 'ghost ico'),
    h
      ? `<div class="split"><section class="pan fill"><h2>持股</h2><div class="scroll">${l.map((x) => act('news:' + x.sym, `${esc(x.sym)}　${esc(x.name)}`, 'pick hit', ` aria-pressed="${x.sym === h.sym}"`)).join('')}</div></section><section class="pan fill"><div class="head"><h2>${esc(h.name)}　<span class="sub small">${h.sym}　${h.mk}</span></h2><span class="sub small">最近三天的新聞標題，由 FinMind 彙整</span></div><div class="scroll" tabindex="0">${N.length ? `<ul class="feed">${N.map(([t, src, ti, u]) => `<li><a class="cover" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(ti)}，在新分頁打開"></a><b>${esc(ti)}</b><span class="sub small">${esc(src)}　${nt(t)}</span></li>`).join('')}</ul>` : `<p class="none">${h.mk === 'US' ? 'FinMind 沒有提供美股新聞' : RD.news[h.sym] ? '最近三天沒有新聞' : '讀取中'}</p>`}</div></section></div>`
      : '<section class="pan"><p class="none">沒有持股，所以沒有相關新聞</p></section>',
  );
};
ACT.news = (v) => {
  S.news = v;
  render();
};
ACT.nref = again;

/* ── 通知 ── */
V.notices = () =>
  frame(
    '通知',
    S.log.length ? act('nclear', '清除全部', 'ghost') : '',
    `<section class="pan fill"><div class="scroll" tabindex="0">${S.log.length ? `<ul class="feed">${S.log.map((l) => `<li class="row1"><span class="sub num">${esc(l.t)}</span><span>${esc(l.m)}</span></li>`).join('')}</ul>` : '<p class="none">目前沒有通知</p>'}</div></section>`,
  );
ACT.nclear = () => {
  S.log = [];
  render();
  toast('通知已清除');
};

/* ── 設定 ── */
const FS = { 小: 0.92, 中: 1, 大: 1.1 };
const look = () => {
  document.documentElement.classList.toggle('light', S.light);
  $('#view').style.zoom = S.font;
};
V.settings = () => {
  const r = (t, d, c) => `<div class="set"><div><b>${t}</b><span class="sub small">${d}</span></div><div class="tools">${c}</div></div>`,
    i = (id, v, l, x = '') => `<input id="${id}" class="mini" type="number" step="any" min="0" value="${v}" aria-label="${l}">${x}`;
  return frame(
    '設定',
    '',
    `<div class="duo even grow"><section class="pan fill"><div class="scroll">${r('深色／淺色', '整個介面一起切換', seg('light', ['深色', '淺色'], S.light ? '淺色' : '深色', '介面顏色'))}${r(
      '字的大小',
      '調整所有頁面的文字',
      seg(
        'font',
        Object.keys(FS),
        Object.keys(FS).find((k) => FS[k] === S.font),
        '字的大小',
      ),
    )}${r('手續費折扣', `台股買賣手續費，目前 ${((0.1425 * S.disc) / 10).toFixed(4)}%`, i('s-disc', S.disc, '手續費折扣', '<span>折</span>') + act('sdisc', '儲存', 'ghost'))}${r('美元匯率', S.rateAuto ? '自動使用最新的即期匯率中間價' : '使用你自己填的匯率', i('s-rate', S.rate, '美元匯率') + act('srate', '儲存', 'ghost') + (S.rateAuto ? '' : act('srauto', '改回自動', 'ghost')))}${r('維持保證金比率', '期貨保證金狀態用這個比率計算', i('s-maint', S.maintRate, '維持保證金比率', '<span>%</span>') + act('smaint', '儲存', 'ghost'))}${r('Discord 通知網址', HOOK.test(S.webhook) ? '已設定。只存在這個瀏覽器，不會放進備份' : '到價提醒會發到這裡，只存在這個瀏覽器', '<input id="s-hook" class="mini wide" type="password" placeholder="貼上 Webhook 網址" aria-label="Discord 通知網址" autocomplete="off">' + act('shook', '儲存', 'ghost') + (S.webhook ? act('shtest', '測試', 'ghost') : ''))}</div></section><section class="pan fill"><div class="scroll">${r('股價更新', SRC, act('fetch', '立即更新', 'ghost'))}${r('匯出備份', '下載成檔案。資料只在這個瀏覽器，請定期備份', act('sexport', '匯出', 'ghost'))}${r('匯入備份', '從備份還原，會覆蓋目前資料', act('simport', '匯入', 'ghost'))}${r(S.demo ? '開始記自己的資料' : '清除所有資料', S.demo ? '清除示範交易，從空白開始' : '刪除交易、資金、期貨等紀錄，設定會保留', act('sclear', '清除', 'ghost'))}${r('示範資料', '換回一開始的示範交易', act('sreset', '恢復', 'ghost'))}${r('清除行情快取', '數字怪怪的或載入變慢時使用，不會動到你的交易', act('scache', '清除', 'ghost'))}${r('版本', `v3.0　${SRC}`, '')}</div></section></div>`,
  );
};
ACT.light = (v) => {
  S.light = v === '淺色';
  render();
};
ACT.font = (v) => {
  S.font = FS[v];
  render();
};
const setNum = (id, k, lo, hi, msg) => {
  const v = numv(id);
  if (!(v >= lo && v <= hi)) return toast(`請輸入 ${lo} 到 ${hi} 之間的數字`);
  S[k] = v;
  if (k === 'rate') S.rateAuto = false;
  render();
  note(msg(v));
};
ACT.srauto = () => {
  S.rateAuto = true;
  S.rate = FX0;
  render();
  toast(`匯率改回自動：${FX0}`);
};
ACT.shtest = async () => {
  if (await ping('投資儀表板測試通知')) toast('已送出，請看你的 Discord 頻道');
};
ACT.sdisc = () => setNum('s-disc', 'disc', 0.1, 10, (v) => `手續費折扣已儲存：${v} 折`);
ACT.srate = () => setNum('s-rate', 'rate', 1, 100, (v) => `匯率已儲存：1 美元 = ${v} 台幣`);
ACT.smaint = () => setNum('s-maint', 'maintRate', 1, 100, (v) => `維持保證金比率已儲存：${v}%`);
ACT.shook = () => {
  const v = val('s-hook');
  if (v && !HOOK.test(v)) return toast('網址格式不對，要像 https://discord.com/api/webhooks/…');
  S.webhook = v;
  render();
  toast(v ? '通知網址已儲存' : '通知網址已清除');
};
ACT.sexport = () => {
  const t = JSON.stringify(Object.fromEntries(DATA.concat('rate', 'rateAuto', 'disc', 'maintRate').map((k) => [k, S[k]])), null, 1),
    u = URL.createObjectURL(new Blob([t], { type: 'application/json' })),
    a = document.createElement('a');
  a.href = u;
  a.download = `投資儀表板備份_${TODAY}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 5e3);
  toast('備份已下載');
};
/* 匯入：逐項檢查，文字去掉會被當成網頁語法的符號 */
function readBackup(text) {
  const o = JSON.parse(text),
    str = (x) =>
      String(x)
        .slice(0, 80)
        .replace(/[<>"'&`]/g, ''),
    num = (x) => (Number.isFinite(+x) ? +x : 0),
    LIST = {
      list: ['id', 'amt'],
      trades: ['id', 'sh', 'price', 'fee', 'tax', 'adj', 'rate'],
      ftrades: ['id', 'lots', 'price', 'fee', 'tax'],
      extra: ['tw', 'us', 'cash', 'fut', 'other'],
      pledge: ['amt', 'rate'],
      coll: ['sh'],
      margin: ['amt', 'rate'],
      alerts: ['id', 'price'],
    },
    N = {};
  if (!Array.isArray(o.trades) || !Array.isArray(o.list) || !Array.isArray(o.ftrades)) throw 0;
  for (const [k, nums] of Object.entries(LIST))
    N[k] = (o[k] || [])
      .slice(0, 5000)
      .map((r) =>
        Object.fromEntries(Object.entries(r).map(([f, v]) => [str(f), nums.includes(f) ? num(v) : typeof v === 'boolean' ? v : str(v)])),
      );
  for (const k of ['gone', 'watch']) N[k] = (o[k] || []).slice(0, 5000).map(str);
  N.px = Object.fromEntries(
    Object.entries(o.px || {})
      .filter(([, v]) => +v > 0)
      .map(([k, v]) => [str(k), +v]),
  );
  N.est = Object.fromEntries(
    Object.entries(o.est || {}).map(([k, v]) => [
      str(k),
      [0, 1, 2].map((j) => [0, 1, 2].map((i) => (v?.[j]?.[i] === '' || v?.[j]?.[i] == null ? '' : num(v[j][i])))),
    ]),
  );
  N.docs = Object.fromEntries(Object.entries(o.docs || {}).map(([k, v]) => [str(k), String(v).slice(0, 20000)]));
  N.next = Math.max(num(o.next), 1, ...[...N.list, ...N.trades, ...N.ftrades, ...N.alerts].map((x) => x.id + 1));
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (
    N.trades.some((t) => !['TW', 'US'].includes(t.mk) || !['buy', 'sell'].includes(t.dir) || !(t.sh > 0) || !day.test(t.date)) ||
    N.ftrades.some((t) => !CT[t.ct] || !FAN[t.act] || !day.test(t.date)) ||
    N.list.some((t) => !['存入', '提取', '轉帳'].includes(t.kind) || !day.test(t.date))
  )
    throw 0;
  for (const [k, a, b] of [
    ['rate', 1, 100],
    ['disc', 0.1, 10],
    ['maintRate', 1, 100],
  ])
    if (+o[k] >= a && +o[k] <= b) N[k] = +o[k];
  N.rateAuto = o.rateAuto !== false;
  if (N.rateAuto) N.rate = FX0;
  return N;
}
ACT.simport = () => {
  box(
    `<h2>匯入備份</h2><p class="small sub">選擇之前下載的備份檔，會覆蓋目前的資料。</p><input id="xf" type="file" accept=".json,application/json" aria-label="備份檔"><textarea id="xt" aria-label="或貼上備份內容" placeholder="也可以直接貼上備份內容"></textarea><p id="xe" class="small"></p>`,
    () => {
      const old = S;
      try {
        const N = readBackup($('#xt').value);
        S = { ...S, ...N, demo: false, ap: null };
        recalc();
        series();
        if (!isFinite(sum().total)) throw 0;
      } catch {
        S = old;
        recalc();
        $('#xe').textContent = '內容不正確，請確認是這個網頁下載的備份檔';
        return false;
      }
      if (!persist()) {
        S = old;
        recalc();
        $('#xe').textContent = '瀏覽器存不下，請檢查儲存空間';
        return false;
      }
      location.hash = 'home';
      location.reload();
    },
    '匯入',
  );
  $('#xf').onchange = async (e) => {
    const f = e.target.files[0];
    if (f) $('#xt').value = await f.text();
  };
};
ACT.sclear = () =>
  ask(
    '要清除所有資料嗎？交易、資金、期貨和提醒都會刪除，不能復原。',
    () =>
      ask(
        '再確認一次：真的要全部清除嗎？',
        () => {
          S = {
            ...S,
            list: [],
            trades: [],
            ftrades: [],
            px: {},
            extra: [],
            gone: [],
            pledge: [],
            coll: [],
            margin: [],
            watch: [],
            alerts: [],
            log: [],
            est: {},
            docs: {},
            ap: null,
            demo: false,
          };
          render();
          toast('已清空，可以從「資金異動」存入第一筆錢開始');
        },
        '全部清除',
      ),
    '清除',
  );
ACT.sreset = () => {
  const go = () => {
    S = { ...S, ...seed(), rate: FX0, rateAuto: true, disc: 6, maintRate: 10.35, ap: null, bp: null, br: null, demo: true };
    persist();
    location.reload();
  };
  S.demo ? go() : ask('換成示範資料後，你自己的紀錄會被覆蓋。請先匯出備份。要繼續嗎？', go, '換成示範資料');
};
ACT.scache = () => {
  persist();
  db.then((d) => d?.close());
  const r = indexedDB.deleteDatabase(STORE);
  r.onsuccess = r.onerror = r.onblocked = () => location.reload();
};
