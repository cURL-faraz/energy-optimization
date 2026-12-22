/* Deck bootstrap: fills every data binding from window.RESULTS, builds tables,
   renders math, starts Reveal and draws charts lazily when their slide is shown. */
(function () {
  'use strict';
  var R = window.RESULTS, F = window.FMT;

  if (!R) {
    document.querySelector('.reveal .slides').insertAdjacentHTML('afterbegin',
      '<section><h2 class="error-banner">results.js is missing</h2><p>Run <code>python run_all.py</code> from the project root, then reload.</p></section>');
  }

  /* ---------------- derived values (computed from RESULTS, never typed) ---------------- */
  function derived() {
    var H24 = R.horizon_24h, H6 = R.horizon_6h, h = H24.hourly, S = R.simplex;
    var pmax = Math.max.apply(null, h.price), pmin = Math.min.apply(null, h.price);
    var opt = H24.objective['highs-ds'], grid = H24.baselines.grid_only.cost, solar = H24.baselines.solar_only.cost;
    var sunny = h.alpha.filter(function (a, i) { return h.solar_avail[i] > 0; });
    var finalRC = Object.keys(S.final_reduced_costs).map(function (k) { return S.final_reduced_costs[k]; });
    var clk = S.instance.clock, src = S.instance.source_periods;
    var beta = h.beta.reduce(function (a, b) { return a + b; }, 0);
    var rc0 = S.initial_basis.reduced_costs_nonbasic_float;
    var elig = Object.keys(rc0).filter(function (k) { return rc0[k] < 0; });
    var mostNeg = elig.reduce(function (a, k) { return rc0[k] < rc0[a] ? k : a; }, elig[0]);
    return {
      priceVec6: '(' + H6.hourly.price.map(function (v) { return v.toFixed(3); }).join(', ') + ')',
      eligible0: elig.map(F.varHTML).join(', '),
      mostNeg0: F.varHTML(mostNeg) + ' (' + F.num(rc0[mostNeg]) + ')',
      priceMaxClock: h.clock[h.price.indexOf(pmax)],
      priceMinClock: h.clock[h.price.indexOf(pmin)],
      priceRatio: (pmax / pmin).toFixed(1),
      nVars24: 5 * h.t.length, nVars6: 5 * H6.hourly.t.length,
      nEq24: Object.keys(H24.duals.equality).length, nEq6: Object.keys(H6.duals.equality).length,
      nUb24: Object.keys(H24.duals.inequality).length, nUb6: Object.keys(H6.duals.inequality).length,
      window6: clk[0].slice(0, 5) + '\u2013' + clk[clk.length - 1].slice(6),
      sourcePeriods: src[0] + '\u2013' + src[src.length - 1],
      minFinalRC: F.num(Math.min.apply(null, finalRC)),
      saveVsGrid: F.fmt.pct((grid - opt) / grid),
      saveVsSolar: F.fmt.pct((solar - opt) / solar),
      avgSolarValue: '\u20ac' + (-sunny.reduce(function (a, b) { return a + b; }, 0) / sunny.length).toFixed(3),
      capValue: '\u20ac' + (-beta).toFixed(3) + ' per kWh of capacity',
      nBinding: H24.binding_constraints.length + ' (of which ' +
        H24.binding_constraints.filter(function (b) { return b.nonzero_dual; }).length + ' with a nonzero dual)'
    };
  }

  function fillBindings(D) {
    document.querySelectorAll('[data-r]').forEach(function (e) {
      var v = F.get(R, e.getAttribute('data-r'));
      var f = F.fmt[e.getAttribute('data-fmt') || 'raw'];
      if (v === undefined) { e.innerHTML = '<span class="c-neg">missing</span>'; console.warn('missing', e.getAttribute('data-r')); return; }
      e.innerHTML = f(v);
    });
    document.querySelectorAll('[data-d]').forEach(function (e) {
      var v = D[e.getAttribute('data-d')];
      e.innerHTML = v === undefined ? '<span class="c-neg">missing</span>' : v;
    });
  }

  /* ---------------- tables ---------------- */
  function table6h() {
    var h = R.horizon_6h.hourly, n = F.num;
    var rows = ['<thead><tr><th>t</th><th>clock</th><th>D<sub>t</sub></th><th>A<sub>t</sub></th><th>p<sub>t</sub></th></tr></thead><tbody>'];
    h.t.forEach(function (t, i) {
      rows.push('<tr><td>' + t + '</td><td>' + h.clock[i] + '</td><td>' + n(h.demand[i], 2) + '</td><td class="c-solar">' +
        n(h.solar_avail[i], 2) + '</td><td>' + h.price[i].toFixed(3) + '</td></tr>');
    });
    document.getElementById('table-6h-inputs').innerHTML = rows.join('') + '</tbody>';
  }

  function table24h() {
    var h = R.horizon_24h.hourly, n = F.num;
    var cols = [['clock', 'hour'], ['demand', 'D'], ['solar_avail', 'A'], ['price', 'p'], ['g', 'g'], ['r', 'r'], ['c', 'c'],
      ['d', 'd'], ['s', 's'], ['curtailment', 'curtailed'], ['grid_cost', 'cost'], ['lambda', '\u03bb']];
    var html = '<table class="data compact"><thead><tr>' + cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>';
    h.t.forEach(function (_, i) {
      html += '<tr>' + cols.map(function (c) {
        var v = h[c[0]][i];
        return '<td>' + (typeof v === 'number' ? n(v, 3) : v) + '</td>';
      }).join('') + '</tr>';
    });
    document.getElementById('table-24h').innerHTML = html + '</tbody></table>';
  }

  var CHECK_LABELS = {
    balance: 'energy balance (A)', dynamics: 'battery dynamics (C)', terminal: 'terminal condition (H)',
    solar_cap: 'solar limit (B)', soc_cap: 'capacity (D)', charge_cap: 'charge limit (E)', discharge_cap: 'discharge limit (F)',
    nonnegativity: 'nonnegativity', objective: 'objective = c\u1d40x', duality_gap: 'strong duality gap',
    ub_dual_sign: 'dual sign on \u2264 rows', cs_ub: 'complementary slackness, rows', reduced_cost_neg: 'dual feasibility (c\u0304 \u2265 0)',
    cs_bounds: 'complementary slackness, bounds'
  };
  function tableValidation() {
    var a = R.horizon_24h.validation_max_residuals, b = R.horizon_6h.validation_max_residuals;
    function res(v) { return v === 0 ? '&lt;10<sup>\u22129</sup>' : F.fmt.sci(v); }
    var html = '<thead><tr><th>check (max residual)</th><th>24 h</th><th>6 h</th></tr></thead><tbody>';
    Object.keys(a).forEach(function (k) {
      html += '<tr><td>' + (CHECK_LABELS[k] || k) + '</td><td>' + res(a[k]) + '</td><td>' + res(b[k]) + '</td></tr>';
    });
    document.getElementById('table-validation').innerHTML = html + '</tbody>';
    var s24 = R.horizon_24h.simultaneous_charge_discharge, s6 = R.horizon_6h.simultaneous_charge_discharge;
    function desc(l) { return l.length ? 'at ' + l.map(function (x) { return x.clock; }).join(', ') : 'none'; }
    document.getElementById('simul-cd').innerHTML = 'Simultaneous charging and discharging (c<sub>t</sub> &gt; 0 and d<sub>t</sub> &gt; 0): 24 h ' +
      desc(s24) + '; 6 h ' + desc(s6) + '. Tolerance 10<sup>\u22126</sup>. Residuals are exported rounded to 9 decimals.';
  }

  /* six-hour extension with solar export: every number comes from solar_export.js */
  function solarExport() {
    var X = window.SOLAR_EXPORT, h = X.hourly, n = F.num;
    function eur(v, k) { return (v < 0 ? '\u2212' : '') + '\u20ac' + Math.abs(v).toFixed(k); }
    function sum(k) { return h[k].reduce(function (a, b) { return a + b; }, 0); }
    document.querySelectorAll('[data-x]').forEach(function (e) {
      e.innerHTML = F.fmt[e.getAttribute('data-fmt')](F.get(X, e.getAttribute('data-x')));
    });
    document.getElementById('ext-pct').textContent = X.comparison.saving_percent.toFixed(2) + '%';

    // [key, header, decimals, total?, class]
    var cols = [['clock', 'hour'], ['price_buy', 'p<sup>buy</sup>', 3], ['price_sell', 'p<sup>sell</sup>', 3, 0, 'xnew'],
      ['solar_avail', 'A', 2, 1], ['demand', 'D', 2, 1], ['g', 'g', 3, 1], ['r', 'r', 3, 1], ['e', 'e', 3, 1, 'xnew'],
      ['c', 'c', 3, 1], ['d', 'd', 3, 1], ['s', 's', 3], ['purchase_cost', 'cost', 4, 1], ['export_revenue', 'revenue', 4, 1, 'xnew'],
      ['net_cost', 'net', 4, 1]];
    function cls(c) { return c[4] ? ' class="' + c[4] + '"' : ''; }
    function show(v, k) { return (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(k); }
    document.getElementById('table-export').innerHTML =
      '<thead><tr>' + cols.map(function (c) { return '<th' + cls(c) + '>' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      h.t.map(function (_, i) {
        return '<tr>' + cols.map(function (c) {
          var v = h[c[0]][i];
          return '<td' + cls(c) + '>' + (typeof v === 'number' ? show(v, c[2]) : v) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '<tr class="total">' + cols.map(function (c, i) {
        return '<td' + cls(c) + '>' + (i === 0 ? 'total' : c[3] ? show(sum(c[0]), c[2]) : '') + '</td>';
      }).join('') + '</tr></tbody>';

    var both = X.simultaneous_import_export;
    document.getElementById('ext-caption').innerHTML = 'Energy in kWh, prices in EUR/kWh, money in EUR; s = stored energy at the end of the hour. ' +
      'p<sup>sell</sup> is an <strong>illustrative assumption</strong> (' + Math.round(100 * X.sell_to_buy_ratio) +
      '% of p<sup>buy</sup>), not a real tariff. Solved with HiGHS; all constraints checked. Hours with import and export together: ' +
      (both.length ? both.join(', ') : 'none') + '.';

    var unused = X.original_unused_solar;
    document.getElementById('ext-why').innerHTML = (unused < 1e-6
      ? 'The original optimum already used all its solar (unused: ' + n(unused, 2) + ' kWh). '
      : 'The original optimum left ' + n(unused, 2) + ' kWh of solar unused. ') +
      'With export, the building sells ' + n(X.exported_total, 2) + ' kWh for ' + eur(X.export_revenue, 4) +
      ', but its grid purchases rise by ' + eur(X.purchase_cost - X.comparison.z_original, 4) + ' because the battery must cover the difference.';

    var sold = [], val = [];
    h.t.forEach(function (t, i) {
      if (h.e[i] > 1e-6) { sold.push(h.clock[i].slice(0, 5)); val.push(h.price_sell[i].toFixed(3) + ' &gt; ' + X.original_solar_value[i].toFixed(3)); }
    });
    document.getElementById('ext-when').innerHTML = 'When p<sup>sell</sup> is above the value of solar inside the building, the dual \u2212\u03b1<sub>t</sub> of the original six-hour model. ' +
      'That holds in the hours starting ' + sold.join(' and ') + ' (' + val.join('; ') + '). Saving at other price levels: ' +
      X.sensitivity.map(function (s) { return Math.round(100 * s.ratio) + '%: ' + s.saving_percent.toFixed(2) + '%'; }).join(', ') + '.';
  }

  /* x_B = B^-1 b of the starting basis, by hour (values from the exact tableau T2) */
  function tableXB() {
    var T2 = R.simplex.initial_tableaux.T2_initial_basis, T = R.simplex.instance.T;
    var val = {};
    T2.basis.forEach(function (b, i) { val[b] = T2.rhs[i]; });
    var cols = [['g', 'g_'], ['s', 's_'], ['c', 'c_'], ['\u03c3<sup>r</sup>', '\u03c3solar['], ['\u03c3<sup>s</sup>', '\u03c3soc['],
      ['\u03c3<sup>c</sup>', '\u03c3charge['], ['\u03c3<sup>d</sup>', '\u03c3discharge[']];
    var html = '<thead><tr><th>t</th>' + cols.map(function (c) { return '<th>' + c[0] + '<sub>t</sub></th>'; }).join('') + '</tr></thead><tbody>';
    for (var t = 1; t <= T; t++) {
      html += '<tr><td>' + t + '</td>' + cols.map(function (c) {
        var name = c[1] + t + (c[1].slice(-1) === '[' ? ']' : '');
        return '<td>' + (name in val ? F.num(val[name], 2) : '<span class="muted">\u2013</span>') + '</td>';
      }).join('') + '</tr>';
    }
    document.getElementById('table-xb').innerHTML = html + '</tbody>';
  }

  function tableRC0() {
    var rc = R.simplex.initial_basis.reduced_costs_nonbasic_float, T = R.simplex.instance.T;
    var html = '<thead><tr><th>t</th><th>c\u0304(r<sub>t</sub>)</th><th>c\u0304(c<sub>t</sub>)</th><th>c\u0304(d<sub>t</sub>)</th></tr></thead><tbody>';
    function cell(k) {
      if (!(k in rc)) return '<td class="muted">basic</td>';
      return '<td class="' + (rc[k] < 0 ? 'c-neg' : '') + '">' + F.num(rc[k]) + '</td>';
    }
    for (var t = 1; t <= T; t++) html += '<tr><td>' + t + '</td>' + cell('r_' + t) + cell('c_' + t) + cell('d_' + t) + '</tr>';
    document.getElementById('table-rc0').innerHTML = html + '</tbody>';
  }

  function basisMatrixFull() {
    var B = R.simplex.initial_basis, rows = R.simplex.standard_form.rows;
    var html = '<table class="tab bm"><thead><tr><th></th>' + B.basis_column_order.map(function (c) { return '<th>' + F.varHTML(c) + '</th>'; }).join('') +
      '</tr></thead><tbody>';
    B.basis_matrix.forEach(function (r, i) {
      html += '<tr><th>' + F.rowName(rows[i]) + '</th>' + r.map(function (v) {
        return '<td class="' + (v === '0' ? 'zero' : 'nz') + '">' + (v === '0' ? '\u00b7' : v.replace('-', '\u2212')) + '</td>';
      }).join('') + '</tr>';
    });
    var box = document.getElementById('bmat-full');
    box.innerHTML = '<div class="bm-head"><span>Basis matrix B (' + rows.length + '\u00d7' + rows.length + '), exact entries from the code. det B = ' +
      B.basis_determinant_exact + '.</span><button class="btn small-btn" type="button" id="bmat-close">Close</button></div>' + html + '</tbody></table>';
    function toggle() { box.hidden = !box.hidden; }
    document.getElementById('bmat-toggle').addEventListener('click', toggle);
    document.getElementById('bmat-close').addEventListener('click', toggle);
  }

  function basisChecks() {
    var B = R.simplex.initial_basis, m = B.m_rows;
    var items = [
      [B.basis_rank_exact === m, 'Basis: exact rank ' + B.basis_rank_exact + ' of ' + m + ', det B = ' + B.basis_determinant_exact + '.'],
      [B.multipliers_three_way_agree, 'Multipliers: B<sup>\u1d40</sup>y = c<sub>B</sub>, c<sub>B</sub><sup>\u1d40</sup>B<sup>\u22121</sup> and the formulas agree.'],
      [B.reduced_costs_three_way_agree, 'Reduced costs: tableau z-row, c<sub>j</sub> \u2212 y<sup>\u1d40</sup>A<sub>j</sub> and the formulas agree.'],
      [B.primal_feasible && !B.dual_feasible, 'Primal feasible: ' + (B.primal_feasible ? 'yes' : 'no') + '; dual feasible: ' + (B.dual_feasible ? 'yes' : 'no') + '.']
    ];
    document.getElementById('basis-checks').innerHTML = items.map(function (it) {
      return '<li class="' + (it[0] ? '' : 'fail') + '"><span>' + it[1] + '</span></li>';
    }).join('');
  }

  /* ---------------- code excerpts ---------------- */
  var SNIPPETS = [
    { key: 'objective', label: 'Objective', tex: '\\min\\; Z = \\sum_{t} p_t\\, g_t', desc: 'Cost vector c: the price p<sub>t</sub> on the g block, zero on r, c, d, s.' },
    { key: 'energy_balance', label: 'Energy balance', tex: 'g_t + r_t + d_t - c_t = D_t \\quad (\\lambda_t)', desc: 'One row of A<sub>eq</sub> per hour; the column index helper maps (variable, t) to the block layout.' },
    { key: 'solver_call', label: 'Solver call', tex: '\\min\\, c^{\\top}x \\;\\text{s.t.}\\; A_{ub}x \\le b_{ub},\\; A_{eq}x = b_{eq},\\; x \\ge 0', desc: 'SciPy <code>linprog</code> with HiGHS; <code>highs-ds</code> for the solution, <code>highs-ipm</code> as a cross-check.' },
    { key: 'extraction', label: 'Extraction', tex: 'x^* = [\\,g \\mid r \\mid c \\mid d \\mid s\\,]', desc: 'Split the solution vector back into the five hourly variable families.' },
    { key: 'validation_balance', label: 'Validation', tex: '\\max_t \\lvert g_t + r_t + d_t - c_t - D_t \\rvert \\le \\varepsilon', desc: 'Every constraint family is re-checked on the returned solution.' },
    { key: 'validation_duality', label: 'Strong duality', tex: 'b_{eq}^{\\top}y_{eq} + b_{ub}^{\\top}y_{ub} = c^{\\top}x^*', desc: 'Primal and dual objective values must coincide at the optimum.' }
  ];
  function codeSlide() {
    var CS = window.CODE_SNIPPETS || {}, tabs = document.getElementById('code-tabs');
    var avail = SNIPPETS.filter(function (s) { return CS[s.key]; });
    function show(s) {
      var sn = CS[s.key], code = document.getElementById('code-view');
      code.textContent = sn.code;
      code.removeAttribute('data-highlighted');
      if (window.hljs) window.hljs.highlightElement(code);
      katex.render(s.tex, document.getElementById('code-eq'), { displayMode: true, throwOnError: false });
      document.getElementById('code-desc').innerHTML = s.desc;
      document.getElementById('code-meta').innerHTML = '<code>' + sn.file + '</code>, lines ' + sn.start_line + '\u2013' + sn.end_line;
      Array.prototype.forEach.call(tabs.children, function (b) { b.classList.toggle('on', b.getAttribute('data-k') === s.key); });
    }
    avail.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.textContent = s.label; b.setAttribute('data-k', s.key);
      b.addEventListener('click', function () { show(s); });
      tabs.appendChild(b);
    });
    if (avail.length) show(avail[0]);
    else document.getElementById('code-view').textContent = 'code_snippets.js is missing: run python run_all.py';
  }

  /* ---------------- section indicator ---------------- */
  var SECTIONS = [];
  function sectionIndicator(slide) {
    if (!slide) return;
    var box = document.getElementById('section-indicator');
    var name = slide.getAttribute('data-section') || '';
    var i = SECTIONS.indexOf(name);
    box.querySelector('.name').textContent = name;
    box.querySelector('.track').innerHTML = SECTIONS.map(function (s, j) {
      return '<i class="' + (j === i ? 'on' : (j < i ? 'done' : '')) + '"></i>';
    }).join('');
    document.body.classList.toggle('is-title', slide.classList.contains('title-slide'));
  }

  /* ---------------- charts: lazy draw + resize ---------------- */
  var drawn = {};
  function chartsFor(slide) {
    if (!slide) return;
    slide.querySelectorAll('.chart').forEach(function (c) {
      var fn = window.CHARTS.byId[c.id];
      if (!fn) return;
      if (!drawn[c.id]) { fn(c); drawn[c.id] = true; }
      else Plotly.Plots.resize(c);
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    if (!R) { Reveal.initialize({ hash: true }); return; }
    var D = derived();
    fillBindings(D);
    table6h(); table24h(); solarExport(); tableValidation(); tableXB(); tableRC0(); basisChecks(); basisMatrixFull(); codeSlide();
    window.BASIS_PROOF.build();
    window.SIMPLEX_VIEWER.build(document.getElementById('simplex-nav'));
    window.CHARTS.titleSpark(document.getElementById('title-spark'));

    renderMathInElement(document.querySelector('.reveal .slides'), {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
      throwOnError: false,
      trust: function (c) { return c.command === '\\htmlClass'; },
      strict: function (code) { return code === 'htmlExtension' ? 'ignore' : 'warn'; }
    });

    document.querySelectorAll('.reveal .slides > section').forEach(function (s) {
      var n = s.getAttribute('data-section');
      if (n && SECTIONS.indexOf(n) < 0) SECTIONS.push(n);
    });

    Reveal.initialize({
      width: 1280, height: 720, margin: 0.03, center: false,
      hash: true, controls: true, progress: true, slideNumber: 'c/t', overview: true,
      transition: 'fade', transitionSpeed: 'fast', backgroundTransition: 'none',
      pdfSeparateFragments: false,
      plugins: [window.RevealNotes].filter(Boolean)
    }).then(function () {
      sectionIndicator(Reveal.getCurrentSlide());
      chartsFor(Reveal.getCurrentSlide());
    });
    window.BASIS_PROOF.start();
    Reveal.on('slidechanged', function (e) { sectionIndicator(e.currentSlide); chartsFor(e.currentSlide); });
    Reveal.on('resize', function () { chartsFor(Reveal.getCurrentSlide()); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
