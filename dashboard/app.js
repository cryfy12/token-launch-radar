// Token Launch Radar — board rendering (v2).
//
// Reads window.RADAR_DATA, written by main.ts into zz-data.js. No network
// calls anywhere: search, category/chain/tier filters, column sorting, the
// pre-token / live-token toggle and the detail drawer all run locally.
//
// The two views are the point of the radar. "Pre-token" is the ranked board:
// 200 protocols that record no token, valued by the model. "Live token" is
// the calibration set — the largest protocols whose token already trades,
// with the market-cap / TVL ratio the model's multiple was taken from — so a
// reader can judge the estimates against tokens that exist.
//
// State can be deep-linked in the URL hash (#detail=<slug>, #cat=<category>,
// #view=live), which is also how the screenshots were taken: same page, same
// code, same numbers as board.json.

(function () {
  'use strict';
  var data = window.RADAR_DATA || { rows: [], comparables: [], stats: {}, model: {} };
  var rows = data.rows || [];
  var live = data.comparables || [];
  var cal = (data.model && data.model.calibration) || {};
  var stats = data.stats || {};

  var state = { sort: 'rank', dir: 1, q: '', cat: '', chain: '', tier: '', view: 'pre' };
  var selected = null;

  var $ = function (id) { return document.getElementById(id); };
  var tbody = $('rows');

  // ------------------------------------------------------------ formatting
  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    var cls = v >= 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(2) + '%</span>';
  }
  function ageLabel(days) {
    if (days === null || days === undefined) return '—';
    if (days < 90) return days + 'd';
    return (days / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function chainsLabel(chains, max) {
    var shown = chains.slice(0, max || 2).join(', ');
    return chains.length > (max || 2) ? shown + ' +' + (chains.length - (max || 2)) : shown;
  }

  // ---------------------------------------------------------------- header
  $('topmeta').innerHTML =
    'Snapshot <b>' + esc(data.as_of || '') + '</b> · DefiLlama protocol index · model <b>' +
    esc((data.model && data.model.name) || '') + '</b>';
  $('headline').textContent =
    (stats.watchlist_total || 40) + ' watchlist protocols, ranked by implied value';
  $('stats').innerHTML = [
    ['Watchlist covered', (stats.watchlist_covered || 0) + ' <small>/ ' + (stats.watchlist_total || 0) + '</small>'],
    ['Pre-token rows scored', stats.rows || rows.length],
    ['Early rows below the floor', stats.early || 0],
    ['Derivative products flagged', stats.derivative || 0],
    ['Live tokens calibrating the model', cal.sample || live.length],
    ['Calibrated multiple (median mcap/TVL)', cal.multiple ? cal.multiple.toFixed(3) + '×' : '—'],
  ].map(function (pair) {
    return '<div><dt>' + pair[0] + '</dt><dd>' + pair[1] + '</dd></div>';
  }).join('');
  $('foot-model').textContent =
    'Model ' + ((data.model && data.model.name) || '') + ': implied value = TVL × ' +
    (cal.multiple ? cal.multiple.toFixed(3) : '—') +
    ' (the median market-cap/TVL of the ' + (cal.sample || 0) +
    ' live-token protocols in this snapshot), adjusted for seven-day growth, age with ' +
    'no token, chain breadth and category. Snapshot ' + (data.as_of || '') +
    ', watchlist floor ' + money(data.floor_usd || 0) + '.';

  // --------------------------------------------------------------- filters
  function fillSelect(el, values) {
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      el.appendChild(o);
    });
  }
  fillSelect($('cat'), [...new Set(rows.map(function (r) { return r.category || 'Uncategorised'; }))].sort());
  fillSelect($('chain'), [...new Set(rows.flatMap(function (r) { return r.chains; }))].sort());

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 &&
          (r.category || '').toLowerCase().indexOf(q) < 0 &&
          r.chains.join(' ').toLowerCase().indexOf(q) < 0 &&
          r.slug.indexOf(q) < 0) return false;
      if (state.cat && (r.category || 'Uncategorised') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier && r.tier !== state.tier) return false;
      return true;
    });
    var key = state.sort;
    out.sort(function (a, b) {
      var av = a[key];
      var bv = b[key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'string') return state.dir * av.localeCompare(bv);
      return state.dir * (av - bv);
    });
    return out;
  }

  // ----------------------------------------------------------------- board
  var maxValue = rows.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);

  function renderBoard() {
    var list = filtered();
    $('count').textContent = list.length + ' rows shown';
    $('board-note').textContent =
      'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.';
    $('empty').hidden = list.length > 0;
    tbody.innerHTML = list.map(function (r) {
      var width = Math.max(2, Math.round((r.implied_value_usd / maxValue) * 100));
      return '<tr data-slug="' + esc(r.slug) + '"' + (selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' +
          '<div class="sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainsLabel(r.chains)) + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageLabel(r.age_days) + '</td>' +
        '<td class="num"><span class="value-cell"><span class="bar"><i style="width:' + width + '%"></i></span>' +
          '<b>' + money(r.implied_value_usd) + '</b></span></td>' +
        '<td><span class="pill ' + r.tier + '">' + r.tier + '</span></td></tr>';
    }).join('');
  }

  function renderLive() {
    var maxRatio = live.reduce(function (m, r) { return Math.max(m, r.ratio); }, 0.01);
    $('count').textContent = live.length + ' live-token comparables shown';
    $('board-note').textContent =
      'Live-token protocols the model was calibrated on, largest TVL first. ' +
      'The median market-cap/TVL across all ' + (cal.sample || live.length) +
      ' of them is the multiple applied to the pre-token board.';
    $('empty').hidden = true;
    tbody.innerHTML = live.map(function (r, i) {
      var width = Math.max(2, Math.round((r.ratio / maxRatio) * 100));
      return '<tr data-live="' + esc(r.slug) + '">' +
        '<td class="rank">' + (i + 1) + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' +
          '<div class="sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainsLabel(r.chains)) + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">—</td>' +
        '<td class="num">—</td>' +
        '<td class="num"><span class="value-cell"><span class="bar"><i style="width:' + width + '%"></i></span>' +
          '<b>' + money(r.mcap_usd) + '</b></span></td>' +
        '<td><span class="pill live">' + r.ratio.toFixed(2) + '× TVL</span></td></tr>';
    }).join('');
  }

  function render() {
    document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
      var label = th.getAttribute('data-label') || th.textContent.replace(/[▲▼]/g, '').trim();
      th.setAttribute('data-label', label);
      th.innerHTML = esc(label) +
        (state.view === 'pre' && state.sort === th.getAttribute('data-sort')
          ? ' <span class="arrow">' + (state.dir === 1 ? '▲' : '▼') + '</span>' : '');
    });
    if (state.view === 'live') renderLive(); else renderBoard();
  }

  // ---------------------------------------------------------------- detail
  function splitCost(step) {
    var at = step.indexOf(' Cost: ');
    if (at < 0) return { body: step, cost: '' };
    return { body: step.slice(0, at + 1), cost: step.slice(at + 1) };
  }

  function showDetail(slug) {
    var r = rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    selected = slug;
    var s = r.score || {};
    var kv = [
      ['TVL', money(r.tvl_usd)],
      ['Calibrated multiple', (s.multiple || cal.multiple || 0).toFixed(3) + '×'],
      ['Seven-day growth', r.change_7d === null ? '—' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(2) + '%'],
      ['Growth multiplier', (s.growth || 1).toFixed(3)],
      ['Age with no token', ageLabel(r.age_days) + (r.listed_at ? ' (since ' + r.listed_at + ')' : '')],
      ['Maturity multiplier', (s.age || 1).toFixed(3)],
      ['Breadth multiplier (' + r.chains.length + ' chains)', (s.breadth || 1).toFixed(3)],
      ['Category factor', (s.category || 1).toFixed(2)],
    ];
    if ((s.penalty || 1) !== 1) kv.push(['Derivative penalty', (s.penalty).toFixed(2)]);
    $('drawer-body').innerHTML =
      '<p class="rank-line">Rank ' + r.rank + ' of ' + rows.length + ' · ' + esc(r.tier) + '</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(r.chains.join(', ')) + '</p>' +
      '<h3>Implied value</h3><dl class="kv">' +
      kv.map(function (pair) {
        return '<div><dt>' + esc(pair[0]) + '</dt><dd>' + esc(pair[1]) + '</dd></div>';
      }).join('') +
      '<div class="total"><dt>Implied value</dt><dd>' + money(r.implied_value_usd) + '</dd></div></dl>' +
      '<p class="model-note">The same function scores every protocol; this page shows the ' +
      'multipliers behind the number board.json carries. It is an estimate, not a price.</p>' +
      '<h3>Farm plan</h3><ol class="farm">' +
      r.farm_steps.map(function (step) {
        var parts = splitCost(step);
        return '<li>' + esc(parts.body) +
          (parts.cost ? '<span class="cost">' + esc(parts.cost) + '</span>' : '') + '</li>';
      }).join('') +
      '</ol>';
    $('drawer').hidden = false;
    $('scrim').hidden = false;
    render();
  }

  function closeDetail() {
    selected = null;
    $('drawer').hidden = true;
    $('scrim').hidden = true;
    render();
  }

  // ---------------------------------------------------------------- method
  function renderMethod() {
    var topLive = live.slice(0, 5);
    $('method').innerHTML =
      '<article><h2>How the value is built</h2>' +
      '<p class="formula">implied = TVL × ' + (cal.multiple ? cal.multiple.toFixed(3) : '—') +
      ' × growth × age × breadth × category</p>' +
      '<p>The multiple is not assumed: it is the median market-cap/TVL of the ' +
      (cal.sample || 0) + ' protocols in this snapshot whose token already trades ' +
      '(middle half: ' + (cal.p25 ? cal.p25.toFixed(2) : '—') + '× to ' +
      (cal.p75 ? cal.p75.toFixed(2) : '—') + '×). Growth is seven-day TVL change, ' +
      'clamped; age rewards protocols proven but still tokenless; breadth credits ' +
      'each extra chain; CDP and stablecoin TVL is discounted because it is mostly ' +
      'other people\'s dollars.</p></article>' +
      '<article><h2>Live-token comparables</h2>' +
      '<p>The largest traded tokens in the snapshot, and what the market pays per ' +
      'dollar of their TVL. Switch Token status to “Live token” for the full set.</p>' +
      '<table><tbody>' +
      topLive.map(function (r) {
        return '<tr><td>' + esc(r.name) + '</td><td class="num">' + money(r.tvl_usd) +
          ' TVL</td><td class="num"><b>' + r.ratio.toFixed(2) + '×</b></td></tr>';
      }).join('') +
      '</tbody></table></article>' +
      '<article><h2>How to read the tiers</h2>' +
      '<p><b>Watchlist</b> — at or above the ' + money(data.floor_usd || 0) +
      ' floor, no token on record: all ' + (stats.watchlist_total || 40) + ' are on the board.</p>' +
      '<p><b>Early</b> — below the floor, still pre-token: where the radar earns its name.</p>' +
      '<p><b>Derivative</b> — wrapped, bridged or exchange products of tokens that ' +
      'already trade: labelled, halved, and kept at the foot of the board.</p></article>';
  }

  // ---------------------------------------------------------------- events
  tbody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr');
    if (tr && tr.getAttribute('data-slug')) showDetail(tr.getAttribute('data-slug'));
  });
  $('drawer-close').addEventListener('click', closeDetail);
  $('scrim').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') closeDetail();
    if (ev.key === '/' && document.activeElement.tagName !== 'INPUT' &&
        document.activeElement.tagName !== 'SELECT') {
      ev.preventDefault();
      $('q').focus();
    }
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      if (state.view !== 'pre') return;
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
      render();
    });
  });
  $('q').addEventListener('input', function (ev) { state.q = ev.target.value; render(); });
  $('cat').addEventListener('change', function (ev) { state.cat = ev.target.value; render(); });
  $('chain').addEventListener('change', function (ev) { state.chain = ev.target.value; render(); });
  $('tier').addEventListener('change', function (ev) { state.tier = ev.target.value; render(); });
  $('reset').addEventListener('click', function () {
    state.q = ''; state.cat = ''; state.chain = ''; state.tier = '';
    $('q').value = ''; $('cat').value = ''; $('chain').value = ''; $('tier').value = '';
    render();
  });
  function setView(view) {
    state.view = view;
    $('view-pre').classList.toggle('on', view === 'pre');
    $('view-live').classList.toggle('on', view === 'live');
    render();
  }
  $('view-pre').addEventListener('click', function () { setView('pre'); });
  $('view-live').addEventListener('click', function () { setView('live'); });

  // ------------------------------------------------------------- deep link
  function applyHash() {
    var params = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (params.get('view') === 'live') setView('live');
    if (params.get('cat')) { state.cat = params.get('cat'); $('cat').value = state.cat; }
    if (params.get('chain')) { state.chain = params.get('chain'); $('chain').value = state.chain; }
    if (params.get('tier')) { state.tier = params.get('tier'); $('tier').value = state.tier; }
    if (params.get('q')) { state.q = params.get('q'); $('q').value = state.q; }
    render();
    if (params.get('detail')) showDetail(params.get('detail'));
  }

  renderMethod();
  applyHash();
})();
