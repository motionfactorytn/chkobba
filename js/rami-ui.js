/* RAMI (رامي) mode: game screen. Like Behim it draws on the classic table screen (#game) with its own class
   ("mode-rami"), so the table, avatars, emotes, gifts, sounds and cards look the same as Chkobba.
   Its own pieces carry the class "rm" and are removed when the mode ends. Rules: rami-rules.js. */
(function () {
  'use strict';

  var R = window.RamiRules;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function cssPx(name, def) { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || def; }
  function portrait() { return innerHeight > innerWidth; }

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17']];
  var POS = { 2: ['bottom', 'top'], 4: ['bottom', 'left', 'top', 'right'] };
  var SYM = { c: '♣', d: '♦', h: '♥', s: '♠' }, FACE = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false;
  var seats = {}, deadline = 0, raf = 0, wired = false, emoteCd = false, drag = null;
  var gen = 0;                       // bumps on every attach/detach: an older game's animations stop
  var order = [], sel = {}, staged = [], sortMode = 0, fresh1 = null; // my own arrangement: only on my screen

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + cur.n) % cur.n; }
  function nameOf(i) { return i === cur.mySeat ? t('you') : (cur.players[i] || {}).name || ''; }
  function lbl(p) { return FACE[p] || String(p); }
  function medal(n) { return ['', '🥇', '🥈', '🥉'][n] || String(n); }
  function red(s) { return s === 'h' || s === 'd'; }

  // the small value + suit in the corner: 14 cards side by side stay readable; the card pictures themselves are unchanged
  function index(id) {
    if (R.isJoker(id)) return '<i class="rm-ix jk">★</i>';
    var s = R.suitOf(id); return '<i class="rm-ix' + (red(s) ? ' red' : '') + '">' + lbl(R.rankOf(id)) + '<br>' + SYM[s] + '</i>';
  }
  function cardIn(id) { return '<img alt="" draggable="false" src="' + Cards.rami(id) + '">' + index(id); }

  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw, p = h > w;
    if (p) cw = Math.min(w * 0.15, h * 0.075, 96); else cw = Math.min(h * 0.125, w * 0.075, 104);
    cw = Math.max(cw, 40);
    var av = Math.max(44, Math.min(p ? w * 0.14 : h * 0.115, 86)), root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px'); root.setProperty('--side-w', '0px');
  }

  /* ---------- seats ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="rm-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board'), pos = POS[cur.n] || POS[4];
    board.querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .rm').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .rm').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < cur.n; seat++) {
      var rel = relOf(seat), ps = pos[rel], p = cur.players[seat], col = AVATAR_COLORS[seat % 4];
      var root = document.createElement('div'); root.className = 'seat rm rm-' + ps + ' ' + ps + ' rm-n' + cur.n;
      root.innerHTML = '<div class="pavatar team0' + (rel ? ' giftable' : '') + '"><span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span>' +
        '<span class="pgifts"></span><span class="rm-count"></span><span class="rm-open"></span></div><span class="pname">' + esc(p.name) + '</span>';
      var plate = root.firstChild; plate.onclick = rel ? giftClick(seat) : openEmotes;
      board.appendChild(root);
      seats[rel] = { root: root, plate: plate, seat: seat, pos: ps };
    }
    var rules = document.createElement('button'); rules.className = 'icon-btn rm-rules rm'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('rmName') + '</h2><div class="rules">' + t('rmRulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
    var log = document.createElement('div'); log.className = 'rm-log rm'; log.id = 'rmLog';
    var hud = document.querySelector('#game .hud'); hud.insertBefore(log, hud.querySelector('.hud-right'));
    var bar = document.createElement('div'); bar.className = 'rm-bar rm'; bar.id = 'rmBar'; $('myHand').before(bar);
  }

  // no emote button in this mode: a tap on my own picture opens the emotes
  function openEmotes(e) { e.stopPropagation(); if (active() && !window.SPECTATING && !window.OFFLINE_ROOM) $('btnEmoji').click(); }

  /* ---------- my cards ---------- */
  function mine() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !cur.vote && !waiting && !window.SPECTATING; }
  function me() { return cur.players[cur.mySeat] || {}; }
  function stagedIds() { return [].concat.apply([], staged); }
  function selected() { return order.filter(function (id) { return sel[id]; }); }
  function syncHand(v) { // keep my arrangement; new cards come at the end
    order = order.filter(function (id) { return v.hand.indexOf(id) >= 0; });
    v.hand.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    staged = staged.filter(function (g) { return !me().opened && g.every(function (id) { return v.hand.indexOf(id) >= 0; }); });
    var st = stagedIds();
    Object.keys(sel).forEach(function (id) { if (v.hand.indexOf(id) < 0 || st.indexOf(id) >= 0) delete sel[id]; });
  }
  function shown() { var st = stagedIds(); return order.filter(function (id) { return st.indexOf(id) < 0; }); }

  function renderHand() {
    var ids = shown(), n = ids.length, p = portrait(), rows = p && n > 8 ? 2 : 1, per = Math.ceil(n / rows);
    var room = Math.min(innerWidth - (p ? 16 : 250), 980), w = p ? Math.min(innerWidth * .165, innerHeight * .092, 92) : Math.min(innerHeight * .155, 112);
    var step = per > 1 ? Math.min(w * .86, (room - w) / (per - 1)) : 0, html = '';
    for (var r = 0; r < rows; r++) {
      html += '<div class="rm-hrow">' + ids.slice(r * per, (r + 1) * per).map(function (id, i) {
        return '<div class="card rm-card' + (sel[id] ? ' sel' : '') + (id === fresh1 ? ' rm-new' : '') + (cur.took === id && mine() ? ' rm-took' : '') + '" data-cid="' + esc(id) + '" style="--w:' + w.toFixed(1) + 'px;--ml:' + (i ? (step - w).toFixed(1) : 0) + 'px;z-index:' + (i + 1) + '">' + cardIn(id) + '</div>';
      }).join('') + '</div>';
    }
    $('myHand').innerHTML = html;
  }

  // the preparation tray (before opening) and the buttons
  function renderBar() {
    var bar = $('rmBar'); if (!bar) return;
    if (cur.phase !== 'play' || window.SPECTATING || me().place) { bar.innerHTML = ''; return; }
    var s = selected(), m = R.meld(s), opened = me().opened, my = mine(), play = my && cur.step === 'play', h = '', b = '';
    if (!opened && staged.length) {
      var ms = staged.map(R.meld), o = R.opening(ms, cur.need), st0 = stagedIds(), full = !o.ok && Rami.fullOpening(cur.melds, ms, cur.hand.filter(function (id) { return st0.indexOf(id) < 0; }));
      h = '<div class="rm-stage"><div class="rm-sgroups">' + ms.map(function (x, i) {
        return '<button type="button" class="rm-sgroup" data-un="' + i + '">' + x.cards.map(function (id) { return '<span class="card" data-c="' + esc(id) + '">' + cardIn(id) + '</span>'; }).join('') + '<em>' + R.points(x) + '</em></button>';
      }).join('') + '</div><span class="rm-spts' + (o.points >= cur.need || full ? ' ok' : '') + '" dir="ltr">' + o.points + ' / ' + cur.need + '</span>';
      var why = play && cur.took && stagedIds().indexOf(cur.took) < 0 ? t('rmUseTook') : play && R.CFG.KEEP_LAST && stagedIds().length >= cur.hand.length ? t('rmKeepLast') : !o.ok && !full && o.points >= R.CFG.OPEN ? t('rmFullNeed', { n: cur.need }) : '';
      h += '<button type="button" class="btn small green" data-act="open"' + (play && (o.ok || full) && !why ? '' : ' disabled') + '>' + t('rmOpenBtn') + '</button></div>';
      if (full && !why) h += '<span class="rm-why" style="color:#b9ff8a">✓ ' + t('rmFullOk') + '</span>';
      if (why) h += '<span class="rm-why">' + why + '</span>';
    }
    if (!opened) b += '<button type="button" class="btn small" data-act="stage"' + (m ? '' : ' disabled') + '>＋ ' + t('rmStage') + (m ? ' <bdi>' + R.points(m) + '</bdi>' : '') + '</button>';
    else b += '<button type="button" class="btn small green" data-act="meld"' + (play && m ? '' : ' disabled') + '>' + t('rmLay') + '</button>';
    if (play && cur.took && !opened) b += '<button type="button" class="btn small ghost" data-act="back">↩ ' + t('rmBackBtn') + '</button>';
    b += '<button type="button" class="btn small rm-throw" data-act="throw"' + (play && s.length === 1 && canThrow(s[0]) ? '' : ' disabled') + '>' + t('rmThrow') + '</button>';
    if (cur.fresh) b += '<button type="button" class="btn small rm-fresh" data-act="fresh">🔄 ' + t('rmFresh') + '</button>';
    b += '<button type="button" class="btn small ghost" data-act="sort">⇅ ' + t('rmSort') + '</button>';
    bar.innerHTML = h + '<div class="rm-acts">' + b + '</div>';
  }
  /* "fresh": the question everybody has to answer. Not a normal window: it stays until the vote is over. */
  function renderVote(v) {
    var el = $('rmVote'), q = v.vote;
    if (!q || v.phase !== 'play') { if (el) el.remove(); return; }
    var isNew = !el || +el.dataset.id !== q.id, my = v.mySeat, asked = !q.yes[my] && !window.SPECTATING, left = Math.max(0, v.voteLeft || 0);
    if (!el) { el = document.createElement('div'); el.id = 'rmVote'; el.className = 'rm-vote rm'; $('game').appendChild(el); el.onclick = onVote; }
    el.dataset.id = q.id;
    el.innerHTML = '<div class="rm-vbox' + (isNew ? ' in' : '') + '" role="dialog"><h3>🔄 ' + t('rmFreshAsk') + '</h3><p>' + t(q.by === my ? 'rmFreshByMe' : 'rmFreshBy', { name: esc(nameOf(q.by)) }) + '</p>' +
      '<div class="rm-vlist">' + v.players.map(function (p, i) {
        var col = AVATAR_COLORS[i % 4];
        return '<span class="' + (q.yes[i] ? 'yes' : '') + '"><i style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</i><em>' + (q.yes[i] ? '✓' : '…') + '</em><small>' + esc(nameOf(i)) + '</small></span>';
      }).join('') + '</div>' +
      (asked ? '<div class="rm-vbtns"><button type="button" class="btn green" data-v="1">' + t('rmYes') + '</button><button type="button" class="btn rm-no" data-v="0">' + t('rmNoBtn') + '</button></div>' : '<div class="rm-vwait">' + t('rmFreshWait') + '</div>') +
      '<div class="rm-vtime"><b style="--from:' + (left / R.CFG.VOTE_MS * 100).toFixed(1) + '%;animation-duration:' + left + 'ms"></b></div></div>';
    if (isNew) { if (Modal.isOpen() && !Modal.isResult()) Modal.close(); Sfx.pop(); }
  }
  function onVote(e) {
    var b = e.target.closest('[data-v]'); if (!b || !cur || !cur.vote || !session.localFresh) return;
    Sfx.unlock(); Sfx.click();
    b.parentNode.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    session.localFresh({ id: cur.vote.id, yes: b.dataset.v === '1' });
    setTimeout(function () { document.querySelectorAll('#rmVote button').forEach(function (x) { x.disabled = false; }); }, 4000); // the answer was lost on the way: they can press again
  }
  function canThrow(id) { return !(cur.took && !me().opened) && R.throwable(cur.hand, cur.took).indexOf(id) >= 0; }

  function renderSel() { // after a tap: only what depends on the selection
    document.querySelectorAll('#myHand .rm-card').forEach(function (c) { c.classList.toggle('sel', !!sel[c.dataset.cid]); });
    renderBar(); markFits(); layout();
  }
  function markFits() {
    var s = selected(), on = mine() && cur.step === 'play' && me().opened && s.length > 0;
    document.querySelectorAll('#rmMelds .rm-meld').forEach(function (el) { el.classList.toggle('rm-fit', !!(on && R.extend(cur.melds[+el.dataset.m], s))); });
  }

  /* ---------- the table ---------- */
  function meldHtml(m, i) {
    return '<button type="button" class="rm-meld" data-m="' + i + '" style="--oc:' + AVATAR_COLORS[m.owner % 4][1] + '">' + m.cards.map(function (id, k) {
      var as = R.isJoker(id) ? '<u>' + (m.kind === 'run' ? lbl(m.lo + k) + SYM[m.suit] : lbl(m.rank)) + '</u>' : ''; // what the joker stands for
      return '<span class="card" data-c="' + esc(id) + '">' + cardIn(id) + as + '</span>';
    }).join('') + '</button>';
  }
  // the combinations grouped by the player who laid them: beside that player on a wide screen, one after the other on a tall one
  function zonesHtml(v) {
    var h = '';
    for (var rel = 0; rel < v.n; rel++) {
      var seat = (v.mySeat + rel) % v.n, own = v.melds.map(function (m, i) { return m.owner === seat ? meldHtml(m, i) : ''; }).join('');
      if (own) h += '<div class="rm-zone" data-z="' + (POS[v.n] || POS[4])[rel] + '">' + own + '</div>';
    }
    return h;
  }
  function render(v) {
    sizeCards(); syncHand(v);
    var my = mine(), dr = my && v.step === 'draw';
    var disc = v.disc.map(function (id, k) { return '<div class="card" style="--r:' + ((k - v.disc.length + 1) * 7) + 'deg">' + cardIn(id) + '</div>'; }).join('');
    $('tableCards').innerHTML = '<div class="rm-center">' +
      '<button type="button" class="rm-pile' + (dr ? ' go' : '') + '" id="rmStock">' + (v.stock ? '<div class="card"><img alt="" src="' + Cards.back + '"></div>' : '<div class="rm-empty">⟳</div>') + '<span class="rm-n">' + v.stock + '</span></button>' +
      '<button type="button" class="rm-pile' + (dr && !v.noDisc && v.disc.length ? ' go' : '') + '" id="rmDisc">' + (disc || '<div class="rm-empty"></div>') + '</button>' +
      '<div class="rm-melds" id="rmMelds">' + (v.melds.length ? zonesHtml(v) : '<div class="rm-nomeld">' + t('rmNoMelds', { n: v.need }).replace(/<br\s*\/?>/, portrait() ? '<br>' : ' · ') + '</div>') + '</div></div>';
    if (drag && drag.moved) drag.dirty = true; else renderHand();
    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat];
      se.root.classList.toggle('rm-out', !!p.place);
      se.plate.querySelector('.rm-count').innerHTML = '<b>' + (p.place && v.phase === 'play' ? medal(p.place) : p.count) + '</b><small>' + p.total + '</small>'; // cards in the hand, then points so far
      se.plate.querySelector('.rm-open').innerHTML = p.opened ? (p.openPts || R.CFG.OPEN) + ' ✓' + (p.pen ? ' <i>+' + p.pen + '</i>' : '') : ''; // the points they opened with: the next opening must be higher
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      se.root.classList.toggle('rm-opened', p.opened);
    }
    renderBar(); renderLog(v); markFits(); renderVote(v);
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && my); tick();
    var hint = $('hint'); hint.classList.toggle('me', my);
    hint.innerHTML = v.phase !== 'play' ? '' : me().place ? t('rmOutWait', { n: medal(me().place) }) : v.vote ? t('rmFreshWait') : !my ? t('rmTurnOf', { name: esc(nameOf(v.turn)) }) : dr ? t(v.noDisc ? 'rmDrawStock' : 'rmDraw') : me().opened ? t('rmPlayOpened') : v.first ? t('rmPlayFirst', { n: v.need }) : t('rmPlay', { n: v.need });
    layout();
  }

  /* Places the piles and the combinations (all positions inside the table zone, which covers the screen above my cards).
     Wide screen: the draw pile lies on its side beside the top buttons, the thrown cards are in the centre, and every player's
     combinations are beside that player. Tall screen: the piles are just above my buttons, the combinations between them and the players. */
  function fit(ms, W, H, max) { // the widest card so that these combinations all fit in W x H
    for (var w = max; w > 16; w -= 1) {
      var x = 0, rows = 1, wide = false;
      ms.forEach(function (m) { var mw = w + (m.cards.length - 1) * w * .5 + 13; if (mw - 7 > W) wide = true; if (x && x + mw > W) { rows++; x = 0; } x += mw; });
      if (!wide && rows * (w * 1.42 + 11) - 6 <= H) break;
    }
    return w;
  }
  function meldsIn(el) { return Array.prototype.map.call(el.querySelectorAll('.rm-meld'), function (b) { return cur.melds[+b.dataset.m]; }); } // in the order they are on the screen
  function put(el, x, y, w, h) { el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px'; }
  function layout() {
    var box = $('rmMelds'); if (!box) return;
    var g = rectOf($('game')), p = portrait(), z = document.querySelector('#game .table-zone');
    function rel(el) { var r = rectOf(el); return { l: r.left - g.left, t: r.top - g.top, r: r.left - g.left + r.width, b: r.top - g.top + r.height }; }
    var bottom = rel(document.querySelector('#game .hand-zone')).t - 4, W = g.width, hud = rel(document.querySelector('#game .hud-left')), lg = $('rmLog');
    var under = lg && lg.offsetHeight ? Math.max(hud.b, rel(lg).b) : hud.b, max = Math.min(cssPx('--cw', 60) * .95, 84);
    z.style.cssText = 'left:0;top:0;width:100%;height:' + Math.max(120, bottom) + 'px;transform:none';
    $('game').style.setProperty('--rm-hz', (g.height - bottom - 4) + 'px');
    var cw = cssPx('--cw', 60), st = $('rmStock'), di = $('rmDisc'), no = box.querySelector('.rm-nomeld'), s = {}, k;
    for (k in seats) s[seats[k].pos] = rel(seats[k].root);
    box.classList.toggle('rm-split', !p);
    if (p) {
      var top = under; for (k in s) if (k !== 'bottom') top = Math.max(top, s[k].b);
      var ph = cw * 1.42, py = bottom - ph - 10;
      put(st, 10, py, cw, ph); put(di, (W - cw) / 2, py, cw, ph);
      put(box, 8, top + 8, W - 16, Math.max(40, py - top - 20));
      box.style.setProperty('--mw', fit(meldsIn(box), W - 16, py - top - 20, max) + 'px');
      return;
    }
    // the draw pile on its side, right of the top buttons
    var sw = Math.min(cw * .92, (hud.b - hud.t) * 1.05), sx = hud.r + 34;
    st.style.setProperty('--s', sw + 'px'); put(st, sx, Math.max(6, (hud.t + hud.b) / 2 - sw / 2), sw * 1.42, sw);
    var tb = s.top ? s.top.b : hud.b, room = bottom - tb, dw = Math.min(cw, room * .4 / 1.42), dh = dw * 1.42, side = (room - dh) / 2, dy = tb + side;
    di.style.setProperty('--w', dw + 'px'); put(di, (W - dw) / 2, dy, dw, dh);
    put(box, 0, 0, W, bottom);
    var mid = cur.n === 2 ? W - 60 : Math.max(W * .37, dw + 40), L = (s.left ? s.left.r : 20) + 8, Rt = (s.right ? s.right.l : W - 20) - 8, c0 = (W - mid) / 2, c1 = (W + mid) / 2;
    var sideTop = Math.max(under, sx && hud.b) + 6, hr = rel(document.querySelector('#game .hud-right')).b + 6;
    var Z = { top: [c0, tb + 1, mid, side - 4], bottom: [c0, dy + dh + 4, mid, side - 4], left: [L, sideTop, c0 - L - 6, bottom - sideTop], right: [c1 + 6, hr, Rt - c1 - 6, bottom - hr] };
    box.querySelectorAll('.rm-zone').forEach(function (el) {
      var q = Z[el.dataset.z], ms = meldsIn(el);
      put(el, q[0], q[1], q[2], q[3]); el.style.setProperty('--mw', fit(ms, q[2], q[3], max) + 'px');
    });
    if (no) put(no, c0, dy + dh + 6, mid, Math.max(20, side - 10));
  }

  function logLine(e) {
    var nm = '<b>' + esc(e.seat >= 0 ? nameOf(e.seat) : '') + '</b>', my = e.seat === cur.mySeat ? 'Me' : '';
    var c = e.card ? '<bdi>' + (R.isJoker(e.card) ? '★' : lbl(R.rankOf(e.card)) + SYM[R.suitOf(e.card)]) + '</bdi>' : '';
    var ic = { start: '▶', draw: '🂠', take: '👉', open: '🔓', meld: '🃏', add: '➕', joker: '★', throw: '⬇', close: '🏆', zalta: '💥', wrong: '❌', shuffle: '⟳', void: '🤝' }[e.k] || '';
    return ic + ' ' + t('rmLog_' + e.k + my, { name: nm, card: c, n: e.n });
  }
  function renderLog(v) { var el = $('rmLog'); if (el) el.innerHTML = (v.log || []).slice(-4).map(function (e) { return '<div>' + logLine(e) + '</div>'; }).join(''); }

  function tick() {
    cancelAnimationFrame(raf);
    var bar = $('turnBar');
    (function loop() {
      if (!active() || !deadline) return;
      var left = Math.max(0, deadline - performance.now());
      bar.style.setProperty('--p', (Math.min(1, left / R.CFG.TURN_MS) * 100).toFixed(1) + '%'); bar.classList.toggle('low', left < 10000);
      if (left > 0) raf = requestAnimationFrame(loop);
    })();
  }

  /* ---------- input ---------- */
  function send(mv) {
    waiting = true;
    var r = session.localPlay(mv);
    if (r === false) { waiting = false; App.toast(t('rmNo')); render(cur); return; }
    setTimeout(function () { if (waiting) { waiting = false; if (cur) render(cur); } }, 5000);
  }
  function say(k, vars) { Sfx.pop(); App.toast(t(k, vars)); }
  function addTo(i, ids, end) {
    if (!mine() || cur.step !== 'play' || !ids.length) return;
    if (!me().opened) return say('rmOpenFirst', { n: cur.need });
    if (!R.extend(cur.melds[i], ids, end)) return say('rmNoFit');
    Sfx.click(); send({ type: 'add', m: i, ids: ids, end: end });
  }
  function throwCard(id) {
    if (!mine()) return;
    if (cur.step !== 'play') return say('rmDrawFirst');
    if (cur.took && !me().opened) return say('rmMustOpen');
    if (cur.low && cur.hand.length > 1 && Rami.finish(cur.melds, cur.hand)) return say('rmFullFirst');
    if (!canThrow(id)) return say(R.isJoker(id) ? 'rmNoJokerThrow' : 'rmNoSameThrow');
    Sfx.click(); send({ type: 'throw', id: id });
  }
  function draw(from) {
    if (from === 'disc' && mine() && cur.step === 'draw' && cur.firstLap && cur.disc.length) return say('rmFirstLap');
    if (!mine() || cur.step !== 'draw' || (from === 'disc' && (cur.noDisc || !cur.disc.length))) return;
    Sfx.unlock(); Sfx.click(); send({ type: 'draw', from: from });
  }
  function onTable(e) {
    if (!cur || cur.phase !== 'play') return;
    var m = e.target.closest('.rm-meld');
    if (m) { var r = m.getBoundingClientRect(); return addTo(+m.dataset.m, selected(), e.clientX < r.left + r.width / 2 ? 'lo' : 'hi'); }
    if (e.target.closest('#rmStock')) return draw('stock');
    if (e.target.closest('#rmDisc')) { if (mine() && cur.step === 'play') { var s = selected(); if (s.length === 1) throwCard(s[0]); } else draw('disc'); }
  }
  function onBar(e) {
    var u = e.target.closest('[data-un]'), a = e.target.closest('[data-act]');
    if (!cur || (!u && (!a || a.disabled))) return;
    Sfx.unlock(); Sfx.click();
    if (u) { staged.splice(+u.dataset.un, 1); renderHand(); renderSel(); return; }
    var s = selected(), act = a.dataset.act;
    if (act === 'stage') { var g = R.meld(s); if (g) { staged.push(g.cards.slice()); sel = {}; renderHand(); renderSel(); } }
    else if (act === 'sort') { arrange(); renderHand(); renderSel(); }
    else if (act === 'open') send({ type: 'open', melds: staged.map(function (x) { return x.slice(); }) });
    else if (act === 'meld') { if (R.CFG.KEEP_LAST && s.length >= cur.hand.length) return say('rmKeepLast'); send({ type: 'meld', ids: s }); }
    else if (act === 'fresh') { a.disabled = true; session.localFresh({ ask: 1 }); setTimeout(function () { a.disabled = false; }, 4000); }
    else if (act === 'back') send({ type: 'back' });
    else if (act === 'throw') throwCard(s[0]);
  }
  // "arrange": first press puts the combinations found in my hand together, then by suit, then by value
  function arrange() {
    var bySuit = function (a, b) { var ja = R.isJoker(a), jb = R.isJoker(b); if (ja || jb) return ja - jb; return R.SUITS.indexOf(R.suitOf(a)) - R.SUITS.indexOf(R.suitOf(b)) || R.rankOf(a) - R.rankOf(b); };
    var byRank = function (a, b) { var ja = R.isJoker(a), jb = R.isJoker(b); if (ja || jb) return ja - jb; return R.rankOf(a) - R.rankOf(b) || bySuit(a, b); };
    var kind = ['rmSortCombo', 'rmSortSuit', 'rmSortRank'][sortMode];
    if (sortMode === 0) {
      var free = shown(), s = Rami.solve(free), front = s ? [].concat.apply([], s.melds.map(function (g) { return R.meld(g).cards; })) : [];
      order = front.concat(order.filter(function (id) { return front.indexOf(id) < 0; }).sort(bySuit));
    } else order.sort(sortMode === 1 ? bySuit : byRank);
    sortMode = (sortMode + 1) % 3;
    App.toast(t(kind));
  }

  // one of my cards: a tap selects it; dragging moves it in my hand, onto a combination, or onto the thrown cards
  function dragStart(e) {
    var card = e.target.closest('#myHand .rm-card');
    if (!card || e.button > 0 || !cur || cur.phase !== 'play' || window.SPECTATING) return;
    drag = { id: card.dataset.cid, el: card, x: e.clientX, y: e.clientY, moved: false, pid: e.pointerId };
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dx) + Math.abs(dy) < 8) return;
      drag.moved = true; drag.el.classList.add('rm-drag');
      drag.mark = document.createElement('div'); drag.mark.className = 'rm-mark'; $('fx').appendChild(drag.mark);
    }
    e.preventDefault();
    drag.el.style.translate = dx + 'px ' + dy + 'px';
    drag.over = target(e); drag.before = null; drag.mark.style.display = drag.over ? 'none' : '';
    document.querySelectorAll('.rm-over').forEach(function (x) { x.classList.remove('rm-over'); });
    if (drag.over) { drag.over.classList.add('rm-over'); return; }
    // the row nearest to the finger, then the first card whose middle is right of it
    var rows = Array.prototype.slice.call(document.querySelectorAll('#myHand .rm-hrow')), row = rows[0], best = Infinity;
    rows.forEach(function (q) { var r = q.getBoundingClientRect(), d = Math.abs(e.clientY - r.top - r.height * .4); if (d < best) { best = d; row = q; } });
    var cs = Array.prototype.filter.call(row.children, function (c) { return c !== drag.el; }), i = 0;
    while (i < cs.length) { var q = cs[i].getBoundingClientRect(); if (e.clientX < q.left + q.width / 2) break; i++; }
    var ref = cs[Math.min(i, cs.length - 1)]; if (!ref) return;
    var rr = ref.getBoundingClientRect();
    drag.before = i < cs.length ? { id: cs[i].dataset.cid, after: false } : { id: ref.dataset.cid, after: true };
    drag.mark.style.cssText = 'left:' + ((i < cs.length ? rr.left : rr.right) - 3) + 'px;top:' + rr.top + 'px;height:' + rr.height + 'px';
  }
  function target(e) {
    if (!mine() || cur.step !== 'play') return null;
    var hit = null;
    document.elementsFromPoint(e.clientX, e.clientY).some(function (el) { if (el.closest && el.closest('#myHand')) return false; hit = el.closest && (el.closest('.rm-meld') || el.closest('#rmDisc')); return !!hit; });
    return hit;
  }
  function dragEnd(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    var d = drag; drag = null;
    if (d.mark) d.mark.remove();
    document.querySelectorAll('.rm-over').forEach(function (x) { x.classList.remove('rm-over'); });
    if (!cur) return;
    if (!d.moved) { if (e && e.type === 'pointerup' && cur.hand.indexOf(d.id) >= 0) { Sfx.unlock(); Sfx.click(); if (sel[d.id]) delete sel[d.id]; else sel[d.id] = 1; fresh1 = null; renderSel(); } return; }
    if (d.before && d.before.id !== d.id && order.indexOf(d.id) >= 0) {
      order.splice(order.indexOf(d.id), 1);
      order.splice(order.indexOf(d.before.id) + (d.before.after ? 1 : 0), 0, d.id);
    }
    renderHand(); renderSel();
    if (d.over && e.type === 'pointerup') {
      if (d.over.id === 'rmDisc') throwCard(d.id);
      else { var r = d.over.getBoundingClientRect(); addTo(+d.over.dataset.m, [d.id], e.clientX < r.left + r.width / 2 ? 'lo' : 'hi'); }
    }
  }

  /* ---------- emotes & gifts (same as the other modes) ---------- */
  function plateRect(seat) { var se = cur && seats[relOf(seat)]; return se ? rectOf(se.plate.querySelector('.avatar')) : null; }
  function giftClick(seat) {
    return function (e) {
      e.stopPropagation(); Sfx.unlock(); Sfx.click();
      if (!active() || !cur || Modal.isOpen()) return;
      Social.openGiftPicker(cur.players[seat].name, function (g) { if (session) { session.localGift(seat, g); Social.Missions.track('gift'); } }, cur.players[seat].uid || null);
    };
  }
  var STICK = [-135, -45, 135, 45, 180, 0, -90, 90];
  function stickGift(to, g) {
    var se = cur && seats[relOf(to)]; if (!se) return;
    var box = se.plate.querySelector('.pgifts');
    if (box.children.length >= 6) box.firstChild.remove();
    var a = STICK[(box.dataset.k = (+box.dataset.k || 0) + 1) % STICK.length] * Math.PI / 180;
    var s = document.createElement('span'); s.className = 'stuck ' + g; s.textContent = Social.GIFTS[g].e;
    s.style.left = (50 + Math.cos(a) * 54) + '%'; s.style.top = (50 + Math.sin(a) * 54) + '%';
    s.style.setProperty('--r', (Math.round(Math.random() * 40) - 20) + 'deg');
    box.appendChild(s);
  }
  function showGift(from, to, g) {
    if (!cur || !Social.GIFTS[g]) return;
    var gives = Social.GIFTS[g].gives, my = to === cur.mySeat, sender = from < 0 ? t('spectator') : (cur.players[from] ? cur.players[from].name : '');
    Social.fly(g, from < 0 ? Spect.eyeRect() : plateRect(from), plateRect(to), function () {
      stickGift(to, g);
      if (gives && my) {
        if (Social.isCloud()) setTimeout(function () { Cloud.refresh(); }, 1500); else Social.Wallet.add(gives);
        App.toast(t('boxReceived', { name: sender, n: gives }));
      }
    });
  }
  function showEmoji(seat, e) {
    if (!cur) return;
    var a = /^a:[a-z0-9]{2,6}$/.test(e) ? Social.animById(e.slice(2)) : null;
    if (!a && EMOJIS.indexOf(e) < 0) return;
    var se = seats[relOf(seat)]; if (!se) return;
    var size = Math.max(64, Math.min(110, innerHeight * 0.12)) * (a ? 1.5 : 1), x, y;
    if (se.pos === 'bottom') { var hr = rectOf($('myHand')); x = hr.left + hr.width / 2; y = hr.top - size * 0.55; }
    else {
      var r = plateRect(seat), cx = r.left + r.width / 2, cy = r.top + r.height / 2, gap = r.width / 2 + size * 0.7;
      if (portrait() || se.pos === 'top') { x = Math.max(size / 2, Math.min(innerWidth - size / 2, cx)); y = cy + gap; } else { x = se.pos === 'left' ? cx + gap : cx - gap; y = cy; }
    }
    var b = document.createElement('div'), life = a ? Math.max(2300, a.dur * a.loops * 1000 + 250) : 2300;
    b.className = 'emote-sticker' + (a ? ' anim' : '');
    b.innerHTML = a ? '<i class="emote-sprite" style="' + Social.spriteStyle(a, a.loops) + ' forwards"></i>' : '<span>' + e + '</span>';
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.setProperty('--s', size + 'px');
    $('fx').appendChild(b);
    if (a && a.sound) Sfx.playUrl(Social.emoteSound(a)); else Sfx.pop();
    setTimeout(function () { b.classList.add('out'); }, life); setTimeout(function () { b.remove(); }, life + 400);
  }
  function onEmotePick(ev) {
    if (!active()) return;
    var b = ev.target.closest('#emoteGrid button[data-e]');
    if (!b || b.dataset.locked || b.dataset.shop) return;
    ev.stopPropagation(); ev.preventDefault();
    if (emoteCd) return;
    emoteCd = true;
    var btn = $('btnEmoji'), ms = Session.EMOTE_MS;
    btn.style.setProperty('--cd', ms + 'ms'); btn.classList.remove('cooling'); void btn.offsetWidth; btn.classList.add('cooling');
    setTimeout(function () { emoteCd = false; btn.classList.remove('cooling'); }, ms);
    $('emojiBar').classList.remove('open');
    session.localEmoji(b.dataset.e);
  }

  /* ---------- animations ---------- */
  function ghost(id, r, z) {
    var g = document.createElement('div'); g.className = 'card-ghost rm-ghost';
    g.style.cssText = 'width:' + r.width + 'px;height:' + r.height + 'px;transform-origin:0 0;transform:translate(' + r.left + 'px,' + r.top + 'px);z-index:' + (z || 50);
    g.innerHTML = '<img alt="" src="' + (id ? Cards.rami(id) : Cards.back) + '">'; g._at = r;
    $('fx').appendChild(g);
    return g;
  }
  function glide(g, to, dur) {
    var base = parseFloat(g.style.width) || to.width, f = g._at; g._at = to;
    var a = g.animate([{ transform: 'translate(' + f.left + 'px,' + f.top + 'px) scale(' + f.width / base + ')' }, { transform: 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + to.width / base + ')' }],
      { duration: dur, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'forwards' });
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]); // in a background tab animations pause: never wait on them alone
  }
  function box(r, w) { return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * .71, width: w, height: w * 1.42 }; }
  function handCard(id) { var el = document.querySelector('#myHand [data-cid="' + id + '"], .rm-stage [data-c="' + id + '"]'); return el ? rectOf(el) : null; }
  function seatRect(seat, id) {
    var cw = cssPx('--cw', 60);
    if (seat === cur.mySeat) return (id && handCard(id)) || box(rectOf($('myHand')), cw * 1.1);
    return box(plateRect(seat), cw * .6);
  }
  function pileRect(id) { var e = $(id); return e ? box(rectOf(e), cssPx('--cw', 60)) : null; }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small'; void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1550);
  }
  async function dealAnim(v) {
    var from = pileRect('rmStock'), k = 0, fl = []; if (!from) return;
    for (; k < R.CFG.HAND * v.n + R.CFG.FIRST_EXTRA && active(); k++) {
      var seat = (v.starter + k) % v.n, to = seatRect(seat), g = ghost(null, from, 50 + k);
      if (k % 4 === 0) Sfx.deal(0);
      fl.push(glide(g, { left: to.left + Math.random() * 12 - 6, top: to.top, width: to.width, height: to.height }, 320).then((function (x) { return function () { x.remove(); }; })(g)));
      if (k % 2) await wait(45);
    }
    await Promise.all(fl);
  }
  // one card moves between a pile and a player
  async function cardFlight(e) {
    var pile = pileRect(e.type === 'rmDraw' && e.from === 'stock' ? 'rmStock' : 'rmDisc'); if (!pile) return;
    var out = e.type !== 'rmDraw', src = out ? seatRect(e.seat, e.card) : pile, dst = out ? pile : seatRect(e.seat);
    if (out && e.seat === cur.mySeat) { var el = document.querySelector('#myHand [data-cid="' + e.card + '"]'); if (el) el.style.visibility = 'hidden'; }
    var g = ghost(e.card, src, 70);
    if (out) Sfx.play(); else Sfx.deal(0);
    await glide(g, dst, 420); g.remove();
  }
  // a card that had to be laid on the table: it goes to the thrown cards and comes back
  async function wrongFlight(e) {
    var pile = pileRect('rmDisc'), src = seatRect(e.seat, e.card); if (!pile) return;
    var el = e.seat === cur.mySeat && document.querySelector('#myHand [data-cid="' + e.card + '"]'); if (el) el.style.visibility = 'hidden';
    var g = ghost(e.card, src, 70); Sfx.play();
    await glide(g, pile, 420); g.classList.add('rm-bad'); Sfx.slap(); await wait(650);
    await glide(g, src, 420); g.remove();
  }
  // cards laid on the table: they fly to their exact place
  async function layFlight(e, src) {
    var first = e.type === 'rmOpen' ? e.first : e.m, n = e.n || 1, els = [];
    for (var i = first; i < first + n; i++) document.querySelectorAll('#rmMelds [data-m="' + i + '"] [data-c]').forEach(function (c) { if (e.ids.indexOf(c.dataset.c) >= 0) els.push(c); });
    Sfx.capture();
    await Promise.all(els.map(function (c, k) {
      c.style.visibility = 'hidden';
      return wait(k * 45).then(function () { var g = ghost(c.dataset.c, src[c.dataset.c], 60 + k); return glide(g, rectOf(c), 420).then(function () { g.remove(); c.style.visibility = ''; }); });
    }));
  }

  /* ---------- views ---------- */
  function push(v) { if (v && v.variant === 'rami') { queue.push(v); if (!busy) pump(); } }
  async function pump() {
    var g = gen; busy = true;
    while (queue.length && g === gen) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await apply(v, g); } catch (e) { console.error(e); if (g === gen) { cur = v; waiting = false; render(v); } }
    }
    if (g === gen) busy = false;
  }
  async function apply(v, g) {
    var live = function () { return active() && g === gen; }; if (!live()) return;
    var ev = v.events || [], first = !cur || cur.mySeat !== v.mySeat || cur.n !== v.n, start = ev.some(function (e) { return e.type === 'roundStart'; });
    var same = cur && cur.seq === v.seq, quiet = document.hidden || first || same;
    if (start && !same) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      order = []; sel = {}; staged = []; sortMode = 0; fresh1 = null;
    }
    Social.setRoomSkin(v.skin || null);
    var src = {};
    if (!quiet && !start) for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'rmDraw' || e.type === 'rmThrow' || e.type === 'rmBack') await cardFlight(e);
      if (e.type === 'rmWrong') await wrongFlight(e);
      if (e.ids) e.ids.forEach(function (id) { src[id] = seatRect(e.seat, id); });
      if (!live()) return;
    }
    cur = v; waiting = false;
    if (first) { buildSeats(); [500, 1300].forEach(function (ms) { setTimeout(function () { if (live() && cur) layout(); }, ms); }); } // again once the screen has finished appearing
    var dr = ev.filter(function (x) { return x.type === 'rmDraw' && x.seat === v.mySeat; })[0];
    if (dr) fresh1 = dr.card; else if (v.turn !== v.mySeat) fresh1 = null;
    if (start && !same) {
      if (!first && ev.some(function (x) { return x.type === 'rmRedeal'; })) { var old = $('rmVote'); if (old) old.remove(); Sfx.turn(); banner('🔄 ' + t('rmFreshDone')); await wait(1200); if (!live()) return; }
      $('game').classList.add('rm-dealing'); render(v); Sfx.whoosh();
      if (!document.hidden) await dealAnim(v);
      $('game').classList.remove('rm-dealing'); if (!live()) return;
    }
    render(v);
    if (same) return;
    for (i = 0; i < ev.length; i++) {
      e = ev[i];
      if (e.type === 'rmOpen' && !first) banner('🔓 ' + t(e.seat === v.mySeat ? 'rmOpenedMe' : 'rmOpened', { name: nameOf(e.seat), n: e.points }));
      if (e.type === 'rmRefuse' && !first) App.toast(t(e.late ? 'rmFreshLate' : e.seat === v.mySeat ? 'rmFreshNoMe' : 'rmFreshNo', { name: nameOf(e.seat) }));
      if (e.type === 'rmWrong' && !first) {
        banner('❌ ' + t(e.seat === v.mySeat ? 'rmWrongMe' : 'rmWrong', { name: nameOf(e.seat), n: e.n }));
        if (e.seat === v.mySeat) setTimeout(function () { if (live()) App.toast(t(me().opened ? 'rmWrongWhy' : 'rmWrongWhyNot')); }, 1500); // after the banner, not over it
      }
      if (e.type === 'rmShuffle' && !first) banner('⟳ ' + t('rmLog_shuffle'));
      if (e.ids && !quiet) await layFlight(e, src);
      if (e.back && e.back.length && !first) banner('★ ' + t(e.seat === v.mySeat ? 'rmJokerMe' : 'rmJoker', { name: nameOf(e.seat) }));
      // (rmClose with a seat and no rmOut: a room whose host has the version before 104)
      if ((e.type === 'rmOut' || (e.type === 'rmClose' && (e.seat < 0 || !ev.some(function (x) { return x.type === 'rmOut'; })))) && !first) {
        if (e.seat === v.mySeat && e.type === 'rmOut' && v.phase === 'play') Sfx.reward();
        banner(e.seat < 0 ? t('rmVoid') : (e.place ? medal(e.place) : '🏆') + ' ' + t(e.seat === v.mySeat ? 'rmClosedMe' : 'rmClosed', { name: nameOf(e.seat) }));
        await wait(1500);
        if (e.zalta >= 0 && live()) { Sfx.slap(); banner('💥 ' + t(e.zalta === v.mySeat ? 'rmZaltaMe' : 'rmZalta', { name: nameOf(e.zalta), n: R.CFG.ZALTA })); await wait(1700); }
      }
      if (!live()) return;
    }
    if (v.phase === 'roundEnd' || v.phase === 'matchEnd') showResult(v);
    else if (v.phase === 'play' && v.turn === v.mySeat && ev.some(function (x) { return x.type === 'rmThrow' || x.type === 'roundStart'; })) Sfx.turn();
  }

  /* ---------- results ---------- */
  var WIN_COINS = 10, paidSeq = -1, taskSeq = -1;
  function showResult(v) {
    var end = v.phase === 'matchEnd', my = v.mySeat, W = (v.winners || [])[0], res = v.results || [], won = end && W === my;
    var closer = res.findIndex(function (r) { return r.closer; });
    if (end ? won : closer === my) Sfx.win();
    var ord = v.players.map(function (_, i) { return i; }).sort(function (a, b) { return end ? v.players[a].total - v.players[b].total : res[a].pts - res[b].pts; });
    var rows = ord.map(function (i, k) {
      var p = v.players[i], r = res[i] || { pts: 0, hand: [] }, col = AVATAR_COLORS[i % 4];
      var tag = r.place ? medal(r.place) + ' ' + t('rmTagClose') : r.closer ? '🏆 ' + t('rmTagClose') : closer < 0 ? '' : !r.opened ? '🔒 ' + t('rmTagNot') : '';
      return '<div class="rm-rrow' + (i === my ? ' me' : '') + ((end ? i === W : r.closer) ? ' top' : '') + '" style="--d:' + (.1 + k * .1) + 's">' +
        '<span class="rm-rav" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span>' +
        '<div class="rm-rmid"><b>' + esc(nameOf(i)) + '</b><small>' + tag + (r.zalta ? ' 💥 ' + t('rmTagZalta', { n: r.zal || R.CFG.ZALTA }) : '') + (r.pen ? ' ❌ ' + t('rmTagWrong', { n: r.pen }) : '') + '</small>' +
        '<div class="rm-rcards">' + r.hand.map(function (id) { return '<span class="card">' + cardIn(id) + '</span>'; }).join('') + '</div></div>' +
        '<span class="rm-rpts" dir="ltr">+' + r.pts + '</span><span class="rm-rtot" dir="ltr">' + p.total + '</span></div>';
    }).join('');
    var title = end ? (won ? t('m5YouWin') : t('m5Winner', { name: esc(nameOf(W)) })) : closer < 0 ? t('rmVoid') : t(closer === my ? 'rmClosedMe' : 'rmClosed', { name: esc(nameOf(closer)) });
    var html = '<h2 class="result-title">' + title + '</h2><p class="sheet-note">' + t(end ? 'rmEndNote' : 'rmRoundNote', { n: v.round, goal: v.target }) + '</p>' +
      '<div class="rm-rhead"><span>' + t('rmColRound') + '</span><span>' + t('rmColTotal') + '</span></div><div class="rm-rlist">' + rows + '</div>' +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="rmNext">' + t(end ? 'playAgain' : 'rmNextRound') + '</button>' : '<div class="lobby-wait">' + t(end ? 'waitHost' : 'rmWaitNext') + '</div>') +
      '<button class="btn ghost" id="rmMenu">' + t('menu') + '</button></div>';
    if (taskSeq !== v.seq) { taskSeq = v.seq; Social.Missions.track('rami'); } // daily task
    if (end) {
      Social.Stats.add('matches');
      if (won && paidSeq !== v.seq && !window.SPECTATING && !window.OFFLINE_ROOM) {
        paidSeq = v.seq; Social.Stats.add('wins'); Social.Missions.track('win');
        setTimeout(function () { Social.Wallet.add(WIN_COINS, 'rami'); Sfx.coin(); App.toast('🪙 +' + WIN_COINS); }, 1200);
      }
    }
    Modal.open(html, { wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-rami',
      onMount: function (sh) {
        var n = sh.querySelector('#rmNext'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#rmMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('tableCards').addEventListener('click', function (e) { if (active()) onTable(e); });
    document.querySelector('#game .hand-zone').addEventListener('click', function (e) { if (active()) onBar(e); });
    $('myHand').addEventListener('pointerdown', function (e) { if (active()) dragStart(e); });
    window.addEventListener('pointermove', function (e) { if (drag) dragMove(e); }, { passive: false });
    window.addEventListener('pointerup', function (e) { if (drag) dragEnd(e); });
    window.addEventListener('pointercancel', function (e) { if (drag) dragEnd(e); });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur && !busy) render(cur); });
  }
  function wipe() {
    $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
    document.querySelector('#game .table-zone').style.cssText = '';
  }
  var RamiUI = {
    attach: function (s, o) {
      wire(); RamiUI.detach();
      [window.GameUI, window.M50UI, window.CheatUI, window.BehimUI].forEach(function (u) { if (u) u.detach(); });
      gen++; session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; order = []; sel = {}; staged = []; fresh1 = null;
      $('game').classList.add('mode-rami');
      $('board').querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .rm').forEach(function (e) { e.remove(); });
      wipe();
      R.newDeck().forEach(function (id) { Cards.keep(Cards.rami(id)); }); // pictures ready before the first card flies
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji); s.on('gift', showGift); s.on('spec', Spect.setCount);
      s.on('toast', function (k, vars) { App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-rami')) return;
      gen++; if (drag && drag.mark) drag.mark.remove(); drag = null;
      session = null; cur = null; queue = []; busy = false; deadline = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .rm').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-rami', 'rm-dealing'); wipe();
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null); Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.RamiUI = RamiUI;
})();