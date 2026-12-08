// Token Launch Radar v4 — dashboard logic (no network, reads window.RADAR_DATA).
(function () {
  'use strict';
  var DATA = window.RADAR_DATA;
  var rows = DATA.rows;
  var meta = DATA.meta;

  var WIN_COLOR = { 'Next 3 months': '#15803d', '3–6 months': '#0f766e', '6–12 months': '#b45309', '12+ months': '#6b7280' };
  var WIN_CLASS = { 'Next 3 months': 'win-next', '3–6 months': 'win-36', '6–12 months': 'win-612', '12+ months': 'win-12' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    if (n === null || n === undefined) return '—';
    var abs = Math.abs(n), sign = n < 0 ? '−' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    return sign + '$' + Math.round(abs);
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    var cls = n > 0 ? 'pos' : n < 0 ? 'neg' : '';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(2) + '%</span>';
  }
  function signedMoney(n) {
    var cls = n > 0 ? 'pos' : n < 0 ? 'neg' : '';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n)) + '</span>';
  }

  // Meta line.
  $('meta').innerHTML =
    '<b>' + rows.length + '</b> launch candidates · <b>' + meta.watchlist_count + '</b> on the watchlist<br>' +
    'Snapshot ' + esc(meta.as_of) + ' · floor $' + meta.floor_usd.toLocaleString('en-US') + ' · ' +
    meta.pre_token_count + ' protocols record no token';

  // Filter controls.
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  cats.forEach(function (c) { $('cat').appendChild(new Option(c, c)); });
  chains.forEach(function (c) { $('chain').appendChild(new Option(c, c)); });

  var state = { q: '', cat: '', chain: '', win: '', watch: false, sort: 'implied', page: 0 };
  var PAGE = 25;

  var SORTS = {
    implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    momentum: function (a, b) { return b.momentum_score - a.momentum_score || b.implied_value_usd - a.implied_value_usd; },
    efficiency: function (a, b) { return b.efficiency - a.efficiency || b.implied_value_usd - a.implied_value_usd; },
    inflow: function (a, b) { return b.inflow_30d_usd - a.inflow_30d_usd; },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
    rank: function (a, b) { return a.rank - b.rank; }
  };

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return rows.filter(function (r) {
      if (state.watch && !r.on_watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.win && r.launch_window !== state.win) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    }).sort(SORTS[state.sort] || SORTS.implied);
  }

  // Scatter: x = momentum score 0-100, y = implied value (log scale).
  function renderScatter(list) {
    var W = 1060, H = 420, PL = 86, PR = 16, PT = 14, PB = 34;
    var vals = rows.map(function (r) { return r.implied_value_usd; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var logLo = Math.log10(lo), logHi = Math.log10(hi);
    function x(v) { return PL + (v / 100) * (W - PL - PR); }
    function y(v) { return PT + (1 - (Math.log10(v) - logLo) / (logHi - logLo)) * (H - PT - PB); }
    var shown = {};
    list.forEach(function (r) { shown[r.slug] = true; });
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Momentum map">';
    [0, 25, 50, 75, 100].forEach(function (g) {
      s += '<line x1="' + x(g) + '" y1="' + PT + '" x2="' + x(g) + '" y2="' + (H - PB) + '" stroke="#e3ddcf"/>' +
        '<text x="' + x(g) + '" y="' + (H - 12) + '" font-size="11" fill="#5b6478" text-anchor="middle">' + g + '</text>';
    });
    [lo, 1e7, 1e8, 1e9, hi].forEach(function (g) {
      if (g < lo || g > hi) return;
      s += '<line x1="' + PL + '" y1="' + y(g) + '" x2="' + (W - PR) + '" y2="' + y(g) + '" stroke="#e3ddcf"/>' +
        '<text x="' + (PL - 8) + '" y="' + (y(g) + 4) + '" font-size="11" fill="#5b6478" text-anchor="end">' + money(g) + '</text>';
    });
    rows.forEach(function (r) {
      if (!shown[r.slug]) return;
      var cx = x(r.momentum_score), cy = y(r.implied_value_usd);
      s += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (r.on_watchlist ? 5.5 : 4) + '" fill="' + WIN_COLOR[r.launch_window] + '" fill-opacity="0.85"' +
        (r.on_watchlist ? ' stroke="#a16207" stroke-width="1.6"' : '') +
        ' data-slug="' + esc(r.slug) + '"><title>' + esc(r.name) + ' — ' + money(r.implied_value_usd) + ', momentum ' + r.momentum_score + ', ' + esc(r.launch_window) + '</title></circle>';
    });
    // Top-5 labels, offset so they do not collide: the 4th and 5th rows sit
    // close together, so the 4th label goes above its dot, the 5th below.
    var offs = [[12, -10], [12, 12], [-16, -16], [12, -18], [12, 14]];
    rows.slice(0, 5).forEach(function (r, i) {
      if (!shown[r.slug]) return;
      var o = offs[i % offs.length];
      // Clamp the label inside the plot: the top row's dot sits near the
      // top edge, and its label was clipped by the panel.
      var lx = Math.max(PL + 4, Math.min(W - PR - 110, x(r.momentum_score) + o[0]));
      var ly = Math.max(PT + 12, Math.min(H - PB - 4, y(r.implied_value_usd) + o[1]));
      s += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) +
        '" font-size="11" font-weight="600" fill="#1c2333">' + esc(r.name) + '</text>';
    });
    s += '</svg>';
    $('scatter').innerHTML = s;
    $('scatter').querySelectorAll('circle').forEach(function (c) {
      c.style.cursor = 'pointer';
      c.addEventListener('click', function () { openDetail(c.getAttribute('data-slug')); });
    });
  }

  function renderLegend() {
    var h = '';
    Object.keys(WIN_COLOR).forEach(function (w) {
      h += '<span><span class="sw" style="background:' + WIN_COLOR[w] + '"></span>' + esc(w) + '</span>';
    });
    h += '<span><span class="ring"></span>watchlist</span>';
    $('legend').innerHTML = h;
  }

  function renderBoard(list) {
    var pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (state.page >= pages) state.page = pages - 1;
    var slice = list.slice(state.page * PAGE, state.page * PAGE + PAGE);
    $('rows').innerHTML = slice.map(function (r) {
      return '<tr><td>' + r.rank + '</td>' +
        '<td class="name"><a href="#detail=' + esc(r.slug) + '">' + esc(r.name) + '</a>' +
        '<span class="slug">' + esc(r.slug) + (r.on_watchlist ? ' <span class="watch">★ watchlist</span>' : '') + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td>' + r.chains.length + ' · ' + esc(r.chains[0] || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + signedMoney(r.inflow_30d_usd) + '</td>' +
        '<td class="num">' + r.efficiency.toFixed(2) + '×</td>' +
        '<td><span class="win ' + WIN_CLASS[r.launch_window] + '">' + esc(r.launch_window) + '</span></td>' +
        '<td><div class="bar"><i style="width:' + r.momentum_score + '%"></i></div> ' + r.momentum_score + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td></tr>';
    }).join('');
    $('count').textContent = list.length + ' of ' + rows.length + ' protocols';
    $('pageinfo').textContent = 'Page ' + (state.page + 1) + ' of ' + pages;
    $('prev').disabled = state.page === 0;
    $('next').disabled = state.page >= pages - 1;
  }

  function openDetail(slug) {
    var r = rows.filter(function (x) { return x.slug === slug; })[0];
    if (!r) return;
    var f = [
      ['Implied value', money(r.implied_value_usd), 100],
      ['TVL', money(r.tvl_usd), null],
      ['Capital efficiency (TVL per chain vs category median)', r.efficiency.toFixed(2) + '×', Math.min(100, (r.efficiency / 2) * 100)],
      ['Inflow momentum (30-day run-rate inflow vs category median)', r.momentum.toFixed(2) + '×', Math.min(100, (r.momentum / 2) * 100)],
      ['Launch timing (tenure with no token)', r.timing.toFixed(2) + '×', Math.min(100, (r.timing / 1.3) * 100)],
      ['Momentum score', r.momentum_score + ' / 100', r.momentum_score],
      ['7-day TVL change', r.change_7d === null ? 'not reported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(2) + '%', null],
      ['30-day run-rate inflow', signedMoney(r.inflow_30d_usd), null],
      ['Estimated launch window', esc(r.launch_window), null],
      ['Listed since', esc(r.listed_at || 'not reported'), null],
      ['Chains', esc(r.chains.join(', ')), null]
    ];
    var h = '<h2>' + esc(r.name) + '</h2><p class="slugline">' + esc(r.slug) + ' · ' + esc(r.category || 'no category') +
      (r.on_watchlist ? ' · <span class="watch">★ on the watchlist</span>' : '') + '</p>';
    h += '<h3>Why it ranks here</h3><dl class="factors">';
    f.forEach(function (row) {
      h += '<dt>' + esc(row[0]) + '</dt><dd>' + row[1] + '</dd>';
      if (row[2] !== null) h += '<div class="fbar"><i style="width:' + row[2].toFixed(0) + '%"></i></div>';
    });
    h += '</dl>';
    h += '<h3>How to farm it — ' + esc(r.launch_window) + ' window</h3><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    h += '<p class="hint">Implied value is this entry’s own claim from the sealed snapshot; it never predicts whether or when a token is issued.</p>';
    $('detail-body').innerHTML = h;
    $('detail').hidden = false;
    if (location.hash !== '#detail=' + r.slug) history.replaceState(null, '', '#detail=' + r.slug);
  }

  function closeDetail() {
    $('detail').hidden = true;
    if (location.hash.indexOf('#detail=') === 0) history.replaceState(null, '', location.pathname + location.search);
  }

  function rerender() {
    var list = filtered();
    renderScatter(list);
    renderBoard(list);
  }

  function applyHash() {
    var hash = location.hash;
    if (hash.indexOf('#detail=') === 0) {
      openDetail(decodeURIComponent(hash.slice(8)));
      return;
    }
    if (hash.indexOf('#filter=') === 0) {
      var f = decodeURIComponent(hash.slice(8));
      if (f === 'watchlist') { state.watch = true; $('watch').checked = true; }
      else if (f.indexOf('category:') === 0) { state.cat = f.slice(9); $('cat').value = state.cat; }
      else if (f.indexOf('window:') === 0) { state.win = f.slice(7); $('win').value = state.win; }
      state.page = 0;
    }
    rerender();
  }

  $('q').addEventListener('input', function () { state.q = $('q').value; state.page = 0; rerender(); });
  $('cat').addEventListener('change', function () { state.cat = $('cat').value; state.page = 0; rerender(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; state.page = 0; rerender(); });
  $('win').addEventListener('change', function () { state.win = $('win').value; state.page = 0; rerender(); });
  $('watch').addEventListener('change', function () { state.watch = $('watch').checked; state.page = 0; rerender(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; state.page = 0; rerender(); });
  $('prev').addEventListener('click', function () { if (state.page > 0) { state.page--; rerender(); } });
  $('next').addEventListener('click', function () { state.page++; rerender(); });
  $('close').addEventListener('click', closeDetail);
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      state.sort = th.getAttribute('data-sort');
      $('sort').value = state.sort in SORTS ? state.sort : 'implied';
      if (state.sort === 'rank') $('sort').value = 'implied';
      state.page = 0; rerender();
    });
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="#detail="]') : null;
    if (a) { e.preventDefault(); openDetail(decodeURIComponent(a.getAttribute('href').slice(8))); }
  });
  window.addEventListener('hashchange', applyHash);

  renderLegend();
  applyHash();
})();
