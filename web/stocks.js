/* stocks.js：持股、交易、基本面、技術面、觀察清單、到價提醒 */
const again = () => {
  persist();
  if (!renew()) toast('剛剛才更新過，請過 5 分鐘再試。' + SRC);
};
/* 還沒載入的資料：載好後如果還在同一頁就重畫 */
const pend = new Set(),
  lazy = (k, job) => {
    if (pend.has(k)) return;
    pend.add(k);
    const p = page();
    job
      .then(
        () => {
          if (page() === p) render();
        },
        () => {
          if (page() === p) toast('這份資料暫時拿不到，請稍後再試');
        },
      )
      .finally(() => setTimeout(() => pend.delete(k), 3e4));
  };

/* ── 持股 ── */
V.holdings = () => {
  const l = HOLD.filter((h) => S.hmk === '全部' || (S.hmk === '台股') === (h.mk === 'TW')),
    c = add(l, (h) => h.cost),
    p = add(l, (h) => h.pnl);
  return frame(
    '持股',
    seg('hmk', ['全部', '台股', '美股'], S.hmk, '市場') + act('fetch', ic('turn') + '更新股價', 'ghost ico'),
    `<section class="pan fill">${table(
      ['市場', '代號', '名稱', '>股數', '>均價', '>目前股價', '>市值（原幣）', '>市值（TWD）', '>總成本', '>未實現損益', '>報酬率'],
      l.map((h) => [
        h.mk,
        `<b>${esc(h.sym)}</b>`,
        act(`preset:${h.mk}:${h.sym}`, esc(h.name), 'link', 'title="點一下新增這檔的交易"'),
        n(h.sh, h.mk === 'US' ? 2 : 0),
        n(h.avg, 2),
        `<input class="cell" type="number" step="0.01" min="0" value="${h.price}" data-px="${h.mk}_${esc(h.sym)}" aria-label="${esc(h.name)}目前股價">`,
        n(h.sh * h.price),
        n(h.val),
        n(h.cost),
        sign(h.pnl),
        signp(h.cost ? (h.pnl / h.cost) * 100 : 0),
      ]),
      {
        label: '持股',
        none: '沒有持股，請先到「交易」新增買入',
        foot: ['合計', '', '', '', '', '', '', n(add(l, (h) => h.val)), n(c), sign(p), signp(c ? (p / c) * 100 : 0)],
      },
    )}<p class="hintline">目前股價是${SRC}。可以直接改，按 Enter 儲存。點名稱可以新增交易。損益已先扣掉賣出時的手續費和稅。</p></section>`,
  );
};
AFTER.holdings = () =>
  document.querySelectorAll('[data-px]').forEach((i) => {
    i.onchange = () => {
      const v = +i.value;
      if (!(v > 0)) return render();
      S.px[i.dataset.px] = v;
      render();
      toast('股價已更新，所有頁面一起重算');
    };
    i.onkeydown = (e) => {
      if (e.key === 'Enter') i.blur();
    };
  });
ACT.hmk = (v) => {
  S.hmk = v;
  render();
};
ACT.fetch = () => {
  S.px = {};
  render();
  again();
};
ACT.preset = (mk, sym) => {
  S.preset = { mk, sym };
  S.tmk = mk;
  location.hash = 'trades';
};

/* ── 交易 ── */
const autoFee = (mk, dir, g) =>
  mk === 'TW'
    ? { fee: Math.floor((g * 0.001425 * S.disc) / 10), tax: dir === 'sell' ? Math.floor(g * 0.003) : 0 }
    : { fee: +(g * 0.001).toFixed(2), tax: 0 };
const tradeForm = (p, t, mk) =>
  `<div class="form">${fld(p + 'date', '日期', { t: 'date', v: t.date || TODAY })}${fld(p + 'sym', '股票代號', { v: t.sym, ph: mk === 'TW' ? '如 2330' : '如 AAPL' })}${fld(p + 'name', '股票名稱', { v: t.name, ph: mk === 'TW' ? '如 台積電' : '如 Apple' })}${fld(
    p + 'dir',
    '方向',
    {
      opts: [
        ['buy', '買入'],
        ['sell', '賣出'],
      ],
      v: t.dir || 'buy',
    },
  )}${fld(p + 'sh', '股數', { t: 'number', v: t.sh })}${fld(p + 'price', mk === 'TW' ? '成交價' : '成交價（USD）', { t: 'number', v: t.price })}${mk === 'US' ? fld(p + 'rate', '匯率', { t: 'number', v: t.rate || S.rate }) : ''}${fld(p + 'fee', '手續費（自動）', { t: 'number', v: t.fee })}${mk === 'TW' ? fld(p + 'tax', '證交稅（自動）', { t: 'number', v: t.tax }) : ''}${fld(p + 'adj', '調整成本', { t: 'number', v: t.adj, min: -1e9 })}${fld(p + 'note', '備註（選填）', { v: t.note })}`;
