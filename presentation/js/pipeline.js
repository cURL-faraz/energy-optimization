/* Slide "Code pipeline": clickable modules. Clicking shows what a module is responsible for;
   the source code itself is on the next slide. Numbers come from window.RESULTS. */
(function () {
  'use strict';
  function c(s) { return '<code>' + s + '</code>'; }

  // x, y, w in slide pixels inside the diagram; h is fixed in CSS
  var NODES = [
    { k: 'data', x: 16, y: 48, file: 'data.py', label: 'inputs and parameters', path: 'src/data.py', place: 'Step 1 of 5: start of the pipeline &rarr; model.py',
      resp: 'Defines the input data and the technical parameters of both models.',
      how: 'Builds deterministic, synthetic hourly profiles for demand, solar availability and grid price, plus the battery and system parameters. The six-hour data is a window cut from the 24-hour data.',
      role: 'Supplies the data for both instances: the 24-hour model and the six-hour sub-model.' },
    { k: 'model', x: 252, y: 48, file: 'model.py', label: 'builds the LP', path: 'src/model.py', place: 'Step 2 of 5: data.py &rarr; <b>model.py</b> &rarr; solve.py and simplex.py',
      resp: 'Translates the energy problem into a linear program that a solver can read.',
      how: 'Builds the cost vector, the equality and inequality matrices, the right-hand sides and the variable bounds.',
      role: 'This is where the mathematics is <strong>encoded</strong>. Nothing is optimised here. The same builder feeds HiGHS and our own simplex.' },
    { k: 'solve', x: 488, y: 48, file: 'solve.py', label: 'runs HiGHS', path: 'src/solve.py', place: 'Step 3 of 5: model.py &rarr; <b>solve.py</b> &rarr; analysis.py',
      resp: 'Solves the LP numerically with the HiGHS solver, through SciPy&rsquo;s ' + c('linprog') + '.',
      how: 'Passes the matrices, vectors and bounds to HiGHS, selects the algorithm (' + c('highs-ds') + ' or ' + c('highs-ipm') + ') and collects the solution, the objective value and the dual values.',
      role: 'Performs the numerical optimisation of the 24-hour and six-hour models.', more: true },
    { k: 'analysis', x: 724, y: 48, file: 'analysis.py', label: 'checks and interprets', path: 'src/analysis.py', place: 'Step 4 of 5: solve.py &rarr; <b>analysis.py</b> &rarr; export.py / report.py',
      resp: 'Checks that the solver&rsquo;s result really satisfies our mathematical model, and interprets it.',
      how: 'Recomputes every constraint, strong duality, reduced costs and complementary slackness. Also builds the hourly schedule, finds the binding constraints and computes the baseline costs.',
      role: 'The mathematical quality gate: if a check fails, the run stops before any result is exported.' },
    { k: 'export', x: 960, y: 48, file: 'export.py / report.py', label: 'files, slides, documents', path: 'src/export.py, src/report.py', place: 'Step 5 of 5: analysis.py and simplex.py &rarr; <b>export.py / report.py</b>',
      resp: 'Prepare the computed results for the presentation and the documentation.',
      how: c('export.py') + ' writes the schedules (CSV), the results (JSON), the figures and the data file these slides read. ' + c('report.py') + ' generates the simplex, duality and code-walkthrough documents.',
      role: 'Make the results usable outside the code. The numbers on the slides come from these files.' },
    { k: 'simplex', x: 524, y: 146, file: 'simplex.py', label: 'our own exact tableau, six-hour model', path: 'src/simplex.py', place: 'Separate branch: model.py &rarr; <b>simplex.py</b> &rarr; export.py / report.py',
      resp: 'Our own tabular <strong>primal simplex</strong> for the six-hour model, written to show the method step by step.',
      how: 'Uses exact fractions, verifies the starting basis, pivots the tableau and applies Bland&rsquo;s rule to avoid cycling. At the end it compares its result with HiGHS.',
      role: 'A transparent method we can follow and check by hand. It is <strong>not</strong> the algorithm HiGHS uses internally.' },
    { k: 'run', x: 16, y: 8, file: 'run_all.py', label: 'runs every stage in order', path: 'run_all.py', place: 'Orchestration: coordinates all modules',
      resp: 'Coordinates the complete workflow; it does not replace any module.',
      how: 'Runs the stages in order: data, both models, HiGHS, validation, our simplex, export and reports. It also runs the solar-export extension.',
      role: 'The single entry point: ' + c('python run_all.py') + ' reproduces every result.' }
  ];

  function eur(v) { return '\u20ac' + Number(v).toFixed(6); }
  function flow(lp, rows) {
    return '<div class="vf"><div class="vf-lp">' + lp + '</div><div class="vf-rows">' + rows.map(function (r) {
      return '<div><i>&rarr;</i><span class="vf-m ' + (r[3] || '') + '"><b>' + r[0] + '</b><small>' + r[1] + '</small></span><i>&rarr;</i><strong>' + r[2] + '</strong></div>';
    }).join('') + '</div></div>';
  }
  function verifyView() {
    var R = window.RESULTS, o = R.horizon_24h.objective, S = R.simplex;
    var same = o.abs_difference < 1e-9;
    return '<h3>How we verify our solutions: two levels</h3><div class="cols two">' +
      '<div class="panel tight"><h4>24-hour model: two HiGHS algorithms</h4>' +
      flow('24-hour<br>LP', [['Dual revised simplex', 'HiGHS, highs-ds: main result', eur(o['highs-ds'])], ['Interior-point', 'HiGHS, highs-ipm: cross-check', eur(o['highs-ipm'])]]) +
      '<p class="small">' + (same ? 'Same optimum (difference below 10<sup>\u22129</sup>).' : 'Difference: ' + o.abs_difference) + ' The two algorithms agree.</p></div>' +
      '<div class="panel tight"><h4>Six-hour model: our simplex against HiGHS</h4>' +
      flow('Six-hour<br>LP', [['Exact tabular primal simplex', 'our own code, simplex.py', eur(S.optimal_objective), 'own'], ['Dual revised simplex', 'HiGHS, highs-ds: reference', eur(S.highs_objective)]]) +
      '<p class="small">' + (S.objective_agrees_with_highs && S.max_abs_diff_multipliers_vs_highs < 1e-9 ? 'Same optimum and same dual values.' : 'Results differ.') + '</p></div></div>';
  }
  function highsView() {
    return '<h3>HiGHS: the solver software, and the two algorithms we use</h3><div class="cols three hi">' +
      '<div><h4>What is HiGHS?</h4><p>Open-source, high-performance optimisation <strong>software</strong> for linear programs and other problem types.</p>' +
      '<p>SciPy&rsquo;s ' + c('linprog') + ' is the interface: we describe the LP and choose a method. HiGHS does the optimisation.</p></div>' +
      '<div class="panel tight"><h4>Dual revised simplex ' + c('highs-ds') + '</h4><p>Works with the basis matrix instead of updating a full tableau. Keeps dual feasibility and pivots towards primal feasibility.</p>' +
      '<p class="use"><b>Used for:</b> the 24-hour solution, and the reference for our six-hour simplex.</p></div>' +
      '<div class="panel tight"><h4>Interior-point ' + c('highs-ipm') + '</h4><p>Moves through the interior of the feasible region instead of pivoting from basis to basis.</p>' +
      '<p class="use"><b>Used for:</b> cross-checking the 24-hour result. Not used to check our six-hour tableau.</p></div></div>';
  }
  function moduleView(n) {
    return '<div class="mod-head"><h3><code>' + n.path + '</code></h3><span>' + n.place + '</span></div><div class="cols three mod">' +
      '<div><h4>Responsibility</h4><p>' + n.resp + '</p></div><div><h4>How it works</h4><p>' + n.how + '</p></div>' +
      '<div><h4>Role in the pipeline</h4><p>' + n.role + '</p></div></div>' +
      (n.more ? '<button type="button" class="btn small-btn" data-view="highs">What is HiGHS, and why two algorithms? &rarr;</button>' : '');
  }

  function build() {
    var box = document.getElementById('code-pipeline');
    // main flow, then the six-hour branch: model.py -> simplex.py -> export.py / report.py
    var arrows = [0, 1, 2, 3].map(function (i) { var x = 206 + 236 * i; return '<path d="M' + x + ' 79H' + (x + 42) + '"/>'; }).join('') +
      '<path class="br" d="M347 110V177H520"/><path class="br" d="M834 177H1055V114"/>';
    box.innerHTML = '<div class="pl"><svg viewBox="0 0 1168 222" width="1168" height="222" aria-hidden="true"><defs>' +
      '<marker id="pl-a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>' + arrows + '</svg>' +
      '<span class="pl-note">six-hour LP</span>' +
      NODES.map(function (n) {
        return '<button type="button" class="pl-n n-' + n.k + '" data-view="' + n.k + '" style="left:' + n.x + 'px;top:' + n.y + 'px"><b>' + n.file + '</b><span>' + n.label + '</span></button>';
      }).join('') + '</div>' +
      '<div class="pl-tabs"><button type="button" class="btn small-btn" data-view="verify">Overview: how we verify</button>' +
      '<button type="button" class="btn small-btn" data-view="highs">HiGHS and its two algorithms</button><span class="caption">Click a module to see what it does.</span></div>' +
      '<div class="pl-info" id="pl-info" aria-live="polite"></div>';
    var info = document.getElementById('pl-info'), current;
    function show(v) {
      current = v;
      var n = NODES.filter(function (x) { return x.k === v; })[0];
      info.innerHTML = n ? moduleView(n) : v === 'highs' ? highsView() : verifyView();
      box.querySelectorAll('.pl-n, .pl-tabs .btn').forEach(function (b) {
        var on = b.getAttribute('data-view') === v;
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      });
      box.querySelector('.n-solve').classList.toggle('near', v === 'highs');
    }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]');
      if (!b) return;
      var v = b.getAttribute('data-view');
      show(v === current && b.classList.contains('pl-n') ? 'verify' : v);   // second click on a module: back to the overview
      b.blur();                                                            // keep arrow keys and space for the slides
    });
    show('verify');
  }
  window.PIPELINE = { build: build };
})();
