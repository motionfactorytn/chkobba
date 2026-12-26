/* OUNA (أونا): our own card drawings (flat two-tone SVG like the rest of the game). Four colours, each with its own
   emblem so they can also be told apart without colours: pink = star, orange = sun, turquoise = drop, violet = crescent.
   The middle of every card is an eight-point star. Card ids: see ouna-engine.js. */
(function () {
  'use strict';

  var COL = { p: ['#f0508c', '#d63a76'], o: ['#ffa62b', '#ee8a10'], t: ['#17b8ab', '#0b9a90'], v: ['#7a5ce6', '#6346cc'], w: ['#352a55', '#291f45'] };
  // drawn around 0,0 in a box of about 80 x 80
  var EMBLEM = {
    p: '<path d="M0-40L11-13L40-12L17 6L25 34L0 18L-25 34L-17 6L-40-12L-11-13Z"/>',
    o: '<circle r="21"/><g><path id="u" d="M-6-27L0-42L6-27Z"/><path d="M-6-27L0-42L6-27Z" transform="rotate(45)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(90)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(135)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(180)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(225)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(270)"/><path d="M-6-27L0-42L6-27Z" transform="rotate(315)"/></g>'.replace(' id="u"', ''),
    t: '<path d="M0-42C14-20 28-4 28 14A28 28 0 0 1-28 14C-28-4-14-20 0-42Z"/>',
    v: '<path d="M16-35A38 38 0 1 0 16 35A42 42 0 0 1 16-35Z"/>'
  };
  var STAR = '<rect x="-74" y="-74" width="148" height="148" rx="10"/><rect x="-74" y="-74" width="148" height="148" rx="10" transform="rotate(45)"/>';
  var FONT = 'font-family="Arial Black,Arial,sans-serif" font-weight="900" text-anchor="middle"';
  var cache = {}, uid = 0;

  function text(s, y, size, fill, extra) { return '<text x="0" y="' + y + '" ' + FONT + ' font-size="' + size + '" fill="' + fill + '"' + (extra || '') + '>' + s + '</text>'; }
  // the sign of an action card, around 0,0 (about 100 x 100)
  function sign(f, fill) {
    if (f === 'S') return '<circle r="40" fill="none" stroke="' + fill + '" stroke-width="15"/><path d="M-27 27L27-27" stroke="' + fill + '" stroke-width="15"/>';
    if (f === 'R') return '<g fill="' + fill + '"><path d="M-46-8V-22A14 14 0 0 1-32-36H14V-54L48-27L14 0V-18H-28V-8Z"/><path d="M-46-8V-22A14 14 0 0 1-32-36H14V-54L48-27L14 0V-18H-28V-8Z" transform="rotate(180)"/></g>';
    return '';
  }
  function label(f) { return f.charAt(0) === 'P' ? '+' + f.charAt(1) : f; }

  function face(id) {
    var c = id.charAt(0), f = id.slice(1, -1), k = ++uid, col = COL[c], corner, mid;
    if (c === 'w') {
      // four-colour star
      mid = '<clipPath id="s' + k + '">' + STAR + '</clipPath><g fill="#fff" transform="scale(1.12)">' + STAR + '</g><g clip-path="url(#s' + k + ')">' +
        '<rect x="-120" y="-120" width="120" height="120" fill="' + COL.p[0] + '"/><rect x="0" y="-120" width="120" height="120" fill="' + COL.o[0] + '"/>' +
        '<rect x="-120" y="0" width="120" height="120" fill="' + COL.t[0] + '"/><rect x="0" y="0" width="120" height="120" fill="' + COL.v[0] + '"/></g>' +
        (f === 'P4' ? text('+4', 34, 96, '#fff', ' stroke="#291f45" stroke-width="16" stroke-linejoin="round" paint-order="stroke"')
          : '<circle r="30" fill="#fff"/><circle r="17" fill="#291f45"/>');
      corner = f === 'P4' ? text('+4', 14, 38, '#fff') : '<g transform="scale(.24)" fill="#fff">' + STAR + '</g>';
    } else {
      var s = sign(f, col[1]), num = /^\d$/.test(f);
      mid = '<g fill="#fff">' + STAR + '</g>' + (s ? '<g transform="scale(1.12)">' + s + '</g>' : text(label(f), num ? 45 : 36, num ? 126 : 100, col[1])) +
        (f === '6' || f === '9' ? '<rect x="-34" y="58" width="68" height="10" rx="5" fill="' + col[1] + '"/>' : '');
      s = sign(f, '#fff');
      corner = s ? '<g transform="scale(.42)">' + s + '</g>' : text(label(f), 17, num ? 50 : 38, '#fff');
    }
    var em = c === 'w' ? '' : '<g fill="#fff" transform="translate(56 112) scale(.38)">' + EMBLEM[c] + '</g>';
    var big = c === 'w' ? '' : '<g fill="#fff" opacity=".16"><g transform="translate(246 62) scale(1.15)">' + EMBLEM[c] + '</g><g transform="translate(56 352) scale(1.15)">' + EMBLEM[c] + '</g></g>';
    var idx = '<g transform="translate(60 62)">' + corner + '</g>' + em;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420"><defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>' +
      '<clipPath id="c' + k + '"><rect x="24" y="18" width="255" height="377" rx="18"/></clipPath></defs>' +
      '<rect x="7" y="10" width="283" height="404" rx="26" fill="#000" opacity=".42" filter="url(#sh)"/><rect x="10" y="4" width="283" height="405" rx="26" fill="#fff"/>' +
      '<g clip-path="url(#c' + k + ')"><rect x="24" y="18" width="255" height="377" fill="' + col[0] + '"/><path d="M279 18V395H24Z" fill="' + col[1] + '"/>' + big + '</g>' +
      '<g transform="translate(151.5 206.5)">' + mid + '</g>' + idx + '<g transform="rotate(180 151.5 206.5)">' + idx + '</g></svg>';
  }

  Cards.ouna = function (id) {
    var key = id.slice(0, -1); // the copies of a card look the same
    if (!cache[key]) cache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(face(id));
    return cache[key];
  };
  Cards.ounaColor = function (c) { return (COL[c] || COL.w)[0]; };
  Cards.ounaEmblem = function (c) { return '<svg viewBox="-46 -46 92 92" fill="#fff" aria-hidden="true">' + (EMBLEM[c] || '') + '</svg>'; };
})();
