/* Chkobba -50: game screen. It draws on the classic table screen (#game) so it looks the same — avatars with their
   hands fanned behind them, deck in the corner, emote button, gifts — but with -50 pieces:
   · the table is ONE stack in the middle (cards placed on top of each other, the top card shows),
   · every player's won cards form their own face-up stack next to them (mine bottom-right).
   While -50 runs, #game has the class "mode-m50"; the classic game code (game-ui.js) stays detached. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rk(id) { return parseInt(String(id).slice(1), 10); }
  function pts(id) { return rk(id) >= 8 ? 10 : 5; }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function rot(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997; return (h % 9) - 4; }

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17']];

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false, sel = null;
  var seats = {}, deadline = 0, raf = 0, wired = false, emoteCd = false;
  var WIN_COINS = 10, paidSeq = -1, trackedSeq = -1; // coins for the -50 match winner

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + cur.n) % cur.n; }
  function posOf(rel, n) { return n === 2 ? (rel === 0 ? 'bottom' : 'top') : ['bottom', 'right', 'top', 'left'][rel]; }

  /* ---------- sizes (same formula as the classic table) ---------- */
  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.19, h * 0.088, 110); else cw = Math.min(h * 0.135, w * 0.085, 124);
    if (cur && cur.n === 4) cw *= h > w ? 0.86 : 0.94;
    cw = Math.max(cw, 46);
    var av = Math.max(52, Math.min(h > w ? w * 0.16 : Math.min(w, h) * 0.12, 96));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px');
    root.setProperty('--side-w', cur && cur.n === 4 && w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats + won stacks ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="m5-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board');
    board.querySelectorAll('.seat, .pile, .m5x').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .m5x').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < cur.n; seat++) {
      var rel = relOf(seat), pos = posOf(rel, cur.n), p = cur.players[seat], col = AVATAR_COLORS[seat % 4];
      var root = document.createElement('div'); root.className = 'seat m5x ' + pos;
      var hand = null;
      if (rel !== 0) { hand = document.createElement('div'); hand.className = 'opp-fan'; root.appendChild(hand); }
      var plate = document.createElement('div');
      plate.className = 'pavatar team0' + (rel !== 0 ? ' giftable' : '');
      if (rel !== 0) plate.onclick = giftClick(seat);
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span><span class="pgifts"></span>';
      root.appendChild(plate);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name; root.appendChild(nm);
      board.appendChild(root);
      var won = document.createElement('div'); won.className = 'm5-won m5x at-' + pos; won.dataset.pile = seat; board.appendChild(won);
      seats[rel] = { root: root, plate: plate, hand: hand, won: won, seat: seat, pos: pos };
    }
    var hud = document.querySelector('#game .hud');
    var sb = document.createElement('div'); sb.className = 'm5-sb m5x'; sb.id = 'm5Sb';
    hud.insertBefore(sb, hud.querySelector('.hud-right'));
    var hz = document.querySelector('#game .hand-zone');
    var act = document.createElement('div'); act.className = 'm5-actions m5x'; act.id = 'm5Actions';
    hz.insertBefore(act, $('myHand'));
    var rules = document.createElement('button'); rules.className = 'icon-btn m5-rules m5x'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('m5Name') + '</h2><div class="rules">' + t('m5RulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
    if (cur.rule === 'tarbeg') {
      var tb = document.createElement('button'); tb.type = 'button'; tb.className = 'm5-tarbeg m5x'; tb.id = 'm5Tarbeg';
      tb.setAttribute('aria-label', t('m5TarbegBtn'));
      tb.innerHTML = '<img alt="" src="assets/ui/tarbeg.png" draggable="false"><span class="m5-tb-ban" dir="ltr"></span>';
      tb.addEventListener('pointerdown', onTarbeg);
      $('game').appendChild(tb);
    }
  }

  /* ---------- "Tarbeg" mode: a button anyone can press at any time ---------- */
  var banUntil = 0, banTimer = 0, tbLock = false;
  function onTarbeg(e) {
    e.preventDefault(); e.stopPropagation();
    if (!active() || !cur || cur.phase !== 'play' || e.button > 0) return;
    var b = $('m5Tarbeg');
    if (banUntil > performance.now()) { b.classList.remove('m5-no'); void b.offsetWidth; b.classList.add('m5-no'); Sfx.click(); return; }
    if (tbLock) return;
    tbLock = true; setTimeout(function () { tbLock = false; }, 700);
    b.classList.remove('m5-press'); void b.offsetWidth; b.classList.add('m5-press');
    if (session.localTarbeg) session.localTarbeg(cur.seq);
  }
  // whenever someone presses Tarbeg, everybody sees the word slam onto the table and hears the slap
  function tarbegWord(wrong) {
    var w = document.createElement('div');
    w.className = 'm5-tb-word' + (wrong ? ' wrong' : '');
    w.textContent = t('m5TarbegBtn') + '!';
    $('fx').appendChild(w);
    Sfx.slap();
    var tbl = document.querySelector('#game .table-oval');
    if (tbl) { tbl.classList.remove('m5-slam'); void tbl.offsetWidth; tbl.classList.add('m5-slam'); setTimeout(function () { tbl.classList.remove('m5-slam'); }, 400); }
    setTimeout(function () { w.remove(); }, 1300);
  }
  function updateTarbeg() {
    var b = $('m5Tarbeg'); if (!b) { clearInterval(banTimer); banTimer = 0; return; }
    var left = Math.max(0, banUntil - performance.now()), s = Math.ceil(left / 1000);
    b.classList.toggle('banned', left > 0);
    b.querySelector('.m5-tb-ban').textContent = left > 0 ? '🚫 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '';
    if (!left && banTimer) { clearInterval(banTimer); banTimer = 0; }
  }

  // a face-up stack: the last few cards slightly offset, the top one straight; count (+ points) badge
  function stackHtml(ids, opt) {
    opt = opt || {};
    if (!ids.length) return opt.placeholder ? '<div class="m5-ph">' + opt.placeholder + '</div>' : '';
    var show = ids.slice(-4), base = ids.length - show.length;
    var top = rk(ids[ids.length - 1]), run = 0;
    for (var i = ids.length - 1; i >= 0 && rk(ids[i]) === top; i--) run++;
    return show.map(function (id, k) {
      var idx = base + k, depth = show.length - 1 - k;
      return '<div class="card' + (idx >= ids.length - run ? ' run' : '') + '" data-cid="' + id + '" style="--rot:' + (depth ? rot(id) * 2 : 0) + 'deg;--dx:' + (-depth * 3) + 'px;--dy:' + (depth * 2) + 'px;z-index:' + (k + 1) + '"><img alt="" src="' + Cards.url(id) + '"></div>';
    }).join('') + '<span class="m5-cnt">' + ids.length + (opt.points !== undefined ? ' · ' + t('m5Live', { n: opt.points }) : '') + '</span>';
  }

  /* ---------- render ---------- */
  function render(v) {
    sizeCards();
    $('m5Sb').innerHTML = '<div class="m5-sbr"><b>' + t('m5Round', { n: v.round }) + (v.maxRounds ? ' / ' + v.maxRounds : ' · ' + v.endAt) + '</b><small>' + t('m5Starts', { name: v.starter === v.mySeat ? t('you') : v.players[v.starter].name }) + '</small></div>' +
      v.players.map(function (p, i) {
        return '<span class="m5-sc' + (i === v.mySeat ? ' me' : '') + (i === v.turn && v.phase === 'play' ? ' turn' : '') + '"><i>' + (i === v.mySeat ? t('you') : esc(p.name)) + '</i><b dir="ltr">' + p.total + '</b></span>';
      }).join('');

    var deck = $('deck');
    deck.querySelectorAll('img').forEach(function (i) { i.remove(); });
    for (var l = 0; l < Math.min(3, Math.ceil(v.deckCount / 6)); l++) { var im = document.createElement('img'); im.src = Cards.back; im.alt = ''; deck.insertBefore(im, $('deckCount')); }
    deck.classList.toggle('empty', v.deckCount === 0);
    $('deckCount').textContent = v.deckCount;

    $('tableCards').innerHTML = '<div class="m5-stack" id="m5Stack">' + stackHtml(v.table) + '</div>';

    $('myHand').innerHTML = v.hand.map(function (id) { return '<div class="card" data-cid="' + id + '" data-face="1"><img alt="" src="' + Cards.url(id) + '"></div>'; }).join('');
    var hc = $('myHand').querySelectorAll('.card'), hn = hc.length;
    hc.forEach(function (el, i) { var off = i - (hn - 1) / 2; el.style.setProperty('--rot', (off * 9) + 'deg'); el.style.setProperty('--arc', (off * off * 6) + '%'); });

    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat];
      if (se.hand) {
        var h = '';
        for (var k = 0; k < p.handCount; k++) h += '<div class="card" style="--f:' + (k - (p.handCount - 1) / 2) + '"><img alt="" src="' + Cards.back + '"></div>';
        se.hand.innerHTML = h;
      }
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      se.root.classList.toggle('starter', v.starter === se.seat);
      se.won.innerHTML = stackHtml(p.pile, { points: p.live, placeholder: se.seat === v.mySeat ? t('m5PutHere') : '' });
      se.won.classList.toggle('empty', !p.pile.length);
    }
    banUntil = v.banLeft > 0 ? performance.now() + v.banLeft : 0;
    if (banUntil && !banTimer) banTimer = setInterval(updateTarbeg, 500);
    updateTarbeg();
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && v.phase === 'play' && v.turn === v.mySeat);
    tickTimer();
    renderSelection();
  }

  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting; }

  function renderSelection() {
    if (!cur || !$('m5Actions')) return;
    var mine = myTurn(), tg = sel ? M50.targetsInView(cur, sel) : [], own = !!sel && M50.ownInView(cur, sel);
    document.querySelectorAll('#myHand .card').forEach(function (el) {
      el.classList.toggle('playable', mine); el.classList.toggle('sel', el.dataset.cid === sel); el.classList.toggle('dim', !!sel && el.dataset.cid !== sel);
    });
    document.querySelectorAll('#game .target').forEach(function (el) { el.classList.remove('target'); });
    tg.concat(own ? [cur.mySeat] : []).forEach(function (x) {
      var el = x === 'table' ? $('m5Stack') : document.querySelector('#board .m5-won[data-pile="' + x + '"]');
      if (el) el.classList.add('target');
    });
    var hint = $('hint');
    hint.classList.toggle('me', mine);
    if (cur.phase !== 'play') hint.textContent = '';
    else if (!mine) hint.textContent = cur.turn === cur.mySeat ? '' : t('turnOf', { name: cur.players[cur.turn].name });
    else if (!sel) hint.textContent = t('m5PickCard');
    else if (!tg.length) hint.textContent = own ? t('m5DropOrOwn') : t('m5TapDrop');
    else if (own) hint.textContent = t('m5TakeOrOwn');
    else if (tg.length === 1) hint.textContent = t('m5MustTake', { what: tg[0] === 'table' ? t('m5FromTable') : t('m5FromPlayer', { name: cur.players[tg[0]].name }) });
    else hint.textContent = t('m5ChooseTarget');

    var sp = mine ? M50.specialsInView(cur) : { pairs: [], triples: [] };
    $('m5Actions').innerHTML = sp.pairs.map(function (r) { return '<button class="btn small m5-act pair" data-pair="' + r + '">' + t('m5LayPair', { r: r }) + '</button>'; }).join('') +
      sp.triples.map(function (r) { return '<button class="btn small m5-act triple" data-triple="' + r + '">⚡ ' + t('m5Triple', { r: r }) + '</button>'; }).join('');
    $('m5Actions').querySelectorAll('[data-pair]').forEach(function (b) { b.onclick = function () { Sfx.click(); commit({ type: 'pair', rank: +b.dataset.pair }); }; });
    $('m5Actions').querySelectorAll('[data-triple]').forEach(function (b) { b.onclick = function () { Sfx.click(); openTriple(+b.dataset.triple); }; });
  }

  /* ---------- input ---------- */
  function onHand(id) {
    if (!myTurn()) return;
    if (sel === id) {
      // tapping the selected card again (double tap) throws it onto the table; taking is done by tapping the stack
      var tg = M50.targetsInView(cur, id);
      if (!tg.length) commit({ type: 'play', card: id, target: null });
      else { var h = $('hint'); h.classList.remove('m5-nudge'); void h.offsetWidth; h.classList.add('m5-nudge'); Sfx.click(); } // taking is forced: tap the glowing stack
      return;
    }
    sel = id; Sfx.click(); renderSelection();
  }
  function onTarget(target) {
    if (!myTurn() || !sel) return;
    var okOwn = target === cur.mySeat && M50.ownInView(cur, sel);
    if (!okOwn && !M50.targetsInView(cur, sel).some(function (x) { return String(x) === String(target); })) return;
    commit({ type: 'play', card: sel, target: target });
  }
  function commit(mv) {
    waiting = true; sel = null; renderSelection();
    session.localPlay(mv);
    setTimeout(function () { if (waiting) { waiting = false; renderSelection(); } }, 5000);
  }
  function openTriple(r) {
    var v = cur, items = [];
    v.players.forEach(function (p, i) {
      if (i === v.mySeat) return;
      var sum = p.pile.reduce(function (a, id) { return a + pts(id); }, 0);
      items.push('<button class="m5-pick" data-t="' + i + '"><span class="m5-av">' + esc((p.name || '?').charAt(0).toUpperCase()) + '</span><span><b>' + esc(p.name) + '</b><small>' + t('m5PickInfo', { n: p.pile.length, p: sum }) + '</small></span></button>');
    });
    var tsum = v.table.reduce(function (a, id) { return a + pts(id); }, 0);
    items.push('<button class="m5-pick" data-t="table"><span class="m5-av">🂠</span><span><b>' + t('m5TableCards') + '</b><small>' + t('m5PickInfo', { n: v.table.length, p: tsum }) + '</small></span></button>');
    Modal.open('<h2>⚡ ' + t('m5TripleTitle') + '</h2><p class="sheet-note">' + t('m5TripleNote', { r: r }) + '</p><div class="m5-picks">' + items.join('') + '</div>', {
      onMount: function (sh) {
        sh.querySelectorAll('[data-t]').forEach(function (b) {
          b.onclick = function () { var tt = b.dataset.t === 'table' ? 'table' : +b.dataset.t; Modal.close(); if (myTurn()) commit({ type: 'triple', rank: r, target: tt }); };
        });
      }
    });
  }

  /* ---------- emotes & gifts (same look as the classic game) ---------- */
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
      if (gives && mine) { // a gift box: coins for the receiver (each device credits only itself)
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
  // Taking cards from another player: an automatic laughing emote pops on the taker's profile picture (+ laugh).
  function laughOn(seat) {
    var se = cur && seats[relOf(seat)]; if (!se) return;
    var r = plateRect(seat); if (!r || !r.width) return;
    var a = Social.animById('haha'), size = r.width * 1.25;
    var b = document.createElement('div');
    b.className = 'emote-sticker anim m5-laugh';
    b.innerHTML = a ? '<i class="emote-sprite" style="' + Social.spriteStyle(a, a.loops) + ' forwards"></i>' : '<span>😂</span>';
    b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + r.height / 2) + 'px'; b.style.setProperty('--s', size + 'px');
    $('fx').appendChild(b);
    se.plate.classList.remove('m5-laughing'); void se.plate.offsetWidth; se.plate.classList.add('m5-laughing');
    Sfx.laugh();
    var life = a ? Math.max(1900, a.dur * a.loops * 1000 + 200) : 1900;
    setTimeout(function () { b.classList.add('out'); se.plate.classList.remove('m5-laughing'); }, life);
    setTimeout(function () { b.remove(); }, life + 400);
  }
  // the classic emote panel is reused; while -50 runs, picking an emote sends it through this session
  function onEmotePick(ev) {
    if (!active()) return;
    var b = ev.target.closest('#emoteGrid button[data-e]');
    if (!b || b.dataset.locked || b.dataset.shop) return; // locked ones keep opening the shop
    ev.stopPropagation(); ev.preventDefault();
    if (emoteCd) return;
    emoteCd = true;
    var btn = $('btnEmoji'), ms = Session.EMOTE_MS;
    btn.style.setProperty('--cd', ms + 'ms'); btn.classList.remove('cooling'); void btn.offsetWidth; btn.classList.add('cooling');
    setTimeout(function () { emoteCd = false; btn.classList.remove('cooling'); }, ms);
    $('emojiBar').classList.remove('open');
    session.localEmoji(b.dataset.e);
  }

  /* ---------- animation (FLIP) ---------- */
  function snapshot() { var m = new Map(); document.querySelectorAll('#game [data-cid]').forEach(function (el) { m.set(el.dataset.cid, rectOf(el)); }); return m; }
  function seatOrigin(seat) {
    var se = cur && seats[relOf(seat)]; if (!se) return null;
    if (se.pos === 'bottom') { var h = rectOf($('myHand')); return { left: h.left + h.width / 2 - 30, top: h.top, width: 60, height: 84 }; }
    var r = rectOf(se.hand && se.hand.firstChild ? se.hand : se.plate), cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80, w = cw * .56;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * .7, width: w, height: w * 1.4 };
  }
  function flip(el, from, delay) {
    var to = rectOf(el); if (!from || !to.width) return 0;
    var dx = from.left - to.left, dy = from.top - to.top, s = (from.width || to.width) / to.width;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return 0;
    el.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' }, { transform: 'none' }],
      { duration: 480, delay: delay || 0, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'backwards' });
    return (delay || 0) + 480;
  }
  function animate(before, v) {
    var ev = v.events || [], origin = {}, maxEnd = 0, dealt = 0, deckR = rectOf($('deck'));
    var fresh = ev.some(function (e) { return e.type === 'roundStart'; });
    ev.forEach(function (e) {
      if (e.type === 'drop' || e.type === 'take' || e.type === 'stack') origin[e.card] = before.get(e.card) || seatOrigin(e.seat);
      if (e.type === 'pair' || e.type === 'triple') (e.cards || []).forEach(function (id) { origin[id] = before.get(id) || seatOrigin(e.seat); });
    });
    document.querySelectorAll('#game [data-cid]').forEach(function (el) {
      var id = el.dataset.cid, from = origin[id] || before.get(id);
      if (!from) {
        // only dealt cards come from the deck: my new hand, or the table at the start of a round. A card that just becomes
        // visible under a stack (the ones below were hidden) simply appears — it used to fly in for no reason.
        var dealtCard = el.closest('#myHand') || (fresh && el.closest('#m5Stack'));
        if (!dealtCard) return;
        maxEnd = Math.max(maxEnd, flip(el, deckR.width ? deckR : null, dealt * 70)); if (dealt < 14) Sfx.deal(dealt); dealt++; return;
      }
      maxEnd = Math.max(maxEnd, flip(el, from, 0));
    });
    return maxEnd;
  }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small';
    void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1550);
  }
  function floatPts(seat, n) {
    var se = cur && seats[relOf(seat)]; if (!se) return;
    var r = rectOf(se.won), f = document.createElement('div'); f.className = 'm5-float'; f.textContent = '+' + n;
    f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + r.height / 2) + 'px';
    document.body.appendChild(f); setTimeout(function () { f.remove(); }, 1400);
  }

  /* ---------- capture animation ----------
     The played card leaves the hand, stops beside the stack it takes from, pulls the cards in one by one,
     then the whole bundle flies to the capturer's own stack. */
  function ghost(id, r, z) {
    var g = document.createElement('div');
    g.className = 'card-ghost';
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.transformOrigin = '0 0';
    g.style.transform = 'translate(' + r.left + 'px,' + r.top + 'px)'; g.style.zIndex = z || 1;
    g.innerHTML = '<img alt="" src="' + Cards.url(id) + '">';
    g._at = r;
    $('fx').appendChild(g);
    return g;
  }
  function glide(g, to, dur) {
    var base = parseFloat(g.style.width) || to.width, from = g._at;
    var a = g.animate([
      { transform: 'translate(' + from.left + 'px,' + from.top + 'px) scale(' + (from.width / base) + ')' },
      { transform: 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + (to.width / base) + ')' }
    ], { duration: dur, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'forwards' });
    g._at = to;
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]);
  }
  async function takePrelude(e, v) {
    var src = e.seat === v.mySeat ? document.querySelector('#myHand [data-cid="' + e.card + '"]') : null;
    var from = src ? rectOf(src) : seatOrigin(e.seat);
    var tgtEl = e.from === 'table' ? $('m5Stack') : (seats[relOf(e.from)] || {}).won;
    var destEl = (seats[relOf(e.seat)] || {}).won;
    if (!from || !tgtEl || !destEl || document.hidden) return null;
    if (src) src.style.visibility = 'hidden';
    var tr = rectOf(tgtEl.querySelector('.card:last-of-type') || tgtEl);
    var side = (tr.left + tr.width / 2) > innerWidth / 2 ? -1 : 1; // stop beside the stack, on the side facing the middle
    var spot = { left: tr.left + side * (tr.width * 0.85 + 12), top: tr.top - 6, width: tr.width, height: tr.height };
    spot.left = Math.max(6, Math.min(innerWidth - spot.width - 6, spot.left));
    var played = ghost(e.card, from, 20);
    Sfx.play();
    await glide(played, spot, 440);
    var bundle = [played], ids = e.cards.slice().reverse(); // the top card first
    for (var i = 0; i < ids.length; i++) {
      var el = tgtEl.querySelector('[data-cid="' + ids[i] + '"]');
      var r = el ? rectOf(el) : tr;
      if (el) el.style.visibility = 'hidden';
      var gi = ghost(ids[i], r, 19 - i);
      Sfx.capture();
      await glide(gi, { left: spot.left - (i + 1) * 4, top: spot.top + (i + 1) * 3, width: spot.width, height: spot.height }, 300);
      bundle.push(gi);
      await wait(70);
    }
    await wait(180);
    var d = rectOf(destEl), dest = { left: d.left, top: d.top, width: d.width || spot.width * .78, height: d.height || spot.height * .78 };
    await Promise.all(bundle.map(function (g, k) { return wait(k * 40).then(function () { return glide(g, dest, 460); }); }));
    setTimeout(function () { bundle.forEach(function (g) { g.remove(); }); }, 60);
    return dest;
  }

  // cards fly from their stacks (table / players' piles) straight onto a player's pile, one after the other
  async function movePrelude(parts, destSeat) {
    var destEl = (seats[relOf(destSeat)] || {}).won;
    if (!destEl || document.hidden) return null;
    var d = rectOf(destEl), all = [], k = 0;
    parts.forEach(function (pt) {
      var srcEl = pt.from === 'table' ? $('m5Stack') : (seats[relOf(pt.from)] || {}).won;
      if (!srcEl) return;
      var topR = rectOf(srcEl.querySelector('.card:last-of-type') || srcEl);
      pt.cards.slice().reverse().forEach(function (id) {
        var el = srcEl.querySelector('[data-cid="' + id + '"]'), r = el ? rectOf(el) : topR;
        if (!r.width) return;
        if (el) el.style.visibility = 'hidden';
        all.push({ g: ghost(id, r, 30 - k), k: k++ });
      });
    });
    if (!all.length) return null;
    var dest = { left: d.left, top: d.top, width: d.width || all[0].g._at.width * .78, height: d.height || all[0].g._at.height * .78 };
    await Promise.all(all.map(function (x) {
      return wait(x.k * 160).then(function () { Sfx.capture(); return glide(x.g, dest, 560); });
    }));
    setTimeout(function () { all.forEach(function (x) { x.g.remove(); }); }, 60);
    return dest;
  }

  /* ---------- three of a kind (special ability) ----------
     The three cards show face up side by side and glow for a second, then stand on top of the stack they take,
     gather all its cards, and everything goes back to the player's own exposed pile. */
  async function triplePrelude(e, v) {
    var tgtEl = e.from === 'table' ? $('m5Stack') : (seats[relOf(e.from)] || {}).won;
    var destEl = (seats[relOf(e.seat)] || {}).won;
    if (!tgtEl || !destEl || document.hidden) return null;
    var cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 80;
    var w = cw * 1.05, h = w * 1.4, gap = 10;
    // 1) the three cards come out of the hand and line up, face up, in the middle
    var x0 = innerWidth / 2 - (3 * w + 2 * gap) / 2, y0 = innerHeight * 0.42 - h / 2;
    var three = e.cards.map(function (id, i) {
      var src = e.seat === v.mySeat ? document.querySelector('#myHand [data-cid="' + id + '"]') : null;
      var from = src ? rectOf(src) : seatOrigin(e.seat);
      if (src) src.style.visibility = 'hidden';
      return ghost(id, from, 40 + i);
    });
    Sfx.whoosh();
    await Promise.all(three.map(function (g, i) { return wait(i * 90).then(function () { return glide(g, { left: x0 + i * (w + gap), top: y0, width: w, height: h }, 480); }); }));
    // 2) they glow for a second
    three.forEach(function (g) { g.classList.add('m5-glow'); });
    Sfx.reward();
    await wait(1000);
    // 3) they stand on top of the stack to take
    var tr = rectOf(tgtEl.querySelector('.card:last-of-type') || tgtEl), sw = tr.width || cw * .78, sh = tr.height || sw * 1.4;
    var top = { left: tr.left + (tr.width - sw) / 2, top: tr.top - sh * .35, width: sw, height: sh };
    await Promise.all(three.map(function (g, i) { return wait(i * 70).then(function () { return glide(g, { left: top.left + (i - 1) * 12, top: top.top - i * 3, width: sw, height: sh }, 460, (i - 1) * 8); }); }));
    // 4) the stack's cards are gathered under them, one after the other
    var bundle = three.slice(), ids = e.took.slice().reverse(), shown = 0;
    for (var k = 0; k < ids.length; k++) {
      var el = tgtEl.querySelector('[data-cid="' + ids[k] + '"]');
      if (el) el.style.visibility = 'hidden';
      if (shown >= 8 && !el) continue; // a long pile: no need to fly every hidden card
      var gi = ghost(ids[k], el ? rectOf(el) : tr, 30 - shown);
      bundle.push(gi); shown++;
      Sfx.capture();
      await glide(gi, { left: top.left + (Math.random() * 10 - 5), top: top.top + 6 + shown * 2, width: sw, height: sh }, 240);
    }
    tgtEl.querySelectorAll('.card, .m5-cnt').forEach(function (x) { x.style.visibility = 'hidden'; });
    three.forEach(function (g) { g.classList.remove('m5-glow'); });
    await wait(200);
    // 5) everything goes back to the player's own exposed pile
    var d = rectOf(destEl), dest = { left: d.left, top: d.top, width: d.width || sw * .78, height: d.height || sh * .78 };
    await Promise.all(bundle.map(function (g, i) { return wait(i * 35).then(function () { return glide(g, dest, 520); }); }));
    Sfx.capture();
    setTimeout(function () { bundle.forEach(function (g) { g.remove(); }); }, 60);
    return dest;
  }

  /* ---------- views ---------- */
  function push(v) { if (v && v.variant === 'm50') { queue.push(v); if (!busy) pump(); } }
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
    var played = ev.filter(function (e) { return e.type === 'drop' || e.type === 'take' || e.type === 'stack'; })[0];
    if (played && played.seat !== v.mySeat && Cards.ready) await Cards.ready(played.card, 700);
    if (ev.some(function (e) { return e.type === 'roundStart'; })) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; });
    }
    Social.setRoomSkin(v.skin || null);
    var first = !cur || cur.n !== v.n || cur.mySeat !== v.mySeat;
    var take = ev.filter(function (e) { return e.type === 'take'; })[0], landed = null;
    if (!first && take) landed = await takePrelude(take, v);
    var tri = ev.filter(function (e) { return e.type === 'triple'; })[0], triAt = null;
    if (!first && tri && active()) triAt = await triplePrelude(tri, v);
    // base rule: the table's cards of the victim's new top value go onto the victim's pile
    var feeds = ev.filter(function (e) { return e.type === 'feed'; }), fedAt = [];
    for (var fi = 0; fi < feeds.length && !first && active(); fi++) {
      await wait(fi ? 120 : 200);
      fedAt.push(await movePrelude([{ from: feeds[fi].from, cards: feeds[fi].cards }], feeds[fi].to));
    }
    // "Tarbeg": the presser laughs and every matching card flies to them
    var tb = ev.filter(function (e) { return e.type === 'tarbeg'; })[0], tbAt = null;
    if (!first && tb && active()) {
      var tbN = tb.parts.reduce(function (a, p) { return a + p.cards.length; }, 0);
      banner('🔔 ' + t('m5TarbegDone', { name: tb.seat === v.mySeat ? t('you') : v.players[tb.seat].name, n: tbN }));
      tarbegWord(); setTimeout(function () { laughOn(tb.seat); }, 350);
      tbAt = await movePrelude(tb.parts, tb.seat);
    }
    if (!active()) return;
    var before = first ? new Map() : snapshot();
    if (landed) [take.card].concat(take.cards).forEach(function (id) { before.set(id, landed); }); // already flew there
    if (triAt) tri.cards.concat(tri.took).forEach(function (id) { before.set(id, triAt); });
    fedAt.forEach(function (at, k) { if (at) feeds[k].cards.forEach(function (id) { before.set(id, at); }); });
    if (tbAt) tb.parts.forEach(function (p) { p.cards.forEach(function (id) { before.set(id, tbAt); }); });
    // a Tarbeg between turns must not wipe the card the player is choosing
    var onlyTb = ev.length && ev.every(function (e) { return e.type === 'tarbeg' || e.type === 'tarbegFail'; });
    var keepSel = onlyTb && sel && v.hand.indexOf(sel) >= 0 ? sel : null;
    cur = v; waiting = onlyTb ? waiting : false; sel = keepSel;
    if (first) buildSeats();
    render(v);
    var dur = animate(before, v);
    ev.forEach(function (e) {
      var who = e.seat === v.mySeat ? t('you') : (v.players[e.seat] || {}).name;
      if (e.type === 'drop') Sfx.play();
      if (e.type === 'stack') { Sfx.play(); setTimeout(function () { floatPts(e.seat, pts(e.card)); }, 400); }
      if (e.type === 'take') {
        var gain = pts(e.card) + e.cards.reduce(function (a, id) { return a + pts(id); }, 0);
        setTimeout(function () { if (!landed) Sfx.capture(); floatPts(e.seat, gain); }, landed ? 150 : 400);
        if (e.from !== 'table' && e.from !== e.seat) setTimeout(function () { laughOn(e.seat); }, landed ? 100 : 500);
        if (e.from !== 'table') banner(t('m5TookFrom', { name: who, from: e.from === v.mySeat ? t('youObj') : v.players[e.from].name, n: e.cards.length }));
      }
      if (e.type === 'feed') setTimeout(function () { floatPts(e.to, e.cards.reduce(function (a, id) { return a + pts(id); }, 0)); }, 200);
      if (e.type === 'tarbeg') setTimeout(function () { floatPts(e.seat, e.parts.reduce(function (a, p) { return a + p.cards.reduce(function (b, id) { return b + pts(id); }, 0); }, 0)); }, 150);
      if (e.type === 'tarbegFail') {
        tarbegWord(true);
        setTimeout(function () { banner('🚫 ' + t('m5TarbegFail', { name: who })); Sfx.lose(); }, 650);
        var fs = seats[relOf(e.seat)];
        if (fs) { fs.plate.classList.remove('m5-laughing'); void fs.plate.offsetWidth; fs.plate.classList.add('m5-laughing'); setTimeout(function () { fs.plate.classList.remove('m5-laughing'); }, 1200); }
      }
      if (e.type === 'pair') { banner(t('m5PairDone', { name: who })); Sfx.pop(); setTimeout(function () { floatPts(e.seat, e.cards.reduce(function (a, id) { return a + pts(id); }, 0)); }, 400); }
      if (e.type === 'triple') {
        banner('⚡ ' + t('m5TripleDone', { name: who, from: e.from === 'table' ? t('m5FromTable') : (e.from === v.mySeat ? t('youObj') : v.players[e.from].name) }));
        if (!triAt) { Sfx.whoosh(); setTimeout(function () { Sfx.capture(); }, 350); } // (the animation has its own sounds) no chkobba sound in -50
        setTimeout(function () { floatPts(e.seat, e.cards.concat(e.took).reduce(function (a, id) { return a + pts(id); }, 0)); }, 450);
      }
    });
    await wait(Math.min(dur + 150, 1700));
    if (!active()) return;
    if (v.phase === 'roundEnd' || v.phase === 'matchEnd') { await wait(400); showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat && !onlyTb) Sfx.turn();
  }

  function tickTimer() {
    cancelAnimationFrame(raf);
    var bar = $('turnBar');
    if (!deadline) return;
    (function loop() {
      if (!active()) return;
      var left = Math.max(0, deadline - performance.now()), p = Math.min(1, left / Session.TURN_MS);
      bar.style.setProperty('--p', (p * 100).toFixed(1) + '%'); bar.classList.toggle('low', left < 3000);
      if (left > 0) raf = requestAnimationFrame(loop);
    })();
  }

  /* ---------- results ---------- */
  function nameOf(v, i) { return i === v.mySeat ? t('you') : esc(v.players[i].name); }
  // small picture in the score lists: account photo (Google / Discord) or the coloured letter
  function faceOf(v, i) {
    var p = v.players[i], col = AVATAR_COLORS[i % 4];
    return '<i class="sc-av" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p).replace('class="m5-photo"', '') + '</i>';
  }
  function resultTable(v, res) {
    return '<table class="m5-res"><thead><tr><th></th><th>' + t('m5ColCards') + '</th><th>' + t('m5ColPts') + '</th><th>' + t('m5ColPen') + '</th><th>' + t('m5ColRound') + '</th><th>' + t('m5ColTotal') + '</th></tr></thead><tbody>' +
      res.rows.map(function (r, i) {
        return '<tr class="' + (i === v.mySeat ? 'me' : '') + '"><td>' + faceOf(v, i) + nameOf(v, i) + (i === res.starter ? ' <span class="m5-start">▶</span>' : '') + '</td>' +
          '<td>' + r.cards + (r.cards ? ' <small dir="ltr">(' + r.low + '×5 · ' + r.high + '×10)</small>' : '') + '</td>' +
          '<td>' + r.pts + '</td><td class="' + (r.pen ? 'pen' : '') + '" dir="ltr">' + (r.pen || '—') + '</td>' +
          '<td><b dir="ltr">' + (r.round > 0 ? '+' : '') + r.round + '</b></td><td><b dir="ltr">' + r.total + '</b></td></tr>';
      }).join('') + '</tbody></table>';
  }
  function showResult(v) {
    var res = v.roundResult; if (!res) return;
    if (trackedSeq !== v.seq) { trackedSeq = v.seq; Social.Missions.track('m50'); if (v.phase === 'matchEnd' && v.winners.indexOf(v.mySeat) >= 0) Social.Missions.track('win'); } // daily tasks
    var html, end = v.phase === 'matchEnd';
    if (!end) {
      html = '<h2 class="result-title">' + t('m5RoundOver', { n: res.round }) + '</h2>' + resultTable(v, res) +
        (res.left.length ? '<p class="sheet-note">' + t('m5LeftOnTable', { n: res.left.length }) + '</p>' : '') +
        '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="m5Next">' + t('next') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
        '<button class="btn ghost" id="m5Menu">' + t('menu') + '</button></div>';
      if (res.rows.some(function (r) { return r.pen; })) Sfx.laugh(); else Sfx.coin();
    } else {
      var won = v.winners.indexOf(v.mySeat) >= 0;
      if (won) Sfx.win(); else Sfx.lose();
      var order = v.players.map(function (p, i) { return i; }).sort(function (a, b) { return v.players[b].total - v.players[a].total; }); // highest first
      var hist = v.history || [];
      html = '<h2 class="result-title">' + (won ? t('m5YouWin') : t('m5Winner', { name: v.winners.map(function (i) { return v.players[i].name; }).join(' & ') })) + '</h2>' +
        '<p class="sheet-note">' + (res.by200 ? t('m5End200', { goal: v.endAt, n: hist.length }) : t('m5EndNote', { n: hist.length, goal: v.endAt, max: v.maxRounds })) +
        ' · <b class="m5-wincoins">' + t('m5WinCoins', { n: WIN_COINS }) + '</b></p>' + resultTable(v, res) +
        '<div class="m5-final">' + order.map(function (i, k) {
          var w = v.winners.indexOf(i) >= 0;
          return '<div class="m5-frow' + (w ? ' win' : '') + (i === v.mySeat ? ' me' : '') + '"><span class="m5-rank">' + (w ? '🏆' : (k + 1)) + '</span>' + faceOf(v, i) + '<b>' + nameOf(v, i) + '</b><span class="m5-ftotal">' + v.players[i].total + '</span></div>';
        }).join('') + '</div>' +
        '<details class="m5-break"><summary>' + t('m5Breakdown') + '</summary><table class="m5-res"><thead><tr><th>' + t('m5ColRoundN') + '</th>' +
          v.players.map(function (p, i) { return '<th>' + nameOf(v, i) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          hist.map(function (h) { return '<tr><td>' + h.round + '</td>' + h.rows.map(function (r) { return '<td>' + r.pts + (r.pen ? ' <span class="pen" dir="ltr">' + r.pen + '</span>' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></details>' +
        '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="m5Next">' + t('playAgain') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
        '<button class="btn ghost" id="m5Menu">' + t('menu') + '</button></div>';
      Social.Stats.add('matches');
      // the winner gets 10 coins; every device pays only its own player, once per match
      if (won && paidSeq !== v.seq && !window.OFFLINE_ROOM) {
        paidSeq = v.seq;
        setTimeout(function () {
          Social.Wallet.add(WIN_COINS, 'm50win'); Sfx.coin();
          if (window.App) App.toast('🪙 +' + WIN_COINS);
        }, 1200);
      }
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-m50',
      onMount: function (sh) {
        var n = sh.querySelector('#m5Next'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#m5Menu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('myHand').addEventListener('pointerdown', function (e) { if (!active() || e.button > 0) return; var c = e.target.closest('.card'); if (c && c.dataset.cid) onHand(c.dataset.cid); });
    // capture phase on the document: the classic table code also listens on the table cards and stops the tap there,
    // which made only the little number badge under the stack react. Handling it first fixes the whole card.
    document.addEventListener('pointerdown', function (e) {
      if (!active() || e.button > 0 || !e.target.closest) return;
      if (e.target.closest('#m5Stack.target')) { e.stopPropagation(); onTarget('table'); return; }
      var w = e.target.closest('#board .m5-won.target'); if (w) { e.stopPropagation(); onTarget(+w.dataset.pile); }
    }, true);
    $('emojiBar').addEventListener('click', onEmotePick, true);
    // YouTube music (5 coins, everyone in the room hears it): the classic handler is detached during -50, so take the tap first
    $('btnMusic').addEventListener('click', function (e) {
      if (!active() || !session) return;
      e.stopImmediatePropagation(); Sfx.unlock(); Sfx.click();
      Social.openMusicSheet(function (id) { if (session) session.localMusic(id); });
    }, true);
    window.addEventListener('resize', function () { if (active() && cur) render(cur); });
  }

  var M50UI = {
    attach: function (s, o) {
      wire();
      M50UI.detach();
      if (window.GameUI) GameUI.detach();
      if (window.CheatUI) CheatUI.detach();
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; sel = null;
      $('game').classList.add('mode-m50');
      $('board').querySelectorAll('.seat, .pile, .m5x').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount); // number of spectators (the eye)
      s.on('music', function (seat, id) { if (!cur) return; var p = cur.players[seat]; Social.Jukebox.play(id, p ? p.name : '?', seat === cur.mySeat); });
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-m50')) return;
      session = null; cur = null; queue = []; deadline = 0; cancelAnimationFrame(raf);
      clearInterval(banTimer); banTimer = 0; banUntil = 0;
      document.querySelectorAll('#game .m5x').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-m50');
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Social.Jukebox.stop();
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.M50UI = M50UI;
})();
