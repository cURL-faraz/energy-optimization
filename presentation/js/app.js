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
    return {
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

  function basisChecks() {
    var B = R.simplex.initial_basis, m = B.m_rows;
    var items = [
      [B.basis_rank_exact === m, 'Basis matrix ' + m + '\u00d7' + m + ', exact rank ' + B.basis_rank_exact + ': nonsingular (numpy condition number ' + B.basis_cond_numpy.toFixed(1) + ').'],
      [B.terminal_row_canonical_ok, 'Terminal row after Stage 1 equals the analytic form \u03a3(\u03b7<sub>c</sub>c<sub>t</sub> \u2212 d<sub>t</sub>/\u03b7<sub>d</sub>) = 0.'],
      [B.degenerate_pivot.rhs_unchanged, 'Degenerate pivot on ' + F.varHTML(B.degenerate_pivot.entering) + ' leaves every right-hand side unchanged; ' + F.varHTML(B.degenerate_pivot.entering) + ' is basic at 0.'],
      [B.x_B_nonnegative, 'x<sub>B</sub> = B<sup>\u22121</sup>b \u2265 0: primal feasible.'],
      [B.is_grid_only_schedule, 'The basic solution is the grid-only schedule; z<sub>0</sub> = ' + F.fmt.eur4(B.initial_objective_float) +
        ' (grid-only baseline: ' + F.fmt.eur4(R.horizon_6h.baselines.grid_only.cost) + ').']
    ];
    document.getElementById('basis-checks').innerHTML = items.map(function (it) {
      return '<li class="' + (it[0] ? '' : 'fail') + '"><span>' + it[1] + '</span></li>';
    }).join('');
  }

  function fullTableau() {
    var T2 = R.simplex.initial_tableaux.T2_initial_basis;
    document.getElementById('tableau-full').innerHTML =
      window.SIMPLEX_VIEWER.tableauHTML(T2, R.simplex.standard_form.columns, {});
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
    table6h(); table24h(); tableValidation(); basisChecks(); fullTableau(); codeSlide();
    window.SIMPLEX_VIEWER.build(document.getElementById('simplex-nav'));
    window.CHARTS.titleSpark(document.getElementById('title-spark'));

    renderMathInElement(document.querySelector('.reveal .slides'), {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
      throwOnError: false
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
    Reveal.on('slidechanged', function (e) { sectionIndicator(e.currentSlide); chartsFor(e.currentSlide); });
    Reveal.on('resize', function () { chartsFor(Reveal.getCurrentSlide()); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
