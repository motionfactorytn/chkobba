/* Table damage effects: each chkobba cracks the felt a bit more; the 4th one shatters the table
   and a new one (blue / gold) appears underneath. Purely visual, driven by chkobba events. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var NS = 'http://www.w3.org/2000/svg';
  var REPLACEMENTS = ['blue', 'gold'];
  var shatters = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function layer() {
    var board = $('board'), svg = board.querySelector('svg.cracks');
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'cracks');
      var oval = board.querySelector('.table-oval');
      board.insertBefore(svg, oval ? oval.nextSibling : board.firstChild);
    }
    var r = board.getBoundingClientRect();
    svg.setAttribute('viewBox', '0 0 ' + Math.round(r.width) + ' ' + Math.round(r.height));
    return { svg: svg, w: r.width, h: r.height };
  }

  // One jagged crack line with occasional branches, as path data.
  function crackPath(x, y, ang, len, depth, out) {
    var d = 'M' + x.toFixed(1) + ' ' + y.toFixed(1), walked = 0;
    while (walked < len) {
      var seg = rnd(9, 22);
      ang += rnd(-0.32, 0.32);
      x += Math.cos(ang) * seg; y += Math.sin(ang) * seg; walked += seg;
      d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1);
      if (depth < 2 && Math.random() < 0.12) crackPath(x, y, ang + rnd(-1.1, 1.1), (len - walked) * rnd(0.35, 0.7), depth + 1, out);
    }
    out.push({ d: d, w: depth === 0 ? 2.6 : depth === 1 ? 1.8 : 1.2 });
  }

  function crack(level) {
    var L = layer(), cx, cy;
    // the first crack starts in the middle of the table; later ones spread around it
    if (level <= 1) { cx = L.w / 2 + rnd(-30, 30); cy = L.h * 0.47 + rnd(-20, 20); }
    else { var a = rnd(0, Math.PI * 2), r = rnd(0.12, 0.3); cx = L.w / 2 + Math.cos(a) * L.w * r; cy = L.h * 0.47 + Math.sin(a) * L.h * r * 0.7; }
    var rays = 4 + level * 2, paths = [];
    for (var i = 0; i < rays; i++) crackPath(cx, cy, (Math.PI * 2 * i) / rays + rnd(-0.3, 0.3), rnd(50, 110) + level * 35, 0, paths);
    var g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'crack-group');
    paths.forEach(function (p, i) {
      ['dark', 'light'].forEach(function (k) {
        var el = document.createElementNS(NS, 'path');
        el.setAttribute('d', p.d);
        el.setAttribute('pathLength', '1');
        el.setAttribute('class', 'crack ' + k);
        el.setAttribute('stroke-width', k === 'dark' ? p.w : Math.max(0.6, p.w * 0.45));
        if (k === 'light') el.setAttribute('transform', 'translate(1 1)');
        el.style.animationDelay = (i * 12) + 'ms';
        g.appendChild(el);
      });
    });
    var dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('r', 5 + level * 2);
    dot.setAttribute('class', 'crack-hole');
    g.appendChild(dot);
    L.svg.appendChild(g);
    Sfx.crack(level);
    var game = $('game');
    game.classList.remove('jolt'); void game.offsetWidth; game.classList.add('jolt');
  }

  // Break the current table into shards that fly off, revealing the next table.
  function shatter() {
    var game = $('game'), board = $('board');
    var bg = getComputedStyle(game).backgroundImage;
    var r = board.getBoundingClientRect(), W = r.width, H = r.height, cx = W / 2, cy = H * 0.47;
    var box = document.createElement('div');
    box.className = 'shards';
    var n = 14, angles = [];
    for (var i = 0; i < n; i++) angles.push((Math.PI * 2 * i) / n + rnd(-0.12, 0.12));
    var far = Math.hypot(W, H);
    function pt(a, rad) { return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; }
    for (var k = 0; k < n; k++) {
      var a1 = angles[k], a2 = angles[(k + 1) % n] + (k === n - 1 ? Math.PI * 2 : 0);
      var rIn = rnd(60, 160), rMid = rnd(Math.min(W, H) * 0.32, Math.min(W, H) * 0.5);
      // inner piece (around the impact) and outer piece (to the edge of the screen)
      [[0, rIn], [rIn, rMid], [rMid, far]].forEach(function (band, b) {
        var p = [pt(a1, band[0]), pt(a2, band[0]), pt(a2, band[1]), pt(a1, band[1])];
        var s = document.createElement('div');
        s.className = 'shard';
        s.style.backgroundImage = bg;
        s.style.clipPath = 'polygon(' + p.map(function (q) { return q[0].toFixed(1) + 'px ' + q[1].toFixed(1) + 'px'; }).join(',') + ')';
        var mid = (a1 + a2) / 2, dist = rnd(180, 520) * (b + 1) * 0.7;
        s.animate([
          { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
          { transform: 'translate(' + (Math.cos(mid) * dist * 0.15) + 'px,' + (Math.sin(mid) * dist * 0.15) + 'px) rotate(' + rnd(-6, 6) + 'deg)', opacity: 1, offset: 0.25 },
          { transform: 'translate(' + (Math.cos(mid) * dist) + 'px,' + (Math.sin(mid) * dist + rnd(200, 420)) + 'px) rotate(' + rnd(-70, 70) + 'deg) scale(' + rnd(0.7, 1) + ')', opacity: 0 }
        ], { duration: rnd(900, 1300), delay: 180 + b * 70, easing: 'cubic-bezier(.4,.1,.7,.6)', fill: 'forwards' });
        box.appendChild(s);
      });
    }
    board.insertBefore(box, board.firstChild);
    // the new table is already underneath the shards
    var next = REPLACEMENTS[shatters % REPLACEMENTS.length]; shatters++;
    clearCracks();
    REPLACEMENTS.forEach(function (t) { game.classList.toggle('tov-' + t, t === next); });
    var flash = document.createElement('div'); flash.className = 'shatter-flash'; game.appendChild(flash);
    game.classList.remove('quake'); void game.offsetWidth; game.classList.add('quake');
    Sfx.shatter();
    setTimeout(function () { box.remove(); flash.remove(); }, 1800);
  }

  function clearCracks() { var s = $('board').querySelector('svg.cracks'); if (s) s.innerHTML = ''; }

  function reset() {
    clearCracks();
    shatters = 0;
    var game = $('game');
    REPLACEMENTS.forEach(function (t) { game.classList.remove('tov-' + t); });
    var b = $('board').querySelector('.shards'); if (b) b.remove();
  }

  window.TableFx = { crack: crack, shatter: shatter, reset: reset };
})();
