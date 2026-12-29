/* CHEAT (bluff) mode: game screen. Like the -50 screen it draws on the classic table screen (#game) with its own
   class ("mode-cheat"), so the table, avatars, emotes, gifts, sounds and cards look the same as Chkobba.
   Its own pieces carry the class "cx" and are removed when the mode ends; Chkobba's screen code stays detached. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rk(id) { return parseInt(String(id).slice(1), 10); }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function rname(r) { return t('cxR' + r); } // A, 2..7, Q, J, K (Arabic names in Arabic)

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17']];

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false, sel = [];
  var seats = {}, deadline = 0, windowEnd = 0, raf = 0, wired = false, emoteCd = false, liarSent = -1;

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + 4) % 4; }
  var POS = ['bottom', 'left', 'top', 'right']; // turn order goes clockwise: me, left, top, right
  function nameOf(i) { return i === cur.mySeat ? t('you') : (cur.players[i] || {}).name || ''; }

  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.19, h * 0.088, 110); else cw = Math.min(h * 0.135, w * 0.085, 124);
    cw = Math.max(cw * (h > w ? 0.86 : 0.94), 46);
    var av = Math.max(52, Math.min(h > w ? w * 0.16 : Math.min(w, h) * 0.12, 96));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px');
    root.setProperty('--side-w', w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="cx-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board');
    board.querySelectorAll('.seat, .pile, .m5x, .cx').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .cx').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < 4; seat++) {
      var rel = relOf(seat), pos = POS[rel], p = cur.players[seat], col = AVATAR_COLORS[seat % 4];
      var root = document.createElement('div'); root.className = 'seat cx ' + pos;
      var hand = null;
      if (rel !== 0) { hand = document.createElement('div'); hand.className = 'opp-fan'; root.appendChild(hand); }
      var plate = document.createElement('div');
      plate.className = 'pavatar team0' + (rel !== 0 ? ' giftable' : '');
      if (rel !== 0) plate.onclick = giftClick(seat);
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span><span class="pgifts"></span><span class="cx-count"></span>';
      root.appendChild(plate);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name; root.appendChild(nm);
      board.appendChild(root);
      seats[rel] = { root: root, plate: plate, hand: hand, seat: seat, pos: pos };
    }
    var hud = document.querySelector('#game .hud');
    var log = document.createElement('div'); log.className = 'cx-log cx'; log.id = 'cxLog';
    hud.insertBefore(log, hud.querySelector('.hud-right'));
    var hz = document.querySelector('#game .hand-zone');
    var act = document.createElement('div'); act.className = 'cx-actions cx'; act.id = 'cxActions';
    act.innerHTML = '<button class="btn cx-play" id="cxPlay" type="button"></button><button class="cx-liar" id="cxLiar" type="button"><span>' + t('cxLiar') + '</span><i></i></button>';
    hz.insertBefore(act, $('myHand'));
    $('cxPlay').onclick = onPlay;
    $('cxLiar').addEventListener('pointerdown', onLiar);
    var rules = document.createElement('button'); rules.className = 'icon-btn cx-rules cx'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('cxName') + '</h2><div class="rules">' + t('cxRulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
  }

  /* ---------- render ---------- */
  function render(v) {
    sizeCards();
    // the middle: the face-down pile, what has to be declared, and the last play
    var n = v.pileCount, backs = '';
    for (var k = 0; k < Math.min(n, 7); k++) backs += '<div class="card" style="--k:' + k + ';--r:' + (((k * 37) % 13) - 6) + 'deg"><img alt="" src="' + Cards.back + '"></div>';
    var lastTxt = v.last ? t('cxLastPlay', { name: esc(nameOf(v.last.seat)), n: v.last.n, r: rname(v.last.decl) }) : '';
    $('tableCards').innerHTML =
      '<div class="cx-center">' +
        declHtml(v.decl, v.phase === 'play' && v.turn === v.mySeat) +
        '<div class="cx-pile" id="cxPile">' + (n ? backs : '<div class="cx-empty">' + t('cxEmptyPile') + '</div>') + (n ? '<span class="cx-pcount">' + n + '</span>' : '') + '</div>' +
        '<div class="cx-last">' + lastTxt + '</div>' +
      '</div>';

    // my hand: all my cards, overlapping more when there are many
    var hand = v.hand, hn = hand.length, cwPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80;
    var shortLand = innerWidth > innerHeight && innerHeight <= 520; // phone held sideways: smaller, flatter fan so every card shows fully
    var w = cwPx * (shortLand ? 1.05 : innerHeight > innerWidth ? 1.2 : 1.32), room = Math.min(innerWidth - 24, 980);
    var step = hn > 1 ? Math.min(w * 0.78, (room - w) / (hn - 1)) : 0;
    $('myHand').innerHTML = hand.map(function (id, i) {
      var off = i - (hn - 1) / 2, rot = hn <= 12 ? off * 4 : off * 1.2, arc = hn <= 12 ? off * off * (shortLand ? .6 : 1.6) : 0;
      return '<div class="card cx-card' + (sel.indexOf(id) >= 0 ? ' cx-sel' : '') + '" data-cid="' + id + '" style="--w:' + w.toFixed(1) + 'px;--ml:' + (i ? (step - w).toFixed(1) : 0) + 'px;--rot:' + rot.toFixed(1) + 'deg;--arc:' + arc.toFixed(1) + '%;z-index:' + (i + 1) + '"><img alt="" src="' + Cards.url(id) + '"></div>';
    }).join('');

    // bottom left: the fours that left the game, face up
    var deck = $('deck'), out = v.out || [];
    deck.querySelectorAll('img').forEach(function (i) { i.remove(); });
    out.slice(-4).forEach(function (id) { var im = document.createElement('img'); im.src = Cards.url(id); im.alt = ''; deck.insertBefore(im, $('deckCount')); });
    deck.classList.toggle('empty', !out.length);
    deck.classList.add('cx-out');
    $('deckCount').textContent = out.length;

    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat];
      if (se.hand) {
        var h = '', shown = Math.min(p.count, 8);
        for (var q = 0; q < shown; q++) h += '<div class="card" style="--f:' + (q - (shown - 1) / 2) + '"><img alt="" src="' + Cards.back + '"></div>';
        se.hand.innerHTML = h;
      }
      se.plate.querySelector('.cx-count').textContent = p.place ? ['🥇', '🥈', '🥉', '4'][p.place - 1] : p.count; // finished: the medal
      se.root.classList.toggle('turn', (v.phase === 'play' && v.turn === se.seat) || (v.phase === 'window' && v.last && v.last.seat === se.seat));
      se.root.classList.toggle('cx-done', p.place > 0);
    }
    renderLog(v);
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    windowEnd = v.phase === 'window' && v.windowLeft > 0 ? performance.now() + v.windowLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && v.phase === 'play' && v.turn === v.mySeat);
    tick();
    renderControls();
  }

  // the announcement: glowing badge + a white card showing the value (face cards: the figure, without suit symbols)
  function declHtml(r, mine) {
    var card = r >= 8 ? '<img alt="" src="assets/ui/fig' + r + '.png">' : '<b dir="ltr">' + r + '</b>';
    return '<div class="cx-decl' + (mine ? ' mine' : '') + '"><span class="cx-dtxt"><small>' + t('cxMustDeclare') + '</small><b>' + rname(r) + '</b></span>' +
      '<span class="cx-dcard' + (r >= 8 ? ' fig' : '') + '">' + card + '</span></div>';
  }
  function logLine(e) {
    var nm = function (i) { return '<b>' + esc(nameOf(i)) + '</b>'; };
    var me = function (key, i) { return i === cur.mySeat ? key + 'Me' : key; }; // "you" needs other verb forms in Arabic
    if (e.k === 'play') return t(me('cxLogPlay', e.seat), { name: nm(e.seat), n: e.n, r: rname(e.r) });
    if (e.k === 'liar') return '🚨 ' + t(e.seat === cur.mySeat ? 'cxLogLiarYou' : me('cxLogLiar', e.by), { by: nm(e.by), name: nm(e.seat) });
    if (e.k === 'caught') return '❌ ' + t(me('cxLogCaught', e.seat), { name: nm(e.seat) });
    if (e.k === 'truth') return '✅ ' + t(me('cxLogTruth', e.seat), { name: nm(e.seat) });
    if (e.k === 'took') return '📥 ' + t(me('cxLogTook', e.seat), { name: nm(e.seat), n: e.n });
    if (e.k === 'finish') return ['🥇', '🥈', '🥉', '4️⃣'][e.place - 1] + ' ' + t(me('cxLogFinish', e.seat), { name: nm(e.seat), place: e.place, title: t('cxT' + e.place) });
    if (e.k === 'start') return '▶ ' + t(me('cxLogStart', e.seat), { name: nm(e.seat) });
    if (e.k === 'decl') return '📢 ' + t('cxLogDecl', { r: rname(e.r) });
    if (e.k === 'four') return '🗑️ ' + t(me('cxLogFour', e.seat), { name: nm(e.seat), r: rname(e.r) });
    return '';
  }
  function renderLog(v) {
    var el = $('cxLog'); if (!el) return;
    el.innerHTML = (v.log || []).slice(-4).map(function (e) { return '<div>' + logLine(e) + '</div>'; }).join('');
  }

  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting; }
  // the timed window, or (with friends) the whole turn of the next player until they play
  function iAmOut() { return cur && cur.players[cur.mySeat] && cur.players[cur.mySeat].place > 0; }
  function canLiar() { return cur && !iAmOut() && cur.last && cur.last.seat !== cur.mySeat && liarSent !== cur.seq && (cur.phase === 'window' || (cur.overlap && cur.phase === 'play')); }

  function renderControls() {
    if (!cur || !$('cxActions')) return;
    var mine = myTurn();
    sel = sel.filter(function (id) { return cur.hand.indexOf(id) >= 0; });
    if (!mine) sel = [];
    document.querySelectorAll('#myHand .card').forEach(function (el) {
      el.classList.toggle('playable', mine); el.classList.toggle('cx-sel', sel.indexOf(el.dataset.cid) >= 0);
    });
    var play = $('cxPlay');
    play.style.display = mine ? '' : 'none';
    play.disabled = !sel.length;
    play.innerHTML = sel.length ? t('cxPlayN', { n: sel.length, r: rname(cur.decl) }) : t('cxPickCards');
    $('cxLiar').style.display = canLiar() ? '' : 'none';
    var hint = $('hint');
    hint.classList.toggle('me', mine);
    if (iAmOut() && cur.phase !== 'matchEnd') hint.innerHTML = t('cxImOut', { place: cur.players[cur.mySeat].place, title: t('cxT' + cur.players[cur.mySeat].place) });
    else if (cur.phase === 'play') hint.innerHTML = mine ? t('cxYouMust', { r: rname(cur.decl), max: cur.maxPlay }) : t('cxTurnOf', { name: esc(nameOf(cur.turn)), r: rname(cur.decl) });
    else if (cur.phase === 'window' && cur.last) hint.innerHTML = cur.last.seat === cur.mySeat ? t('cxWaitLiar') : t('cxLiarQ', { name: esc(nameOf(cur.last.seat)), n: cur.last.n, r: rname(cur.last.decl) });
    else hint.textContent = '';
  }

  function tick() {
    cancelAnimationFrame(raf);
    var bar = $('turnBar'), lb = $('cxLiar');
    (function loop() {
      if (!active()) return;
      var now = performance.now(), more = false;
      if (deadline) { var left = Math.max(0, deadline - now); bar.style.setProperty('--p', (Math.min(1, left / Session.TURN_MS) * 100).toFixed(1) + '%'); bar.classList.toggle('low', left < 3000); more = more || left > 0; }
      if (lb && !windowEnd) lb.style.setProperty('--p', '100%');
      if (windowEnd && lb) { var wl = Math.max(0, windowEnd - now); lb.style.setProperty('--p', (Math.min(1, wl / Cheat.WINDOW_MS) * 100).toFixed(1) + '%'); more = more || wl > 0; if (!wl) lb.style.display = 'none'; }
      if (more) raf = requestAnimationFrame(loop);
    })();
  }

  /* ---------- input ---------- */
  function onHand(id) {
    if (!myTurn()) return;
    var i = sel.indexOf(id);
    if (i >= 0) sel.splice(i, 1);
    else { if (sel.length >= cur.maxPlay) { nudge(); return; } sel.push(id); }
    Sfx.click(); renderControls();
  }
  function nudge() { var h = $('hint'); h.classList.remove('m5-nudge'); void h.offsetWidth; h.classList.add('m5-nudge'); }
  function onPlay() {
    if (!myTurn() || !sel.length) return;
    Sfx.unlock(); Sfx.click();
    var cards = sel.slice();
    // remember where my cards were, for the flight to the pile
    pendingFrom = cards.map(function (id) { var el = document.querySelector('#myHand [data-cid="' + id + '"]'); return el ? rectOf(el) : null; });
    waiting = true; sel = []; renderControls();
    session.localPlay({ type: 'play', cards: cards });
    setTimeout(function () { if (waiting) { waiting = false; renderControls(); } }, 5000);
  }
  var pendingFrom = null;
  function onLiar(e) {
    e.preventDefault(); e.stopPropagation();
    if (!canLiar() || e.button > 0) return;
    liarSent = cur.seq; Sfx.unlock(); // the «تكذب» sound plays for everybody when the call arrives
    $('cxLiar').style.display = 'none';
    if (session.localLiar) session.localLiar(cur.seq);
  }

  /* ---------- emotes & gifts (same as the other modes) ---------- */
  function plateRect(seat) { var se = cur && seats[relOf(seat)]; return se ? rectOf(se.plate.querySelector('.avatar') || se.plate) : null; }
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
    var gives = Social.GIFTS[g].gives, mine = to === cur.mySeat, sender = from < 0 ? t('spectator') : (cur.players[from] ? cur.players[from].name : '');
    // from = -1: a spectator's gift, it leaves from the eye (top left), which lights up
    Social.fly(g, from < 0 ? Spect.eyeRect() : plateRect(from), plateRect(to), function () {
      stickGift(to, g);
      if (gives && mine) {
        if (Social.isCloud()) setTimeout(function () { Cloud.refresh(); }, 1500); else Social.Wallet.add(gives);
        if (window.App) App.toast(t('boxReceived', { name: sender, n: gives }));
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
      if (se.pos === 'top') { x = cx; y = cy + gap; } else if (se.pos === 'left') { x = cx + gap; y = cy; } else { x = cx - gap; y = cy; }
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
  function ghost(src, r, z) {
    var g = document.createElement('div');
    g.className = 'card-ghost';
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.transformOrigin = '0 0';
    g.style.transform = 'translate(' + r.left + 'px,' + r.top + 'px)'; g.style.zIndex = z || 1;
    g.innerHTML = '<img alt="" src="' + src + '">';
    g._at = r;
    $('fx').appendChild(g);
    return g;
  }
  function glide(g, to, dur, rot) {
    var base = parseFloat(g.style.width) || to.width, from = g._at;
    var a = g.animate([
      { transform: 'translate(' + from.left + 'px,' + from.top + 'px) scale(' + (from.width / base) + ')' },
      { transform: 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + (to.width / base) + ') rotate(' + (rot || 0) + 'deg)' }
    ], { duration: dur, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'forwards' });
    g._at = to;
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]);
  }
  function seatOrigin(seat) {
    var se = cur && seats[relOf(seat)]; if (!se) return null;
    if (se.pos === 'bottom') { var h = rectOf($('myHand')); return { left: h.left + h.width / 2 - 30, top: h.top, width: 60, height: 84 }; }
    var r = rectOf(se.hand && se.hand.firstChild ? se.hand : se.plate), cwv = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80, w = cwv * .56;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * .7, width: w, height: w * 1.4 };
  }
  function pileRect() {
    var p = $('cxPile'); if (!p) return null;
    var r = rectOf(p), w = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * .7, width: w, height: w * 1.4 };
  }
  async function playFlight(e) {
    var to = pileRect(); if (!to || document.hidden) return;
    var from = e.seat === cur.mySeat && pendingFrom ? pendingFrom : null; pendingFrom = null;
    if (e.seat === cur.mySeat) document.querySelectorAll('#myHand .cx-sel').forEach(function (el) { el.style.visibility = 'hidden'; });
    var gs = [];
    for (var i = 0; i < e.n; i++) gs.push(ghost(Cards.back, (from && from[i]) || seatOrigin(e.seat), 30 + i));
    Sfx.play();
    await Promise.all(gs.map(function (g, i) { return wait(i * 70).then(function () { return glide(g, { left: to.left + (i - (e.n - 1) / 2) * 6, top: to.top - i * 2, width: to.width, height: to.height }, 420, (i - 1) * 7); }); }));
    setTimeout(function () { gs.forEach(function (g) { g.remove(); }); }, 40);
  }
  // LIAR!: the last play turns face up, the verdict shows, then the whole pile flies to whoever must take it
  async function liarShow(e) {
    var to = pileRect();
    word(t('cxLiar'), 'cx-word');
    Sfx.cxLiar();
    if (!to || document.hidden) return;
    await wait(650);
    var w = to.width * 1.15, gap = 8, total = e.cards.length * w + (e.cards.length - 1) * gap, x0 = innerWidth / 2 - total / 2, y = to.top - to.height * .15;
    var faces = e.cards.map(function (id, i) {
      var g = ghost(Cards.url(id), to, 40 + i);
      g.classList.add('cx-reveal');
      return g;
    });
    await Promise.all(faces.map(function (g, i) { return wait(i * 90).then(function () { Sfx.deal(0); return glide(g, { left: x0 + i * (w + gap), top: y, width: w, height: w * 1.4 }, 380); }); }));
    faces.forEach(function (g, i) { if (rk(e.cards[i]) !== e.decl) g.classList.add('cx-bad'); else g.classList.add('cx-good'); });
    stamp(e.truth ? t('cxTruthful') : t('cxCaught'), e.truth ? 'good' : 'bad');
    if (e.truth) Sfx.cxTruth(); else Sfx.cxCaught();
    await wait(1500);
    var dest = seatOrigin(e.taker) || to, backs = [];
    for (var k = 0; k < Math.min(6, Math.max(0, e.n - e.cards.length)); k++) backs.push(ghost(Cards.back, { left: to.left + k * 2, top: to.top - k * 2, width: to.width, height: to.height }, 20 + k));
    var all = faces.concat(backs);
    await Promise.all(all.map(function (g, i) { return wait(i * 45).then(function () { return glide(g, dest, 520, (i % 2 ? 9 : -9)); }); }));
    Sfx.capture();
    setTimeout(function () { all.forEach(function (g) { g.remove(); }); }, 40);
  }
  // four cards of one value leave the game: they fly face up from the player to the discard pile (bottom left)
  async function fourFlight(e) {
    var d = $('deck'), from = seatOrigin(e.seat);
    if (!d || !from || document.hidden) return;
    d.classList.remove('empty');
    var dr = rectOf(d), to = { left: dr.left, top: dr.top, width: dr.width || from.width, height: dr.height || from.height };
    if (e.seat === cur.mySeat) e.cards.forEach(function (id) { var el = document.querySelector('#myHand [data-cid="' + id + '"]'); if (el) el.style.visibility = 'hidden'; });
    var gs = e.cards.map(function (id, i) { return ghost(Cards.url(id), { left: from.left + (i - 1.5) * 14, top: from.top, width: from.width, height: from.height }, 50 + i); });
    banner('🗑️ ' + t(e.seat === cur.mySeat ? 'cxFourMe' : 'cxFour', { name: nameOf(e.seat), r: rname(e.r) }));
    Sfx.whoosh();
    await wait(450);
    await Promise.all(gs.map(function (g, i) { return wait(i * 90).then(function () { return glide(g, { left: to.left - i * 2, top: to.top - i * 2, width: to.width, height: to.height }, 520, (i - 1.5) * 4); }); }));
    Sfx.capture();
    setTimeout(function () { gs.forEach(function (g) { g.remove(); }); }, 40);
  }
  // a new value is announced
  function declPop() {
    var el = document.querySelector('.cx-decl'); if (!el) return;
    el.classList.remove('cx-new'); void el.offsetWidth; el.classList.add('cx-new');
    Sfx.reward();
  }
  function word(text, cls) {
    var w = document.createElement('div'); w.className = 'm5-tb-word ' + (cls || ''); w.textContent = text;
    $('fx').appendChild(w); setTimeout(function () { w.remove(); }, 1300);
  }
  function stamp(text, kind) {
    var s = document.createElement('div'); s.className = 'cx-stamp ' + kind; s.textContent = text;
    $('fx').appendChild(s); setTimeout(function () { s.remove(); }, 1900);
  }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small';
    void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1550);
  }

  /* ---------- views ---------- */
  function push(v) { if (v && v.variant === 'cheat') { queue.push(v); if (!busy) pump(); } }
  async function pump() {
    busy = true;
    while (queue.length) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await apply(v); } catch (e) { console.error(e); cur = v; render(v); }
    }
    busy = false;
  }
  async function apply(v) {
    if (!active()) return;
    var ev = v.events || [];
    var first = !cur || cur.mySeat !== v.mySeat;
    var fresh = ev.some(function (e) { return e.type === 'roundStart'; });
    if (fresh) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; });
    }
    Social.setRoomSkin(v.skin || null);
    var cp = ev.filter(function (e) { return e.type === 'cplay'; })[0], lr = ev.filter(function (e) { return e.type === 'liar'; })[0];
    if (!first && cp) await playFlight(cp);
    if (!first && lr) await liarShow(lr);
    if (!first && lr) for (var fi = 0, fours = ev.filter(function (e) { return e.type === 'four'; }); fi < fours.length && active(); fi++) await fourFlight(fours[fi]);
    if (!active()) return;
    cur = v; waiting = false;
    if (first) buildSeats();
    render(v);
    if (fresh) {
      Sfx.whoosh();
      document.querySelectorAll('#myHand .card').forEach(function (el, i) {
        el.animate([{ transform: 'translateY(-40vh) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: i * 45, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'backwards' });
        if (i < 12) Sfx.deal(i * .56);
      });
    }
    ev.forEach(function (e) {
      if (e.type === 'cplay' && e.last) banner(t('cxLastCards', { name: nameOf(e.seat) }));
      if (e.type === 'liar' && e.by === v.mySeat && !e.truth) Social.Missions.track('liar'); // daily task: catch a liar
      if (e.type === 'liar') banner(t(e.taker === v.mySeat ? 'cxYouTake' : 'cxTakes', { name: nameOf(e.taker), n: e.n }));
      if (e.type === 'cfinish' && v.phase !== 'matchEnd') { banner(['🥇', '🥈', '🥉', '4'][e.place - 1] + ' ' + t(e.seat === v.mySeat ? 'cxFinishMe' : 'cxFinish', { name: nameOf(e.seat), title: t('cxT' + e.place) })); if (e.seat === v.mySeat) Sfx.reward(); else Sfx.coin(); }
      if (e.type === 'decl') setTimeout(function () { declPop(); banner('📢 ' + t('cxNewDecl', { r: rname(e.r) })); }, fresh ? 700 : 250);
      if (e.type === 'four' && fresh) setTimeout(function () { banner('🗑️ ' + t(e.seat === v.mySeat ? 'cxFourMe' : 'cxFour', { name: nameOf(e.seat), r: rname(e.r) })); }, 2200);
    });
    if (cp && cp.seat !== v.mySeat) Sfx.pop();
    if (v.phase === 'matchEnd') { await wait(900); showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat) Sfx.turn();
  }

  /* ---------- result ---------- */
  // places: coins and titles (asked by the game owner); every device pays only its own player, once per match
  var PLACE_COINS = [10, 5, 1, 0], MEDAL = ['🥇', '🥈', '🥉', '4'], paidSeq = -1;
  // podium: 2nd · 1st · 3rd on steps of different heights, the 4th below; avatars, medals, titles, coins
  function podiumHtml(v, order) {
    function spot(k) {
      var i = order[k]; if (i === undefined) return '';
      var p = v.players[i], col = AVATAR_COLORS[i % 4];
      return '<div class="cx-spot p' + (k + 1) + (i === v.mySeat ? ' me' : '') + '" style="--d:' + [0.5, 0.9, 0.2, 1.3][k] + 's">' +
        (k === 0 ? '<span class="cx-crown">👑</span>' : '') +
        '<span class="cx-pav" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '<i>' + MEDAL[k] + '</i></span>' +
        '<b class="cx-pnm">' + esc(nameOf(i)) + '</b><span class="cx-ptitle">' + t('cxT' + (k + 1)) + '</span>' +
        '<span class="cx-step"><em>' + (k + 1) + '</em><span class="cx-coins">' + (PLACE_COINS[k] ? '+' + PLACE_COINS[k] : '0') + ' 🪙</span></span></div>';
    }
    return '<div class="cx-podium">' + spot(1) + spot(0) + spot(2) + '</div>' + (order[3] !== undefined ? '<div class="cx-fourth">' + spot(3) + '</div>' : '');
  }
  function showResult(v) {
    var order = v.winners || [], myPlace = order.indexOf(v.mySeat) + 1, w = order[0];
    if (myPlace === 1) Sfx.win(); else if (myPlace === 4) Sfx.lose(); else Sfx.coin();
    var html = '<h2 class="result-title">' + (myPlace ? t('cxYourTitle', { title: t('cxT' + myPlace) }) : t('cxWinner', { name: esc(nameOf(w)) })) + '</h2>' +
      '<p class="sheet-note">' + t('cxEndNote') + '</p>' +
      podiumHtml(v, order) +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="cxNext">' + t('playAgain') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
      '<button class="btn ghost" id="cxMenu">' + t('menu') + '</button></div>';
    Social.Stats.add('matches');
    if (myPlace && paidSeq !== v.seq && !window.OFFLINE_ROOM) {
      paidSeq = v.seq;
      if (myPlace === 1) { Social.Stats.add('wins'); Social.Missions.track('win'); }
      var c = PLACE_COINS[myPlace - 1];
      if (c) setTimeout(function () { Social.Wallet.add(c, 'cheat' + myPlace); Sfx.coin(); if (window.App) App.toast('🪙 +' + c); }, 1200);
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-cheat',
      onMount: function (sh) {
        var n = sh.querySelector('#cxNext'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#cxMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('myHand').addEventListener('pointerdown', function (e) { if (!active() || e.button > 0) return; var c = e.target.closest('.card'); if (c && c.dataset.cid) onHand(c.dataset.cid); });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur) render(cur); });
  }

  var CheatUI = {
    attach: function (s, o) {
      wire();
      CheatUI.detach();
      if (window.GameUI) GameUI.detach();
      if (window.M50UI) M50UI.detach();
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; sel = []; liarSent = -1;
      $('game').classList.add('mode-cheat');
      $('board').querySelectorAll('.seat, .pile, .m5x, .cx').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount); // number of spectators (the eye)
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-cheat')) return;
      session = null; cur = null; queue = []; deadline = 0; windowEnd = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .cx').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-cheat');
      $('deck').classList.remove('cx-out');
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.CheatUI = CheatUI;
})();
