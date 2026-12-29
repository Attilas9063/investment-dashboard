/* app.js：頂列、下拉選單、頁面切換 */
const DOWN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
/* 名稱: [圖示, 頁面代號] */
const P = {
  持股: ['brief', 'holdings'],
  交易: ['swap', 'trades'],
  基本面: ['search', 'fundamental'],
  技術面: ['trend', 'technical'],
  市場總覽: ['globe', 'market'],
  觀察清單: ['eye', 'watchlist'],
  到價提醒: ['bell', 'alerts'],
  持有部位: ['candle', 'futures'],
  交易紀錄: ['swap', 'ftrades'],
  損益統計: ['cols', 'fstats'],
  警示系統: ['bell', 'falert'],
  牛熊判斷: ['compass', 'bullbear'],
  回測: ['clock', 'backtest'],
  我的資產: ['pie', 'assets'],
  資金異動: ['wallet', 'cashflow'],
  資金成分: ['scale', 'capital'],
  總經指標: ['compass', 'macro'],
  新聞: ['news', 'news'],
  設定: ['gear', 'settings'],
  通知: ['inbox', 'notices'],
};
const MENU = {
  投資: [
    ['股票', ['持股', '交易', '基本面', '技術面', '市場總覽', '觀察清單', '到價提醒']],
    ['期貨', ['持有部位', '交易紀錄', '損益統計', '警示系統', '牛熊判斷', '回測']],
    ['資金', ['我的資產', '資金異動', '資金成分']],
  ],
  其他: [['', ['總經指標', '新聞']]],
  系統: [['', ['設定', '通知']]],
};
function link(k) {
  return `<a class="hit" href="#${P[k][1]}">${k}</a>`;
}
const page = () => {
  const h = location.hash.slice(1);
  return V[h] ? h : 'home';
};
let open = null;
function bar() {
  const p = page(),
    here = Object.keys(MENU).find((m) => MENU[m].some((g) => g[1].some((k) => P[k][1] === p)));
  $('#bar').innerHTML =
    `<a class="logo" href="#home" aria-label="投資儀表板，回主畫面"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" aria-hidden="true"><path d="M2 20h20M2 20L9 9l4 5 4-8 5 14" stroke="#d6d3cd" stroke-linejoin="round"/><path d="M9 9v11M13 14v6M17 6v14" stroke="#737375"/></svg>投資儀表板<small>${S.demo ? '示範交易，' : ''}${FEED.stale ? '連不上，顯示上次的股價' : '股價'} ${TWD}</small></a>` +
    Object.keys(MENU)
      .map(
        (m) =>
          `<button type="button" class="mb hit${m === here ? ' here' : ''}" data-menu="${m}" aria-expanded="${open === m}" aria-controls="drop">${m}${DOWN}</button>`,
      )
      .join('') +
    (open
      ? `<div class="drop ${MENU[open].length > 1 ? 'c3' : 'c1'}" id="drop">${MENU[open]
          .map(
            ([h, l]) =>
              `<div>${h ? `<h2>${h}</h2>` : ''}${l
                .map((k) => {
                  const [i, to] = P[k];
                  return `<a class="mi hit" href="#${to}"${to === p ? ' aria-current="page"' : ''}>${ic(i)}${k}</a>`;
                })
                .join('')}</div>`,
          )
          .join('')}</div>`
      : '');
}
function shut() {
  if (open) {
    const m = open;
    open = null;
    bar();
    return m;
  }
}
function render() {
  stopLand();
  ROS.splice(0).forEach((r) => r.disconnect());
  recalc();
  look();
  const p = page();
  bar();
  $('#view').innerHTML = V[p]();
  AFTER[p]?.();
  persist();
}
const redo = (sel) => {
  render();
  $(sel)?.focus({ preventScroll: true });
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button,a');
  if (open && !e.target.closest('#bar')) shut();
  if (!b) return;
  const d = b.dataset;
  if (b.tagName === 'A') {
    if (b.closest('#drop') || b.closest('.logo')) shut();
    return;
  }
  if (d.menu) {
    open = open === d.menu ? null : d.menu;
    bar();
    $(`[data-menu="${d.menu}"]`).focus();
  } else if (d.act) {
    const [k, ...a] = d.act.split(':');
    ACT[k](...a);
    if (b.isConnected) return;
    $(`#view [data-act="${CSS.escape(d.act)}"]`)?.focus({ preventScroll: true });
  } else if (d.tab) {
    S.tab = d.tab;
    redo(`[data-tab="${d.tab}"]`);
  } else if (d.pie) {
    S.pie = d.pie;
    redo(`[data-pie="${d.pie}"]`);
  } else if (d.arange) {
    S.arange = d.arange;
    redo(`[data-arange="${d.arange}"]`);
  } else if (d.unsnap) {
    S.extra = S.extra.filter((x) => x.date !== d.unsnap);
    S.gone = S.gone.concat(d.unsnap);
    render();
    toast(`已刪除 ${d.unsnap} 的紀錄`);
  } else if (b.id === 'refresh') again();
  else if (b.id === 'reset') {
    ACT.sreset();
  } else if (d.sel) {
    S.sel = d.sel;
    redo(`[data-sel="${CSS.escape(d.sel)}"]`);
  } else if (d.range) {
    S.range = d.range;
    redo(`[data-range="${d.range}"]`);
  } else if (d.kind) {
    S.kind = d.kind;
    redo(`[data-kind="${d.kind}"]`);
  } else if (d.del) {
    const l = S.list.filter((x) => x.id !== +d.del);
    if (run(l).bad) return toast('刪掉這筆，後面的餘額會變成負數，所以不能刪');
    S.list = l;
    render();
    toast('已刪除');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const m = shut();
    if (m) $(`[data-menu="${m}"]`).focus();
  }
});
addEventListener('hashchange', () => {
  open = null;
  render();
  scrollTo(0, 0);
});
addEventListener('pagehide', persist);
/* 讀回上次的資料。讀不了就留一份原稿，改用示範資料 */
if (SAVED) {
  const fresh = S;
  try {
    S = {
      ...S,
      ...Object.fromEntries(
        DATA.concat(PREF)
          .filter((k) => SAVED[k] !== undefined)
          .map((k) => [k, SAVED[k]]),
      ),
    };
    if (S.rateAuto) S.rate = FX0;
    recalc();
    series();
    if (!isFinite(sum().total)) throw 0;
  } catch {
    try {
      localStorage.setItem(STORE + '.broken', JSON.stringify(SAVED));
    } catch {}
    S = fresh;
    setTimeout(() => toast('上次的資料讀不出來，已改用示範資料'), 300);
  }
}
render();
checkAlerts(true);
