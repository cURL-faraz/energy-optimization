/* Formatting helpers shared by all slide scripts. No numbers are defined here. */
(function () {
  'use strict';

  function get(obj, path) {
    return path.split('.').reduce(function (o, k) {
      if (o === undefined || o === null) return undefined;
      return o[/^\d+$/.test(k) && Array.isArray(o) ? Number(k) : k];
    }, obj);
  }

  function trim(s) { return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s; }

  /* compact number for tableaux: up to 4 decimals, trailing zeros removed */
  function num(v, dp) {
    if (v === null || v === undefined || Number.isNaN(v)) return '';
    if (Math.abs(v) < 1e-12) return '0';
    var s = trim(Number(v).toFixed(dp === undefined ? 4 : dp));
    return s === '-0' ? '0' : s.replace('-', '\u2212');
  }

  var SLACK = { solar: 'r', soc: 's', charge: 'c', discharge: 'd' };

  /* "g_1" -> g<sub>1</sub>;  "σsolar[3]" -> σ<sub>3</sub><sup>r</sup> */
  function varHTML(name) {
    if (typeof name !== 'string') return String(name);
    var m = /^([a-z])_(\d+)$/.exec(name);
    if (m) return '<i>' + m[1] + '</i><sub>' + m[2] + '</sub>';
    m = /^\u03c3(\w+)\[(\d+)\]$/.exec(name);
    if (m) return '<i>\u03c3</i><sup>' + (SLACK[m[1]] || m[1]) + '</sup><sub>' + m[2] + '</sub>';
    return name;
  }

  /* Plotly-friendly label (Plotly understands <sub>/<sup>) */
  function varPlot(name) {
    return varHTML(name).replace(/<\/?i>/g, '');
  }

  function rowName(name) {   // "balance[3]" -> "balance 3"
    return String(name).replace(/\[(\d+)\]/, ' $1');
  }

  var fmt = {
    raw: function (v) { return String(v); },
    g: function (v) { return trim(String(v)); },
    int: function (v) { return String(Math.round(v)); },
    eur2: function (v) { return '\u20ac' + Number(v).toFixed(2); },
    eur4: function (v) { return '\u20ac' + Number(v).toFixed(4); },
    eur6: function (v) { return '\u20ac' + Number(v).toFixed(6); },
    f3: function (v) { return num(v, 3); },
    pct: function (v) { return (100 * v).toFixed(1) + '%'; },
    sci: function (v) {
      v = Number(v);
      if (v === 0) return '0';
      var e = Math.floor(Math.log10(Math.abs(v)));
      return (v / Math.pow(10, e)).toFixed(1) + '\u00d710<sup>' + e + '</sup>';
    },
    yesno: function (v) { return v ? '<span class="c-battery">yes</span>' : '<span class="c-neg">no</span>'; },
    var: varHTML
  };

  window.FMT = { get: get, num: num, varHTML: varHTML, varPlot: varPlot, rowName: rowName, fmt: fmt };
})();