const readTrade = (p, mk, id) => ({
  id,
  date: val(p + 'date'),
  mk,
  sym: val(p + 'sym').toUpperCase(),
  name: val(p + 'name') || BOOK[val(p + 'sym').toUpperCase()]?.[0] || '',
  dir: val(p + 'dir'),
  sh: numv(p + 'sh'),
  price: numv(p + 'price'),
  fee: numv(p + 'fee'),
  tax: mk === 'TW' && val(p + 'dir') === 'sell' ? numv(p + 'tax') : 0,
  adj: numv(p + 'adj'),
  rate: mk === 'US' ? numv(p + 'rate') || S.rate : 0,
  note: val(p + 'note'),
});
function badTrade(t, list) {
  if (!t.date || !t.sym || !t.name || !(t.sh > 0) || !(t.price > 0)) return '請填日期、代號、名稱、股數和成交價';
  const s = simStock(list);
  if (s.short) return `${s.short.date} 賣出 ${s.short.name} 的股數超過當時持有`;
  if (run(S.list, s.flow.concat(FSIM.flow)).bad) return '交割戶的現金不夠付這筆，請先到「資金異動」存入或轉帳';
}
const wireTrade = (p, mk, out) => {
  const calc = (e) => {
    const dir = val(p + 'dir'),
      sh = numv(p + 'sh'),
      pr = numv(p + 'price'),
      g = sh * pr;
    if (mk === 'TW') $('#' + p + 'tax').parentNode.hidden = dir !== 'sell';
    if (!e || [p + 'sh', p + 'price', p + 'dir'].includes(e.target.id)) {
      if (g > 0 && e) {
        const a = autoFee(mk, dir, g);
        $('#' + p + 'fee').value = a.fee;
        if (mk === 'TW') $('#' + p + 'tax').value = a.tax;
      }
    }
    if (e?.target.id === p + 'sym') {
      const b = BOOK[e.target.value.trim().toUpperCase()];
      if (b && b[1] === mk) $('#' + p + 'name').value = b[0];
    }
    if (!out) return;
    if (!(g > 0)) {
      out.textContent = '';
      return;
    }
    const r = mk === 'US' ? numv(p + 'rate') || S.rate : 1,
      f = numv(p + 'fee'),
      x = mk === 'TW' && dir === 'sell' ? numv(p + 'tax') : 0,
      ad = numv(p + 'adj'),
      net = dir === 'buy' ? (g + f + ad) * r : (g - f - x - ad) * r;
    out.innerHTML = `${dir === 'buy' ? '實際支出' : '實際收入'} <b class="num">TWD ${n(Math.floor(net))}</b>　<span class="sub">${n(g, mk === 'US' ? 2 : 0)}${mk === 'US' ? ` × ${r}` : ''} ${dir === 'buy' ? '+' : '-'} 手續費 ${n(f, mk === 'US' ? 2 : 0)}${x ? ` - 證交稅 ${n(x)}` : ''}${ad ? ` ${dir === 'buy' ? '+' : '-'} 調整 ${n(ad)}` : ''}</span>`;
  };
  document.querySelectorAll(`[id^="${p}"]`).forEach((i) => i.addEventListener('input', calc));
  calc();
  autoName('#' + p + 'sym', '#' + p + 'name', () => mk);
};
/* 填完代號就去查名稱和股價 */
const autoName = (a, b, mk) =>
  $(a).addEventListener('change', async () => {
    const k = $(a).value.trim().toUpperCase();
    if (k && (await need(mk(), k)) && $(b) && $(a)?.value.trim().toUpperCase() === k) $(b).value = BOOK[k][0];
  });
const dates = (k, v) =>
  `<div class="range"><label for="${k}0">從</label><input id="${k}0" type="date" value="${v[0]}"><label for="${k}1">到</label><input id="${k}1" type="date" value="${v[1]}">${act(k, '查詢', 'ghost')}</div>`;
