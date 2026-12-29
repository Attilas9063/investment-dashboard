/* assets.js：我的資產。合併原本的「總覽」和「資產水位」 */
const AR = { '1M': 31, '3M': 92, '6M': 183, YTD: 0, 全部: 1e5 };
V.assets = () => {
  const a = sum(),
    tab = `<div class="head"><h1>我的資產</h1><div class="seg" role="group" aria-label="內容">${['總覽', '資產紀錄', '最近交易'].map((t) => `<button type="button" data-tab="${t}" aria-pressed="${t === S.tab}">${t}</button>`).join('')}</div></div>`;
  if (S.tab === '資產紀錄')
    return `<div class="assets tab">${tab}<section class="pan fill"><form class="form" id="snap">
${[
  ['date', '日期', 'date', TODAY],
  ['tw', '台股（TWD）', 'number', ''],
  ['us', '美股（USD）', 'number', ''],
  ['cash', '現金（TWD）', 'number', ''],
  ['fut', '期貨專戶（TWD）', 'number', ''],
  ['other', '其他（TWD）', 'number', ''],
  ['note', '備註（選填）', 'text', ''],
]
  .map(
    ([k, l, t, v]) =>
      `<div><label for="n-${k}">${l}</label><input id="n-${k}" type="${t}" value="${v}"${t === 'number' ? ' min="0" step="any" placeholder="0"' : t === 'text' ? ' maxlength="30"' : ''}></div>`,
  )
  .join('')}
<button type="button" class="ghost" id="auto">自動帶入</button><button class="cta">記錄</button></form><div class="scroll" style="margin-top:10px" tabindex="0" aria-label="資產紀錄表"><table><thead><tr><th>日期</th><th class="r">台股（TWD）</th><th class="r">美股（USD）</th><th class="r">現金</th><th class="r">期貨專戶</th><th class="r">其他</th><th class="r">總計（TWD）</th><th class="gap">備註</th><th></th></tr></thead><tbody class="num">${snaps()
      .map(
        (s) =>
          `<tr><td>${esc(s.date)}</td><td class="r">${n(s.tw)}</td><td class="r">${n(s.us)}</td><td class="r">${n(s.cash)}</td><td class="r">${n(s.fut)}</td><td class="r">${n(s.other)}</td><td class="r"><b>${n(s.total)}</b></td><td class="gap">${esc(s.note) || '—'}</td><td class="r"><button type="button" class="del" data-unsnap="${esc(s.date)}" aria-label="刪除 ${esc(s.date)} 的紀錄">${ic('bin')}</button></td></tr>`,
      )
      .join('')}</tbody></table></div></section></div>`;
  if (S.tab === '最近交易')
    return `<div class="assets tab">${tab}<section class="pan fill"><div class="scroll" tabindex="0" aria-label="最近交易表"><table><thead><tr><th>日期</th><th>市場</th><th>代號</th><th>名稱</th><th>方向</th><th class="r">股數</th><th class="r">成交價</th><th class="r">金額（TWD）</th></tr></thead><tbody class="num">${S.trades
      .slice()
      .sort((a, b) => -byDate(a, b))
      .slice(0, 10)
      .map(
        (t) =>
          `<tr><td>${esc(t.date)}</td><td>${t.mk}</td><td><b>${esc(t.sym)}</b></td><td>${esc(t.name)}</td><td>${t.dir === 'buy' ? '買入' : '賣出'}</td><td class="r">${t.sh.toLocaleString()}</td><td class="r">${n(t.price, 2)}</td><td class="r">${n(t.sh * t.price * (t.rate || 1))}</td></tr>`,
      )
      .join('')}</tbody></table></div></section></div>`;
  const max = Math.max(a.total, a.pos, 1),
    w = (v, c, bg) => `<i class="${c || ''}" style="width:${Math.max(0, (v / max) * 100)}%${bg ? `;background:var(--${bg})` : ''}"></i>`,
    k = (c, t) => `<span><i style="background:var(--${c})"></i>${t}</span>`,
    st = (l, v, c = '') => `<div><span>${l}</span><b class="num ${c}">${v}</b></div>`;
  const twp = TWC ? ((TW - TWC - TW * SELL_TW) / TWC) * 100 : 0,
    usp = USC ? ((US - USC - US * SELL_US) / USC) * 100 : 0;
  return `<div class="assets">${tab}
<section class="pan stats">${st('總資產', n(a.total))}${st('自有資金', n(a.own))}${st('整體槓桿', a.own > 0 ? (a.pos / a.own).toFixed(2) + ' 倍' : '—')}${st('最近一日損益', signed(a.day), tone(a.day))}${st('未實現損益', `${signed(PNL)} <small>${pct(COST ? (PNL / COST) * 100 : 0)}</small>`, tone(PNL))}${st('已實現損益', signed(REALIZED), tone(REALIZED))}</section>
<div class="duo"><section class="pan"><h2>資金結構</h2><div class="fund">
<div><div class="lab"><span class="sub">錢從哪裡來</span><span>自有 ${n(a.own)}</span><span>質押借款 ${n(LOAN)}（虛線）</span></div><div class="strip" aria-hidden="true">${w(a.own, 'own')}${w(LOAN, 'owe')}</div></div>
<div><div class="lab"><span class="sub">錢放在哪裡</span>${k('c1', '股票')}${k('c2', '交割戶')}${k('c3', '期貨專戶')}</div><div class="strip" aria-hidden="true">${w(STOCK, '', 'c1')}${w(a.s, '', 'c2')}${w(a.fut, '', 'c3')}</div></div>
<div><div class="lab"><span class="sub">市場上的部位</span><span>${n(a.pos)}</span><span>斜線是期貨契約 ${n(NOTIONAL)}</span></div><div class="strip" aria-hidden="true">${w(STOCK, '', 'c1')}${w(NOTIONAL, 'hatch')}</div></div></div></section>
<section class="pan"><div class="head"><h2>資產分佈</h2><div class="seg" role="group" aria-label="計算方式">${['現值', '成本'].map((t) => `<button type="button" data-pie="${t}" aria-pressed="${t === S.pie}">${t}</button>`).join('')}</div></div><div class="pie" id="pie"></div></section></div>
<div class="duo"><section class="pan"><div class="head"><h2>資產走勢　<span class="sub small" id="tcap"></span></h2><div class="seg" role="group" aria-label="時間範圍">${Object.keys(
    AR,
  )
    .map((t) => `<button type="button" data-arange="${t}" aria-pressed="${t === S.arange}">${t}</button>`)
    .join('')}</div></div><div class="trend" id="trend"></div></section>
<section class="pan"><h2>明細</h2><div class="kv">${[
    ['台股市值', `${n(TW)} ${signp(twp, 1)}`],
    ['美股市值', `${n(US)} ${signp(usp, 1)}`],
    ['交割戶現金', n(a.s)],
    ['期貨專戶', n(a.fut)],
    ['總投入成本', n(COST)],
    ['美元匯率', RATE.toFixed(2)],
    ['持股數', HOLD.length + ' 檔'],
    ['交易筆數', S.trades.length + ' 筆'],
  ]
    .map(([l, v]) => `<div><span class="sub">${l}</span><span class="num">${v}</span></div>`)
    .join('')}</div></section></div></div>`;
};

