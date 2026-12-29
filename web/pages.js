/* pages.js：市場總覽、期貨持有部位、資金異動（功能沿用上一版，套用新樣式） */
const R = ['1M', '3M', '6M', 'YTD', '1Y', '3Y'],
  DAYS = [31, 92, 183, Math.round((Date.parse(RD.tw) - Date.UTC(+RD.tw.slice(0, 4) - 1, 11, 31)) / 864e5), 365, 1095],
  cl = (p) => (p[0] === '-' ? 'down' : 'up'),
  IX = ['台股加權', '櫃買指數', 'S&P 500', '那斯達克', '費城半導體'];
let NP = 32;
const setNP = (ri) => (NP = Math.min(121, DAYS[ri] + 1));
/* 指數的累計漲跌：和期初那天的收盤比 */
const ret = (k, ri) => {
  const h = RD.idx[k],
    T1 = Date.parse(RD.tw),
    v = (i) => h[Math.max(0, at(h, new Date(T1 - DAYS[ri] * (1 - i / (NP - 1)) * 864e5).toISOString().slice(0, 10)))][1],
    b = v(0);
  return Array.from({ length: NP }, (_, i) => (v(i) / b - 1) * 100);
};
/* 我的部位直接用每日資產算，紀錄開始前是空的 */
function mine(ri) {
  const a = series(),
    out = [];
  let base = null;
  for (let i = 0; i < NP; i++) {
    const k = Math.round(a.length - 1 - DAYS[ri] * (1 - i / (NP - 1)));
    if (k < 0) {
      out.push(null);
      continue;
    }
    base ??= a[k].total || null;
    out.push(base ? (a[k].total / base - 1) * 100 : null);
  }
  return out;
}

