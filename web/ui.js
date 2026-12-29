/* ui.js：各頁共用的表格、表單、按鈕組、對話框、圖表 */
const act = (a, t, c = '', x = '') => `<button type="button" class="${c}" data-act="${esc(a)}"${x}>${t}</button>`;
const seg = (a, opts, cur, label) =>
  `<div class="seg" role="group" aria-label="${label}">${opts.map((o) => act(a + ':' + o, o, '', ` aria-pressed="${o == cur}"`)).join('')}</div>`;
const fld = (id, l, o = {}) =>
  `<div${o.hide ? ' hidden' : ''}><label for="${id}">${l}</label>${o.opts ? `<select id="${id}">${o.opts.map(([v, t]) => `<option value="${esc(v)}"${v == o.v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<input id="${id}" type="${o.t || 'text'}" value="${esc(o.v ?? '')}"${o.t === 'number' ? ` step="${o.step || 'any'}" min="${o.min ?? 0}" inputmode="decimal"` : o.t === 'date' ? '' : ' maxlength="60"'}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''} autocomplete="off">`}</div>`;
const val = (id) => $('#' + id).value.trim(),
  numv = (id) => Number($('#' + id).value) || 0;
/* 表頭以「>」開頭代表靠右 */
const table = (heads, rows, o = {}) =>
  `<div class="scroll" tabindex="0" aria-label="${o.label || '表格'}"><table><thead><tr>${heads.map((h) => `<th class="${h[0] === '>' ? 'r' : ''}">${h.replace('>', '')}</th>`).join('')}</tr></thead><tbody class="num">${rows.length ? rows.map((r) => `<tr>${r.map((c, i) => `<td class="${heads[i][0] === '>' ? 'r' : ''}">${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length}" class="none">${o.none || '目前沒有資料'}</td></tr>`}</tbody>${o.foot && rows.length ? `<tfoot class="num"><tr>${o.foot.map((c, i) => `<td class="${heads[i][0] === '>' ? 'r' : ''}">${c}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
const stats = (l) =>
  `<section class="pan stats" style="grid-template-columns:repeat(${l.length},auto)">${l.map(([k, v, c]) => `<div><span>${k}</span><b class="num ${c || ''}">${v}</b></div>`).join('')}</section>`;
const frame = (title, right, body, cls = '') =>
  `<div class="fit ${cls}"><div class="head"><h1>${title}</h1><div class="tools">${right || ''}</div></div>${body}</div>`;
const icons = (...a) =>
  `<span class="acts">${a.map(([k, i, t]) => act(k, ic(i), 'del', ` aria-label="${esc(t)}" title="${esc(t)}"`)).join('')}</span>`;

/* 對話框 */
function box(html, ok, okText = '儲存') {
  const d = document.createElement('dialog');
  d.className = 'pan';
  d.innerHTML = `<form method="dialog">${html}<div class="btns">${ok ? `<button type="button" class="ghost" data-x>取消</button><button class="cta">${okText}</button>` : '<button class="cta">關閉</button>'}</div></form>`;
  document.body.append(d);
  d.showModal();
  d.onclose = () => d.remove();
  d.onclick = (e) => {
    if (e.target === d || e.target.closest('[data-x]')) d.close();
  };
  if (ok)
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      if (ok(d) !== false) d.close();
    };
  return d;
}
const ask = (m, ok, t = '確定') =>
  box(
    `<p>${m}</p>`,
    () => {
      ok();
    },
    t,
  );

/* 折線圖：滑過顯示當天數值 */
const ROS = [];
function lineChart(el, o) {
  if (typeof el === 'string') el = $(el);
  if (!el) return;
  const N = o.labels.length;
  const draw = () => {
    const W = el.clientWidth,
      H = el.clientHeight;
    if (!W || !H || !N) return;
    const all = o.lines.flatMap((l) => l.v).filter((v) => v != null);
    let lo = Math.min(...all),
      hi = Math.max(...all);
    if (hi === lo) {
      hi += 1;
      lo -= 1;
    }
    const p = (hi - lo) * 0.07;
    lo -= p;
    hi += p;
    const L = o.left || 62,
      x = (i) => L + (i / (N - 1 || 1)) * (W - L - 6),
      y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 28),
      F = o.fmt || ((v) => n(v)),
      tk = H > 170 ? [0.06, 0.28, 0.5, 0.72, 0.94] : [0.08, 0.5, 0.92];
    const pth = (v) => {
      let pen = false,
        s = '';
      v.forEach((t, i) => {
        if (t == null) {
          pen = false;
          return;
        }
        s += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(t).toFixed(1);
        pen = true;
      });
      return s;
    };
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || '走勢圖')}">${tk
      .map((t) => {
        const v = lo + (hi - lo) * t;
        return `<path d="M${L} ${y(v)}H${W}" stroke="var(--line)"/><text x="0" y="${y(v) + 5}">${F(v)}</text>`;
      })
      .join(
        '',
      )}${o.area ? `<path d="${pth(o.lines[0].v)}L${x(N - 1)} ${H - 22}L${L} ${H - 22}Z" fill="var(--lit)" opacity=".09"/>` : ''}${o.lines.map((l) => `<path d="${pth(l.v)}" fill="none" stroke="${l.c || 'var(--lit)'}" stroke-width="${l.w || 1.8}" stroke-linejoin="round"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}/>`).join('')}${[0, 0.5, 1].map((t) => `<text x="${x(t * (N - 1))}" y="${H - 4}" text-anchor="${t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}">${o.labels[Math.round(t * (N - 1))]}</text>`).join('')}</svg><div class="cross" hidden style="bottom:22px"></div>`;
    const c = el.querySelector('.cross');
    o.on?.(null);
    el.onpointermove = (e) => {
      const b = el.getBoundingClientRect(),
        i = Math.max(0, Math.min(N - 1, Math.round(((e.clientX - b.left - L) / (W - L - 6)) * (N - 1))));
      c.hidden = false;
      c.style.left = x(i) + 'px';
      o.on?.(i);
    };
    el.onpointerleave = () => {
      c.hidden = true;
      o.on?.(null);
    };
  };
  const r = new ResizeObserver(draw);
  r.observe(el);
  ROS.push(r);
}
/* 長條圖：實心是本期，外框是去年同期 */
function barChart(el, o) {
  if (typeof el === 'string') el = $(el);
  if (!el) return;
  const N = o.labels.length;
  const draw = () => {
    const W = el.clientWidth,
      H = el.clientHeight;
    if (!W || !H) return;
    const all = o.a.concat(o.b || []).filter((v) => v != null),
      hi = Math.max(0, ...all) * 1.12 || 1,
      lo = Math.min(0, ...all) * 1.1,
      L = 54,
      s = (W - L) / N,
      y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 28),
      bw = Math.min(26, s * (o.b?.length ? 0.36 : 0.55));
    const R = (v, x, c) =>
      v == null
        ? ''
        : `<rect x="${x.toFixed(1)}" y="${Math.min(y(v), y(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(y(v) - y(0)).toFixed(1)}" ${c}/>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">${[0, 0.5, 1]
      .map((t) => {
        const v = (hi / 1.12) * t;
        return `<path d="M${L} ${y(v)}H${W}" stroke="var(--line)"/><text x="0" y="${y(v) + 5}">${o.fmt(v)}</text>`;
      })
      .join('')}${o.labels
      .map((l, i) => {
        const m = L + s * (i + 0.5);
        return `<g data-b="${i}"><rect x="${L + s * i}" y="0" width="${s}" height="${H}" fill="transparent"/>${o.b?.length ? R(o.b[i], m - bw - 1, 'fill="none" stroke="var(--c2)"') : ''}${R(o.a[i], o.b?.length ? m + 1 : m - bw / 2, `fill="${o.color ? o.color(o.a[i]) : 'var(--c1)'}"`)}${N <= 8 || i % 2 === 1 ? `<text x="${m}" y="${H - 4}" text-anchor="middle">${l}</text>` : ''}</g>`;
      })
      .join('')}</svg>`;
    o.on?.(null);
    el.onpointerover = (e) => {
      const g = e.target.closest('[data-b]');
      o.on?.(g ? +g.dataset.b : null);
    };
    el.onpointerleave = () => o.on?.(null);
  };
  const r = new ResizeObserver(draw);
  r.observe(el);
  ROS.push(r);
}
