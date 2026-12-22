/* Iteration navigator for the exact six-hour primal simplex (Bland's rule).
   Classroom tableau layout: one row per basic variable, one column per variable
   plus RHS (and the ratio test), and a labelled objective row (z_j - c_j, z).
   results.js stores the opposite sign, c_j - z_j; it is negated here, for display only.
   Data: window.RESULTS.simplex (written by src/simplex.py via run_all.py).
   Navigation uses buttons only, so Reveal's keyboard shortcuts are untouched. */
(function () {
  'use strict';
  var R = window.RESULTS, F = window.FMT;

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  var GROUPS = [['g', 'g'], ['r', 'r'], ['c', 'c'], ['d', 'd'], ['s', 's'],
    ['\u03c3solar', '\u03c3<sup>r</sup>'], ['\u03c3soc', '\u03c3<sup>s</sup>'], ['\u03c3charge', '\u03c3<sup>c</sup>'], ['\u03c3discharge', '\u03c3<sup>d</sup>']];
  function groupOf(name) {
    for (var g = 0; g < GROUPS.length; g++) {
      var p = GROUPS[g][0];
      if (name.indexOf(p.length === 1 ? p + '_' : p + '[') === 0) return g;
    }
    return -1;
  }

  /* full tableau: basic rows x all variable columns + RHS (+ ratio), objective row last */
  function tableauHTML(tab, opts) {
    opts = opts || {};
    var cols = R.simplex.standard_form.columns;
    var inB = {};
    tab.basis.forEach(function (b) { inB[b] = true; });

    // group header row (variable families)
    var spans = [];
    cols.forEach(function (c) {
      var g = groupOf(c);
      if (spans.length && spans[spans.length - 1].g === g) spans[spans.length - 1].n++;
      else spans.push({ g: g, n: 1 });
    });
    var h = ['<table class="tab classroom"><thead><tr class="grp"><th></th>'];
    spans.forEach(function (sp, i) {
      h.push('<th colspan="' + sp.n + '" class="g' + (i % 2) + '">' + (sp.g >= 0 ? GROUPS[sp.g][1] : '') + '</th>');
    });
    h.push('<th class="rhs"></th>' + (opts.ratios ? '<th></th>' : '') + '</tr><tr><th>Basis</th>');
    cols.forEach(function (c) {
      var cls = [];
      if (c === opts.entering) cls.push('pcol');
      if (inB[c]) cls.push('bcol');
      h.push('<th' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + F.varHTML(c) + '</th>');
    });
    h.push('<th class="rhs">RHS</th>');
    if (opts.ratios) h.push('<th>ratio</th>');
    h.push('</tr></thead><tbody>');

    tab.basis.forEach(function (b, i) {
      var prow = b === opts.leaving;
      h.push('<tr' + (prow ? ' class="prow"' : '') + '><th>' + F.varHTML(b) + '</th>');
      cols.forEach(function (c, j) {
        var v = tab.rows[i][j], cls = [];
        if (Math.abs(v) < 1e-12) cls.push('zero');
        if (c === opts.entering) cls.push(prow ? 'pel' : 'pcol');
        h.push('<td' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + F.num(v) + '</td>');
      });
      h.push('<td class="rhs">' + F.num(tab.rhs[i]) + '</td>');
      if (opts.ratios) {
        var r = opts.ratios[b];
        h.push('<td class="ratio-c">' + (r === undefined ? '' : F.num(r)) + '</td>');
      }
      h.push('</tr>');
    });

    h.push('<tr class="zrow"><th>obj. row: z<sub>j</sub>\u2212c<sub>j</sub></th>');
    cols.forEach(function (c, j) {
      var v = -tab.reduced_costs[j], cls = [];
      if (v > 1e-12) cls.push('elig');
      if (Math.abs(v) < 1e-12) cls.push('zero');
      if (c === opts.entering) cls.push('pcol');
      h.push('<td' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + F.num(v) + '</td>');
    });
    h.push('<td class="rhs">z = ' + F.num(tab.z) + '</td>' + (opts.ratios ? '<td></td>' : '') + '</tr>');
    h.push('</tbody></table>');
    return h.join('');
  }

  function arrowOps(s) {
    // z-row is shown as z_j - c_j, so its multiplier changes sign: "- (-49/250) R1" -> "- (49/250) R1"
    if (s.indexOf('z-row') === 0) s = s.replace(/- \((-?)([^)]+)\)/, function (_, neg, v) { return '- (' + (neg ? '' : '-') + v + ')'; });
    return s.replace(/<-/g, '\u2190');
  }

  function build(root) {
    var S = R.simplex, its = S.iterations, N = its.length, NSTEPS = N + 1, k = 0;

    var head = el('div', 'nav-head');
    var title = el('h2', null, '');
    var prev = el('button', 'btn', 'Previous'), next = el('button', 'btn', 'Next');
    prev.type = next.type = 'button';
    var count = el('span', 'iter-count');
    head.append(title, prev, count, next);
    var dots = el('div', 'iter-dots');
    for (var d = 0; d < NSTEPS; d++) {
      (function (i) {
        var b = el('button');
        b.type = 'button';
        b.title = i < N ? 'Iteration ' + its[i].iteration : 'Optimal tableau';
        b.setAttribute('aria-label', b.title);
        b.addEventListener('click', function () { show(i); });
        dots.appendChild(b);
      })(d);
    }

    var grid = el('div', 'sx');
    var side = el('div', 'side');
    var tabWrap = el('div', 'tab-wrap scroll');
    grid.append(side, tabWrap);
    root.append(head, dots, grid);

    function show(i) {
      k = Math.max(0, Math.min(NSTEPS - 1, i));
      prev.disabled = k === 0; next.disabled = k === NSTEPS - 1;
      Array.prototype.forEach.call(dots.children, function (b, j) {
        b.className = j === k ? 'on' : (j < k ? 'done' : '');
      });

      if (k === N) {                       // final, optimal tableau
        var fin = its[N - 1].tableau_after;
        title.innerHTML = 'Optimal tableau (after iteration ' + N + ')';
        count.textContent = 'final';
        side.innerHTML =
          '<div class="panel"><dl class="facts">' +
            '<dt>status</dt><dd><strong class="c-battery">' + S.status + '</strong></dd>' +
            '<dt>max z<sub>j</sub>\u2212c<sub>j</sub></dt><dd>' + F.num(-Math.min.apply(null, Object.keys(S.final_reduced_costs).map(function (n) { return S.final_reduced_costs[n]; }))) + ' \u2264 0</dd>' +
            '<dt>z*</dt><dd><strong>' + F.num(S.optimal_objective, 6) + '</strong> = ' + S.optimal_objective_exact + '</dd>' +
            '<dt>HiGHS</dt><dd>' + F.num(S.highs_objective, 6) + '</dd>' +
          '</dl></div>' +
          '<div class="why">No nonbasic column has z<sub>j</sub>\u2212c<sub>j</sub> &gt; 0, so no variable can enter: the basis is optimal (primal and dual feasible).</div>';
        tabWrap.innerHTML = tableauHTML(fin, {});
        tabWrap.scrollTop = 0; tabWrap.scrollLeft = 0;
        return;
      }

      var it = its[k];
      var before = k === 0 ? S.initial_tableaux.T2_initial_basis : its[k - 1].tableau_after;
      title.innerHTML = 'Primal simplex, iteration ' + it.iteration;
      count.textContent = it.iteration + ' of ' + N;

      var negs = Object.keys(it.negative_reduced_costs);
      var ratios = {};
      it.ratio_test.forEach(function (r) { ratios[r.basic] = r.ratio_float; });
      var ratioRows = it.ratio_test.map(function (r) {
        return '<tr' + (r.basic === it.leaving ? ' class="hl"' : '') + '><td>' + F.varHTML(r.basic) + '</td><td>' + r.a + '</td><td>' +
          F.num(r.ratio_float) + '</td></tr>';
      }).join('');
      var ops = it.row_operations.map(function (o) { return '<div>' + arrowOps(o) + '</div>'; }).join('');

      side.innerHTML =
        '<div class="panel"><dl class="facts">' +
          '<dt>entering</dt><dd><strong class="c-accent">' + F.varHTML(it.entering) + '</strong>&ensp;z<sub>j</sub>\u2212c<sub>j</sub> = ' + F.num(-it.entering_reduced_cost_float) + '</dd>' +
          '<dt>leaving</dt><dd><strong>' + F.varHTML(it.leaving) + '</strong>&ensp;(row ' + F.rowName(it.pivot_row) + ')</dd>' +
          '<dt>pivot element</dt><dd>' + it.pivot_element + '</dd>' +
          '<dt>step \u03b8</dt><dd>' + F.num(it.theta_float) + (it.degenerate ? ' (degenerate)' : '') + '</dd>' +
          '<dt>cost z</dt><dd>' + F.num(it.z_before) + ' \u2192 <strong>' + F.num(it.z_after) + '</strong></dd>' +
        '</dl></div>' +
        '<div class="why">Bland: ' + negs.length + ' columns have z<sub>j</sub>\u2212c<sub>j</sub> &gt; 0 (' + negs.map(F.varHTML).join(', ') +
          '); the smallest index enters.</div>' +
        '<div class="panel ratio"><table class="data compact"><thead><tr><th>basic</th><th>a<sub>i</sub></th><th>ratio</th></tr></thead><tbody>' +
          ratioRows + '</tbody></table></div>' +
        '<div class="panel ops scroll">' + ops + '</div>';

      tabWrap.innerHTML = tableauHTML(before, { entering: it.entering, leaving: it.leaving, ratios: ratios });
      // scroll so the pivot row and column are visible (offsets relative to the table)
      var table = tabWrap.querySelector('table');
      var prow = tabWrap.querySelector('tr.prow');
      tabWrap.scrollTop = prow ? Math.max(0, prow.offsetTop - table.offsetTop - 140) : 0;
      var pcol = tabWrap.querySelector('thead th.pcol');
      tabWrap.scrollLeft = pcol ? Math.max(0, pcol.offsetLeft - table.offsetLeft - 260) : 0;
    }

    prev.addEventListener('click', function () { show(k - 1); });
    next.addEventListener('click', function () { show(k + 1); });

    var legend = el('div', 'legend-inline',
      '<span>Tableau before each pivot (last step: optimal tableau). Last row: objective row z<sub>j</sub>\u2212c<sub>j</sub>, z.</span>' +
      '<span><span class="sw accent"></span>pivot column, row and element</span><span class="c-elig">z<sub>j</sub>\u2212c<sub>j</sub> &gt; 0: eligible</span>');
    root.appendChild(legend);
    show(0);
  }

  window.SIMPLEX_VIEWER = { build: build, tableauHTML: tableauHTML };
})();
