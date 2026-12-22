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
    // results.js stores c_j - z_j; the slides show z_j - c_j
    var rc0 = S.initial_basis.reduced_costs_nonbasic_float;
    var elig = Object.keys(rc0).filter(function (k) { return rc0[k] < 0; });
    var largest = elig.reduce(function (a, k) { return rc0[k] < rc0[a] ? k : a; }, elig[0]);
    return {
      priceVec6: '(' + H6.hourly.price.map(function (v) { return v.toFixed(3); }).join(', ') + ')',
      eligible0: elig.map(F.varHTML).join(', '),
      largest0: F.varHTML(largest) + ' (' + F.num(-rc0[largest]) + ')',
      priceMaxClock: h.clock[h.price.indexOf(pmax)],
      priceMinClock: h.clock[h.price.indexOf(pmin)],
      priceRatio: (pmax / pmin).toFixed(1),
      nVars24: 5 * h.t.length, nVars6: 5 * H6.hourly.t.length,
      nEq24: Object.keys(H24.duals.equality).length, nEq6: Object.keys(H6.duals.equality).length,
      nUb24: Object.keys(H24.duals.inequality).length, nUb6: Object.keys(H6.duals.inequality).length,
      window6: clk[0].slice(0, 5) + '\u2013' + clk[clk.length - 1].slice(6),
      sourcePeriods: src[0] + '\u2013' + src[src.length - 1],
      maxFinalZC: F.num(-Math.min.apply(null, finalRC)),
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
    ub_dual_sign: 'dual sign on \u2264 rows', cs_ub: 'complementary slackness, rows', reduced_cost_neg: 'dual feasibility (z<sub>j</sub> \u2212 c<sub>j</sub> \u2264 0)',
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

  /* ---------------- code excerpts ---------------- */
  // three stages, two tabs each; a tab has one or more parts (snippet key, formula, explanation) and a key message
  var CODE_STAGES = [
    { name: 'Formulation', tabs: [
      { label: 'Objective vector', parts: [{ key: 'objective',
        tex: '\\min\\; Z = \\sum_{t=1}^{T} p_t\\, g_t',
        text: '<p>The objective vector assigns the hourly electricity prices to the grid purchases \\(g_t\\). All other variables get 0, because only grid purchases contribute directly to the original objective.</p>' }],
        msg: 'The mathematical objective becomes the coefficient vector the LP solver needs.' },
      { label: 'Energy-balance constraints', parts: [{ key: 'energy_balance',
        tex: 'g_t + r_t + d_t - c_t = D_t',
        text: '<p>One equality constraint per hour. Grid, solar and discharge get \\(+1\\) and charging gets \\(-1\\) in their columns of \\(A_{eq}\\). Demand goes to the right-hand side \\(b_{eq}\\).</p>' }],
        msg: 'The energy-balance equation becomes a row of the constraint matrix.' }] },
    { name: 'Optimization', tabs: [
      { label: 'HiGHS solver call', wide: true, parts: [{ key: 'solver_call',
        tex: '\\min\\; c^{\\top}x \\quad \\text{s.t.}\\quad A_{ub}x \\le b_{ub},\\;\\; A_{eq}x = b_{eq},\\;\\; x \\ge 0',
        text: '<p>SciPy\u2019s <code>linprog</code> is the interface: it passes the complete LP to <strong>HiGHS</strong>, which performs the optimization.</p>' +
          '<p><code>method</code> selects the HiGHS algorithm:<br><code>highs-ds</code>: dual revised simplex<br><code>highs-ipm</code>: interior-point method</p>' }],
        msg: 'Here the solver receives the formulated LP and computes its solution.' },
      { label: 'Bland\u2019s rule', parts: [{ key: 'bland_entering',
        tex: 'j=\\min\\{\\,k:\\ \\bar c_k<0,\\ k\\text{ nonbasic}\\,\\}',
        text: '<p class="caption">The code stores \\(\\bar c_k=c_k-z_k\\), so \\(\\bar c_k<0\\) is the test <span style="white-space:nowrap">\\(z_k-c_k>0\\)</span> of the earlier slides.</p>' +
          '<p><strong>Our own</strong> tabular primal simplex for the six-hour model. It uses exact fractions (Python\u2019s <code>Fraction</code>), and Bland\u2019s rule for the entering and leaving variables, which prevents cycling.</p>' +
          '<p>This is not HiGHS\u2019s internal algorithm. We check our result against HiGHS dual revised simplex.</p>' }],
        msg: 'We did not rely only on an external solver: we implemented an exact, traceable simplex for the six-hour model.' }] },
    { name: 'Interpretation and verification', tabs: [
      { label: 'Solution extraction', parts: [{ key: 'extraction',
        tex: '\\begin{aligned}x=[\\,&g_1,\\ldots,g_T\\mid r_1,\\ldots,r_T\\mid\\\\ &c_1,\\ldots,c_T\\mid d_1,\\ldots,d_T\\mid\\\\ &s_1,\\ldots,s_T\\,]\\end{aligned}',
        text: '<p>The solver returns one vector with all decision variables. <code>split</code> cuts it into five hourly arrays: grid purchases, solar usage, charging, discharging and stored energy.</p>' }],
        msg: 'The raw solver output becomes interpretable hourly decisions.' },
      { label: 'Validation', parts: [
        { key: 'validation_balance', title: 'A. Primal feasibility: energy balance',
          tex: '\\max_t\\,\\lvert g_t+r_t+d_t-c_t-D_t\\rvert\\le\\varepsilon',
          text: '<p>We recompute the balance of every hour from the solution. A violation above the tolerance raises an error.</p>' },
        { key: 'validation_duality', title: 'B. Primal-dual optimality: strong duality',
          tex: '\\lvert Z_P-Z_D\\rvert\\le\\varepsilon',
          text: '<p>\\(Z_D\\) is computed from the dual multipliers and compared with the solver\u2019s primal objective \\(Z_P\\). At an optimum they must agree.</p>' }],
        msg: 'A checks primal feasibility; B checks that the primal and dual objectives agree. <span class="caption">Two examples: the module also checks battery dynamics, terminal state, bounds, dual feasibility and complementary slackness.</span>' }] }
  ];
  function codeSlide() {
    var CS = window.CODE_SNIPPETS || {}, bar = document.getElementById('code-tabs'), body = document.getElementById('code-body');
    function partHTML(p) {
      var sn = CS[p.key];
      var code = sn ? '<pre class="code"><code class="language-python"></code></pre><div class="code-meta"><code>' + sn.file + '</code>, lines ' + sn.start_line + '\u2013' + sn.end_line + '</div>'
        : '<p class="c-neg">Excerpt ' + p.key + ' is missing: run python run_all.py</p>';
      return '<div class="code-part"><div class="code-text">' + (p.title ? '<h4>' + p.title + '</h4>' : '') + '<div class="code-eq"></div><div class="code-exp">' + p.text + '</div></div><div class="code-src">' + code + '</div></div>';
    }
    function show(tab, btn) {
      body.className = (tab.wide ? 'wide' : '') + (tab.parts.length > 1 ? ' multi' : '');
      body.innerHTML = tab.parts.map(partHTML).join('') + '<p class="claim small-claim">' + tab.msg + '</p>';
      tab.parts.forEach(function (p, i) {
        var el = body.children[i], code = el.querySelector('pre code');
        katex.render(p.tex, el.querySelector('.code-eq'), { displayMode: true, throwOnError: false });
        if (code) { code.textContent = CS[p.key].code; if (window.hljs) window.hljs.highlightElement(code); }
      });
      renderMathInElement(body, { delimiters: [{ left: '\\(', right: '\\)', display: false }], throwOnError: false });
      bar.querySelectorAll('.btn').forEach(function (b) { b.classList.toggle('on', b === btn); b.setAttribute('aria-pressed', b === btn); });
      bar.querySelectorAll('.code-stage').forEach(function (g) { g.classList.toggle('on', g.contains(btn)); });
    }
    CODE_STAGES.forEach(function (st, i) {
      var g = document.createElement('div');
      g.className = 'code-stage st' + (i + 1);
      g.innerHTML = '<div class="code-stage-name">' + (i + 1) + '. ' + st.name + '</div>';
      st.tabs.forEach(function (tab) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn small-btn'; b.textContent = tab.label;
        b.addEventListener('click', function () { show(tab, b); b.blur(); });   // blur: arrow keys and space stay with the slides
        g.appendChild(b);
      });
      bar.appendChild(g);
    });
    show(CODE_STAGES[0].tabs[0], bar.querySelector('.btn'));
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
    table6h(); table24h(); solarExport(); tableValidation(); basisMatrixFull(); codeSlide();
    window.BASIS_PROOF.build();
    window.PIPELINE.build();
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