const setDates = (k) => {
  const a = val(k + '0'),
    b = val(k + '1');
  if (a && b) {
    if (b < a) return toast('結束日期不能早於開始日期');
    if ((new Date(b) - new Date(a)) / 864e5 > 365) return toast('日期區間不能超過 365 天');
  }
  S[k] = [a, b];
  render();
};
const inDates = (l, [a, b]) => l.filter((t) => (!a || t.date >= a) && (!b || t.date <= b)).sort((x, y) => -byDate(x, y));
V.trades = () => {
  const mk = S.tmk,
    us = mk === 'US',
    pre = S.preset?.mk === mk ? { sym: S.preset.sym, name: BOOK[S.preset.sym]?.[0] ?? HOLD.find((h) => h.sym === S.preset.sym)?.name } : {};
  const l = inDates(
    S.trades.filter((t) => t.mk === mk),
    S.tf,
  );
  return frame(
    '交易',
    seg('tmk', ['台股', '美股'], us ? '美股' : '台股', '市場'),
    `<section class="pan"><form id="tform">${tradeForm('t-', pre, mk)}<button class="cta">新增</button></div></form><div id="hint" aria-live="polite"></div></section><section class="pan fill"><div class="head"><h2>${us ? '美股' : '台股'}交易紀錄</h2>${dates('tf', S.tf)}</div>${table(
      ['日期', '代號', '名稱', '方向', '>股數', '>成交價', ...(us ? ['>金額（USD）'] : []), '>金額（TWD）', '>損益（TWD）', '>報酬率', ''],
      l.map((t) => {
        const p = SIM.pnl[t.id],
          g = t.sh * t.price;
        return [
          t.date,
          `<b>${esc(t.sym)}</b>`,
          esc(t.name),
          t.dir === 'buy' ? '買入' : '賣出',
          n(t.sh, us ? 2 : 0),
          n(t.price, 2),
          ...(us ? [n(g, 2)] : []),
          n(g * (us ? t.rate : 1)),
          p ? sign(p.p) : '—',
          p ? signp(p.pc) : '—',
          icons([`tedit:${t.id}`, 'pen', '編輯'], [`tdel:${t.id}`, 'bin', '刪除']),
        ];
      }),
      { label: '交易紀錄', none: '這段期間沒有交易紀錄' },
    )}</section>`,
  );
};
AFTER.trades = () => {
  const mk = S.tmk;
  wireTrade('t-', mk, $('#hint'));
  if (S.preset) {
    S.preset = null;
    $('#t-sh').focus({ preventScroll: true });
  }
  $('#tform').onsubmit = async (e) => {
    e.preventDefault();
    const k = val('t-sym').toUpperCase();
    if (k) await need(mk, k);
    if (!$('#t-sym')) return;
    const t = readTrade('t-', mk, S.next),
      l = S.trades.concat(t),
      b = badTrade(t, l);
    if (b) return void ($('#hint').textContent = b);
    S.trades = l;
    S.next++;
    render();
    note(`已新增 ${t.name} ${t.dir === 'buy' ? '買入' : '賣出'} ${n(t.sh, mk === 'US' ? 2 : 0)} 股`);
  };
};
ACT.tmk = (v) => {
  S.tmk = v === '美股' ? 'US' : 'TW';
  S.preset = null;
  render();
};
ACT.tf = () => setDates('tf');
ACT.tedit = (id) => {
  const t = S.trades.find((x) => x.id == id);
  box(`<h2>編輯交易</h2>${tradeForm('e-', t, t.mk)}</div><p id="ehint" class="small"></p>`, () => {
    const x = readTrade('e-', t.mk, t.id),
      l = S.trades.map((o) => (o.id === t.id ? x : o)),
      b = badTrade(x, l);
    if (b) {
      $('#ehint').textContent = b;
      return false;
    }
    S.trades = l;
    render();
    toast('交易已更新');
  });
  wireTrade('e-', t.mk, $('#ehint'));
};
ACT.tdel = (id) => {
  const t = S.trades.find((x) => x.id == id);
  ask(
    `要刪除 ${t.date} ${esc(t.name)} 的${t.dir === 'buy' ? '買入' : '賣出'}紀錄嗎？`,
    () => {
      const l = S.trades.filter((x) => x !== t),
        s = simStock(l);
      if (s.short) return toast(`不能刪：後面賣出 ${s.short.name} 的股數會超過持有`);
      if (run(S.list, s.flow.concat(FSIM.flow)).bad) return toast('不能刪：交割戶餘額會變成負數');
      S.trades = l;
      render();
      toast('交易已刪除');
    },
    '刪除',
  );
};

/* ── 基本面：月營收、每季 EPS、本益比都是真實資料 ── */
const PELAB = ['很低', '偏低', '中間', '偏高', '很高'],
  EY = ['FY26F', 'FY27F', 'FY28F'],
  EC = ['保守', '基本', '樂觀'];
const ttm = (sym) => {
    const e = RD.fd[sym]?.eps.slice(-4);
    return e?.length === 4 ? add(e, (x) => x[2]) : null;
  },
  lastQ = (sym) => {
    const e = RD.fd[sym].eps.at(-1);
    return `${e[0]} 年第 ${e[1]} 季`;
  };
