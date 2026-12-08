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
    $('m5Sb').innerHTML = '<div class="m5-sbr"><b>' + t('m5Round', { n: v.round }) + '</b><small>' + t('m5Starts', { name: v.starter === v.mySeat ? t('you') : v.players[v.starter].name }) + '</small></div>' +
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
      var tg = M50.targetsInView(cur, id), own = M50.ownInView(cur, id);
      if (!tg.length) commit({ type: 'play', card: id, target: null });            // nothing to take: onto the table
      else if (tg.length === 1 && !own) commit({ type: 'play', card: id, target: tg[0] }); // one forced capture
      return;                                                                      // otherwise: tap a glowing stack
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
    var gives = Social.GIFTS[g].gives, mine = to === cur.mySeat, sender = cur.players[from] ? cur.players[from].name : '';
    Social.fly(g, plateRect(from), plateRect(to), function () {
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
    ev.forEach(function (e) {
      if (e.type === 'drop' || e.type === 'take' || e.type === 'stack') origin[e.card] = before.get(e.card) || seatOrigin(e.seat);
      if (e.type === 'pair' || e.type === 'triple') (e.cards || []).forEach(function (id) { origin[id] = before.get(id) || seatOrigin(e.seat); });
    });
    document.querySelectorAll('#game [data-cid]').forEach(function (el) {
      var id = el.dataset.cid, from = origin[id] || before.get(id);
      if (!from) { maxEnd = Math.max(maxEnd, flip(el, deckR.width ? deckR : null, dealt * 70)); if (dealt < 14) Sfx.deal(dealt); dealt++; return; }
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
    var before = first ? new Map() : snapshot();
    cur = v; waiting = false; sel = null;
    if (first) buildSeats();
    render(v);
    var dur = animate(before, v);
    ev.forEach(function (e) {
      var who = e.seat === v.mySeat ? t('you') : (v.players[e.seat] || {}).name;
      if (e.type === 'drop') Sfx.play();
      if (e.type === 'stack') { Sfx.play(); setTimeout(function () { floatPts(e.seat, pts(e.card)); }, 400); }
      if (e.type === 'take') {
        var gain = pts(e.card) + e.cards.reduce(function (a, id) { return a + pts(id); }, 0);
        setTimeout(function () { Sfx.capture(); floatPts(e.seat, gain); }, 400);
        if (e.from !== 'table') banner(t('m5TookFrom', { name: who, from: e.from === v.mySeat ? t('youObj') : v.players[e.from].name, n: e.cards.length }));
      }
      if (e.type === 'pair') { banner(t('m5PairDone', { name: who })); Sfx.pop(); setTimeout(function () { floatPts(e.seat, e.cards.reduce(function (a, id) { return a + pts(id); }, 0)); }, 400); }
      if (e.type === 'triple') {
        banner('⚡ ' + t('m5TripleDone', { name: who, from: e.from === 'table' ? t('m5FromTable') : (e.from === v.mySeat ? t('youObj') : v.players[e.from].name) }));
        Sfx.chkobba();
        setTimeout(function () { floatPts(e.seat, e.cards.concat(e.took).reduce(function (a, id) { return a + pts(id); }, 0)); }, 450);
      }
    });
    await wait(Math.min(dur + 150, 1700));
    if (!active()) return;
    if (v.phase === 'roundEnd' || v.phase === 'matchEnd') { await wait(400); showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat) Sfx.turn();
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
  function resultTable(v, res) {
    return '<table class="m5-res"><thead><tr><th></th><th>' + t('m5ColCards') + '</th><th>' + t('m5ColPts') + '</th><th>' + t('m5ColPen') + '</th><th>' + t('m5ColRound') + '</th><th>' + t('m5ColTotal') + '</th></tr></thead><tbody>' +
      res.rows.map(function (r, i) {
        return '<tr class="' + (i === v.mySeat ? 'me' : '') + '"><td>' + nameOf(v, i) + (i === res.starter ? ' <span class="m5-start">▶</span>' : '') + '</td>' +
          '<td>' + r.cards + (r.cards ? ' <small dir="ltr">(' + r.low + '×5 · ' + r.high + '×10)</small>' : '') + '</td>' +
          '<td>' + r.pts + '</td><td class="' + (r.pen ? 'pen' : '') + '" dir="ltr">' + (r.pen || '—') + '</td>' +
          '<td><b dir="ltr">' + (r.round > 0 ? '+' : '') + r.round + '</b></td><td><b dir="ltr">' + r.total + '</b></td></tr>';
      }).join('') + '</tbody></table>';
  }
  function showResult(v) {
    var res = v.roundResult; if (!res) return;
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
      var order = v.players.map(function (p, i) { return i; }).sort(function (a, b) { return v.players[a].total - v.players[b].total; });
      var hist = v.history || [];
      html = '<h2 class="result-title">' + (won ? t('m5YouWin') : t('m5Winner', { name: v.winners.map(function (i) { return v.players[i].name; }).join(' & ') })) + '</h2>' +
        '<p class="sheet-note">' + t('m5EndNote', { n: hist.length, goal: v.endAt, max: v.maxRounds }) + '</p>' + resultTable(v, res) +
        '<div class="m5-final">' + order.map(function (i, k) {
          var w = v.winners.indexOf(i) >= 0;
          return '<div class="m5-frow' + (w ? ' win' : '') + (i === v.mySeat ? ' me' : '') + '"><span class="m5-rank">' + (w ? '🏆' : (k + 1)) + '</span><b>' + nameOf(v, i) + '</b><span class="m5-ftotal">' + v.players[i].total + '</span></div>';
        }).join('') + '</div>' +
        '<details class="m5-break"><summary>' + t('m5Breakdown') + '</summary><table class="m5-res"><thead><tr><th>' + t('m5ColRoundN') + '</th>' +
          v.players.map(function (p, i) { return '<th>' + nameOf(v, i) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          hist.map(function (h) { return '<tr><td>' + h.round + '</td>' + h.rows.map(function (r) { return '<td>' + r.pts + (r.pen ? ' <span class="pen" dir="ltr">' + r.pen + '</span>' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></details>' +
        '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="m5Next">' + t('playAgain') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
        '<button class="btn ghost" id="m5Menu">' + t('menu') + '</button></div>';
      Social.Stats.add('matches');
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet',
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
    $('board').addEventListener('pointerdown', function (e) {
      if (!active() || e.button > 0) return;
      if (e.target.closest('#m5Stack.target')) onTarget('table');
      var w = e.target.closest('.m5-won.target'); if (w) onTarget(+w.dataset.pile);
    });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur) render(cur); });
  }

  var M50UI = {
    attach: function (s, o) {
      wire();
      M50UI.detach();
      if (window.GameUI) GameUI.detach();
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; sel = null;
      $('game').classList.add('mode-m50');
      $('board').querySelectorAll('.seat, .pile, .m5x').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-m50')) return;
      session = null; cur = null; queue = []; deadline = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .m5x').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-m50');
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.M50UI = M50UI;
})();
