/* Iteration navigator for the exact six-hour primal simplex (Bland's rule).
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

  /* tableau with basic rows x chosen columns, plus RHS, optional ratio column and z-row */
  function tableauHTML(tab, columns, opts) {
    opts = opts || {};
    var cols = R.simplex.standard_form.columns;
    var idx = columns.map(function (c) { return cols.indexOf(c); });
    var h = ['<table class="tab"><thead><tr><th>basis</th>'];
    columns.forEach(function (c) {
      h.push('<th' + (c === opts.entering ? ' class="pcol"' : '') + '>' + F.varHTML(c) + '</th>');
    });
    h.push('<th class="rhs">RHS</th>');
    if (opts.ratios) h.push('<th>ratio</th>');
    h.push('</tr></thead><tbody>');
    tab.basis.forEach(function (b, i) {
      var prow = b === opts.leaving;
      h.push('<tr' + (prow ? ' class="prow"' : '') + ' data-row="' + i + '"><th>' + F.varHTML(b) + '</th>');
      idx.forEach(function (j, k) {
        var v = tab.rows[i][j], cls = [];
        if (Math.abs(v) < 1e-12) cls.push('zero');
        if (columns[k] === opts.entering) cls.push(prow ? 'pel' : 'pcol');
        h.push('<td' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + F.num(v) + '</td>');
      });
      h.push('<td class="rhs">' + F.num(tab.rhs[i]) + '</td>');
      if (opts.ratios) {
        var r = opts.ratios[b];
        h.push('<td class="ratio-c">' + (r === undefined ? '' : F.num(r)) + '</td>');
      }
      h.push('</tr>');
    });
    h.push('<tr class="zrow"><th>c\u0304<sub>j</sub></th>');
    idx.forEach(function (j, k) {
      var v = tab.reduced_costs[j], cls = [];
      if (v < -1e-12) cls.push('neg');
      if (Math.abs(v) < 1e-12) cls.push('zero');
      if (columns[k] === opts.entering) cls.push('pcol');
      h.push('<td' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + F.num(v) + '</td>');
    });
    h.push('<td class="rhs">z = ' + F.num(tab.z) + '</td>' + (opts.ratios ? '<td></td>' : '') + '</tr>');
    h.push('</tbody></table>');
    return h.join('');
  }

  function nonbasic(tab) {
    var inB = {};
    tab.basis.forEach(function (b) { inB[b] = true; });
    return R.simplex.standard_form.columns.filter(function (c) { return !inB[c]; });
  }

  function arrowOps(s) { return s.replace(/<-/g, '\u2190'); }

  function build(root) {
    var S = R.simplex, its = S.iterations, N = its.length, k = 0;

    var head = el('div', 'nav-head');
    var title = el('h2', null, '');
    var prev = el('button', 'btn', 'Previous'), next = el('button', 'btn', 'Next');
    prev.type = next.type = 'button';
    var count = el('span', 'iter-count');
    head.append(title, prev, count, next);
    var dots = el('div', 'iter-dots');
    its.forEach(function (it, i) {
      var d = el('button');
      d.type = 'button';
      d.title = 'Iteration ' + it.iteration;
      d.setAttribute('aria-label', 'Go to iteration ' + it.iteration);
      d.addEventListener('click', function () { show(i); });
      dots.appendChild(d);
    });

    var grid = el('div', 'sx');
    var side = el('div', 'side');
    var tabWrap = el('div', 'tab-wrap scroll');
    grid.append(side, tabWrap);
    root.append(head, dots, grid);

    function show(i) {
      k = Math.max(0, Math.min(N - 1, i));
      var it = its[k];
      var before = k === 0 ? S.initial_tableaux.T2_initial_basis : its[k - 1].tableau_after;
      title.innerHTML = 'Primal simplex, iteration ' + it.iteration;
      count.textContent = it.iteration + ' of ' + N;
      prev.disabled = k === 0; next.disabled = k === N - 1;
      Array.prototype.forEach.call(dots.children, function (d, j) {
        d.className = j === k ? 'on' : (j < k ? 'done' : '');
      });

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
          '<dt>entering</dt><dd><strong class="c-accent">' + F.varHTML(it.entering) + '</strong>&ensp;c\u0304 = ' + F.num(it.entering_reduced_cost_float) + '</dd>' +
          '<dt>leaving</dt><dd><strong>' + F.varHTML(it.leaving) + '</strong>&ensp;(row ' + F.rowName(it.pivot_row) + ')</dd>' +
          '<dt>pivot element</dt><dd>' + it.pivot_element + '</dd>' +
          '<dt>step \u03b8</dt><dd>' + F.num(it.theta_float) + (it.degenerate ? ' (degenerate)' : '') + '</dd>' +
          '<dt>cost z</dt><dd>' + F.num(it.z_before) + ' \u2192 <strong>' + F.num(it.z_after) + '</strong></dd>' +
        '</dl></div>' +
        '<div class="why">Bland: ' + negs.length + ' columns have c\u0304 &lt; 0 (' + negs.map(F.varHTML).join(', ') +
          '); the smallest index enters.</div>' +
        '<div class="panel ratio"><table class="data compact"><thead><tr><th>basic</th><th>a<sub>i</sub></th><th>ratio</th></tr></thead><tbody>' +
          ratioRows + '</tbody></table></div>' +
        '<div class="panel ops scroll">' + ops + '</div>';

      tabWrap.innerHTML = tableauHTML(before, nonbasic(before), { entering: it.entering, leaving: it.leaving, ratios: ratios });
      var prow = tabWrap.querySelector('tr.prow');
      if (prow) tabWrap.scrollTop = Math.max(0, prow.offsetTop - 120);
      var pcol = tabWrap.querySelector('thead th.pcol');
      if (pcol) tabWrap.scrollLeft = Math.max(0, pcol.offsetLeft - 200);
    }

    prev.addEventListener('click', function () { show(k - 1); });
    next.addEventListener('click', function () { show(k + 1); });

    var legend = el('div', 'legend-inline',
      '<span>Tableau before the pivot: basic rows \u00d7 nonbasic columns.</span>' +
      '<span><span class="sw accent"></span>pivot column, row and element</span><span class="c-neg">negative c\u0304</span>');
    root.appendChild(legend);
    show(0);
  }

  window.SIMPLEX_VIEWER = { build: build, tableauHTML: tableauHTML };
})();