V.market = () => {
  setNP(0);
  const a = sum(),
    m = mine(0)[NP - 1] ?? 0;
  return `<div class="stack"><div class="head"><h1>市場總覽　<span class="sub small">${SRC}</span></h1><button type="button" class="hit sub" id="refresh" style="display:flex;align-items:center;gap:8px;min-height:32px;padding:0 10px">${ic('turn')}重新整理</button></div>
<section class="pan quotes" aria-label="最近一日的指數">${Q.concat([[MINE, pct(m), n(a.total), '近 1 個月']])
    .map((q) => {
      const x = `<span class="nm small">${esc(q[0])}</span><b class="${cl(q[1])}">${q[1]}</b><span class="num small sub">${q[2]}　${q[3]}</span>`;
      return q[0] === MINE
        ? `<div class="q">${x}</div>`
        : `<button type="button" class="q hit" aria-pressed="${q[0] === S.sel}" data-sel="${esc(q[0])}">${x}</button>`;
    })
    .join('')}</section>
<section class="pan"><div class="head"><h2>走勢對比　<span class="sub small" id="mcap"></span></h2><div class="seg" role="group" aria-label="時間範圍">${R.map((r) => `<button type="button" data-range="${r}" aria-pressed="${r === S.range}">${r}</button>`).join('')}</div></div><div id="plot" style="margin-top:8px"></div></section></div>`;
};
AFTER.market = function plot() {
  const H = Math.max(230, Math.min(460, innerHeight - 308)),
    ri = R.indexOf(S.range),
    _ = setNP(ri),
    names = IX.concat(MINE);
  const D = names.map((k) => (k === MINE ? mine(ri) : ret(k, ri)));
  const all = D.flat().filter((v) => v != null),
    lo0 = Math.min(...all),
    hi0 = Math.max(...all),
    st = [1, 2, 5, 10, 20, 50].find((v) => (hi0 - lo0) / v <= 5) || 50,
    lo = Math.floor(lo0 / st) * st,
    hi = Math.ceil(hi0 / st) * st;
  const y = (v) => H - 8 - ((v - lo) / (hi - lo)) * (H - 16),
    ticks = [];
  for (let v = lo; v <= hi + 0.01; v += st) ticks.push(v);
  const lab = names.map((_, j) => ({ j, y: y(D[j][NP - 1] ?? 0) })).sort((a, b) => a.y - b.y);
  lab.forEach((l, i) => {
    if (i) l.y = Math.max(l.y, lab[i - 1].y + 21);
  });
  for (let i = lab.length - 1, m = H - 8; i >= 0; i--, m -= 21) lab[i].y = Math.min(lab[i].y, m);
  const ly = (j) => lab.find((l) => l.j === j).y,
    on = (k) => k === MINE || k === S.sel,
    order = names.map((k, j) => j).sort((a, b) => on(names[a]) - on(names[b]));
  const day = (t) => {
    const d = new Date(Date.parse(RD.tw + 'T00:00') - DAYS[ri] * (1 - t) * 864e5);
    return (DAYS[ri] > 300 ? d.getFullYear() + '/' : '') + (d.getMonth() + 1) + '/' + d.getDate();
  };
  const path = (v) => {
    let pen = false;
    return v
      .map((t, i) => {
        if (t == null) {
          pen = false;
          return '';
        }
        const c = (pen ? 'L' : 'M') + ((i / (NP - 1)) * 1000).toFixed(1) + ' ' + y(t).toFixed(1);
        pen = true;
        return c;
      })
      .join('');
  };
  $('#plot').innerHTML =
    `<div class="chart" style="--h:${H}px"><div class="yl num">${ticks.map((v) => `<span style="top:${y(v)}px">${pct(v, 0)}</span>`).join('')}</div><div id="area" style="touch-action:pan-y"><svg width="100%" height="${H}" viewBox="0 0 1000 ${H}" preserveAspectRatio="none" role="img" aria-label="各指數與我的部位走勢，數值列在右側">${ticks.map((v) => `<path d="M0 ${y(v)}H1000" stroke="var(--${v === 0 ? 'mute' : 'line'})" vector-effect="non-scaling-stroke"/>`).join('')}${order.map((j) => `<path d="${path(D[j])}" fill="none" stroke="var(--${on(names[j]) ? 'ink' : 'mute'})" stroke-width="${on(names[j]) ? 2.2 : 1.1}"${names[j] === MINE ? ' stroke-dasharray="6 4"' : ''} stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`).join('')}</svg><div class="cross" id="cross" hidden></div></div><svg viewBox="0 0 24 ${H}" preserveAspectRatio="none" width="100%" height="${H}" aria-hidden="true">${names.map((k, j) => `<path d="M0 ${y(D[j][NP - 1] ?? 0)}L18 ${ly(j)}" stroke="var(--${on(k) ? 'ink' : 'mute'})" fill="none"/>`).join('')}</svg><div class="en">${names.map((k, j) => `<div class="${on(k) ? 'hot' : ''}" style="top:${ly(j)}px"><span>${esc(k)}</span><span class="num" data-v="${j}"></span></div>`).join('')}</div></div><div class="dates num">${[0, 1 / 3, 2 / 3, 1].map((t) => `<span>${day(t)}</span>`).join('')}</div>`;
  const show = (i) => {
    document.querySelectorAll('[data-v]').forEach((e) => {
      const v = D[e.dataset.v][i ?? NP - 1];
      e.textContent = v == null ? '—' : pct(v, 1);
    });
    $('#mcap').textContent = i == null ? '實線是點選的指數，虛線是我的部位' : day(i / (NP - 1)) + ' 的累計漲跌';
    const c = $('#cross');
    c.hidden = i == null;
    if (i != null) c.style.left = (i / (NP - 1)) * 100 + '%';
  };
  const A = $('#area');
  A.onpointermove = (e) => {
    const b = A.getBoundingClientRect();
    show(Math.max(0, Math.min(NP - 1, Math.round(((e.clientX - b.left) / b.width) * (NP - 1)))));
  };
  A.onpointerleave = () => show();
  show();
};

