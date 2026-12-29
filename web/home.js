/* home.js：主畫面。三個重點 + 六張入口卡片 + 由每日總資產畫成的線框地形 */
const Q = ['台股加權', '櫃買指數', 'S&P 500', '那斯達克', '費城半導體'].map((k) => {
  const [c, p, d] = last2(RD.idx[k]);
  return [k, pct((c / p - 1) * 100), n(c, 2), signed(c - p, 2), d];
});
const spark = (v) => {
  const a = Math.min(...v),
    b = Math.max(...v) - a || 1;
  return `<svg class="sp" viewBox="0 0 112 24" preserveAspectRatio="none" aria-hidden="true"><path d="${v.map((x, i) => (i ? 'L' : 'M') + ((i / (v.length - 1)) * 112).toFixed(1) + ' ' + (22 - ((x - a) / b) * 20).toFixed(1)).join('')}" fill="none" stroke="var(--c2)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
};
const near = (k) => RD.idx[k].slice(-60).map((x) => x[1]);

const vixWord = (v) => (v < 20 ? '低於 20 算平靜' : v <= 30 ? '20 到 30，波動上升' : v <= 40 ? '高於 30，高度恐慌' : '高於 40，極端恐慌');
V.home = () => {
  const a = sum(),
    s = series().slice(-60),
    card = (k, t, v, sub, sp, links) =>
      `<section class="card pan"><div class="t">${ic(k)}${t}</div><div class="v num">${v}</div><div class="s">${sub}</div>${sp ? spark(sp) : '<span></span>'}<div class="go">${links.map((l) => link(l)).join('')}</div></section>`;
  return `<div class="home"><section class="hero" aria-label="重點"><canvas id="land" role="img" aria-label="總資產走勢的立體線框圖"></canvas><div class="cap" id="cap">亮線是每日總資產　股價來源 FinMind</div>
<div class="key"><div class="sub">總資產</div><div class="big num">${n(a.total)}</div><div class="two"><div><span class="sub small">最近一日損益</span><b class="num ${tone(a.day)}">${signed(a.day)}　${pct(a.total - a.day ? (a.day / (a.total - a.day)) * 100 : 0)}</b></div><div><span class="sub small">期貨保證金</span><b>${state(a.fut)}，槓桿 <span class="num">${lev(a.fut)}</span> 倍</b></div></div></div></section>
<div class="cards">
${card(
  'line',
  '股票',
  n(STOCK),
  `最近一日 ${sign(DAY_S)}`,
  s.map((d) => d.tw + d.us * RATE),
  ['持股', '交易', '基本面', '技術面'],
)}
${card(
  'candle',
  '期貨',
  n(a.fut),
  `最近一日 ${sign(DAY_F)}`,
  s.map((d) => d.fut),
  ['持有部位', '損益統計', '警示系統', '回測'],
)}
${card(
  'wallet',
  '資金',
  n(a.s),
  '證券交割戶現金',
  series()
    .slice(-200)
    .map((d) => d.cash),
  ['我的資產', '資金異動', '資金成分'],
)}
${card('globe', '市場', `<span class="${tone(parseFloat(Q[0][1]))}">${Q[0][1]}</span>`, `台股加權 ${Q[0][2]}（${TWD}）`, near('台股加權'), ['市場總覽', '觀察清單', '到價提醒'])}
${card('compass', '總經', n(RD.idx.VIX.at(-1)[1], 2), `VIX 恐慌指數，${vixWord(RD.idx.VIX.at(-1)[1])}`, near('VIX'), ['總經指標', '牛熊判斷'])}
${card('news', '新聞與通知', S.log.length + ' 則', '系統通知', null, ['新聞', '通知', '設定'])}
</div></div>`;
};

/* 線框地形：中間那條亮線就是總資產，其餘線條只是把它往前後延伸成地形 */
let stopLand = () => {};
AFTER.home = () => {
  stopLand();
  const c = $('#land'),
    x = c.getContext('2d'),
    raw = series(),
    C = 84,
    Z = 26,
    ZR = 10,
    pts = Array.from({ length: C }, (_, i) => raw[Math.round((i / (C - 1)) * (raw.length - 1))]);
  const v = pts.map((p) => p.total),
    lo = Math.min(...v),
    hi = Math.max(...v),
    h = v.map((t) => 0.12 + (0.88 * (t - lo)) / (hi - lo || 1));
  const H = (i, z) => {
    const d = z - ZR,
      fall = d < 0 ? Math.exp((-d * d) / 14) : Math.exp((-d * d) / 60),
      rough = Math.sin(i * 0.55 + z * 1.3) * 0.09 + Math.sin(i * 0.21 - z * 0.7) * 0.13 + Math.sin(i * 1.3 + z * 2.1) * 0.04;
    return h[i] * fall + (d ? rough * Math.min(1, Math.abs(d) / 4) * (d < 0 ? 0.55 : 0.35 + h[i] * 0.7) : 0);
  };
  let W = 0,
    T = 0,
    yaw = 0,
    want = 0,
    grow = 0,
    hover = null,
    raf = 0,
    dead = false;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const size = () => {
    const r = devicePixelRatio || 1;
    W = c.clientWidth;
    T = c.clientHeight;
    c.width = W * r;
    c.height = T * r;
    x.setTransform(r, 0, 0, r, 0, 0);
    paint();
  };
  const P = (i, z, y) => {
    const small = W < 620,
      cx = small ? W * 0.5 : W * 0.7,
      span = small ? W * 0.86 : W * 0.5,
      u = i / (C - 1) - 0.5,
      d = (z - Z / 2) / Z,
      X = u * Math.cos(yaw) - d * 0.5 * Math.sin(yaw),
      D = u * Math.sin(yaw) + d * 0.9 * Math.cos(yaw),
      k = 1 / (1.55 + D);
    return [cx + X * span * k * 1.42, (small ? T * 0.7 : T * 0.5) + k * T * 0.66 - y * T * (small ? 0.6 : 0.98) * k * grow];
  };
  function paint() {
    x.clearRect(0, 0, W, T);
    for (let z = Z - 1; z >= 0; z--) {
      const a = Array.from({ length: C }, (_, i) => P(i, z, H(i, z))),
        near = 1 - z / Z,
        main = z === ZR;
      x.beginPath();
      a.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p)));
      x.lineTo(a[C - 1][0], T + 40);
      x.lineTo(a[0][0], T + 40);
      x.closePath();
      x.fillStyle = '#0a0a0bee';
      x.fill();
      if (z < Z - 1) {
        x.beginPath();
        for (let i = 0; i < C; i += 3) {
          const b = P(i, z + 1, H(i, z + 1));
          if (b[1] < a[i][1]) {
            x.moveTo(...a[i]);
            x.lineTo(...b);
          }
        }
        x.strokeStyle = `rgba(200,197,190,${0.05 + near * 0.1})`;
        x.lineWidth = 1;
        x.stroke();
      }
      x.beginPath();
      a.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p)));
      x.strokeStyle = `rgba(200,197,190,${0.1 + near * 0.26})`;
      x.lineWidth = 1;
      x.stroke();
    }
    // 總資產亮線最後畫，永遠看得到
    {
      const a = Array.from({ length: C }, (_, i) => P(i, ZR, H(i, ZR)));
      x.beginPath();
      a.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p)));
      x.strokeStyle = '#d6d3cd44';
      x.lineWidth = 7;
      x.stroke();
      x.strokeStyle = '#f6f3ed';
      x.lineWidth = 2.2;
      x.stroke();
      {
        const i = hover ?? C - 1,
          p = a[i];
        x.fillStyle = '#fff';
        x.fillRect(p[0] - 3, p[1] - 3, 6, 6);
        x.strokeStyle = '#ffffff66';
        x.strokeRect(p[0] - 7.5, p[1] - 7.5, 15, 15);
        if (hover != null) {
          x.beginPath();
          x.moveTo(p[0], p[1] - 8);
          x.lineTo(p[0], 0);
          x.strokeStyle = '#ffffff33';
          x.stroke();
        }
      }
    }
    // 左側壓暗，讓數字清楚
    if (W >= 620) {
      const g = x.createLinearGradient(0, 0, W * 0.52, 0);
      g.addColorStop(0, '#000');
      g.addColorStop(0.6, '#000d');
      g.addColorStop(1, '#0000');
      x.globalCompositeOperation = 'destination-out';
      x.fillStyle = g;
      x.fillRect(0, 0, W * 0.52, T);
      x.globalCompositeOperation = 'source-over';
    }
  }
  const t0 = performance.now();
  const loop = (t) => {
    if (dead) return;
    grow = still ? 1 : 1 - Math.pow(1 - Math.min(1, (t - t0) / 900), 3);
    yaw += (want - yaw) * 0.12;
    paint();
    raf = grow < 1 || Math.abs(want - yaw) > 0.001 ? requestAnimationFrame(loop) : 0;
  };
  const kick = () => {
    if (!raf && !dead) raf = requestAnimationFrame(loop);
  };
  const box = c.parentNode,
    cap = $('#cap'),
    base = cap.innerHTML;
  box.onpointermove = (e) => {
    const b = c.getBoundingClientRect(),
      mx = e.clientX - b.left;
    if (!still) want = (mx / W - 0.5) * 0.36;
    let m = 1e9;
    hover = null;
    for (let i = 0; i < C; i++) {
      const d = Math.abs(P(i, ZR, h[i])[0] - mx);
      if (d < m) {
        m = d;
        hover = i;
      }
    }
    if (m > 14) hover = null;
    cap.innerHTML =
      hover == null ? base : `${pts[hover].date}<br><b class="num" style="color:var(--ink);font-size:18px">${n(pts[hover].total)}</b>`;
    kick();
  };
  box.onpointerleave = () => {
    want = 0;
    hover = null;
    cap.innerHTML = base;
    kick();
  };
  const ro = new ResizeObserver(size);
  ro.observe(c);
  kick();
  stopLand = () => {
    dead = true;
    ro.disconnect();
    cancelAnimationFrame(raf);
  };
};
