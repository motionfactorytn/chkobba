/* Card faces: provided PNGs where available, matching flat SVGs for the rest. */
(function () {
  'use strict';

  // Real art for these ranks; the rest are drawn as SVG in the same style. 8 = Queen, 9 = Jack, 10 = King.
  var PNG = { c: [1, 2, 3, 4, 5, 8, 9, 10], d: [1, 2, 3, 4, 5, 8, 9, 10], h: [1, 2, 3, 4, 5, 8, 9, 10], s: [1, 2, 3, 4, 8, 9, 10] };
  var COLORS = { dark: ['#353535', '#282828'], red: ['#DC6744', '#CE5739'] };
  var GOLD = ['#F6BE45', '#E8A52C'];

  // Pip shapes drawn inside a 200x200 box centred on (100,100).
  var PIP = {
    h: '<path d="M100 178C62 148 18 116 18 78C18 46 42 26 68 26C84 26 94 33 100 43C106 33 116 26 132 26C158 26 182 46 182 78C182 116 138 148 100 178Z"/>',
    d: '<path d="M100 10L168 100L100 190L32 100Z"/>',
    s: '<path d="M100 14C132 54 180 88 180 124C180 150 160 166 138 166C124 166 112 160 104 150L126 190H74L96 150C88 160 76 166 62 166C40 166 20 150 20 124C20 88 68 54 100 14Z"/>',
    c: '<circle cx="100" cy="60" r="40"/><circle cx="56" cy="116" r="40"/><circle cx="144" cy="116" r="40"/><rect x="70" y="80" width="60" height="50"/><path d="M100 118L128 190H72Z"/>'
  };

  var LAYOUT = {
    1: [[151, 208, 0.40]],
    2: [[151, 108], [151, 312, 0, 1]],
    3: [[151, 74], [151, 208], [151, 344, 0, 1]],
    4: [[75, 76], [225, 76], [75, 340, 0, 1], [225, 340, 0, 1]],
    5: [[75, 76], [225, 76], [151, 208], [75, 340, 0, 1], [225, 340, 0, 1]],
    6: [[75, 76], [225, 76], [75, 208], [225, 208], [75, 340, 0, 1], [225, 340, 0, 1]],
    7: [[75, 76], [225, 76], [151, 142], [75, 208], [225, 208], [75, 340, 0, 1], [225, 340, 0, 1]]
  };

  // RAMI only: 8, 9 and 10 (Chkobba has none), drawn like the 1 to 7 above
  var RAMI_LAYOUT = {
    8: [[75, 76], [225, 76], [151, 142], [75, 208], [225, 208], [151, 274, 0, 1], [75, 340, 0, 1], [225, 340, 0, 1]],
    9: [[75, 70], [225, 70], [75, 162], [225, 162], [151, 208], [75, 254, 0, 1], [225, 254, 0, 1], [75, 346, 0, 1], [225, 346, 0, 1]],
    10: [[75, 70], [225, 70], [151, 116], [75, 162], [225, 162], [75, 254, 0, 1], [225, 254, 0, 1], [151, 300, 0, 1], [75, 346, 0, 1], [225, 346, 0, 1]]
  };
  var RAMI_FACE = { 11: 9, 12: 8, 13: 10 }; // J, Q, K → the Chkobba numbers of the same pictures
  function jokerFace(n) {
    var uid = ++uidSeq, c = n % 2 ? COLORS.red : COLORS.dark;
    var word = '<text x="0" y="0" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="36" letter-spacing="3" text-anchor="middle" fill="' + c[1] + '">JOKER</text>';
    var hat = twoTone('<path d="M78 236C70 190 60 160 34 150C66 124 104 134 122 172C122 130 132 100 151 74C170 100 180 130 180 172C198 134 236 124 268 150C242 160 232 190 224 236Z"/>', c, uid, true) +
      '<circle cx="34" cy="150" r="13" fill="' + GOLD[0] + '"/><circle cx="151" cy="74" r="13" fill="' + GOLD[0] + '"/><circle cx="268" cy="150" r="13" fill="' + GOLD[1] + '"/>' +
      twoTone('<rect x="70" y="232" width="162" height="26" rx="10"/>', GOLD, uid, true) + '<circle cx="118" cy="292" r="9" fill="' + c[1] + '"/><circle cx="184" cy="292" r="9" fill="' + c[1] + '"/><path d="M104 318Q151 358 198 318" fill="none" stroke="' + c[1] + '" stroke-width="9" stroke-linecap="round"/>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(base(hat + '<g transform="translate(151 392) scale(.8)">' + word + '</g>', uid));
  }

  // BELOTE only: the 32 cards of a real belote pack, with the value and the suit in two corners (7 8 9 10 V D R A).
  // 7 to 10 and the ace are drawn here; V, D and R are the game's own pictures with their corner added on a canvas.
  var BL_LETTER = { 1: 'A', 11: 'V', 12: 'D', 13: 'R' }, BL_X = [105, 197];
  var BL_LAYOUT = { 7: [[84, 207], [330], [145], []], 8: [[84, 207], [330], [145], [269]], 9: [[78, 164], [250, 336], [207], []], 10: [[78, 164], [250, 336], [121], [293]] }; // rows, rows upside down, middle, middle upside down
  function blCorner(r, s, uid, cover) {
    var c = isRed(s) ? COLORS.red[1] : COLORS.dark[1], one = (cover ? '<path d="M20 16H87V80H71V114H20Z" fill="#fff"/>' : '') +
      '<text x="45" y="62" font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="' + (r === 10 ? 44 : 52) + '"' + (r === 10 ? ' letter-spacing="-5"' : '') + ' text-anchor="middle" fill="' + c + '">' + (BL_LETTER[r] || r) + '</text>' + pip(s, 45, 90, 0.2, 0, uid);
    return one + '<g transform="rotate(180 151.5 206.5)">' + one + '</g>';
  }
  function blFace(r, s) {
    var uid = ++uidSeq, out = '', L = BL_LAYOUT[r];
    if (L) L.forEach(function (ys, k) { ys.forEach(function (y) { (k < 2 ? BL_X : [151]).forEach(function (x) { out += pip(s, x, y, 0.25, k % 2, uid); }); }); });
    else out = pip(s, 151, 207, 0.5, 0, uid);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(base(out + blCorner(r, s, uid), uid));
  }
  function loadImg(u) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = no; im.src = u; }); }
  var blWait = null;
  function blCourts() { // resolves when V, D and R are ready; a picture that fails stays as it is in the other games
    return blWait || (blWait = Promise.all(['c', 'd', 'h', 's'].map(function (s) {
      return Promise.all([11, 12, 13].map(function (r) {
        var uid = ++uidSeq, svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><defs><clipPath id="r' + uid + '"><rect x="100" y="-50" width="200" height="300"/></clipPath></defs>' + blCorner(r, s, uid, true) + '</svg>';
        return Promise.all([loadImg(Cards.rami(s + r)), loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))]).then(function (im) {
          var cv = document.createElement('canvas'); cv.width = 300; cv.height = 420;
          var g = cv.getContext('2d'); g.drawImage(im[0], 0, 0, 300, 420); g.drawImage(im[1], 0, 0, 300, 420);
          cache['bl' + s + r] = cv.toDataURL('image/png'); keep(cache['bl' + s + r]);
        }).catch(function () { /* the plain picture is used */ });
      }));
    })));
  }

  var FACE_LETTER = { 8: 'Q', 9: 'J', 10: 'K' };

  function isRed(s) { return s === 'd' || s === 'h'; }

  // cardLevel: split at the card's centre line (x=151) instead of the pip's own centre.
  function twoTone(shape, cols, uid, cardLevel) {
    return '<g fill="' + cols[0] + '">' + shape + '</g>' +
      '<g fill="' + cols[1] + '" clip-path="url(#' + (cardLevel ? 'k' : 'r') + uid + ')">' + shape + '</g>';
  }

  function pip(s, x, y, scale, inv, uid) {
    var sc = scale || 0.29;
    var cols = isRed(s) ? COLORS.red : COLORS.dark;
    var t = 'translate(' + x + ' ' + y + ')' + (inv ? ' rotate(180)' : '') + ' scale(' + sc + ') translate(-100 -100)';
    return '<g transform="' + t + '">' + twoTone(PIP[s], cols, uid) + '</g>';
  }

  function base(inner, uid) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">' +
      '<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>' +
      '<clipPath id="r' + uid + '"><rect x="100" y="-50" width="200" height="300"/></clipPath>' +
      '<clipPath id="k' + uid + '"><rect x="151" y="0" width="200" height="420"/></clipPath></defs>' +
      '<rect x="7" y="10" width="283" height="404" rx="26" fill="#000" opacity=".42" filter="url(#sh)"/>' +
      '<rect x="10" y="4" width="283" height="405" rx="26" fill="#fff"/>' + inner + '</svg>';
  }

  function faceArt(r, s, uid) {
    var col = isRed(s) ? COLORS.red : COLORS.dark;
    var light = isRed(s) ? '#FCEDE7' : '#EFEFEF';
    var out = '<rect x="38" y="34" width="227" height="345" rx="16" fill="' + light + '"/>';
    // corner indices
    var letter = FACE_LETTER[r];
    out += '<text x="36" y="70" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="44" fill="' + col[1] + '">' + letter + '</text>';
    out += pip(s, 52, 92, 0.13, 0, uid);
    out += '<g transform="rotate(180 151 207)"><text x="36" y="70" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="44" fill="' + col[1] + '">' + letter + '</text>' + pip(s, 52, 92, 0.13, 0, uid) + '</g>';
    if (r === 10) { // King: crown
      out += twoTone('<path d="M86 196L74 112L118 150L151 92L184 150L228 112L216 196Z"/>', GOLD, uid, true);
      out += '<rect x="86" y="196" width="130" height="22" rx="6" fill="' + col[0] + '"/>';
      out += '<circle cx="74" cy="108" r="9" fill="' + GOLD[0] + '"/><circle cx="151" cy="88" r="10" fill="' + GOLD[0] + '"/><circle cx="228" cy="108" r="9" fill="' + GOLD[0] + '"/>';
      out += pip(s, 151, 290, 0.42, 0, uid);
    } else if (r === 8) { // Queen: tiara
      out += twoTone('<path d="M84 200C84 150 112 118 151 118C190 118 218 150 218 200Z"/>', GOLD, uid, true);
      out += '<circle cx="151" cy="104" r="14" fill="' + col[0] + '"/><circle cx="104" cy="132" r="9" fill="' + GOLD[0] + '"/><circle cx="198" cy="132" r="9" fill="' + GOLD[0] + '"/>';
      out += '<rect x="84" y="198" width="134" height="18" rx="6" fill="' + col[0] + '"/>';
      out += pip(s, 151, 290, 0.42, 0, uid);
    } else { // Jack: shield
      out += twoTone('<path d="M92 104H210V190C210 240 180 270 151 288C122 270 92 240 92 190Z"/>', GOLD, uid, true);
      out += '<g transform="translate(151 186) scale(0.36) translate(-100 -100)"><g fill="#fff">' + PIP[s] + '</g></g>';
      out += '<g transform="translate(151 186) scale(0.30) translate(-100 -100)">' + twoTone(PIP[s], col, uid) + '</g>';
      out += '<rect x="112" y="306" width="78" height="16" rx="8" fill="' + col[0] + '"/>';
      out += '<rect x="126" y="330" width="50" height="12" rx="6" fill="' + GOLD[1] + '"/>';
    }
    return out;
  }

  var cache = {};
  var uidSeq = 0;

  function svgFace(r, s) {
    var uid = ++uidSeq;
    var inner = '';
    if (r <= 7) {
      LAYOUT[r].forEach(function (p) { inner += pip(s, p[0], p[1], p[2] || 0, p[3], uid); });
    } else {
      inner = faceArt(r, s, uid);
    }
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(base(inner, uid));
  }

  function backSvg() {
    var star = '<path d="M0 -34L10 -10L34 0L10 10L0 34L-10 10L-34 0L-10 -10Z"/>';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420">' +
      '<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>' +
      '<pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="40" height="40" fill="#17784a"/><rect width="20" height="20" fill="#1a8452"/><rect x="20" y="20" width="20" height="20" fill="#1a8452"/></pattern>' +
      '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd76a"/><stop offset="1" stop-color="#d99a22"/></linearGradient></defs>' +
      '<rect x="7" y="10" width="283" height="404" rx="26" fill="#000" opacity=".42" filter="url(#sh)"/>' +
      '<rect x="10" y="4" width="283" height="405" rx="26" fill="#fff"/>' +
      '<rect x="22" y="16" width="259" height="381" rx="18" fill="url(#p)"/>' +
      '<rect x="32" y="26" width="239" height="361" rx="14" fill="none" stroke="url(#g)" stroke-width="5"/>' +
      '<g transform="translate(151 207)"><circle r="58" fill="#0f5e38" stroke="url(#g)" stroke-width="6"/>' +
      '<g fill="url(#g)">' + star + '<g transform="rotate(45) scale(.72)">' + star + '</g></g></g></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  var Cards = {
    SUITS: ['c', 'd', 'h', 's'],
    rankLabel: function (r) { return r <= 7 ? String(r === 1 ? 'A' : r) : FACE_LETTER[r]; },
    suitSymbol: function (s) { return { c: '♣', d: '♦', h: '♥', s: '♠' }[s]; },
    url: function (id) {
      if (cache[id]) return cache[id];
      var s = id[0], r = parseInt(id.slice(1), 10);
      var u = PNG[s].indexOf(r) >= 0 ? 'assets/cards/' + id + '.png' : svgFace(r, s);
      cache[id] = u;
      return u;
    },
    // RAMI card ids ("h10a", "s13b", "J2"): the same pictures as Chkobba, plus 8, 9, 10 and the joker
    rami: function (id) {
      if (id[0] !== 'J') {
        var s = id[0], r = parseInt(id.slice(1), 10), key = 'rami' + s + r;
        if (r <= 7) return Cards.url(s + r);
        if (RAMI_FACE[r]) return Cards.url(s + RAMI_FACE[r]);
        if (!cache[key]) { var uid = ++uidSeq; cache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(base(RAMI_LAYOUT[r].map(function (p) { return pip(s, p[0], p[1], 0.25, p[3], uid); }).join(''), uid)); }
        return cache[key];
      }
      return cache[id] || (cache[id] = jokerFace(+id.slice(1)));
    },
    // BELOTE card ids ("s7", "h11", "c1")
    belote: function (id) {
      var s = id[0], r = parseInt(id.slice(1), 10), key = 'bl' + s + r;
      if (cache[key]) return cache[key];
      if (r > 10) return Cards.rami(id); // until beloteReady()
      return (cache[key] = blFace(r, s));
    },
    beloteReady: blCourts,
    keep: function (u) { keep(u); },
    back: 'assets/cards/back.png',
    backChkobba: 'assets/cards/back-chkobba.png', // collected pile once a team has made a chkobba
    backSvg: backSvg,
    // Card-back skins from the shop: each has a normal back and a chkobba-pile version.
    customBacks: {}, // card backs added from the dashboard: id -> { img, img2 } (filled by Social)
    setBack: function (skin) {
      var c = Cards.customBacks[skin];
      var base = skin && skin !== 'classic' ? 'assets/cards/back-' + skin : 'assets/cards/back';
      Cards.back = c ? c.img : base + '.png';
      Cards.backChkobba = c ? c.img2 : base + '-chkobba.png';
      [Cards.back, Cards.backChkobba].forEach(function (u) { var img = new Image(); img.src = u; });
    },
    // Load and decode every card face once, and keep the images alive so the browser keeps them ready:
    // an opponent's card that is played before its picture arrived used to fly invisible and just "appear" on the table.
    preload: function () {
      [Cards.back, Cards.backChkobba].forEach(function (u) { keep(u); });
      Cards.SUITS.forEach(function (s) { for (var r = 1; r <= 10; r++) keep(Cards.url(s + r)); });
    },
    // Promise that resolves when this card's picture can be drawn (at most `max` ms, so the game never stalls).
    ready: function (id, max) {
      var u = id ? Cards.url(id) : Cards.back, im = keep(u);
      if (im.complete && im.naturalWidth) return Promise.resolve();
      if (im.complete) { delete kept[u]; im = keep(u); } // the first try failed (network): load it again
      var done = im.decode ? im.decode().catch(function () {}) : new Promise(function (res) { im.onload = im.onerror = res; });
      return Promise.race([done, new Promise(function (res) { setTimeout(res, max || 700); })]);
    }
  };

  var kept = {};
  function keep(u) {
    if (kept[u]) return kept[u];
    var im = new Image(); im.decoding = 'async'; im.src = u;
    if (im.decode) im.decode().catch(function () { /* retried by the next ready() */ });
    kept[u] = im;
    return im;
  }

  window.Cards = Cards;
})();