V.futures = () => {
  const a = sum(),
    r = MAINT ? a.fut / MAINT : 0,
    p = a.fut > 0 ? Math.min(100, (MAINT / a.fut) * 100) : 0;
  return `<div class="stack"><h1>期貨持有部位</h1><section class="pan row"><div><div class="sub small">期貨保證金專戶</div><div class="n1">${n(a.fut)}</div><div class="sub small">最近一日 ${sign(DAY_F)}，已含未平倉損益</div></div><div><div class="sub small">目前槓桿</div><div class="n2">${lev(a.fut)} 倍</div><div class="sub small">契約總值 ${n(NOTIONAL)} ÷ 專戶</div></div><div><div class="sub small">未平倉損益</div><div class="n2 ${tone(UNREAL)}">${signed(UNREAL)}</div><div class="sub small">專戶現金 ${n(a.f)}</div></div></section>
<div class="duo even"><section class="pan"><div class="head"><h2>保證金${state(a.fut)}</h2><span class="sub small">維持保證金的 ${r.toFixed(1)} 倍</span></div><div class="meter" aria-hidden="true"><i style="width:${p}%;background:var(--c1)"></i><i style="width:${100 - p}%;background:var(--c3)"></i></div><div class="head small"><span>維持保證金 ${n(MAINT)}</span><span>超出的部分 ${n(a.fut - MAINT)}</span></div><p class="hintline">3 倍以上算充裕，低於 1.5 倍算偏低</p></section>${NOTIONAL ? `<section class="pan what"><label for="want"><h2>如果專戶改放多少錢？</h2></label><input id="want" type="range" min="${MAINT}" max="${a.fut + a.s}" step="1" value="${a.fut}"><div class="res" id="res" aria-live="polite"></div></section>` : ''}</div><section class="pan"><h2>持倉明細</h2>${table(
    ['標的', '合約', '>口數', '>均成本', '>目前報價', '報價來源', '>合約總值', '>預估出場成本', '>未實現損益', '>報酬率'],
    FPOS.map((h) => [
      `<b>${esc(h.sym)}</b>`,
      CT[h.ct][0],
      n(h.lots),
      n(h.avg, 2),
      `<input class="cell" type="number" step="0.01" min="0" value="${h.price}" data-px="FUT_${esc(h.sym)}" aria-label="${esc(h.sym)}報價">`,
      h.live ? '現股收盤' : '手動',
      n(h.val),
      n(h.exit),
      sign(h.net),
      signp((h.net / h.cost) * 100),
    ]),
    { none: '目前沒有期貨部位，請到「交易紀錄」新增' },
  )}</section></div>`;
};
AFTER.futures = function want() {
  AFTER.holdings();
  if (!NOTIONAL) return;
  const go = () => {
    const a = sum(),
      raw = +$('#want').value,
      v = Math.abs(raw - a.fut) < 8000 ? a.fut : Math.max(Math.ceil(MAINT / 1e4) * 1e4, Math.min(a.fut + a.s, Math.round(raw / 1e4) * 1e4)),
      d = v - a.fut;
    $('#res').innerHTML =
      `<span>專戶 <b class="num">${n(v)}</b></span><span>槓桿 <b class="num">${lev(v)} 倍</b></span><span>保證金<b>${state(v)}</b></span>` +
      (d
        ? `<button type="button" class="link" id="move">${d > 0 ? '從交割戶轉入' : '轉回交割戶'} ${n(Math.abs(d))}</button>`
        : '<span class="sub">和現在一樣，拉動看看</span>');
    if (d)
      $('#move').onclick = () => {
        S = { ...S, kind: '轉帳', dir: d > 0 ? 's' : 'f', amt: String(Math.abs(d)), memo: '' };
        location.hash = 'cashflow';
      };
  };
  $('#want').oninput = go;
  go();
};

