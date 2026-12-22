/* Slides "Standard form and the starting basis" and "Why this basis is invertible":
   block matrices A and B as HTML tables, group colouring, and the step-by-step stages.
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
    var slide = document.querySelector('.proof-slide');
    slide.querySelector('.stage-tabs').innerHTML = [].map.call(slide.querySelectorAll('.stage'), function (s, i) {
      return '<button type="button" class="btn small-btn" data-stage="' + i + '">' + s.getAttribute('data-title') + '</button>';
    }).join('');
    // reveal order = document order, except that a result matrix appears together with
    // the last row operation that produces it (data-with -> data-key)
    var n = 0;
    slide.querySelectorAll('.fragment:not([data-with])').forEach(function (f) { f.setAttribute('data-fragment-index', n++); });
    slide.querySelectorAll('[data-with]').forEach(function (f) {
      f.setAttribute('data-fragment-index', slide.querySelector('[data-key="' + f.getAttribute('data-with') + '"]').getAttribute('data-fragment-index'));
    });
  }

  /* reflect the visible fragments: picked groups on slide 1, active stage on slide 2 */
  function sync() {
    var a = document.querySelector('.basis-slide');
    a.querySelectorAll('[data-pick]').forEach(function (f) {
      a.classList.toggle('pk-' + f.getAttribute('data-pick'), f.classList.contains('visible'));
    });
    var p = document.querySelector('.proof-slide'), stages = p.querySelectorAll('.stage'), on = 0;
    stages.forEach(function (s, i) { if (s.querySelector('.fragment.stage-in.visible')) on = i; });
    stages.forEach(function (s, i) { s.classList.toggle('active', i === on); });
    p.querySelectorAll('.stage-tabs .btn').forEach(function (b, i) { b.classList.toggle('on', i === on); });
  }

  function start() {
    ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden'].forEach(function (e) { Reveal.on(e, sync); });
    var p = document.querySelector('.proof-slide');
    p.querySelector('.stage-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-stage]');
      if (!b) return;
      var f = p.querySelectorAll('.stage')[Number(b.getAttribute('data-stage'))].querySelector('.stage-in');
      Reveal.slide(Reveal.getIndices(p).h, 0, f ? Number(f.getAttribute('data-fragment-index')) : -1);
      b.blur(); sync();
    });
    sync();
  }
  window.BASIS_PROOF = { build: build, start: start };
})();
