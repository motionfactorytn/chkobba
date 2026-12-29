/* Game screen: renders views from a session, animates card movement, handles input. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var EMOJIS = ['😂', '😎', '😡', '😭', '😮', '😘', '👏', '🔥', '🤝'];
  var AVATAR_COLORS = [['#ffe48a', '#f2a92a'], ['#ffb0a0', '#ee5a3f'], ['#a8f0bc', '#2fb35b'], ['#9fd8ff', '#3f8fe0']];

  var session = null, opts = {}, cur = null;
  var queue = [], busy = false, waiting = false;
  var sel = null, picked = [];
  var seatEls = {};
  var deadline = 0, rafId = 0;
  var emojiCooldown = false;
  var matchChk = 0, myMatchChk = 0; // chkobbas made so far in this match (drives the table cracks)

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rotOf(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997; return (h % 11) - 5; }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }

  function relOf(seat) { return (seat - cur.mySeat + cur.n) % cur.n; }
  function posOf(rel, n) { return n === 2 ? (rel === 0 ? 'bottom' : 'top') : ['bottom', 'right', 'top', 'left'][rel]; }

  /* ---------- sizing ---------- */
  function sizeCards() {
    var w = window.innerWidth, h = window.innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.19, h * 0.088, 110);
    else cw = Math.min(h * 0.135, w * 0.085, 124);
    if (cur && cur.n === 4) cw *= h > w ? 0.86 : 0.94;
    cw = Math.max(cw, 46);
    var av = Math.max(52, Math.min(h > w ? w * 0.16 : Math.min(w, h) * 0.12, 96));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px');
    root.setProperty('--av', av.toFixed(0) + 'px');
    // In portrait the side players sit above the table, so the table can use the full width.
    root.setProperty('--side-w', cur && cur.n === 4 && w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats ---------- */
  // Each player: a round photo-style avatar with their hand fanned behind it; captured piles sit apart on the felt.
  function buildSeats() {
    var board = $('board');
    board.querySelectorAll('.seat, .pile').forEach(function (e) { e.remove(); });
    seatEls = {};
    for (var seat = 0; seat < cur.n; seat++) {
      var rel = relOf(seat), pos = posOf(rel, cur.n), p = cur.players[seat];
      var root = document.createElement('div');
      root.className = 'seat ' + pos;
      var col = AVATAR_COLORS[seat % 4];
      var hand = null;
      if (rel !== 0) { hand = document.createElement('div'); hand.className = 'opp-fan'; root.appendChild(hand); }
      var plate = document.createElement('div');
      plate.className = 'pavatar team' + p.team + (rel !== 0 ? ' giftable' : '');
      if (rel !== 0) plate.onclick = giftClick(seat);
      // account picture (Google / Discord) when the player has one; otherwise the coloured letter as before
      var photo = p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av) ? '<img class="seat-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">' : '';
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' +
        (photo || esc((p.name || '?').trim().charAt(0).toUpperCase() || '?')) + '</span><span class="pgifts"></span>';
      root.appendChild(plate);
      var nm = document.createElement('span');
      nm.className = 'pname'; nm.textContent = p.name;
      root.appendChild(nm);
      board.appendChild(root);
      seatEls[rel] = { root: root, plate: plate, pile: null, hand: hand, seat: seat, pos: pos };
    }
    // One collected-cards pile per team: the other team's top-left, ours bottom-right.
    var piles = {};
    ['us', 'them'].forEach(function (k) {
      var pile = document.createElement('div');
      pile.className = 'pile empty ' + k;
      pile.innerHTML = '<img alt=""><img alt=""><span class="cnt">0</span>';
      pile.querySelectorAll('img').forEach(function (i) { i.src = Cards.back; });
      board.appendChild(pile);
      piles[k] = pile;
    });
    for (var r in seatEls) seatEls[r].pile = piles[cur.players[seatEls[r].seat].team === cur.myTeam ? 'us' : 'them'];
  }

  /* ---------- rendering ---------- */
  function cardHtml(id, extra) {
    return '<div class="card' + (extra || '') + '" data-cid="' + id + '" data-face="1" style="--rot:' + rotOf(id) + 'deg"><img alt="" src="' + Cards.url(id) + '"></div>';
  }

  function renderState(v) {
    // scoreboard
    var us = v.teamScores[v.myTeam], them = v.teamScores[1 - v.myTeam];
    bumpScore($('scoreUs'), us); bumpScore($('scoreThem'), them);
    $('sbTarget').textContent = v.target;
    $('sbRound').textContent = t('round', { n: v.round });
    if (v.n === 2) {
      $('sbUsLabel').textContent = t('you');
      $('sbThemLabel').textContent = v.players[(v.mySeat + 1) % 2].name;
    } else { $('sbUsLabel').textContent = t('us'); $('sbThemLabel').textContent = t('them'); }

    // deck
    var deck = $('deck');
    deck.querySelectorAll('img').forEach(function (i) { i.remove(); });
    var layers = Math.min(3, Math.ceil(v.deckCount / 6));
    for (var i = 0; i < layers; i++) { var im = document.createElement('img'); im.src = Cards.back; im.alt = ''; deck.insertBefore(im, $('deckCount')); }
    deck.classList.toggle('empty', v.deckCount === 0);
    $('deckCount').textContent = v.deckCount;

    // table + hand
    $('tableCards').innerHTML = v.table.map(function (id) { return cardHtml(id); }).join('');
    $('myHand').innerHTML = v.hand.map(function (id) { return cardHtml(id); }).join('');
    // fan my hand: outer cards tilt out and dip a little
    var hc = $('myHand').querySelectorAll('.card'), hn = hc.length;
    hc.forEach(function (el, i) {
      var off = i - (hn - 1) / 2;
      el.style.setProperty('--rot', (off * 9) + 'deg');
      el.style.setProperty('--arc', (Math.abs(off) * Math.abs(off) * 6) + '%');
    });

    // seats
    for (var rel in seatEls) {
      var se = seatEls[rel], p = v.players[se.seat];
      if (se.hand) {
        var h = '';
        for (var k = 0; k < p.handCount; k++) {
          h += '<div class="card" data-cid="b' + se.seat + '-' + k + '" style="--f:' + (k - (p.handCount - 1) / 2) + '"><img alt="" src="' + Cards.back + '"></div>';
        }
        se.hand.innerHTML = h;
      }
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      // other players: circular countdown around their avatar
      var ring = se.plate.querySelector('.ptimer');
      if (ring) ring.remove();
      if (v.phase === 'play' && v.timeLeft > 0 && v.turn === se.seat && se.seat !== v.mySeat) {
        ring = document.createElement('i'); ring.className = 'ptimer'; se.plate.appendChild(ring);
      }
    }
    // team piles
    var tot = { us: 0, them: 0 }, chks = { us: 0, them: 0 };
    v.players.forEach(function (pl) { var k = pl.team === v.myTeam ? 'us' : 'them'; tot[k] += pl.capturedCount; chks[k] += pl.chk; });
    ['us', 'them'].forEach(function (k) {
      var pile = document.querySelector('#board .pile.' + k);
      if (!pile) return;
      pile.classList.toggle('empty', tot[k] === 0);
      pile.classList.toggle('has-chk', chks[k] > 0);
      var top = pile.querySelector('img:nth-of-type(2)'), want = chks[k] > 0 ? Cards.backChkobba : Cards.back;
      if (top && top.getAttribute('src') !== want) top.setAttribute('src', want);
      pile.querySelector('.cnt').textContent = tot[k];
      var chk = pile.querySelector('.chk');
      if (chks[k] > 0) {
        if (!chk) { chk = document.createElement('span'); chk.className = 'chk'; pile.appendChild(chk); }
        chk.textContent = '★' + chks[k];
      } else if (chk) chk.remove();
    });
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    // my own countdown: a bar just above my cards, only on my turn
    $('turnBar').classList.toggle('show', deadline > 0 && v.phase === 'play' && v.turn === v.mySeat);
    renderSelection();
  }

  function bumpScore(el, val) {
    if (el.textContent !== String(val)) {
      el.textContent = val;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    }
  }

  function tickTimer() {
    rafId = requestAnimationFrame(tickTimer);
    if (!deadline || !cur) return;
    var left = Math.max(0, deadline - performance.now());
    var p = Math.min(1, left / Session.TURN_MS);
    var bar = $('turnBar');
    bar.style.setProperty('--p', (p * 100).toFixed(1) + '%');
    bar.classList.toggle('low', left < 3000);
    document.querySelectorAll('#board .ptimer').forEach(function (r) {
      r.style.setProperty('--p', (p * 100).toFixed(1) + '%');
      r.classList.toggle('low', left < 3000);
    });
  }

  /* ---------- selection / input ---------- */
  // Input is accepted as soon as the shown state says it's my turn, even while the previous move's animation
  // (opponent's card flying in, chkobba / haya effects…) is still playing: blocking taps during `busy`
  // made cards feel "stuck" for 1-3 seconds. The host still validates every move.
  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting; }

  function options() {
    if (!sel || !cur) return [];
    return Engine.captureOptions(Engine.card(sel), cur.table.map(Engine.card));
  }

  // Same-rank options come back as single cards; sums always have 2+ cards.
  function isSameRank(o) { return o.length > 0 && o[0].length === 1; }

  // What tapping the selected card again (or the play button) does:
  // same rank on the table -> take it (forced); otherwise take the picked table cards if they form a sum,
  // else drop the card (a fault if a sum was possible — the player has to spot it).
  function resolvedMove() {
    var o = options();
    var m = o.filter(function (x) { return Engine.sameSet(x, picked); })[0];
    if (m) return { card: sel, take: m };
    if (isSameRank(o)) return o.length === 1 ? { card: sel, take: o[0] } : null;
    if (picked.length) return null; // picked cards that don't add up yet
    return { card: sel, take: [] };
  }

  function renderSelection() {
    var mine = myTurn(), o = options(), same = isSameRank(o);
    document.querySelectorAll('#myHand .card').forEach(function (el) {
      el.classList.toggle('playable', mine);
      el.classList.toggle('sel', el.dataset.cid === sel);
      el.classList.toggle('dim', !!sel && el.dataset.cid !== sel);
    });
    // Only the forced same-rank capture is highlighted; sums are not revealed.
    document.querySelectorAll('#tableCards .card').forEach(function (el) {
      var id = el.dataset.cid;
      el.classList.toggle('will-take', !!sel && same && o.length === 1 && o[0][0] === id);
      el.classList.toggle('can-take', !!sel && same && o.length > 1 && o.some(function (x) { return x[0] === id; }) && picked.indexOf(id) < 0);
      el.classList.toggle('picked', !!sel && picked.indexOf(id) >= 0);
    });
    var hint = $('hint'), btn = $('playBtn');
    hint.classList.toggle('me', mine);
    var mv = sel ? resolvedMove() : null;
    if (!cur || cur.phase !== 'play') hint.textContent = '';
    else if (mine) {
      if (!sel) hint.textContent = t('yourTurn');
      else if (same) hint.textContent = mv ? t('tapAgainTake') : t('pickTake');
      else if (picked.length) hint.textContent = mv ? t('tapAgainTake') : t('pickMore');
      else hint.textContent = t('tapAgainOrPick');
    } else hint.textContent = cur.turn === cur.mySeat ? '' : t('turnOf', { name: cur.players[cur.turn].name });

    var show = mine && !!sel;
    btn.classList.toggle('show', show);
    if (show) {
      var taking = mv && mv.take.length;
      btn.classList.toggle('drop', !taking && !same);
      btn.textContent = taking || same ? t('take') : t('drop');
      btn.disabled = !mv;
    }
  }

  function onHandClick(id) {
    Sfx.unlock();
    if (!myTurn()) return;
    if (sel === id) {
      var mv = resolvedMove();
      if (mv) commit(mv);
      else { var h = $('hint'); h.style.opacity = .3; setTimeout(function () { h.style.opacity = 1; }, 160); }
      return;
    }
    sel = id; picked = [];
    Sfx.click();
    renderSelection();
  }

  // Tap table cards to build a capture. Any card can be picked (nothing is revealed);
  // as soon as the picked cards form a legal capture, it is played.
  function onTableClick(id) {
    if (!myTurn() || !sel) return;
    var o = options();
    if (isSameRank(o)) {
      var hit = o.filter(function (x) { return x[0] === id; })[0];
      if (hit) commit({ card: sel, take: hit });
      return;
    }
    var i = picked.indexOf(id);
    if (i >= 0) picked.splice(i, 1); else picked.push(id);
    var rank = Engine.card(sel).r;
    var sum = picked.reduce(function (a, p) { return a + Engine.card(p).r; }, 0);
    if (sum > rank) picked = [id];
    Sfx.click();
    var m = o.filter(function (x) { return Engine.sameSet(x, picked); })[0];
    renderSelection();
    if (m) setTimeout(function () { if (sel && Engine.sameSet(picked, m)) commit({ card: sel, take: m }); }, 200);
  }

  function commit(mv) {
    waiting = true;
    sel = null; picked = [];
    renderSelection();
    session.localPlay(mv);
    setTimeout(function () { if (waiting) { waiting = false; renderSelection(); } }, 5000);
  }

  /* ---------- animation helpers ---------- */
  var EASE = 'cubic-bezier(.22,.8,.25,1)';

  function makeGhost(id, rect) {
    var g = document.createElement('div');
    g.className = 'card-ghost';
    g.style.width = rect.width + 'px'; g.style.height = rect.height + 'px';
    g.style.transformOrigin = '0 0';
    g.style.transform = 'translate(' + rect.left + 'px,' + rect.top + 'px)';
    g.innerHTML = '<img alt="" src="' + (id ? Cards.url(id) : Cards.back) + '">';
    $('fx').appendChild(g);
    return g;
  }

  function flyGhost(g, from, to, dur, delay, fade) {
    var s = to.width / from.width;
    var a = g.animate([
      { transform: 'translate(' + from.left + 'px,' + from.top + 'px) scale(1)', opacity: 1 },
      { transform: 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + s + ')', opacity: fade ? 0 : 1 }
    ], { duration: dur, delay: delay || 0, easing: EASE, fill: 'forwards' });
    // Background tabs may never advance animations: never wait longer than the planned time.
    return Promise.race([a.finished.catch(function () {}), wait(dur + (delay || 0) + 60)]);
  }

  function removeGhost(g) {
    if (document.hidden) { g.remove(); return; }
    var a = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    Promise.race([a.finished.catch(function () {}), wait(220)]).then(function () { g.remove(); });
  }

  function flip(el, from, to, dur, delay) {
    var dx = from.left - to.left, dy = from.top - to.top, s = from.width / (to.width || 1);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < .01) return 0;
    el.style.transformOrigin = '0 0';
    el.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' },
      { transform: 'none' }
    ], { duration: dur, delay: delay || 0, easing: EASE, fill: 'backwards' });
    return (delay || 0) + dur;
  }

  function snapshot() {
    var m = new Map();
    document.querySelectorAll('#game [data-cid]').forEach(function (el) {
      var r = rectOf(el); r.face = el.dataset.face === '1'; m.set(el.dataset.cid, r);
    });
    return m;
  }

  function seatOrigin(seat) {
    var se = seatEls[relOf(seat)];
    var el = (se && (se.hand || se.plate));
    if (!el) return null;
    var r = rectOf(el), cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80;
    var w = cw * .56, h = w * 1.4;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h };
  }

  async function capturePrelude(cap) {
    var src = document.querySelector('#myHand [data-cid="' + cap.card + '"]');
    var from;
    if (src) { from = rectOf(src); src.style.visibility = 'hidden'; }
    else from = seatOrigin(cap.seat);
    var target = document.querySelector('#tableCards [data-cid="' + cap.take[0] + '"]');
    if (!from || !target) return {};
    var tr = rectOf(target);
    var to = { left: tr.left + tr.width * .22, top: tr.top - tr.height * .12, width: tr.width, height: tr.height };
    cap.take.forEach(function (id) {
      var el = document.querySelector('#tableCards [data-cid="' + id + '"]');
      if (el) el.classList.add('taking');
    });
    var g = makeGhost(cap.card, from);
    Sfx.play();
    await flyGhost(g, from, to, src ? 380 : 460); // the opponent's card travels further: a bit slower so it can be followed
    if (cap.chkobba) {
      // the moment the card touches the table: the word, the sound and the crack all hit together
      chkobbaImpact();
      await wait(650);
    } else if (cap.haya) {
      // same for the haya: the word and its sound when the card lands on the table
      hayaShown = true;
      hayaFx(); Sfx.haya();
      await wait(550);
    } else {
      Sfx.capture();
      await wait(300);
    }
    g.remove();
    var out = {}; to.face = true; out[cap.card] = to;
    return out;
  }

  var impactShown = false, hayaShown = false;
  function chkobbaImpact() {
    impactShown = true;
    showBanner(t('chkobba')); Sfx.chkobba();
    // every chkobba cracks the table; the 4th one in the match breaks it and a new table appears
    matchChk++;
    // the 4th chkobba of the match breaks the table, then every 2nd one breaks the new table (6th, 8th…)
    if (Engine.isTableBreak(matchChk)) TableFx.shatter(); else TableFx.crack(matchChk < 4 ? matchChk : 2);
  }

  // Fault: the card lands on the table, the opponent laughs, then the card and the missed sum fly to the opponent.
  async function penaltyPrelude(pen) {
    var src = document.querySelector('#myHand [data-cid="' + pen.card + '"]');
    var from;
    if (src) { from = rectOf(src); src.style.visibility = 'hidden'; }
    else from = seatOrigin(pen.seat);
    var tc = $('tableCards'), tr = rectOf(tc);
    var probe = tc.querySelector('.card') || src;
    var cw = probe ? rectOf(probe).width : 70, chh = cw * 1.4;
    var to = { left: tr.left + tr.width / 2 - cw / 2, top: tr.top + tr.height / 2 - chh / 2 - chh * .15, width: cw, height: chh };
    if (!from) return {};
    var g = makeGhost(pen.card, from);
    Sfx.play();
    await flyGhost(g, from, to, 380);
    pen.take.forEach(function (id) {
      var el = document.querySelector('#tableCards [data-cid="' + id + '"]');
      if (el) el.classList.add('missed');
    });
    showBanner(t('fault'), true);
    showEmoji(pen.to, '😂', true);
    Sfx.laugh();
    await wait(1100);
    g.remove();
    var out = {}; to.face = true; out[pen.card] = to;
    return out;
  }

  function runTransitions(before, v, dests, drop, origins) {
    var maxEnd = 0, dealIdx = 0, seen = {};
    var deckR = rectOf($('deck'));
    var deckFrom = { left: deckR.left, top: deckR.top, width: deckR.width || 60, height: deckR.height || 84 };
    document.querySelectorAll('#game [data-cid]').forEach(function (el) {
      var id = el.dataset.cid; seen[id] = 1;
      var nr = rectOf(el), or = before.get(id);
      if (or) { maxEnd = Math.max(maxEnd, flip(el, or, nr, 420, 0)); return; }
      var from = deckFrom, delay = 0;
      if (drop && id === drop.card && origins[drop.seat]) { from = origins[drop.seat]; }
      else { delay = dealIdx * 85; if (dealIdx < 16) Sfx.deal(dealIdx); dealIdx++; }
      maxEnd = Math.max(maxEnd, flip(el, from, nr, 440, delay));
    });
    var vi = 0;
    before.forEach(function (r, id) {
      if (seen[id] || !r.face) return;
      var seat = dests[id];
      var pile = seat !== undefined && seatEls[relOf(seat)] ? seatEls[relOf(seat)].pile : null;
      var to = pile ? rectOf(pile) : r;
      var g = makeGhost(id, r);
      var d = 80 + vi * 45; vi++;
      flyGhost(g, r, { left: to.left, top: to.top, width: to.width, height: to.height }, 520, d, !pile).then(function () { removeGhost(g); });
      maxEnd = Math.max(maxEnd, d + 680);
    });
    return maxEnd;
  }

  function showBanner(text, small) {
    var b = $('banner');
    b.textContent = text;
    b.className = 'banner' + (small ? ' small' : '');
    void b.offsetWidth;
    b.classList.add('show');
    if (!small) {
      var r = document.createElement('div'); r.className = 'rays'; $('game').appendChild(r);
      setTimeout(function () { r.remove(); }, 1600);
    }
    setTimeout(function () { b.classList.remove('show'); }, 1550);
  }

  // Full-screen "L7AYA" animation (34 transparent frames packed in one animated webp, played once).
  // The file is fetched once; each play gets a fresh blob URL so the animation restarts from frame 1.
  var HAYA_SRC = 'assets/fx/haya.webp', HAYA_MS = 1450, hayaBlob = null;
  function loadHaya() {
    if (hayaBlob || !window.fetch) return;
    hayaBlob = 'loading';
    fetch(HAYA_SRC).then(function (r) { return r.blob(); }).then(function (b) { hayaBlob = b; }, function () { hayaBlob = null; });
  }
  setTimeout(loadHaya, 3000);
  function hayaFx() {
    if (!(hayaBlob instanceof Blob)) { loadHaya(); showBanner(t('haya'), true); return; } // not loaded yet: old banner
    var url = URL.createObjectURL(hayaBlob);
    var o = document.createElement('div'); o.className = 'haya-fx';
    var im = new Image(); im.alt = ''; im.src = url; o.appendChild(im);
    document.body.appendChild(o);
    setTimeout(function () { o.remove(); URL.revokeObjectURL(url); }, HAYA_MS);
  }

  /* ---------- view pipeline ---------- */
  function push(v) { queue.push(v); if (!busy) pump(); }

  async function pump() {
    busy = true;
    while (queue.length) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await applyView(v); } catch (e) { console.error(e); cur = v; }
    }
    busy = false;
    renderSelection();
  }

  async function applyView(v) {
    var prev = cur;
    Social.setRoomSkin(v.skin || null); // online rooms: everyone uses the host's table and card back
    var newRound = v.events.some(function (e) { return e.type === 'roundStart'; });
    var rebuild = !prev || prev.n !== v.n || prev.mySeat !== v.mySeat || prev.round > v.round;
    if (newRound && window.Modal && Modal.isResult()) Modal.close();
    if (newRound) clearStuck();
    if (newRound && v.round === 1) { matchChk = 0; TableFx.reset(); if (prev) Music.nextSong(); } // a new match: fresh table, new song
    var cap = v.events.filter(function (e) { return e.type === 'capture'; })[0];
    var drop = v.events.filter(function (e) { return e.type === 'drop'; })[0];
    var pen = v.events.filter(function (e) { return e.type === 'penalty'; })[0];
    var override = {};
    // make sure the played card's picture is ready before it flies (otherwise the flight is invisible on slow networks)
    var played = cap || drop || pen;
    if (played && played.seat !== v.mySeat && window.Cards && Cards.ready) await Cards.ready(played.card, 700);
    if (prev && !rebuild && cap) override = await capturePrelude(cap);
    else if (prev && !rebuild && pen) override = await penaltyPrelude(pen);
    var before = rebuild ? new Map() : snapshot();
    Object.keys(override).forEach(function (k) { before.set(k, override[k]); });
    var origins = {};
    if (!rebuild && drop) origins[drop.seat] = drop.seat === v.mySeat ? null : seatOrigin(drop.seat);
    if (newRound && !rebuild) before.forEach(function (r, k) { if (r.face) before.delete(k); }); // fresh deal from deck

    cur = v;
    waiting = false;
    sel = null; picked = [];
    if (rebuild) buildSeats();
    sizeCards();
    renderState(v);
    renderSelection(); // cards become tappable right away, not only after the animations end

    var dests = {};
    v.events.forEach(function (e) {
      if (e.type === 'capture') { dests[e.card] = e.seat; e.take.forEach(function (id) { dests[id] = e.seat; }); }
      if (e.type === 'sweep') e.cards.forEach(function (id) { dests[id] = e.seat; });
      if (e.type === 'penalty') { dests[e.card] = e.to; e.take.forEach(function (id) { dests[id] = e.to; }); }
    });
    if (drop && !cap) Sfx.play();
    var dur = runTransitions(before, v, dests, drop, origins);
    await wait(Math.min(dur, 1600));

    if (cap && cap.chkobba) {
      // normally the impact already happened when the card landed (capturePrelude); this covers a view with no prelude
      if (!impactShown) chkobbaImpact();
      impactShown = false;
      if (cap.seat === v.mySeat) {
        setTimeout(function () { earn(5, 'chkobba'); }, 600);
        Social.Missions.track('chk'); Social.Stats.add('chk'); myMatchChk++;
      }
      await wait(500);
    }
    // whoever takes the 7♦ (also together with a chkobba, or in the last sweep of the round) gets the haya moment
    var sweptHaya = v.events.some(function (e) { return e.type === 'sweep' && e.cards.indexOf('d7') >= 0; });
    // (a haya together with a chkobba comes right after the chkobba; a plain haya already played on landing)
    if ((cap && cap.haya && !hayaShown) || sweptHaya) { hayaFx(); Sfx.haya(); await wait(HAYA_MS); }
    hayaShown = false;

    if (v.phase === 'roundEnd' || v.phase === 'matchEnd') {
      await wait(450);
      Social.Missions.track('rounds');
      if (v.phase === 'matchEnd') showMatchResult(v); else showRoundResult(v);
    } else if (v.phase === 'play' && v.turn === v.mySeat) Sfx.turn();
  }

  /* ---------- results ---------- */
  // Score board: each category is a band, my team on the green side, the other team on the red side,
  // with an illustrated card tile in the middle (follows the reference design).
  function scoreTable(v) {
    var res = v.roundResult, me = v.myTeam, op = 1 - me, T = res.teams;
    var nameUs = v.n === 2 ? t('you') : t('us');
    var nameThem = v.n === 2 ? v.players[(v.mySeat + 1) % 2].name : t('them');
    function img(id, cls, style) { return '<img alt="" class="' + (cls || '') + '" src="' + (id ? Cards.url(id) : Cards.back) + '"' + (style ? ' style="' + style + '"' : '') + '>'; }
    var ART = {
      haya: img('d7'),
      bermila: img('s7', 'fan', '--r:-14deg;--x:-13%') + img('c7', 'fan', '--r:14deg;--x:13%') + img('h7', 'fan', '--r:0deg;--x:0%'),
      dinari: img('d1'),
      karta: img(null, 'stack', '--x:-10%;--y:-6%') + img(null, 'stack', '--x:0%;--y:0%') + img(null, 'stack', '--x:10%;--y:6%'),
      chkobba: img('c10', 'stack', '--x:14%;--y:-4%') + img(null, 'stack', '--x:-6%;--y:2%')
    };
    function side(team, cls, p, detail) {
      return '<div class="sc-side ' + cls + (p ? ' got' : '') + '"><b>' + p + '</b>' + (detail ? '<small dir="ltr">' + detail + '</small>' : '') + '</div>';
    }
    function row(key, label, d, i) {
      return '<div class="sc-row" style="--i:' + i + '">' + side(me, 'me', res.points[me][key], d(me)) +
        '<div class="sc-ic"><div class="ic-art">' + ART[key] + '</div><span class="ic-lbl">' + label + '</span></div>' +
        side(op, 'op', res.points[op][key], d(op)) + '</div>';
    }
    // every team's players: account photo (Google / Discord) or the coloured letter
    function faces(team) {
      return '<span class="sc-faces">' + v.players.map(function (p, i) {
        if (Engine.teamOf(i) !== team) return '';
        var col = AVATAR_COLORS[i % 4];
        var inner = p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av) ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">' : esc((p.name || '?').trim().charAt(0).toUpperCase());
        return '<i class="sc-av" title="' + esc(p.name) + '" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + inner + '</i>';
      }).join('') + '</span>';
    }
    return '<div class="score-board">' +
      '<div class="sc-head"><span class="me">' + faces(me) + esc(nameUs) + '</span><span></span><span class="op">' + faces(op) + esc(nameThem) + '</span></div>' +
      row('haya', t('hayaShort'), function (i) { return T[i].haya ? '7♦' : ''; }, 0) +
      row('bermila', t('bermila'), function (i) { return T[i].sevens + '×7 · ' + T[i].sixes + '×6'; }, 1) +
      row('dinari', t('dinari'), function (i) { return T[i].dinari + ' ♦'; }, 2) +
      row('karta', t('karta'), function (i) { return T[i].cards + ' ' + t('cards'); }, 3) +
      row('chkobba', t('chkobbaRow'), function () { return ''; }, 4) +
      '<div class="sc-row total" style="--i:5">' +
      '<div class="sc-side me got"><b>' + res.points[me].total + '</b><small>' + t('matchPts') + ' ' + res.totals[me] + '</small></div>' +
      '<div class="sc-total-lbl">' + t('roundTotal') + '</div>' +
      '<div class="sc-side op got"><b>' + res.points[op].total + '</b><small>' + t('matchPts') + ' ' + res.totals[op] + '</small></div></div>' +
      '</div>';
  }

  function showRoundResult(v) {
    var html = '<h2>' + t('roundOver') + '</h2>' + scoreTable(v) +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="btnNext">' + t('next') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') + '</div>';
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score sc-classic',
      onMount: function (sh) {
        var b = sh.querySelector('#btnNext');
        if (b) b.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
      }
    });
  }

  function confetti() {
    var c = document.createElement('div'); c.className = 'confetti';
    var cols = ['#ffd257', '#ee5a3f', '#2fb35b', '#3fa3ee', '#fff'];
    for (var i = 0; i < 70; i++) {
      var p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%';
      p.style.background = cols[i % cols.length];
      p.style.animationDuration = (1.8 + Math.random() * 1.8) + 's';
      p.style.animationDelay = Math.random() * .6 + 's';
      c.appendChild(p);
    }
    document.body.appendChild(c);
    setTimeout(function () { c.remove(); }, 4500);
  }

  // End-of-match titles (computed by the host): one badge per title, mine highlighted.
  // Every player ends the match with exactly one title (or "wal3a"). My card is shown big, then every
  // title that somebody holds, with that player's picture and name. Titles nobody holds are not shown.
  var TITLE_ICON = { kassar: '🔨', chkabji: '🧹', dinari: '💎', barmila: '👑', lsousa: '🦝', hseb: '🧮', kibik: '🛋️', fakir: '🥲', bhim: '🫏', wal3a: '🔥' };
  var TITLE_RANK = ['kassar', 'chkabji', 'dinari', 'barmila', 'lsousa', 'hseb', 'kibik', 'fakir', 'bhim', 'wal3a'];
  var TITLE_PRIZE = { chkabji: 5, dinari: 5, barmila: 5, lsousa: 5 }; // coins for these titles
  var WIN_BONUS = 5;                                                  // extra coins for the winners
  var GOOD_TITLE = { kassar: 1, chkabji: 1, dinari: 1, barmila: 1, lsousa: 1 }; // golden card; the rest are the funny ones
  // the title card's sound: a reward jingle, the table crash for the breaker, a laugh for the funny titles
  function titleSound(id) { if (id === 'kassar') Sfx.shatter(); else if (GOOD_TITLE[id]) Sfx.reward(); else Sfx.laugh(); }
  function titleCoins(x) { return x.id === 'kassar' ? -(x.n || 0) : (TITLE_PRIZE[x.id] || 0); }
  function avatarHtml(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="t-av" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return '<span class="t-av letter">' + esc((p.name || '?').trim().charAt(0).toUpperCase() || '?') + '</span>';
  }
  function coinTag(n) { return n && !window.OFFLINE_ROOM ? '<span class="t-coins' + (n < 0 ? ' minus' : '') + '">' + (n > 0 ? '+' : '−') + Math.abs(n) + ' ' + Social.COIN + '</span>' : ''; }
  function titlesHtml(v) {
    var list = (v.titles || []).filter(function (x) { return TITLE_ICON[x.id] && v.players[x.seat]; });
    if (!list.length) return '';
    var mine = list.filter(function (x) { return x.seat === v.mySeat; })[0];
    // one card per title that somebody holds, in priority order, with everyone who holds it
    var groups = TITLE_RANK.map(function (id) { return { id: id, who: list.filter(function (x) { return x.id === id; }) }; })
      .filter(function (g) { return g.who.length; });
    var big = mine ? '<div class="my-title' + (GOOD_TITLE[mine.id] ? ' good' : '') + '" data-t="' + mine.id + '">' +
      '<i class="mt-rays"></i><small>' + t('yourTitle') + '</small>' +
      '<span class="ti">' + TITLE_ICON[mine.id] + '</span>' +
      '<b class="mt-name" data-text="' + t('tt_' + mine.id) + '">' + t('tt_' + mine.id) + '</b>' +
      '<span class="mt-why">' + t('td_' + mine.id) + '</span>' + coinTag(titleCoins(mine)) + '</div>' : '';
    return '<div class="titles">' + big + '<div class="titles-grid">' +
      groups.map(function (g, i) {
        return '<div class="title-badge' + (mine && mine.id === g.id ? ' me' : '') + '" style="--i:' + i + '">' +
          '<span class="ti">' + TITLE_ICON[g.id] + '</span><b>' + t('tt_' + g.id) + '</b><small class="t-why">' + t('td_' + g.id) + '</small>' +
          '<div class="t-who">' + g.who.map(function (x) {
            var p = v.players[x.seat];
            return '<span class="t-player">' + avatarHtml(p) + '<span class="tn">' + (x.seat === v.mySeat ? t('you') : esc(p.name)) + '</span></span>';
          }).join('') + '</div></div>';
      }).join('') + '</div></div>';
  }
  // Each device pays / charges only its own player: title prize or table-breaker fine, plus the winners' bonus.
  function payTitle(v, won) {
    var mine = (v.titles || []).filter(function (x) { return x.seat === v.mySeat; })[0];
    if (!mine) return;
    setTimeout(function () { titleSound(mine.id); }, 1150); // when the title card pops in
    if (window.OFFLINE_ROOM) return; // the titles stay, without coins
    var c = titleCoins(mine);
    if (c > 0) setTimeout(function () { earn(c, 'title'); }, 2200);
    if (c < 0) setTimeout(function () {
      // the fine is always paid, even if it takes the wallet below zero (shown as a negative number)
      for (var i = 0; i < -c; i++) Social.Wallet.fine(1, 'kassar');
      if (window.App) App.toast(t('kassarFine', { n: -c }));
    }, 2200);
    if (won) setTimeout(function () { earn(WIN_BONUS, 'winbonus'); }, 3200);
  }

  function showMatchResult(v) {
    var won = v.winner === v.myTeam;
    Social.Stats.add('matches');
    if (Social.isCloud() && window.Cloud && !window.SPECTATING && !window.OFFLINE_ROOM) Cloud.match(won, myMatchChk).catch(function () {}); // account stats + leaderboard (not for spectators)
    myMatchChk = 0;
    if (won) {
      setTimeout(function () { earn(20, 'win'); }, 1200);
      Social.Stats.add('wins'); Social.Stats.add('stars'); Social.Missions.track('win');
    }
    payTitle(v, won);
    var title = v.n === 2 ? (won ? t('youWin') : t('youLose')) : (won ? t('teamWins') : t('teamLoses'));
    if (won) { Sfx.win(); confetti(); } else Sfx.lose();
    var html = '<h2 class="result-title">' + title + '</h2>' +
      '<div class="result-score"><span class="u">' + v.teamScores[v.myTeam] + '</span> – <span class="th">' + v.teamScores[1 - v.myTeam] + '</span></div>' +
      titlesHtml(v) + scoreTable(v) +
      '<div class="sheet-actions">' +
      (opts.canNext ? '<button class="btn green" id="btnAgain">' + t('playAgain') + '</button>' : '') +
      '<button class="btn ghost" id="btnMenu">' + t('menu') + '</button></div>' +
      (opts.canNext ? '' : '<div class="lobby-wait">' + t('waitHost') + '</div>');
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score sc-classic',
      onMount: function (sh) {
        var a = sh.querySelector('#btnAgain');
        if (a) a.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#btnMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- emoji ---------- */
  var emoteTab = 'emoji';
  function isAnim(e) { return /^a:[a-z0-9]{2,6}$/.test(e) && !!Social.animById(e.slice(2)); }

  // The panel opens upwards from above the emoji button. On short screens (a phone in Discord, small phones) it was taller
  // than the space left above it: the top rows were cut off and could not be reached. The grid now gets at most the space
  // that is really free (minus the top bar) and scrolls inside, with the game's own scrollbar.
  function fitEmotePanel() {
    var bar = $('emojiBar'), grid = $('emoteGrid');
    if (!bar || !grid || !bar.classList.contains('open')) return;
    grid.style.maxHeight = '';
    var r = bar.getBoundingClientRect(), tabs = bar.querySelector('.emote-tabs');
    var top = 64; // keep clear of the top icons
    var free = r.bottom - top - (tabs ? tabs.offsetHeight + 14 : 50) - 8;
    var want = grid.scrollHeight;
    grid.style.maxHeight = Math.max(110, Math.min(want, free, 232)) + 'px';
    grid.classList.toggle('scrolls', grid.scrollHeight > grid.clientHeight + 2);
    grid.onscroll = function () { grid.classList.toggle('at-end', grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 2); };
    grid.onscroll();
  }
  function buildEmojiBar() {
    var grid = $('emoteGrid'), bar = $('emojiBar');
    bar.querySelectorAll('[data-tab]').forEach(function (tb) {
      tb.onclick = function (ev) {
        ev.stopPropagation(); Sfx.click();
        emoteTab = tb.dataset.tab;
        bar.querySelectorAll('[data-tab]').forEach(function (x) { x.classList.toggle('on', x === tb); });
        buildEmojiBar();
      };
    });
    if (emoteTab === 'anim' || emoteTab === 'voice') {
      // ★ = the player's favourites (starred in the shop), 🔊 = all animated emotes; owned ones can be sent, locked ones open the shop
      var voice = emoteTab === 'voice';
      grid.className = 'emote-grid anim';
      // 'gift only' emotes (hidden from the shop) appear only for the players who received them
      grid.innerHTML = Social.ANIM.filter(function (a) { return voice ? !a.hidden || Social.ownsEmote(a.id) : Social.isFavEmote(a.id); }).map(function (a) {
        var own = Social.ownsEmote(a.id);
        return '<button type="button" data-e="a:' + a.id + '"' + (own ? '' : ' data-locked="1"') + '>' +
          '<img alt="" src="' + Social.emoteThumb(a) + '">' + (own ? '' : '<span class="lock">🔒</span>') + '</button>';
      }).join('') + '<button type="button" class="to-shop" data-shop="1">+</button>';
      if (!voice && grid.children.length === 1) grid.insertAdjacentHTML('afterbegin', '<p class="fav-empty">' + t('favEmpty') + '</p>');
    } else {
      grid.className = 'emote-grid';
      grid.innerHTML = EMOJIS.map(function (e) { return '<button type="button" data-e="' + e + '">' + e + '</button>'; }).join('');
    }
    fitEmotePanel();
    if (emojiCooldown) grid.querySelectorAll('button').forEach(function (x) { if (!x.dataset.shop) x.disabled = true; });
    grid.querySelectorAll('button').forEach(function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        if (b.dataset.shop || b.dataset.locked) { Sfx.click(); bar.classList.remove('open'); if (!Modal.isOpen()) Social.openEmoteShop(); return; }
        if (emojiCooldown || !session) return;
        emojiCooldown = true;
        grid.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
        // one emote every 8 s: the emote button shows a countdown ring until it is ready again
        var btn = $('btnEmoji'), ms = Session.EMOTE_MS;
        btn.style.setProperty('--cd', ms + 'ms');
        btn.classList.remove('cooling'); void btn.offsetWidth; btn.classList.add('cooling');
        setTimeout(function () {
          emojiCooldown = false; btn.classList.remove('cooling');
          $('emoteGrid').querySelectorAll('button').forEach(function (x) { x.disabled = false; });
        }, ms);
        bar.classList.remove('open');
        session.localEmoji(b.dataset.e);
      };
    });
  }

  // A big glowing sticker pops in front of the player who sent it (towards the table centre).
  function showEmoji(seat, e, local) {
    var anim = isAnim(e);
    void local;
    if (!cur || (EMOJIS.indexOf(e) < 0 && !anim)) return;
    var se = seatEls[relOf(seat)];
    if (!se) return;
    var x, y, size = Math.max(64, Math.min(110, window.innerHeight * 0.12));
    if (anim) size *= 1.5;
    if (se.pos === 'bottom') {
      var hr = rectOf($('myHand'));
      x = hr.left + hr.width / 2; y = hr.top - size * 0.55;
    } else {
      var r = rectOf(se.plate.querySelector('.avatar')), cx = r.left + r.width / 2, cy = r.top + r.height / 2, gap = r.width / 2 + size * 0.7;
      if (se.pos === 'top') { x = cx; y = cy + gap; }
      else if (se.pos === 'left') { x = cx + gap; y = cy; }
      else { x = cx - gap; y = cy; }
    }
    var b = document.createElement('div');
    var a = anim ? Social.animById(e.slice(2)) : null;
    // animated emotes stay for their whole animation (and sound); plain emoji ~2.3 s
    var life = a ? Math.max(2300, a.dur * a.loops * 1000 + 250) : local ? 3000 : 2300; // the mistake laugh lasts ~3 s
    b.className = 'emote-sticker' + (anim ? ' anim' : '');
    b.innerHTML = a ? '<i class="emote-sprite" style="' + Social.spriteStyle(a, a.loops) + ' forwards"></i>' : '<span>' + e + '</span>';
    b.style.left = x + 'px'; b.style.top = y + 'px';
    b.style.setProperty('--s', size + 'px');
    $('fx').appendChild(b);
    if (a && a.sound) Sfx.playUrl(Social.emoteSound(a)); else if (!local) Sfx.pop(); // local = the mistake laugh, which has its own sound
    setTimeout(function () { b.classList.add('out'); }, life);
    setTimeout(function () { b.remove(); }, life + 400);
  }

  // After a gift lands, a small copy stays stuck around the receiver's avatar until the round ends.
  var STICK_ANGLES = [-135, -45, 135, 45, 180, 0, -90, 90];
  function stickGift(to, g) {
    var se = cur && seatEls[relOf(to)];
    if (!se) return;
    var box = se.plate.querySelector('.pgifts');
    var n = box.children.length;
    if (n >= 6) { box.firstChild.remove(); n--; }
    var a = STICK_ANGLES[(box.dataset.k = (+box.dataset.k || 0) + 1) % STICK_ANGLES.length] * Math.PI / 180;
    var s = document.createElement('span');
    s.className = 'stuck ' + g;
    s.textContent = Social.GIFTS[g].e;
    s.style.left = (50 + Math.cos(a) * 54) + '%';
    s.style.top = (50 + Math.sin(a) * 54) + '%';
    s.style.setProperty('--r', (Math.round(Math.random() * 40) - 20) + 'deg');
    box.appendChild(s);
  }
  function clearStuck() { document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; }); }

  /* ---------- gifts & music ---------- */
  function plateRect(seat) {
    var se = cur && seatEls[relOf(seat)];
    if (!se) return null;
    var av = se.plate.querySelector('.avatar') || se.plate;
    return rectOf(av);
  }

  function giftClick(seat) {
    return function (e) {
      e.stopPropagation();
      Sfx.unlock(); Sfx.click();
      if (!session || !cur || Modal.isOpen()) return;
      Social.openGiftPicker(cur.players[seat].name, function (g) {
        if (!session) return;
        session.localGift(seat, g);
        Social.Missions.track('gift');
      }, cur.players[seat].uid || null);
    };
  }

  function showGift(from, to, g) {
    if (!cur || !Social.GIFTS[g]) return;
    var gives = Social.GIFTS[g].gives, mine = to === cur.mySeat, sender = from < 0 ? t('spectator') : (cur.players[from] ? cur.players[from].name : '');
    // from = -1: a spectator's gift, it leaves from the eye (top left), which lights up
    Social.fly(g, from < 0 ? Spect.eyeRect() : plateRect(from), plateRect(to), function () {
      stickGift(to, g);
      // A gift box puts coins straight into the receiver's own wallet (each device credits only itself).
      if (gives && mine) {
        if (Social.isCloud()) setTimeout(function () { Cloud.refresh(); }, 1500); // the server already moved the coins
        else Social.Wallet.add(gives);
        if (window.App) App.toast(t('boxReceived', { name: sender, n: gives }));
      }
    });
  }

  function onMusic(seat, id) {
    if (!cur) return;
    var p = cur.players[seat];
    Social.Jukebox.play(id, p ? p.name : '?', seat === cur.mySeat);
  }

  function earn(n, reason) {
    if (window.OFFLINE_ROOM) return; // no coins in Bluetooth rooms
    Social.Wallet.add(n, reason);
    Sfx.coin();
    if (window.App) App.toast(t('coinsEarned', { n: n }));
  }

  /* ---------- public ---------- */
  var GameUI = {
    init: function () {
      // Cards react on finger/mouse down: a "click" is dropped by phones when the finger moves a little,
      // which made cards feel hard to pick.
      function onDown(el, fn) {
        el.addEventListener('pointerdown', function (e) {
          if (e.button > 0) return;
          var c = e.target.closest('.card'); if (!c || !c.dataset.cid) return;
          e.stopPropagation(); fn(c.dataset.cid);
        });
      }
      onDown($('myHand'), onHandClick);
      onDown($('tableCards'), onTableClick);
      $('tableCards').addEventListener('click', function (e) { if (e.target.closest('.card')) e.stopPropagation(); });
      $('board').addEventListener('click', function (e) {
        if (!e.target.closest('.card') && sel) { sel = null; picked = []; renderSelection(); }
      });
      $('playBtn').addEventListener('click', function () { var mv = resolvedMove(); if (mv && myTurn()) commit(mv); });
      $('btnEmoji').addEventListener('click', function (e) { e.stopPropagation(); Sfx.unlock(); buildEmojiBar(); $('emojiBar').classList.toggle('open'); fitEmotePanel(); });
      document.addEventListener('click', function (e) { if (!e.target.closest('#emojiBar') && !e.target.closest('#btnEmoji')) $('emojiBar').classList.remove('open'); });
      $('btnMusic').addEventListener('click', function (e) {
        e.stopPropagation(); Sfx.unlock(); Sfx.click();
        if (!session) return;
        Social.openMusicSheet(function (id) { if (session) session.localMusic(id); });
      });
      $('jbTap').addEventListener('click', function () { Social.Jukebox.tap(); });
      $('btnGameSettings').addEventListener('click', function () { Sfx.unlock(); Sfx.click(); if (window.App && App.openSettings) App.openSettings(); });
      window.addEventListener('resize', function () { if (cur) { sizeCards(); } fitEmotePanel(); });
      buildEmojiBar();
      tickTimer();
    },
    attach: function (s, o) {
      GameUI.detach();
      session = s; opts = o || {};
      cur = null; queue = []; busy = false; waiting = false; sel = null; picked = [];
      $('board').querySelectorAll('.seat').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      Music.match(true); // match music: a random song instead of the menu loop
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount); // number of spectators (the eye)
      // decode emote sounds ahead so they start with the animation
      Social.ANIM.forEach(function (a) { if (a.sound) Sfx.preloadUrl(Social.emoteSound(a)); });
      s.on('music', onMusic);
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
    },
    push: push,
    detach: function () { session = null; cur = null; queue = []; deadline = 0; $('fx').innerHTML = ''; Music.match(false); Social.Jukebox.stop(); matchChk = 0; Social.setRoomSkin(null); TableFx.reset(); },
    relabel: function () { if (cur) { renderState(cur); } }
  };
  window.GameUI = GameUI;
})();
