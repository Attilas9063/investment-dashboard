/* ================================================================
   news.js - 新聞模組前端邏輯
   ================================================================ */

function loadNewsDetail(market, symbol, name) {
  const main = document.getElementById('main-content');
  main.innerHTML =
    '<div class="page-content" style="padding:20px;font-family:var(--font-main,\'IBM Plex Mono\',monospace);color:var(--text-main,#dde8f5)">' +
      '<div style="margin-bottom:20px;display:flex;align-items:center;gap:12px">' +
        '<button onclick="loadPage(\'news\')" style="background:none;border:1px solid var(--border-color,#1e2d3d);border-radius:6px;padding:6px 12px;color:var(--text-muted,#7a90a8);cursor:pointer;font-size:12px">← 返回</button>' +
        '<div>' +
          '<div style="font-size:14px;font-weight:700;color:var(--accent,#2563eb)">' + name + '</div>' +
          '<div style="font-size:10px;color:var(--text-muted,#7a90a8)">' + symbol + ' · ' + market + '</div>' +
        '</div>' +
      '</div>' +
      '<div id="news-list" style="font-size:13px;color:var(--text-muted,#7a90a8)">抓取新聞中...</div>' +
    '</div>';

  fetch('/api/news/' + market + '/' + symbol)
    .then(function(r) { return r.json(); })
    .then(function(data) {
      const list = document.getElementById('news-list');
      if (!list) return;
      if (!data.items || data.items.length === 0) {
        list.innerHTML = '<div style="color:var(--text-muted,#7a90a8)">找不到相關新聞</div>';
        return;
      }
      const sourceColors = {
        'Google News': '#4285f4',
        'Yahoo Finance': '#6001d2',
        '鉅亨網': '#e63c2f',
        'MoneyDJ': '#0066cc',
        '經濟日報': '#c8a000',
        '工商時報': '#2a7a2a',
      };
      let html = '<div style="margin-bottom:12px;color:var(--text-muted,#7a90a8);font-size:11px">共 ' + data.items.length + ' 則新聞</div>';
      data.items.forEach(function(item) {
        const color = sourceColors[item.source] || '#7a90a8';
        html +=
          '<a href="' + item.url + '" target="_blank" rel="noopener"' +
          ' style="display:block;background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:14px 16px;margin-bottom:8px;text-decoration:none;transition:border-color 0.15s"' +
          ' onmouseover="this.style.borderColor=\'var(--accent,#2563eb)\'"' +
          ' onmouseout="this.style.borderColor=\'var(--border-color,#1e2d3d)\'">' +
            '<div style="font-size:13px;color:var(--text-main,#dde8f5);margin-bottom:6px;line-height:1.5">' + item.title + '</div>' +
            '<div style="display:flex;gap:12px;font-size:10px">' +
              '<span style="color:' + color + ';font-weight:600">' + item.source + '</span>' +
              (item.date ? '<span style="color:var(--text-muted,#7a90a8)">' + item.date + '</span>' : '') +
            '</div>' +
          '</a>';
      });
      list.innerHTML = html;
    })
    .catch(function() {
      const list = document.getElementById('news-list');
      if (list) list.innerHTML = '<div style="color:var(--text-muted,#7a90a8)">新聞載入失敗</div>';
    });
}

function renderNews() {
  fetch('/api/news/holdings')
    .then(function(r) { return r.json(); })
    .then(function(holdings) {
      const container = document.getElementById('news-cards');
      if (!container) return;
      if (!holdings || holdings.length === 0) {
        container.innerHTML = '<div style="color:var(--text-muted,#7a90a8);font-size:13px">目前無持股</div>';
        return;
      }
      const emojis = { TW: '🇹🇼', US: '🇺🇸' };
      container.innerHTML = holdings.map(function(h) {
        return '<div onclick="loadNewsDetail(\'' + h.market + '\',\'' + h.symbol + '\',\'' + h.name + '\')"' +
          ' style="background:var(--card-bg,#111318);border:1px solid var(--border-color,#1e2d3d);border-radius:8px;padding:20px 16px;cursor:pointer;transition:border-color 0.15s"' +
          ' onmouseover="this.style.borderColor=\'var(--accent,#2563eb)\'"' +
          ' onmouseout="this.style.borderColor=\'var(--border-color,#1e2d3d)\'">' +
          '<div style="font-size:22px;margin-bottom:8px">📰</div>' +
          '<div style="font-size:14px;font-weight:700;color:var(--text-main,#dde8f5);margin-bottom:4px">' + h.name + '</div>' +
          '<div style="font-size:10px;color:var(--text-muted,#7a90a8)">' + (emojis[h.market] || '') + ' ' + h.symbol + '</div>' +
          '</div>';
      }).join('');
    })
    .catch(function() {
      const container = document.getElementById('news-cards');
      if (container) container.innerHTML = '<div style="color:var(--text-muted,#7a90a8);font-size:13px">載入失敗</div>';
    });
}