function fundData(sym) {
  const f = RD.fd[sym];
  return { rev: f.rev.map(([y, m, v]) => ({ y, m, v })), eps: f.eps.map(([y, q, v]) => ({ y, q, v })) };
}
V.fundamental = () => {
  for (const h of HOLD) if (h.mk === 'TW' && RD.fd[h.sym] === undefined) lazy('fd' + h.sym, needFund(h.sym));
  if (S.fund && RD.fd[S.fund] && HOLD.some((h) => h.sym === S.fund)) return fundDetail(S.fund);
  return frame(
    '基本面',
    act('frefresh', ic('turn') + '更新資料', 'ghost ico'),
    `<p class="hintline">點一檔持股看詳細。月營收、每季 EPS、本益比都是真實資料，來源 FinMind。</p><div class="tiles">${
      HOLD.map((h) => {
        const f = RD.fd[h.sym],
          t = f && ttm(h.sym);
        return `<button type="button" class="pan tile" ${f ? `data-act="fund:${h.sym}"` : 'disabled'}><span class="sub">${esc(h.sym)}　${esc(h.name)}</span><b class="num">${n(h.price, 2)}</b><span class="small">${f ? (t > 0 ? `本益比 <span class="num">${(h.price / t).toFixed(1)}</span> 倍，殖利率 <span class="num">${f.dy}%</span>` : '近四季虧損，本益比不適用') : h.mk === 'US' ? '免費資料沒有美股財報' : f === undefined ? '讀取中' : '沒有營收和 EPS（例如 ETF）'}</span></button>`;
      }).join('') || '<p class="none">沒有持股</p>'
    }</div>`,
  );
};
function fundDetail(sym) {
  const f = RD.fd[sym],
    h = HOLD.find((x) => x.sym === sym),
    p = h.price,
    base = ttm(sym),
    tabs = ['估值', '月營收', '每季 EPS', '研究筆記'];
  if (!tabs.includes(S.ftab)) S.ftab = '估值';
  let body = '';
  if (S.ftab === '估值') {
    const es = S.est[sym] || [],
      E = (j, i) => es[j]?.[i] ?? '',
      b = EY.map((_, i) => +E(1, i) || 0),
      pe = f.pe || [0, 0, 0, 0, 0],
      ok = base > 0 && !!f.pe,
      an = pe.map((x) => x * base),
      pos = Math.max(0, Math.min(100, ((p - an[0]) / (an[4] - an[0])) * 100)),
      lv = an.filter((x) => p >= x).length;
    body = `<section class="pan"><div class="head"><h2>估值位置　<span class="num" style="font-size:20px">${n(p, 2)}</span>　${ok ? `本益比 <span class="num">${(p / base).toFixed(1)}</span> 倍，${lv === 0 ? '比「很低」還低' : lv === 5 ? '比「很高」還高' : `介於「${PELAB[lv - 1]}」和「${PELAB[lv]}」之間`}` : '近四季虧損，不能用本益比估值'}</h2><span class="sub small">近四季 EPS ${base == null ? '—' : n(base, 2)}（到 ${lastQ(sym)}）　股價淨值比 ${f.pbr}　殖利率 ${f.dy}%</span></div>${ok ? `<div class="therm"><i style="left:${pos}%"></i>${an.map((v, i) => `<span style="left:${((v - an[0]) / (an[4] - an[0])) * 100}%">${PELAB[i]} ${pe[i]} 倍<br><b class="num">${n(v)}</b></span>`).join('')}</div>` : ''}<p class="hintline">把最近 5 年每天的本益比由低排到高，取第 10%、30%、50%、70%、90% 的位置，再乘上近四季 EPS。只表示和過去比的位置，不是買賣建議。</p></section>
<div class="duo even"><section class="pan"><h2>你的 EPS 預估　<span class="sub small">自己填，不會用假數字代替</span></h2>${table(['情境', ...EY.map((e) => '>' + e)], EC.map((c, j) => [c, ...EY.map((e, i) => `<input class="cell" type="number" step="any" value="${esc(E(j, i))}" data-est="${j}.${i}" aria-label="${c} ${e}">`)]).concat([['本益比（基本）', ...b.map((x) => (x > 0 ? (p / x).toFixed(1) + ' 倍' : '—'))]]))}</section><section class="pan"><h2>估值矩陣　<span class="sub small">目標價和現價的差距</span></h2>${
      f.pe && b.some((x) => x > 0)
        ? table(
            ['本益比', ...EY.map((e) => '>' + e)],
            f.pe.map((x) => [
              x + ' 倍',
              ...b.map((e) => {
                if (!(e > 0)) return '—';
                const t = x * e;
                return `${n(t)} <span class="small ${t > p ? 'up' : 'down'}">${pct((t / p - 1) * 100, 0)}</span>`;
              }),
            ]),
          )
        : '<p class="none">在左邊填入「基本」情境的 EPS，這裡就會算出目標價</p>'
    }</section></div>`;
  } else if (S.ftab === '研究筆記')
    body = `<section class="pan fill"><p class="hintline">貼上你自己的研究內容，只存在這個瀏覽器裡。</p><textarea class="doc" id="fdoc" style="flex:1;min-height:180px;width:100%;resize:none" aria-label="研究筆記" placeholder="例如：公司定位、護城河、風險、催化劑">${esc(S.docs[sym] || '')}</textarea></section>`;
  else {
    const rv = S.ftab === '月營收';
    body = `<section class="pan fill"><div class="head"><h2>${rv ? '每月營收（億元）' : '每季 EPS（元）'}　<span class="sub small" id="fcap"></span></h2><div class="tools">${seg('fmode', ['單期', '累計'], S.fmode, '計算方式')}${act('fyoy', S.fyoy ? '隱藏去年同期' : '顯示去年同期', 'ghost')}</div></div><div class="plot short" id="fbar"></div>${fundTable(sym, rv)}</section>`;
  }
  return frame(`${act('fund:', '基本面', 'link')}　${sym} ${esc(h.name)}`, seg('ftab', tabs, S.ftab, '內容'), body);
}
function fundRows(sym, rv) {
  const d = fundData(sym),
    l = rv ? d.rev : d.eps,
    k = rv ? 'm' : 'q',
    C = rv ? 12 : 4,
    get = (y, i) => l.find((x) => x.y === y && x[k] === i)?.v ?? null,
    cum = (y, i) => {
      let t = 0,
        any = false;
      for (let j = 1; j <= i; j++) {
        const v = get(y, j);
        if (v == null) {
          if (any) return null;
          continue;
        }
        t += v;
        any = true;
      }
      return any ? t : null;
    };
  return l.slice(rv ? -12 : -8).map((x) => {
    const i = x[k],
      prev = i === 1 ? get(x.y - 1, C) : get(x.y, i - 1);
    return {
      lab: rv ? `${x.y % 100}/${String(i).padStart(2, '0')}` : `${x.y % 100}Q${i}`,
      v: x.v,
      prev,
      ly: get(x.y - 1, i),
      c: cum(x.y, i),
      cl: cum(x.y - 1, i),
    };
  });
}
function fundTable(sym, rv) {
  const g = (a, b) => (a == null || !(b > 0) ? '—' : signp((a / b - 1) * 100, 1)),
    d = (v) => (v == null ? '—' : n(v, rv ? 0 : 2));
  return table(
    [rv ? '月份' : '季別', rv ? '>當月' : '>單季', rv ? '>月增率' : '>季增率', '>去年同期', '>年增率', '>累計', '>去年累計', '>累計年增率'],
    fundRows(sym, rv)
      .reverse()
      .map((r) => [r.lab, d(r.v), g(r.v, r.prev), d(r.ly), g(r.v, r.ly), d(r.c), d(r.cl), g(r.c, r.cl)]),
  );
}
AFTER.fundamental = () => {
  const dc = $('#fdoc');
  if (dc)
    dc.oninput = () => {
      S.docs[S.fund] = dc.value.slice(0, 20000);
      persist();
    };
  document.querySelectorAll('[data-est]').forEach(
    (i) =>
      (i.onchange = () => {
        const [j, k] = i.dataset.est.split('.'),
          e = (S.est[S.fund] ??= [[], [], []]);
        e[j][k] = i.value === '' ? '' : +i.value;
        render();
        $(`[data-est="${j}.${k}"]`)?.focus();
      }),
  );
  const el = $('#fbar');
  if (!el) return;
  const rv = S.ftab === '月營收',
    r = fundRows(S.fund, rv),
    c = S.fmode === '累計';
  barChart(el, {
    labels: r.map((x) => x.lab),
    a: r.map((x) => (c ? x.c : x.v)),
    b: S.fyoy ? r.map((x) => (c ? x.cl : x.ly)) : [],
    fmt: (v) => n(v, rv ? 0 : 1),
    label: S.ftab,
    on: (i) =>
      ($('#fcap').textContent =
        i == null
          ? `實心是本期${S.fyoy ? '，外框是去年同期' : ''}`
          : `${r[i].lab}　${n(c ? r[i].c : r[i].v, rv ? 0 : 2)}　去年 ${(c ? r[i].cl : r[i].ly) == null ? '—' : n(c ? r[i].cl : r[i].ly, rv ? 0 : 2)}`),
  });
};
ACT.fund = (v) => {
  S.fund = v || null;
  S.ftab = '估值';
  render();
};
ACT.ftab = (v) => {
  S.ftab = v;
  render();
};
ACT.fmode = (v) => {
  S.fmode = v;
  render();
};
ACT.fyoy = () => {
  S.fyoy = !S.fyoy;
  render();
};
ACT.frefresh = again;

