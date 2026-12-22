/* The three basis slides: standard form, invertibility proof, and basic solution / duals / z_j - c_j.
   Block matrices A and B as HTML tables, group colouring, and the step-by-step stages.
   Classes: vg = grid g, vs = storage s, vc = charge c, vk = slacks. */
(function () {
  'use strict';
  function m(t) { return '\\(' + t + '\\)'; }
  function cls(c, t) { return '\\htmlClass{' + c + '}{' + t + '}'; }

  var ROWS = ['balance', 'dynamics', 'terminal', 'solar', 'capacity', 'charge', 'discharge'];
  var G = cls('vg', 'g_t'), S = cls('vs', 's_t'), C = cls('vc', 'c_t');
  function sig(k) { return cls('vk', '\\sigma^' + k + '_t'); }
  var EQ = [
    G + ' + r_t + d_t - ' + C + ' = D_t',
    S + ' - \\big(' + cls('vs', 's_{t-1}') + ' + \\eta_c ' + C + ' - d_t/\\eta_d\\big) = 0',
    cls('vs', 's_T') + ' = S_0',
    'r_t + ' + sig('r') + ' = A_t',
    S + ' + ' + sig('s') + ' = B',
    C + ' + ' + sig('c') + ' = C_{\\max}',
    'd_t + ' + sig('d') + ' = D_{\\max}'
  ];
  var RHS = ['D', 'S_0 e_1', 'S_0', 'A', 'B\\mathbf 1', 'C_{\\max}\\mathbf 1', 'D_{\\max}\\mathbf 1'];

  /* columns: [header, colour class, {row: block}] */
  var SLACKS = [['\\sigma^r', 'k', { 3: 'I' }], ['\\sigma^s', 'k', { 4: 'I' }], ['\\sigma^c', 'k', { 5: 'I' }], ['\\sigma^d', 'k', { 6: 'I' }]];
  var A = [['g', 'g', { 0: 'I' }], ['r', '', { 0: 'I', 3: 'I' }], ['c', 'c', { 0: '-I', 1: '-\\eta_c I', 5: 'I' }],
    ['d', '', { 0: 'I', 1: '\\tfrac{1}{\\eta_d} I', 6: 'I' }], ['s', 's', { 1: 'L', 2: 'e_6^{\\top}', 4: 'I' }]].concat(SLACKS);
  var B = [['g', 'g', { 0: 'I_6' }], ['s', 's', { 1: 'L', 2: 'e_6^{\\top}', 4: 'I_6' }],
    ['c_1', 'c', { 0: '-e_1', 1: '-\\eta_c e_1', 5: 'e_1' }]].concat(SLACKS.map(function (k) {
      var o = {}; Object.keys(k[2]).forEach(function (r) { o[r] = 'I_6'; }); return [k[0], k[1], o];
    }));
  // after the row operations of step 3: only the diagonal blocks remain
  var Bc = B.map(function (c) {
    if (c[0] === 's') return ['s', 's', { 1: 'L', 2: 'e_6^{\\top}', 4: '0' }];
    if (c[0] === 'c_1') return ['c_1', 'c', { 0: '0', 1: '-\\eta_c e_1', 2: '0', 5: '0' }];
    return c;
  });

  function cell(col, r, mark) {
    var v = col[2][r], k = col[1], x = 'bk' + (k ? ' f-' + k : '');
    if (mark === 'unique' && v && (k === 'g' || k === 'k')) x += ' mark';
    if (mark === 'targets' && v && ((k === 's' && r === 4) || (k === 'c' && (r === 0 || r === 5)))) x += ' mark';
    if (mark === 'cleared' && v === '0' && r !== 2) x += ' mark';
    return '<td class="' + x + (r === 2 ? ' last-eq' : '') + '">' + (v ? m(v) : '') + '</td>';
  }
  function head(col) { return '<th class="bk' + (col[1] ? ' f-' + col[1] : '') + '">' + m(col[0]) + '</th>'; }

  function tableA() {
    return '<table class="blk blk-a"><thead><tr><th></th><th class="eq">standardized constraints, all variables ' + m('\\ge 0') + '</th>' +
      A.map(head).join('') + '<th class="rhs">RHS</th></tr></thead><tbody>' + ROWS.map(function (n, r) {
        return '<tr><th>' + n + '</th><td class="eq' + (r === 2 ? ' last-eq' : '') + '">' + m(EQ[r]) + '</td>' +
          A.map(function (c) { return cell(c, r); }).join('') + '<td class="rhs' + (r === 2 ? ' last-eq' : '') + '">' + m(RHS[r]) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function tableB(cols, mark) {
    return '<table class="blk"><thead><tr><th>' + m(mark === 'cleared' ? 'B\\ \\text{after}' : 'B') + '</th>' + cols.map(head).join('') + '</tr></thead><tbody>' + ROWS.map(function (n, r) {
      return '<tr><th>' + n + '</th>' + cols.map(function (c) { return cell(c, r, mark); }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
  }

  function build() {
    document.querySelectorAll('[data-block]').forEach(function (e) {
      var k = e.getAttribute('data-block');
      e.innerHTML = k === 'A' ? tableA() : k === 'B' ? tableB(B, e.getAttribute('data-mark')) : tableB(Bc, 'cleared');
    });
    document.querySelectorAll('[data-eqs]').forEach(function (e) { e.innerHTML = equations(e.getAttribute('data-eqs')); });
    dualValues();
    document.querySelectorAll('.staged').forEach(prepare);
  }

  /* ---------- slide "Basic solution, dual variables and reduced costs" ---------- */
  function row(name, dual, tex, step) { return { name: name, dual: dual, tex: tex, step: step }; }
  function equations(kind) {
    var R = window.RESULTS, H = R.horizon_6h.hourly, P = R.params, n = window.FMT.num;
    var g = cls('vg', 'g_t'), k = sig, open = kind !== 'feasible';
    function term(c, t) { return cls(c, '{}' + t); }
    function vec(a) { return '<small>(' + a.map(function (v) { return n(v, 2); }).join(', ') + ')</small>'; }
    var dyn = open
      ? cls('vs', 's_t') + term('vs', '-s_{t-1}') + term('vc', '-\\eta_c c_t') + term('vd', '+\\tfrac{1}{\\eta_d}d_t') + ' = 0'
      : cls('vs', 's_t') + ' - \\big(' + cls('vs', 's_{t-1}') + ' + \\eta_c ' + cls('vc', 'c_t') + ' - ' + cls('vd', 'd_t') + '/\\eta_d\\big) = 0';
    var rows = [
      row('min', '', '\\textstyle\\sum_t ' + cls('vg', 'p_t\\,g_t')),
      row('balance', '\\lambda_t', g + term('vr', '+r_t') + term('vd', '+d_t') + term('vc', '-c_t') + ' = D_t'),
      row('dynamics', '\\mu_t', dyn),
      row('terminal', '\\nu', cls('vs', 's_T') + ' = S_0'),
      row('solar', '\\alpha_t', cls('vr', 'r_t') + ' + ' + k('r') + ' = A_t'),
      row('capacity', '\\beta_t', cls('vs', 's_t') + ' + ' + k('s') + ' = B'),
      row('charge', '\\gamma_t', cls('vc', 'c_t') + ' + ' + k('c') + ' = C_{\\max}'),
      row('discharge', '\\delta_t', cls('vd', 'd_t') + ' + ' + k('d') + ' = D_{\\max}')
    ];
    var html, z0 = '\u20ac' + R.simplex.initial_basis.initial_objective_float.toFixed(4);
    if (kind === 'feasible') {
      // [order of solving, equation left after setting the nonbasic variables to 0, value]
      var F = [
        [5, '', m('z_0=\\sum_t p_tD_t') + ' = <strong>' + z0 + '</strong>'],
        [3, m('\\htmlClass{vg}{g_1}-\\htmlClass{vc}{c_1}=D_1;\\quad \\htmlClass{vg}{g_t}=D_t\\ (t\\ge 2)'), m('\\htmlClass{vg}{g_t}=D_t') + ' ' + vec(H.demand)],
        [2, m('\\htmlClass{vs}{s_t}=\\htmlClass{vs}{s_{t-1}}\\ (t\\ge 2);\\quad \\htmlClass{vs}{s_1}-S_0-\\eta_c\\htmlClass{vc}{c_1}=0'), m('\\htmlClass{vs}{s_1}=\\dots=\\htmlClass{vs}{s_6}=S_0') + ' <small>(' + n(P.S0) + ')</small>, ' + m('\\htmlClass{vc}{c_1}=0')],
        [1, m('\\htmlClass{vs}{s_6}=S_0'), m('\\htmlClass{vs}{s_6}=S_0') + ' <small>(' + n(P.S0) + ')</small>'],
        [4, m(k('r') + '=A_t'), m(k('r') + '=A_t') + ' ' + vec(H.solar_avail)],
        [4, m('S_0+' + k('s') + '=B'), m(k('s') + '=B-S_0') + ' <small>(' + n(P.B - P.S0) + ')</small>'],
        [4, m('\\htmlClass{vc}{c_1}+' + cls('vk', '\\sigma^c_1') + '=C_{\\max};\\quad ' + k('c') + '=C_{\\max}\\ (t\\ge 2)'), m(k('c') + '=C_{\\max}') + ' <small>(' + n(P.C_max) + ')</small>'],
        [4, m(k('d') + '=D_{\\max}'), m(k('d') + '=D_{\\max}') + ' <small>(' + n(P.D_max) + ')</small>']
      ];
      html = '<thead><tr><th></th><th>standard form, all variables ' + m('\\ge 0') + '</th><th><span class="fragment" data-ord="0" data-pick="zero">set the 17 nonbasic variables to 0: ' +
        m('\\htmlClass{vr}{r_t}=\\htmlClass{vd}{d_t}=0,\\ \\htmlClass{vc}{c_2}=\\dots=\\htmlClass{vc}{c_6}=0') + '</span></th><th><span class="fragment" data-ord="0">basic variables</span></th></tr></thead>';
      html += rows.map(function (r, i) {
        function f(x) { return '<td><span class="fragment" data-ord="' + F[i][0] + '">' + x + '</span></td>'; }
        return '<tr><th>' + r.name + '</th><td>' + m(r.tex) + '</td>' + f(F[i][1]) + f(F[i][2]) + '</tr>';
      }).join('');
      return '<table class="eqs wide">' + html + '</table>';
    }
    var val = { solved: ['', '=p_t', '=-\\tfrac{p_1}{\\eta_c}', '=\\tfrac{p_1}{\\eta_c}', '=0', '=0', '=0', '=0'], dual0: ['', '', '', '', '=0', '=0', '=0', '=0'] }[kind];
    var sign = ['', 'free', 'free', 'free', '\u2264 0', '\u2264 0', '\u2264 0', '\u2264 0'];
    html = '<thead><tr><th></th><th>constraint</th><th>dual variable</th></tr></thead>' + rows.map(function (r, i) {
      if (kind === 'duals' && i === 0) return '';
      return '<tr><th>' + r.name + '</th><td>' + m(r.tex) + '</td><td class="dv">' + (r.dual ? m(r.dual + (val ? val[i] : '')) : '<span class="muted">cost</span>') +
        (val || !r.dual ? '' : ' <small>' + sign[i] + '</small>') + '</td></tr>';
    }).join('');
    return '<table class="eqs">' + html + '</table>';
  }

  /* numbers of steps 4 and 5, from the exact multipliers and reduced costs of the starting basis */
  function dualValues() {
    var R = window.RESULTS, ib = R.simplex.initial_basis, p = R.horizon_6h.hourly.price, T = R.simplex.instance.T;
    var mu = -p[0] / R.params.eta_c;
    function f(v, d) { return (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(d); }
    var v = { lambda: '(' + p.map(function (x) { return f(x, 3); }).join(', ') + ')', mu: f(mu, 4), nu: f(-mu, 4), p1: f(p[0], 3) };
    document.querySelectorAll('[data-dual]').forEach(function (e) { e.textContent = v[e.getAttribute('data-dual')]; });
    var rc = ib.reduced_costs_nonbasic_float, html = '<thead><tr><th>' + m('z_j-c_j') + '</th>';
    for (var t = 1; t <= T; t++) html += '<th>t = ' + t + '</th>';
    html += '</tr></thead><tbody>';
    [['r', 'vr'], ['c', 'vc'], ['d', 'vd']].forEach(function (k) {
      html += '<tr><td>' + m(cls(k[1], k[0] + '_t')) + '</td>';
      for (var t = 1; t <= T; t++) {
        var c = rc[k[0] + '_' + t];
        html += c === undefined ? '<td class="muted">basic</td>' : '<td class="' + (c < 0 ? 'pos' : 'muted') + '">' + f(-c, 3) + '</td>';
      }
      html += '</tr>';
    });
    document.getElementById('table-zc').innerHTML = html + '</tbody>';
  }

  /* ---------- staged slides: tabs, reveal order, active stage ---------- */
  function prepare(slide) {
    slide.querySelector('.stage-tabs').innerHTML = [].map.call(slide.querySelectorAll('.stage'), function (s, i) {
      return '<button type="button" class="btn small-btn" data-stage="' + i + '">' + s.getAttribute('data-title') + '</button>';
    }).join('');
    // Reveal order = document order, with two exceptions: data-with appears together with its
    // data-key element, and data-ord sets the order inside a stage (equal numbers together).
    var n = 0;
    slide.querySelectorAll('.stage').forEach(function (st) {
      var base = n, max = -1;
      st.querySelectorAll('.fragment[data-ord]').forEach(function (f) {
        var o = Number(f.getAttribute('data-ord'));
        max = Math.max(max, o); f.setAttribute('data-fragment-index', base + o);
      });
      n = base + max + 1;
      st.querySelectorAll('.fragment:not([data-with]):not([data-ord])').forEach(function (f) { f.setAttribute('data-fragment-index', n++); });
    });
    slide.querySelectorAll('[data-with]').forEach(function (f) {
      f.setAttribute('data-fragment-index', slide.querySelector('[data-key="' + f.getAttribute('data-with') + '"]').getAttribute('data-fragment-index'));
    });
  }

  /* reflect the visible fragments: picked groups and the active stage */
  function picks(box) {
    box.querySelectorAll('[data-pick]').forEach(function (f) {
      box.classList.toggle('pk-' + f.getAttribute('data-pick'), f.classList.contains('visible'));
    });
  }
  function sync() {
    picks(document.querySelector('.basis-slide'));
    document.querySelectorAll('.staged').forEach(function (p) {
      var stages = p.querySelectorAll('.stage'), on = 0;
      stages.forEach(function (s, i) { if (s.querySelector('.fragment.stage-in.visible')) on = i; });
      stages.forEach(function (s, i) { s.classList.toggle('active', i === on); picks(s); });
      p.querySelectorAll('.stage-tabs .btn').forEach(function (b, i) { b.classList.toggle('on', i === on); });
    });
  }

  function start() {
    ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach(function (e) { Reveal.on(e, sync); });
    document.querySelectorAll('.staged').forEach(function (p) { p.querySelector('.stage-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-stage]');
      if (!b) return;
      var f = p.querySelectorAll('.stage')[Number(b.getAttribute('data-stage'))].querySelector('.stage-in');
      Reveal.slide(Reveal.getIndices(p).h, 0, f ? Number(f.getAttribute('data-fragment-index')) : -1);
      b.blur(); sync();
    }); });
    sync();
  }
  window.BASIS_PROOF = { build: build, start: start };
})();
