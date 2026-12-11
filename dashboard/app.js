// Token Launch Radar — board rendering: sort, filter, detail view.
// Reads window.RADAR_DATA written by main.ts. No network calls anywhere.

(function () {
  var data = window.RADAR_DATA || { rows: [] };
  var rows = data.rows || [];
  var state = { sort: 'rank', dir: 1, q: '', cat: '', chain: '', tier: '' };
  var selected = null;

  var $ = function (id) { return document.getElementById(id); };
  var tbody = $('rows');
  var detail = $('detail');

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
    var sign = v >= 0 ? '+' : '';
    return '<span class="' + cls + '">' + sign + v.toFixed(1) + '%</span>';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function fillSelect(el, values) {
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      el.appendChild(o);
    });
  }

  var cats = [...new Set(rows.map(function (r) { return r.category || 'Uncategorised'; }))].sort();
  var chains = [...new Set(rows.flatMap(function (r) { return r.chains; }))].sort();
  fillSelect($('cat'), cats);
  fillSelect($('chain'), chains);

  $('meta').textContent = 'Snapshot ' + (data.as_of || '') + ' · watchlist floor ' +
    money(data.floor_usd || 0) + ' · ' + rows.length + ' protocols ranked';

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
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

  function render() {
    var list = filtered();
    $('count').textContent = list.length + ' of ' + rows.length + ' protocols shown';
    tbody.innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td>' + r.rank + '</td>' +
        '<td class="name">' + esc(r.name) + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 3).join(', ')) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td><span class="pill ' + r.tier + '">' + r.tier + '</span></td></tr>';
    }).join('');
  }

  function showDetail(slug) {
    var r = rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    selected = slug;
    var s = r.score || {};
    var steps = r.farm_steps.map(function (st) { return '<li>' + esc(st) + '</li>'; }).join('');
    detail.innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="facts">Rank <b>#' + r.rank + '</b> · Implied value <b>' + money(r.implied_value_usd) + '</b> · ' +
      'TVL <b>' + money(r.tvl_usd) + '</b> · 7d <b>' + (r.change_7d === null ? '—' : r.change_7d.toFixed(1) + '%') + '</b> · ' +
      'Category <b>' + esc(r.category || '—') + '</b> · Chains <b>' + esc(r.chains.join(', ')) + '</b> · ' +
      'First tracked <b>' + esc(r.listed_at || 'unknown') + '</b> · Tier <b>' + r.tier + '</b></p>' +
      '<p class="model">Value model: base 0.30 × TVL = ' + money(s.base || 0) +
      ' · growth ×' + (s.growth || 1).toFixed(2) +
      ' · age ×' + (s.age || 1).toFixed(2) +
      ' · breadth ×' + (s.breadth || 1).toFixed(2) +
      ' · penalty ×' + (s.penalty || 1).toFixed(2) + '.</p>' +
      '<h3>Farm plan</h3><ol>' + steps + '</ol>';
    render();
  }

  tbody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr');
    if (tr) showDetail(tr.getAttribute('data-slug'));
  });

  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' || key === 'category' || key === 'chains' ? 1 : -1; }
      render();
    });
  });

  $('q').addEventListener('input', function (ev) { state.q = ev.target.value; render(); });
  $('cat').addEventListener('change', function (ev) { state.cat = ev.target.value; render(); });
  $('chain').addEventListener('change', function (ev) { state.chain = ev.target.value; render(); });
  $('tier').addEventListener('change', function (ev) { state.tier = ev.target.value; render(); });
  $('reset').addEventListener('click', function () {
    state = { sort: 'rank', dir: 1, q: '', cat: '', chain: '', tier: '' };
    $('q').value = ''; $('cat').value = ''; $('chain').value = ''; $('tier').value = '';
    render();
  });

  render();
})();
