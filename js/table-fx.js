/* Table damage effects: each chkobba cracks the felt a bit more; the 4th one shatters the table
   and a new one (blue / gold) appears underneath. Purely visual, driven by chkobba events. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var NS = 'http://www.w3.org/2000/svg';
  var REPLACEMENTS = ['blue', 'gold'];
  var shatters = 0;
  var imgCache = {};
  var activeRaf = 0, activeTimer = 0, activeCanvas = null, activeFlash = null;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  // Exact cubic-bezier(.4, .1, .7, .6) easing matching the original Web Animation curve.
  function bez(t, p1, p2) {
    var mt = 1 - t;
    return 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t;
  }
  function easeShard(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var lo = 0, hi = 1, mid = x;
    for (var i = 0; i < 12; i++) {
      mid = (lo + hi) * 0.5;
      if (bez(mid, 0.4, 0.7) < x) lo = mid; else hi = mid;
    }
    return bez(mid, 0.1, 0.6);
  }

  function extractBgUrl(bg) {
    var m = /url\(["']?([^"')]+)["']?\)/.exec(bg || '');
    return m ? m[1] : '';
  }

  function getCachedImg(url) {
    if (!url) return null;
    if (!imgCache[url]) {
      var im = new Image();
      im.src = url;
      imgCache[url] = im;
    }
    return imgCache[url];
  }

  function warmCurrentBg() {
    var game = $('game');
    if (!game) return;
    var url = extractBgUrl(getComputedStyle(game).backgroundImage);
    if (url) getCachedImg(url);
  }

  function stopShatter() {
    if (activeRaf) { cancelAnimationFrame(activeRaf); activeRaf = 0; }
    if (activeTimer) { clearTimeout(activeTimer); activeTimer = 0; }
    if (activeCanvas) {
      // Explicitly zero dimensions so iOS WebKit frees the IOSurface GPU buffer immediately.
      activeCanvas.width = 0;
      activeCanvas.height = 0;
      if (activeCanvas.parentNode) activeCanvas.parentNode.removeChild(activeCanvas);
      activeCanvas = null;
    }
    if (activeFlash) {
      if (activeFlash.parentNode) activeFlash.parentNode.removeChild(activeFlash);
      activeFlash = null;
    }
  }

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
    warmCurrentBg(); // ensure current table texture is decoded in cache before the 4th chkobba shatters it
    Sfx.crack(level);
    var game = $('game');
    game.classList.remove('jolt'); void game.offsetWidth; game.classList.add('jolt');
  }

  function tracePoly(ctx, poly) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (var i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
  }

  // Break the current table into shards that fly off, revealing the next table.
  // Rendered on a single <canvas> instead of 42 full-screen clipped/filtered DOM layers,
  // avoiding iOS WKWebView GPU/Jetsam out-of-memory crashes while keeping the exact same visual effect.
  function shatter() {
    var game = $('game'), board = $('board');
    if (!game || !board) return;
    stopShatter();
    var cs = getComputedStyle(game);
    var bgUrl = extractBgUrl(cs.backgroundImage);
    var bgColor = cs.backgroundColor || '#0f5a33';
    var srcImg = getCachedImg(bgUrl);

    var r = board.getBoundingClientRect(), W = r.width, H = r.height, cx = W / 2, cy = H * 0.47;
    if (W <= 0 || H <= 0) {
      var next0 = REPLACEMENTS[shatters % REPLACEMENTS.length]; shatters++;
      clearCracks();
      REPLACEMENTS.forEach(function (t) { game.classList.toggle('tov-' + t, t === next0); });
      Sfx.shatter();
      return;
    }

    // Cap backing-store pixels (~6 MB max) so iOS Retina devices never hit WebKit memory limits.
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var maxPx = 1500000;
    if (W * H * dpr * dpr > maxPx) dpr = Math.sqrt(maxPx / (W * H));
    var canvas = document.createElement('canvas');
    canvas.className = 'shards';
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    var ctx = canvas.getContext('2d');

    var n = 14, angles = [], shards = [];
    for (var i = 0; i < n; i++) angles.push((Math.PI * 2 * i) / n + rnd(-0.12, 0.12));
    var far = Math.hypot(W, H);
    function pt(a, rad) { return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; }
    var maxEnd = 0;
    for (var k = 0; k < n; k++) {
      var a1 = angles[k], a2 = angles[(k + 1) % n] + (k === n - 1 ? Math.PI * 2 : 0);
      var rIn = rnd(60, 160), rMid = rnd(Math.min(W, H) * 0.32, Math.min(W, H) * 0.5);
      // inner piece (around the impact) and outer piece (to the edge of the screen)
      [[0, rIn], [rIn, rMid], [rMid, far]].forEach(function (band, b) {
        var p = [pt(a1, band[0]), pt(a2, band[0]), pt(a2, band[1]), pt(a1, band[1])];
        var mid = (a1 + a2) / 2, dist = rnd(180, 520) * (b + 1) * 0.7;
        var dur = rnd(900, 1300), delay = 180 + b * 70;
        if (delay + dur > maxEnd) maxEnd = delay + dur;
        shards.push({
          poly: p,
          tx1: Math.cos(mid) * dist * 0.15,
          ty1: Math.sin(mid) * dist * 0.15,
          rot1: rnd(-6, 6) * Math.PI / 180,
          tx2: Math.cos(mid) * dist,
          ty2: Math.sin(mid) * dist + rnd(200, 420),
          rot2: rnd(-70, 70) * Math.PI / 180,
          sc2: rnd(0.7, 1),
          delay: delay,
          dur: dur
        });
      });
    }

    activeCanvas = canvas;
    board.insertBefore(canvas, board.firstChild);
    // the new table is already underneath the shards
    var next = REPLACEMENTS[shatters % REPLACEMENTS.length]; shatters++;
    clearCracks();
    REPLACEMENTS.forEach(function (t) { game.classList.toggle('tov-' + t, t === next); });
    var flash = document.createElement('div'); flash.className = 'shatter-flash'; game.appendChild(flash);
    activeFlash = flash;
    game.classList.remove('quake'); void game.offsetWidth; game.classList.add('quake');
    Sfx.shatter();

    var startAt = 0;
    function drawFrame(now) {
      if (activeCanvas !== canvas || !ctx) return;
      if (!startAt) startAt = now;
      var elapsed = Math.max(0, now - startAt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      var imgReady = !!(srcImg && srcImg.complete && srcImg.naturalWidth > 0);
      var drawX = 0, drawY = 0, drawW = W, drawH = H;
      if (imgReady) {
        var imgRatio = srcImg.naturalWidth / srcImg.naturalHeight;
        var boxRatio = W / H;
        if (imgRatio > boxRatio) { drawH = H; drawW = H * imgRatio; }
        else { drawW = W; drawH = W / imgRatio; }
        drawX = (W - drawW) * 0.5;
        drawY = (H - drawH) * 0.5;
      }

      var anyVisible = false;
      for (var j = 0; j < shards.length; j++) {
        var sh = shards[j];
        var tx = 0, ty = 0, rot = 0, sc = 1, alpha = 1;
        if (elapsed > sh.delay) {
          var u = (elapsed - sh.delay) / sh.dur;
          if (u >= 1) continue;
          if (u < 0.25) {
            var k1 = easeShard(u / 0.25);
            tx = sh.tx1 * k1;
            ty = sh.ty1 * k1;
            rot = sh.rot1 * k1;
          } else {
            var k2 = easeShard((u - 0.25) / 0.75);
            tx = sh.tx1 + (sh.tx2 - sh.tx1) * k2;
            ty = sh.ty1 + (sh.ty2 - sh.ty1) * k2;
            rot = sh.rot1 + (sh.rot2 - sh.rot1) * k2;
            sc = 1 + (sh.sc2 - 1) * k2;
            alpha = 1 - k2;
          }
        }
        if (alpha <= 0.01) continue;
        anyVisible = true;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(W * 0.5 + tx, H * 0.5 + ty);
        if (rot) ctx.rotate(rot);
        if (sc !== 1) ctx.scale(sc, sc);
        ctx.translate(-W * 0.5, -H * 0.5);

        // Soft drop-shadow behind flying shard (without GPU-heavy CSS filter blur layers)
        if (elapsed > sh.delay) {
          ctx.save();
          ctx.translate(0, 6);
          tracePoly(ctx, sh.poly);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          ctx.fill();
          ctx.restore();
        }

        tracePoly(ctx, sh.poly);
        ctx.clip();
        if (imgReady) {
          try { ctx.drawImage(srcImg, drawX, drawY, drawW, drawH); }
          catch (e) { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, W, H); }
        } else {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
      }

      if (anyVisible && elapsed < maxEnd + 100) {
        activeRaf = requestAnimationFrame(drawFrame);
      } else {
        stopShatter();
      }
    }

    if (ctx) {
      drawFrame(typeof performance !== 'undefined' ? performance.now() : Date.now());
    }
    activeTimer = setTimeout(stopShatter, Math.max(1800, Math.ceil(maxEnd) + 200));
  }

  function clearCracks() { var s = $('board').querySelector('svg.cracks'); if (s) s.innerHTML = ''; }

  function reset() {
    clearCracks();
    shatters = 0;
    stopShatter();
    var game = $('game');
    if (game) REPLACEMENTS.forEach(function (t) { game.classList.remove('tov-' + t); });
    var b = $('board') && $('board').querySelector('.shards'); if (b) b.remove();
  }

  window.TableFx = { crack: crack, shatter: shatter, reset: reset };
})();