V.cashflow = () => {
  const a = sum(),
    mv = S.kind === '轉帳',
    opt = (v, t) => `<option value="${v}"${S.dir === v ? ' selected' : ''}>${t}</option>`;
  return `<div class="stack"><div class="head"><h1>資金異動</h1><button type="button" class="link sub small" id="reset">${S.demo ? '恢復示範資料' : '改看示範資料'}</button></div>
<section class="pan stats" style="grid-template-columns:repeat(5,auto)"><div><span>證券交割戶</span><b class="num">${n(a.s)}</b></div><div><span>期貨保證金專戶</span><b class="num">${n(a.fut)}</b></div><div><span>累計存入</span><b class="num">${n(a.inn)}</b></div><div><span>累計提取</span><b class="num">${n(a.out)}</b></div><div><span>買股支出</span><b class="num">${n(a.buy)}</b></div></section>
<section class="pan"><div class="head"><h2>新增資金異動</h2><div class="seg" role="group" aria-label="類型">${['存入', '提取', '轉帳'].map((k) => `<button type="button" data-kind="${k}" aria-pressed="${k === S.kind}">${k}</button>`).join('')}</div></div>
<form class="form" id="form" style="margin-top:6px"><div><label for="d">日期</label><input id="d" type="date" value="${esc(S.date)}"></div><div><label for="dir">${mv ? '從哪裡轉到哪裡' : '帳戶'}</label><select id="dir">${mv ? opt('s', '交割戶 → 期貨專戶') + opt('f', '期貨專戶 → 交割戶') : opt('s', '證券交割戶') + opt('f', '期貨保證金專戶')}</select></div><div><label for="amt">金額（TWD）</label><input id="amt" type="number" min="1" step="1" inputmode="numeric" placeholder="例如 500000" value="${esc(S.amt)}"></div><div><label for="memo">備註（選填）</label><input id="memo" type="text" maxlength="40" value="${esc(S.memo)}"></div><button class="cta" id="add">新增${S.kind}</button></form><div id="hint" aria-live="polite"></div></section>
<section class="pan"><h2>現金流水帳</h2><div class="scroll" style="max-height:max(143px,calc(100vh - 397px))" tabindex="0" aria-label="現金流水帳"><table><thead><tr><th>日期</th><th>類型</th><th class="r">金額</th><th class="r">交割戶餘額</th><th class="r">期貨專戶現金</th><th class="gap">來源與備註</th><th></th></tr></thead><tbody class="num">${a.rows
    .map((e) => {
      const w = e.auto
        ? ''
        : e.kind === '轉帳'
          ? e.acc === 'f'
            ? '期貨專戶 → 交割戶'
            : '交割戶 → 期貨專戶'
          : e.acc === 'f'
            ? '期貨專戶'
            : '交割戶';
      return `<tr><td>${esc(e.date)}</td><td>${e.kind}</td><td class="r">${e.kind === '轉帳' ? n(e.amt) : signed(plus(e.kind) ? e.amt : -e.amt)}</td><td class="r">${n(e.s)}</td><td class="r">${n(e.f)}</td><td class="gap">${[w, esc(e.memo)].filter(Boolean).join('，')}</td><td class="r">${e.auto ? '' : `<button type="button" class="del" data-del="${e.id}" aria-label="刪除這筆${e.kind}">${ic('bin')}</button>`}</td></tr>`;
    })
    .join('')}</tbody></table></div></section></div>`;
};
function check() {
  const a = sum(),
    amt = Math.floor(Number(S.amt)) || 0,
    F = S.dir === 'f',
    give = S.kind !== '存入';
  if (S.amt === '') return { ok: false, t: '' };
  if (amt <= 0) return { ok: false, t: '金額要大於 0' };
  if (!S.date) return { ok: false, t: '請選日期' };
  if (give) {
    const can = F ? Math.max(0, Math.min(a.f, a.fut - MAINT)) : a.s;
    if (amt > can)
      return { ok: false, t: F ? `期貨專戶要留維持保證金 ${n(MAINT)}，最多可轉出 ${n(can)}` : `超過交割戶餘額，最多 ${n(can)}` };
  }
  const e = { id: S.next, date: S.date, kind: S.kind, acc: S.dir, amt, memo: S.memo.trim() };
  if (run(S.list.concat(e)).bad) return { ok: false, t: '這個日期當時的餘額不夠，請改日期或金額' };
  if (S.kind !== '轉帳' && !F) return { ok: true, e, t: `完成後交割戶 ${n(a.s + (give ? -amt : amt))}` };
  const after = a.fut + (F ? (give ? -amt : amt) : amt);
  return { ok: true, e, t: `完成後期貨專戶 ${n(after)}，槓桿 ${lev(after)} 倍，保證金${state(after)}` };
}
AFTER.cashflow = () => {
  const hint = () => {
    const c = check();
    $('#hint').textContent = c.t;
    $('#add').disabled = !c.ok;
  };
  hint();
  [
    ['d', 'date'],
    ['dir', 'dir'],
    ['amt', 'amt'],
    ['memo', 'memo'],
  ].forEach(
    ([i, k]) =>
      ($('#' + i).oninput = (e) => {
        S[k] = e.target.value;
        hint();
      }),
  );
  $('#form').onsubmit = (e) => {
    e.preventDefault();
    const c = check();
    if (!c.ok) return hint();
    S = { ...S, list: S.list.concat(c.e), next: S.next + 1, amt: '', memo: '' };
    render();
    toast(`已新增${c.e.kind} ${n(c.e.amt)}，其他頁也更新了`);
  };
};