function pie() {
  const a = sum(),
    shade = ['#d6d3cd', '#b3b0aa', '#918f8a', '#72706d', '#555457', '#3c3c40', '#a3a09a', '#66646a', '#4a494d'];
  const it = HOLD.map((h) => [h.mk === 'US' ? h.name : h.sym + ' ' + h.name, S.pie === '成本' ? h.cost : h.val])
      .concat([
        ['交割戶現金', a.s],
        ['期貨專戶', a.fut],
      ])
      .filter((x) => x[1] > 0)
      .sort((p, q) => q[1] - p[1]),
    tot = add(it, (x) => x[1]);
  if (!tot) {
    $('#pie').innerHTML = '<p class="none">目前沒有資產</p>';
    return;
  }
  let u = 0;
  const arc = it
    .map(([, v], i) => {
      const f = v / tot,
        A = u * 2 * Math.PI - Math.PI / 2,
        B = (u + f) * 2 * Math.PI - Math.PI / 2 - 0.03;
      u += f;
      const p = (r, t) => (56 + r * Math.cos(t)).toFixed(2) + ' ' + (56 + r * Math.sin(t)).toFixed(2),
        L = B - A > Math.PI ? 1 : 0;
      return `<path data-i="${i}" d="M${p(54, A)}A54 54 0 ${L} 1 ${p(54, B)}L${p(37, B)}A37 37 0 ${L} 0 ${p(37, A)}Z" fill="${shade[i % 9]}"/>`;
    })
    .join('');
  $('#pie').innerHTML =
    `<svg viewBox="0 0 112 112" role="img" aria-label="資產分佈圓環圖，數值列在右側">${arc}<text x="56" y="53" text-anchor="middle" fill="#a6a6a4" font-size="12" id="pt">合計</text><text x="56" y="69" text-anchor="middle" fill="#e9e9e6" font-size="15" font-family="var(--num)" id="pv">${n(tot / 1e4)} 萬</text></svg><ul>${it.map(([l, v], i) => `<li data-i="${i}"><i style="background:${shade[i % 9]}"></i><span>${esc(l)}</span><span class="num">${n(v)}</span><span class="num r sub">${((v / tot) * 100).toFixed(1)}%</span></li>`).join('')}</ul>`;
  const on = (i) => {
    document.querySelectorAll('#pie path').forEach((p) => (p.style.opacity = i == null || p.dataset.i === i ? 1 : 0.3));
    document.querySelectorAll('#pie li').forEach((l) => l.classList.toggle('on', l.dataset.i === i));
    $('#pt').textContent = i == null ? '合計' : ((it[i][1] / tot) * 100).toFixed(1) + '%';
    $('#pv').textContent = n((i == null ? tot : it[i][1]) / 1e4) + ' 萬';
  };
  $('#pie').onpointerover = (e) => {
    const t = e.target.closest('[data-i]');
    on(t ? t.dataset.i : null);
  };
  $('#pie').onpointerleave = () => on(null);
}
let tro;
function trend() {
  const el = $('#trend'),
    all = series(),
    d =
      S.arange === 'YTD'
        ? all.filter((x) => x.date >= RD.tw.slice(0, 4)).length > 1
          ? all.filter((x) => x.date >= RD.tw.slice(0, 4))
          : all.slice(-2)
        : all.slice(-AR[S.arange]),
    v = d.map((x) => x.total),
    lo = Math.min(...v),
    hi = Math.max(...v),
    p0 = (hi - lo) * 0.12 || 1,
    N = d.length;
  const draw = () => {
    const W = el.clientWidth,
      H = el.clientHeight;
    if (!W) return;
    const x = (i) => 62 + (i / (N - 1)) * (W - 68),
      y = (t) => H - 20 - ((t - lo + p0) / (hi - lo + 2 * p0)) * (H - 26),
      line = v.map((t, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(t).toFixed(1)).join(''),
      tk = [lo, (lo + hi) / 2, hi];
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="總資產走勢"><defs><linearGradient id="tg" x2="0" y2="1"><stop stop-color="#d6d3cd" stop-opacity=".2"/><stop offset="1" stop-color="#d6d3cd" stop-opacity="0"/></linearGradient></defs>${tk.map((t) => `<path d="M62 ${y(t)}H${W}" stroke="#2a2a2d"/><text x="0" y="${y(t) + 5}" fill="#a6a6a4" font-size="13" font-family="var(--num)">${(t / 1e4).toFixed(0)} 萬</text>`).join('')}<path d="${line}L${x(N - 1)} ${H - 20}L62 ${H - 20}Z" fill="url(#tg)"/><path d="${line}" fill="none" stroke="#d6d3cd" stroke-width="1.8" stroke-linejoin="round"/>${[0, 0.5, 1].map((t) => `<text x="${x(t * (N - 1))}" y="${H - 3}" text-anchor="${t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}" fill="#a6a6a4" font-size="13" font-family="var(--num)">${d[Math.round(t * (N - 1))].date.slice(5).replace('-', '/')}</text>`).join('')}</svg><div class="cross" hidden style="bottom:20px"></div>`;
    const cap = (i) =>
        ($('#tcap').textContent = i == null ? `這段期間 ${pct(v[0] ? (v[N - 1] / v[0] - 1) * 100 : 0)}` : `${d[i].date}　${n(v[i])}`),
      c = el.querySelector('.cross');
    cap();
    el.onpointermove = (e) => {
      const b = el.getBoundingClientRect(),
        i = Math.max(0, Math.min(N - 1, Math.round(((e.clientX - b.left - 62) / (W - 68)) * (N - 1))));
      c.hidden = false;
      c.style.left = x(i) + 'px';
      cap(i);
    };
    el.onpointerleave = () => {
      c.hidden = true;
      cap();
    };
  };
  tro?.disconnect();
  tro = new ResizeObserver(draw);
  tro.observe(el);
}
AFTER.assets = () => {
  if (S.tab === '總覽') {
    pie();
    trend();
  }
  if (S.tab === '資產紀錄') {
    const f = (k) => $('#n-' + k);
    $('#auto').onclick = () => {
      const a = sum();
      f('tw').value = TW;
      f('us').value = US / RATE;
      f('cash').value = a.s;
      f('fut').value = a.fut;
      f('other').value = 0;
      toast('已帶入目前的數值，確認後按「記錄」');
    };
    $('#snap').onsubmit = (e) => {
      e.preventDefault();
      const g = (k) => Number(f(k).value) || 0;
      if (!f('date').value) return toast('請選擇日期');
      if (g('tw') + g('us') + g('cash') + g('fut') + g('other') <= 0) return toast('請至少填一個金額，或按「自動帶入」');
      const r = {
        date: f('date').value,
        tw: g('tw'),
        us: g('us'),
        cash: g('cash'),
        fut: g('fut'),
        other: g('other'),
        note: f('note').value.trim(),
      };
      S.extra = S.extra.filter((x) => x.date !== r.date).concat(r);
      render();
      toast('已記錄，同一天的舊紀錄會被取代');
    };
  }
};