/* ── 技術面：K 線、均線、成交量 ── */
const MAS = { 10: ['#8d8b87', 1], 20: ['#b9b6b0', 1.2], 50: ['#e9e9e6', 1.5], 200: ['#e9e9e6', 2, '5 4'] };
V.technical = () => {
  const l = HOLD.filter((h) => RD.px[h.sym]);
  if (l.length && !l.some((h) => h.sym === S.tech)) S.tech = l[0].sym;
  return frame(
    '技術面',
    `<label for="tsel" class="sub small">股票</label><select id="tsel" class="mini">${l.map((h) => `<option value="${h.sym}"${h.sym === S.tech ? ' selected' : ''}>${h.sym} ${esc(h.name)}</option>`).join('')}</select>${seg('trange', ['60 日', '120 日', '250 日', '全部'], S.trange === 750 ? '全部' : S.trange + ' 日', '顯示天數')}`,
    `<section class="pan fill"><div class="head"><div class="small num" id="kcap"></div><div class="seg" role="group" aria-label="均線">${Object.keys(
      MAS,
    )
      .map((m) => act('ma:' + m, 'MA' + m, '', ` aria-pressed="${S.mas.includes(+m)}"`))
      .join(
        '',
      )}</div></div><div class="plot" id="kline"></div><p class="hintline">紅 K 是上漲，綠 K 是下跌。滾輪可以縮放，按住左右拖曳可以移動。股價已還原除權息，早期價格會比當時低。${SRC}。</p></section>`,
  );
};
AFTER.technical = () => {
  const el = $('#kline');
  $('#tsel').onchange = (e) => {
    S.tech = e.target.value;
    render();
  };
  const d = stockHist(S.tech);
  if (!d || !HOLD.length) {
    el.innerHTML = '<p class="none">沒有持股可以顯示</p>';
    return;
  }
  const ma = Object.fromEntries(Object.keys(MAS).map((m) => [m, maOf(d, +m)]));
  let cnt = S.trange,
    end = d.length,
    drag = null,
    cur = null;
  const cap = (i) => {
    const x = d[i],
      pv = d[i - 1]?.close ?? x.open;
    $('#kcap').innerHTML =
      `${x.time}　開 ${n(x.open, 1)}　高 ${n(x.high, 1)}　低 ${n(x.low, 1)}　收 <b>${n(x.close, 1)}</b> ${signp((x.close / pv - 1) * 100)}　量 ${RD.px[S.tech].mk === 'TW' ? n(x.volume) + ' 張' : n(x.volume / 1e3, 1) + ' 百萬股'}`;
  };
  const draw = () => {
    const W = el.clientWidth,
      H = el.clientHeight;
    if (!W || !H) return;
    const a = Math.max(0, end - cnt),
      v = d.slice(a, end),
      on = S.mas.map(String),
      all = v.flatMap((x, i) => [x.high, x.low, ...on.map((m) => ma[m][a + i]).filter(Boolean)]),
      lo = Math.min(...all),
      hi = Math.max(...all),
      V0 = H * 0.76,
      L = 58,
      s = (W - L) / v.length,
      X = (i) => L + s * (i + 0.5),
      Y = (p) => 8 + ((hi - p) / (hi - lo)) * (V0 - 16),
      mv = Math.max(...v.map((x) => x.volume)),
      vy = (q) => H - 20 - (q / mv) * (H - 24 - V0),
      bw = Math.max(1, s * 0.66);
    let up = '',
      dn = '',
      wu = '',
      wd = '',
      vu = '',
      vd = '';
    v.forEach((x, i) => {
      const u = x.close >= x.open,
        x0 = X(i),
        r = `M${(x0 - bw / 2).toFixed(1)} ${Y(Math.max(x.open, x.close)).toFixed(1)}h${bw.toFixed(1)}v${Math.max(1, Math.abs(Y(x.open) - Y(x.close))).toFixed(1)}h${(-bw).toFixed(1)}z`,
        w = `M${x0.toFixed(1)} ${Y(x.high).toFixed(1)}V${Y(x.low).toFixed(1)}`,
        q = `M${(x0 - bw / 2).toFixed(1)} ${vy(x.volume).toFixed(1)}h${bw.toFixed(1)}V${H - 20}h${(-bw).toFixed(1)}z`;
      if (u) {
        up += r;
        wu += w;
        vu += q;
      } else {
        dn += r;
        wd += w;
        vd += q;
      }
    });
    const ml = (m) => {
      let pen = false,
        p = '';
      v.forEach((_, i) => {
        const t = ma[m][a + i];
        if (t == null) {
          pen = false;
          return;
        }
        p += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(t).toFixed(1);
        pen = true;
      });
      return `<path d="${p}" fill="none" stroke="${MAS[m][0]}" stroke-width="${MAS[m][1]}"${MAS[m][2] ? ` stroke-dasharray="${MAS[m][2]}"` : ''}/>`;
    };
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="K 線圖">${[0.05, 0.35, 0.65, 0.95]
      .map((t) => {
        const p = lo + (hi - lo) * t;
        return `<path d="M${L} ${Y(p)}H${W}" stroke="var(--line)"/><text x="0" y="${Y(p) + 5}">${n(p, p < 100 ? 1 : 0)}</text>`;
      })
      .join(
        '',
      )}<g stroke="var(--up)" fill="var(--up)"><path d="${wu}"/><path d="${up}"/><path d="${vu}" stroke="none" opacity=".55"/></g><g stroke="var(--down)" fill="var(--down)"><path d="${wd}"/><path d="${dn}"/><path d="${vd}" stroke="none" opacity=".55"/></g>${on.map(ml).join('')}${[
      0, 0.5, 1,
    ]
      .map((t) => {
        const i = Math.round(t * (v.length - 1));
        return `<text x="${t === 0 ? L : t === 1 ? W : X(i)}" y="${H - 4}" text-anchor="${t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}">${v[i].time}</text>`;
      })
      .join('')}</svg><div class="cross" ${cur == null ? 'hidden' : ''} style="bottom:20px;left:${cur == null ? 0 : X(cur - a)}px"></div>`;
    el.go = (e) => {
      const b = el.getBoundingClientRect(),
        i = Math.max(0, Math.min(v.length - 1, Math.floor((e.clientX - b.left - L) / s)));
      cur = a + i;
      const c = el.querySelector('.cross');
      c.hidden = false;
      c.style.left = X(i) + 'px';
      cap(cur);
    };
    el.s = s;
  };
  el.onpointermove = (e) => {
    if (drag) {
      const k = Math.round((drag.x - e.clientX) / el.s);
      end = Math.max(Math.min(cnt, d.length), Math.min(d.length, drag.end + k));
      cur = null;
      draw();
    } else el.go?.(e);
  };
  el.onpointerdown = (e) => {
    drag = { x: e.clientX, end };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointerup = el.onpointercancel = () => (drag = null);
  el.onpointerleave = () => {
    cur = null;
    el.querySelector('.cross')?.setAttribute('hidden', '');
    cap(d.length - 1);
  };
  el.onwheel = (e) => {
    e.preventDefault();
    cnt = Math.max(20, Math.min(d.length, Math.round(cnt * (e.deltaY > 0 ? 1.15 : 0.87))));
    end = Math.max(cnt, end);
    cur = null;
    draw();
  };
  cap(d.length - 1);
  const r = new ResizeObserver(draw);
  r.observe(el);
  ROS.push(r);
};
ACT.trange = (v) => {
  S.trange = parseInt(v) || 750;
  render();
};
ACT.ma = (m) => {
  m = +m;
  S.mas = S.mas.includes(m) ? S.mas.filter((x) => x !== m) : S.mas.concat(m);
  render();
};

/* ── 觀察清單 ── */
V.watchlist = () =>
  frame(
    '觀察清單',
    act('wref', ic('turn') + '重新整理', 'ghost ico'),
    `<section class="pan"><form class="form" id="wform">${fld('w-mk', '市場', {
      opts: [
        ['US', '美股'],
        ['TW', '台股'],
      ],
    })}${fld('w-sym', '代號', { ph: '如 NVDA 或 2330' })}<button class="cta">新增</button></form></section><section class="pan fill">${table(
      ['', '代號', '名稱', '市場', '>股價', '>漲跌', '>漲跌幅', ''],
      S.watch.map((k, i) => {
        const [mk, sym] = k.split(':'),
          q = quote(mk, sym);
        return [
          `<span class="grip" draggable="true" data-w="${i}" title="按住拖曳排序">${ic('grip')}</span>`,
          `<b>${esc(sym)}</b>`,
          q ? esc(q.name) : '<span class="sub">查不到股價</span>',
          mk,
          q ? n(q.price, 2) : '—',
          q ? sign(q.chg, 2) : '—',
          q ? signp(q.pc) : '—',
          icons([`wup:${i}`, 'upa', '往上移'], [`wdn:${i}`, 'dna', '往下移'], [`wdel:${i}`, 'bin', '刪除']),
        ];
      }),
      { label: '觀察清單', none: '還沒有標的，請在上面新增' },
    )}<p class="hintline">按住左邊的把手拖曳，或用右邊的箭頭，都可以調整順序。${SRC}。</p></section>`,
  );
const wmove = (a, b) => {
  if (b < 0 || b >= S.watch.length || a === b) return;
  const l = S.watch.slice();
  l.splice(b, 0, l.splice(a, 1)[0]);
  S.watch = l;
  render();
};
AFTER.watchlist = () => {
  $('#wform').onsubmit = async (e) => {
    e.preventDefault();
    const s = val('w-sym')
        .toUpperCase()
        .replace(/[^A-Z0-9.\-]/g, ''),
      k = val('w-mk') + ':' + s;
    if (!s) return toast('請輸入代號');
    if (S.watch.includes(k)) return toast('這檔已經在清單裡');
    toast('查詢中');
    if (!(await need(k.slice(0, 2), s))) return toast(`查不到 ${s}，請確認市場和代號`);
    if (S.watch.includes(k)) return;
    S.watch = S.watch.concat(k);
    render();
    toast(`已新增 ${s}`);
  };
  let from = null;
  document.querySelectorAll('.grip').forEach((g) => {
    g.ondragstart = (e) => {
      from = +g.dataset.w;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    };
    const tr = g.closest('tr');
    tr.ondragover = (e) => {
      if (from != null) {
        e.preventDefault();
        tr.classList.add('over');
      }
    };
    tr.ondragleave = () => tr.classList.remove('over');
    tr.ondrop = (e) => {
      e.preventDefault();
      wmove(from, +g.dataset.w);
    };
  });
};
ACT.wup = (i) => wmove(+i, i - 1);
ACT.wdn = (i) => wmove(+i, +i + 1);
ACT.wdel = (i) => {
  const k = S.watch[i];
  S.watch = S.watch.filter((_, j) => j != i);
  render();
  toast(`已刪除 ${k.split(':')[1]}`);
};
ACT.wref = again;

/* ── 到價提醒 ── */
V.alerts = () =>
  frame(
    '到價提醒',
    act('acheck', ic('bell') + '立即檢查', 'ghost ico'),
    `<section class="pan"><form class="form" id="aform">${fld('a-mk', '市場', {
      opts: [
        ['TW', '台股'],
        ['US', '美股'],
      ],
    })}${fld('a-sym', '股票代號', { ph: '如 2330' })}${fld('a-name', '股票名稱', { ph: '如 台積電' })}${fld('a-cond', '條件', {
      opts: [
        ['below', '跌破'],
        ['above', '突破'],
      ],
    })}${fld('a-price', '目標價', { t: 'number' })}${fld('a-note', '備註（選填）')}<button class="cta">新增</button></form></section><section class="pan fill">${table(
      ['股票', '代號', '條件', '>目標價', '>目前股價', '備註', '狀態', ''],
      S.alerts.map((a) => {
        const q = quote(a.mk, a.sym);
        return [
          `<b>${esc(a.name)}</b>`,
          `${esc(a.sym)}　${a.mk}`,
          a.cond === 'below' ? '跌破' : '突破',
          n(a.price, 2),
          q ? n(q.price, 2) : '—',
          esc(a.note) || '—',
          a.hit ? `已觸發　${esc(a.hit)}` : '監控中',
          icons(...(a.hit ? [[`areset:${a.id}`, 'turn', '重置，繼續監控']] : []), [`adel:${a.id}`, 'bin', '刪除']),
        ];
      }),
      { label: '到價提醒', none: '還沒有到價提醒' },
    )}<p class="hintline">觸發後會記在「通知」。每次打開網頁或更新股價時，會用收盤價檢查一次，並發送到設定頁填的 Discord。網頁關著時不會檢查。</p></section>`,
  );
AFTER.alerts = () => {
  $('#a-sym').oninput = (e) => {
    const b = BOOK[e.target.value.trim().toUpperCase()];
    if (b && b[1] !== 'IDX') {
      $('#a-name').value = b[0];
      $('#a-mk').value = b[1];
    }
  };
  autoName('#a-sym', '#a-name', () => val('a-mk'));
  $('#aform').onsubmit = async (e) => {
    e.preventDefault();
    const k = val('a-sym').toUpperCase();
    if (k && !(await need(val('a-mk'), k))) return toast(`查不到 ${k}，請確認市場和代號`);
    if (!$('#a-sym')) return;
    if (!val('a-name')) $('#a-name').value = BOOK[k][0];
    const a = {
      id: S.next++,
      mk: val('a-mk'),
      sym: val('a-sym').toUpperCase(),
      name: val('a-name'),
      cond: val('a-cond'),
      price: numv('a-price'),
      note: val('a-note'),
      hit: '',
    };
    if (!a.sym || !a.name) return toast('請輸入股票代號和名稱');
    if (!(a.price > 0)) return toast('請輸入有效的目標價');
    S.alerts = S.alerts.concat(a);
    render();
    toast('提醒已新增');
  };
};
ACT.adel = (id) => {
  const a = S.alerts.find((x) => x.id == id);
  ask(
    `要刪除「${esc(a.name)}」的到價提醒嗎？`,
    () => {
      S.alerts = S.alerts.filter((x) => x !== a);
      render();
      toast('已刪除');
    },
    '刪除',
  );
};
ACT.areset = (id) => {
  S.alerts = S.alerts.map((a) => (a.id == id ? { ...a, hit: '' } : a));
  render();
  toast('已重置，繼續監控');
};
/* 用收盤價檢查。quiet 是打開網頁時的自動檢查，沒有到價就不出聲 */
function checkAlerts(quiet) {
  const hit = S.alerts.filter((a) => {
    const q = quote(a.mk, a.sym);
    return !a.hit && q && (a.cond === 'below' ? q.price <= a.price : q.price >= a.price);
  });
  if (!hit.length) return quiet || toast('檢查完成，沒有新的到價');
  const c = clock('Asia/Taipei');
  S.alerts = S.alerts.map((a) => (hit.includes(a) ? { ...a, hit: c.date + ' ' + c.time } : a));
  render();
  const m = hit.map(
    (a) =>
      `到價提醒：${a.name}（${a.sym}）${a.cond === 'below' ? '跌破' : '突破'} ${n(a.price, 2)}，收盤 ${n(quote(a.mk, a.sym).price, 2)}${a.note ? `，${a.note}` : ''}`,
  );
  m.forEach(note);
  ping(m.join('\n'));
}
ACT.acheck = () => checkAlerts();
/* 發到使用者自己的 Discord 頻道。網址只存在這個瀏覽器 */
const HOOK = /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
async function ping(content) {
  if (!HOOK.test(S.webhook)) return false;
  try {
    const r = await fetch(S.webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
    });
    if (!r.ok) throw 0;
    return true;
  } catch {
    note('Discord 沒有收到通知，請檢查設定頁的網址');
    return false;
  }
}
