/* BELOTE (بيلوت) mode: game screen. Like the other added games it draws on the classic table screen (#game) with its own class
   ("mode-belote"), so the table, avatars, emotes, gifts and sounds look the same as Chkobba.
   Its own pieces carry the class "bl" and are removed when the mode ends. Always 4 players: me, left, partner (top), right. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function cssPx(name, def) { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || def; }

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17']];
  var POS = ['bottom', 'left', 'top', 'right'], WIN_COINS = 10;
  // the four signs, the same shapes as on the cards
  var PIP = {
    h: '<path d="M100 178C62 148 18 116 18 78C18 46 42 26 68 26C84 26 94 33 100 43C106 33 116 26 132 26C158 26 182 46 182 78C182 116 138 148 100 178Z"/>',
    d: '<path d="M100 10L168 100L100 190L32 100Z"/>',
    s: '<path d="M100 14C132 54 180 88 180 124C180 150 160 166 138 166C124 166 112 160 104 150L126 190H74L96 150C88 160 76 166 62 166C40 166 20 150 20 124C20 88 68 54 100 14Z"/>',
    c: '<circle cx="100" cy="60" r="40"/><circle cx="56" cy="116" r="40"/><circle cx="144" cy="116" r="40"/><rect x="70" y="80" width="60" height="50"/><path d="M100 118L128 190H72Z"/>'
  };
  function suitSvg(s) { return PIP[s] ? '<svg class="bl-suit ' + (s === 'h' || s === 'd' ? 'red' : 'dark') + '" viewBox="0 0 200 200" role="img" aria-label="' + esc(t('blS_' + s)) + '">' + PIP[s] + '</svg>' : ''; }
  function suitChip(s) { return '<i class="bl-chip">' + suitSvg(s) + '</i>'; }

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false;
  var seats = {}, deadline = 0, raf = 0, wired = false, emoteCd = false, pickRect = null;
  var gen = 0; // bumps on every attach/detach: an older game's animation loop stops instead of drawing old states

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + 4) % 4; }
  function nameOf(i) { return i === cur.mySeat ? t('you') : (cur.players[i] || {}).name || ''; }
  function myTeam() { return cur.mySeat % 2; }

  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.155, h * 0.08, 100); else cw = Math.min(h * 0.125, w * 0.08, 112);
    cw = Math.max(cw, 44);
    var av = Math.max(46, Math.min(h > w ? w * 0.145 : Math.min(w, h) * 0.115, 92));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px');
    root.setProperty('--side-w', w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="bl-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board');
    board.querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .un, .bl').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .bl').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < 4; seat++) {
      var rel = relOf(seat), ps = POS[rel], p = cur.players[seat], col = AVATAR_COLORS[seat];
      var root = document.createElement('div'); root.className = 'seat bl bl-' + ps + ' ' + ps;
      var row = null;
      if (rel !== 0) { row = document.createElement('div'); row.className = 'bl-row'; }
      var plate = document.createElement('div');
      plate.className = 'pavatar team' + (rel % 2) + (rel !== 0 ? ' giftable' : ''); // gold ring: my team, red ring: the others
      if (rel !== 0) plate.onclick = giftClick(seat);
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span><span class="pgifts"></span><span class="bl-took"></span><span class="bl-dealer" title="' + esc(t('blDealer')) + '">🂠</span><span class="bl-said"></span>';
      root.appendChild(plate);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name; root.appendChild(nm);
      if (row) root.appendChild(row);
      board.appendChild(root);
      seats[rel] = { root: root, plate: plate, row: row, seat: seat, pos: ps };
    }
    var rules = document.createElement('button'); rules.className = 'icon-btn bl-rules bl'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('blName') + '</h2><div class="rules">' + t('blRulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
    var info = document.createElement('div'); info.className = 'bl-info bl';
    info.innerHTML = '<div class="bl-score" id="blScore"></div><div class="bl-log" id="blLog"></div>';
    var hud = document.querySelector('#game .hud');
    hud.insertBefore(info, hud.querySelector('.hud-right'));
  }

  /* ---------- render ---------- */
  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting && !window.SPECTATING; }
  function bidding(v) { return v.phase === 'play' && v.stage !== 'cards'; }
  var SIGN = { h: '♥', d: '♦', c: '♣', s: '♠' };
  function bidText(b) { return (b.v === 250 ? t('blCapotBid') : b.v) + ' ' + SIGN[b.suit] + '\uFE0E'; }
  function saidText(b) { return !b ? '' : b === 'pass' ? t('blPass') : b === 'contre' ? t('blContre') : b === 'sur' ? t('blSur') : b.v ? bidText(b) : ''; }
  function bidLabel(v) { return v === 250 ? t('blCapotBid') : v; }
  var bidV = 80, bidSeq = -1;
  // COINCHE: the bid on the table, and when it is my turn: the points, then one tap on a suit
  function coincheHtml(v, mine) {
    var b = v.bid, h = '<div class="bl-bid bl-co"><div class="bl-now' + (b ? ' on' : '') + '">' + (b ? '<small>' + esc(nameOf(b.seat)) + '</small><b><i dir="ltr">' + bidLabel(b.v) + '</i> ' + suitChip(b.suit) + (b.m > 1 ? ' <em dir="ltr">×' + b.m + '</em>' : '') + '</b>' : '<small>' + t('blNoBid') + '</small>') + '</div>';
    if (mine && !window.SPECTATING) {
      if (v.stage === 'sur') h += '<div class="bl-act"><span class="bl-ask">' + t('blAskSur') + '</span><span class="bl-pair"><button type="button" class="bl-btn bl-contre" data-bl="sur">' + t('blSur') + ' <i dir="ltr">×4</i></button><button type="button" class="bl-btn bl-pass" data-bl="pass">' + t('blPass') + '</button></span></div>';
      else {
        if (bidSeq !== v.seq) { bidSeq = v.seq; bidV = v.minBid; }
        var can = !b || b.v < 250;
        h += '<div class="bl-act"><span class="bl-ask">' + t(can ? 'blAskBid' : 'blAskLast') + '</span>' +
          (can ? '<span class="bl-step"><button type="button" class="bl-btn bl-pm" data-bl="less"' + (bidV <= v.minBid ? ' disabled' : '') + ' aria-label="-">−</button><b id="blVal" dir="ltr">' + bidLabel(bidV) + '</b><button type="button" class="bl-btn bl-pm" data-bl="more"' + (bidV >= 250 ? ' disabled' : '') + ' aria-label="+">+</button></span>' +
            '<span class="bl-suits">' + Belote.SUITS.map(function (s) { return '<button type="button" class="bl-btn bl-sbtn" data-bl="bid" data-s="' + s + '" aria-label="' + esc(t('blS_' + s)) + '">' + suitSvg(s) + '</button>'; }).join('') + '</span>' : '') +
          '<span class="bl-pair"><button type="button" class="bl-btn bl-pass" data-bl="pass">' + t('blPass') + '</button>' + (v.contre ? '<button type="button" class="bl-btn bl-contre" data-bl="contre">' + t('blContre') + ' <i dir="ltr">×2</i></button>' : '') + '</span></div>';
      }
    }
    return h + '</div>';
  }
  function cardImg(id) { return '<img alt="" src="' + Cards.belote(id) + '">'; }

  function render(v) {
    sizeCards();
    var mine = v.phase === 'play' && v.turn === v.mySeat && !waiting, cw = cssPx('--cw', 60), bid = bidding(v), me = v.mySeat % 2, html = '';
    if (bid && v.rule === 'coinche') html = coincheHtml(v, mine);
    else if (bid) {
      html = '<div class="bl-bid"><div class="bl-upwrap"><div class="card bl-stock"><img alt="" src="' + Cards.back + '"></div><div class="card bl-up" id="blUp">' + cardImg(v.up) + '</div></div>';
      if (mine && !window.SPECTATING) {
        html += '<div class="bl-act"><span class="bl-ask">' + t(v.stage === 'bid1' ? 'blAsk1' : 'blAsk2') + '</span>' +
          (v.stage === 'bid1' ? '<button type="button" class="bl-btn bl-take" data-bl="take">' + t('blTake') + ' ' + suitChip(v.up.charAt(0)) + '</button>'
            : '<span class="bl-suits">' + Belote.SUITS.filter(function (s) { return s !== v.up.charAt(0); }).map(function (s) { return '<button type="button" class="bl-btn bl-sbtn" data-bl="take" data-s="' + s + '" aria-label="' + esc(t('blS_' + s)) + '">' + suitSvg(s) + '</button>'; }).join('') + '</span>') +
          '<button type="button" class="bl-btn bl-pass" data-bl="pass">' + t('blPass') + '</button></div>';
      }
      html += '</div>';
    } else {
      html = '<div class="bl-trick" id="blTrick">' + POS.map(function (p, r) {
        var x = v.trick.filter(function (c) { return relOf(c.seat) === r; })[0];
        return '<div class="bl-spot s-' + p + '" data-r="' + r + '">' + (x ? '<div class="card">' + cardImg(x.card) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }
    $('tableCards').innerHTML = html;
    renderHand(v, cw, mine);

    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat], said = se.plate.querySelector('.bl-said');
      if (se.row) {
        var h = '';
        for (var q = 0; q < p.count; q++) h += '<div class="card"><img alt="" src="' + Cards.back + '"></div>';
        se.row.innerHTML = h;
      }
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      se.root.classList.toggle('bl-isdealer', v.dealer === se.seat);
      se.plate.querySelector('.bl-took').innerHTML = v.trump && v.taker === se.seat ? suitSvg(v.trump) : '';
      said.textContent = bid ? saidText(p.bid) : '';
      said.classList.toggle('on', bid && !!p.bid);
      said.classList.toggle('hot', bid && !!p.bid && p.bid !== 'pass');
    }
    $('blScore').innerHTML = '<span class="us"><small>' + t('us') + '</small><b>' + v.scores[me] + '</b>' + (bid ? '' : '<em dir="ltr">+' + v.pts[me] + '</em>') + '</span>' +
      '<span class="mid">' + (v.trump ? suitChip(v.trump) : '') + (v.trump && v.bid ? '<strong class="bl-ct ' + (v.bid.seat % 2 === me ? 'us' : 'them') + '" dir="ltr">' + bidLabel(v.bid.v) + (v.bid.m > 1 ? ' ×' + v.bid.m : '') + '</strong>' : '') + '<small dir="ltr">/' + v.target + '</small></span>' +
      '<span class="them"><small>' + t('them') + '</small><b>' + v.scores[1 - me] + '</b>' + (bid ? '' : '<em dir="ltr">+' + v.pts[1 - me] + '</em>') + '</span>';
    $('blLog').innerHTML = (v.log || []).slice(-3).map(function (e) { return '<div>' + logLine(e) + '</div>'; }).join('');
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && mine);
    tick();
    var hint = $('hint');
    hint.classList.toggle('me', mine);
    if (v.phase !== 'play') hint.textContent = '';
    else if (!mine) hint.innerHTML = t(bid ? 'blChoosing' : 'blTurnOf', { name: esc(nameOf(v.turn)) });
    else if (bid) hint.textContent = '';
    else if (!v.trick.length) hint.innerHTML = t('blLead');
    else {
      var led = v.trick[0].card.charAt(0), c0 = v.can[0] ? v.can[0].charAt(0) : led;
      hint.innerHTML = c0 === led && v.can.every(function (id) { return id.charAt(0) === led; }) ? t('blFollow', { suit: suitChip(led) }) : v.can.every(function (id) { return id.charAt(0) === v.trump; }) && v.can.length < v.hand.length ? t('blMustTrump', { suit: suitChip(v.trump) }) : t('blFree');
    }
  }

  // my hand by sign (trumps first, then black and red in turn), the strongest on the left
  function sorted(v) {
    var T = v.trump, order = ['s', 'h', 'c', 'd'];
    if (T) { var red = T === 'h' || T === 'd', rest = order.filter(function (s) { return s !== T; }), other = rest.filter(function (s) { return (s === 'h' || s === 'd') !== red; }); order = [T, other[0], rest.filter(function (s) { return other.indexOf(s) < 0; })[0], other[1]]; }
    return v.hand.slice().sort(function (a, b) { return order.indexOf(a.charAt(0)) - order.indexOf(b.charAt(0)) || Belote.strength(b, T) - Belote.strength(a, T); });
  }
  function renderHand(v, cw, mine) {
    var port = innerHeight > innerWidth, hand = sorted(v), n = hand.length, room = port ? innerWidth - 20 : Math.min(innerWidth - 2 * (cw * .72 + 142), 900), w = cw * (port ? 1.4 : 1.35);
    var step = n > 1 ? Math.min(w * .8, (room - w) / (n - 1)) : 0, play = mine && v.stage === 'cards';
    $('myHand').innerHTML = hand.map(function (id, i) {
      var off = i - (n - 1) / 2, ok = play && v.can.indexOf(id) >= 0;
      return '<div class="card bl-card' + (ok ? ' can' : play ? ' no' : '') + (v.trump && id.charAt(0) === v.trump ? ' tr' : '') + '" data-cid="' + id + '" style="--w:' + w.toFixed(1) + 'px;--ml:' + (i ? (step - w).toFixed(1) : 0) + 'px;--rot:' + (off * 2).toFixed(1) + 'deg;--arc:' + Math.min(9, off * off * .5).toFixed(1) + '%;z-index:' + (i + 1) + '">' + cardImg(id) + '</div>';
    }).join('');
  }

  /* ---------- input ---------- */
  function send(mv, rect) {
    pickRect = rect || null;
    waiting = true;
    document.querySelectorAll('#tableCards .bl-btn').forEach(function (b) { b.disabled = true; });
    session.localPlay(mv);
    setTimeout(function () { if (waiting) { waiting = false; if (cur) render(cur); } }, 5000);
  }
  function onHand(e) {
    var c = e.target.closest('.bl-card');
    if (!c || !myTurn() || cur.stage !== 'cards') return;
    Sfx.unlock();
    if (cur.can.indexOf(c.dataset.cid) < 0) {
      c.classList.remove('bl-shake'); void c.offsetWidth; c.classList.add('bl-shake');
      if (window.App) App.toast(t('blNo'));
      return;
    }
    Sfx.click();
    send({ type: 'play', id: c.dataset.cid }, rectOf(c));
  }
  function onTable(e) {
    var b = e.target.closest('[data-bl]');
    if (!b || b.disabled || !myTurn()) return;
    Sfx.unlock(); Sfx.click();
    var k = b.dataset.bl;
    if (k === 'more' || k === 'less') { // 80 ... 160, then all the tricks (250)
      bidV = k === 'more' ? (bidV >= 160 ? 250 : bidV + 10) : (bidV === 250 ? 160 : bidV - 10);
      bidV = Math.max(cur.minBid, bidV);
      $('blVal').textContent = bidLabel(bidV);
      document.querySelector('[data-bl="less"]').disabled = bidV <= cur.minBid; document.querySelector('[data-bl="more"]').disabled = bidV >= 250;
      return;
    }
    send(k === 'take' ? { type: 'take', suit: b.dataset.s } : k === 'bid' ? { type: 'bid', v: bidV, suit: b.dataset.s } : { type: k });
  }

  /* ---------- history ---------- */
  function kindsText(l) { return l.map(function (k) { return t('blA_' + k); }).join(' + '); }
  function logLine(e) {
    var v = { name: '<b>' + esc(nameOf(e.seat)) + '</b>', n: e.k === 'bid' || e.k === 'contract' ? bidLabel(e.n) : e.n, suit: e.suit ? suitChip(e.suit) : '', what: e.kinds ? kindsText(e.kinds) : '' };
    return t('blLog_' + e.k + (e.k === 'end' ? '_' + e.status : ''), v);
  }

  function tick() {
    cancelAnimationFrame(raf);
    var bar = $('turnBar');
    (function loop() {
      if (!active() || !deadline) return;
      var left = Math.max(0, deadline - performance.now());
      bar.style.setProperty('--p', (Math.min(1, left / Session.TURN_MS) * 100).toFixed(1) + '%'); bar.classList.toggle('low', left < 3000);
      if (left > 0) raf = requestAnimationFrame(loop);
    })();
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
      if (se.pos === 'left') { x = cx + gap; y = cy; } else if (se.pos === 'right') { x = cx - gap; y = cy; } else { x = cx; y = cy + gap; }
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
    // never wait on the animation alone: in a background tab animations pause, and the game must not freeze
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]);
  }
  function cardBox(center, w) { var h = w * 1.4; return { left: center.x - w / 2, top: center.y - h / 2, width: w, height: h }; }
  function mid(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function seatRect(seat) {
    var se = cur && seats[relOf(seat)], cw = cssPx('--cw', 60); if (!se) return null;
    if (se.pos === 'bottom') return cardBox(mid(rectOf($('myHand'))), cw * 1.2);
    return cardBox(mid(rectOf(se.row && se.row.children.length ? se.row : se.plate)), cw * .55);
  }
  function spotRect(seat) { // where this player's card lies in the trick (also before the trick is drawn)
    var s = document.querySelector('#blTrick .s-' + POS[relOf(seat)]);
    return s ? rectOf(s) : null;
  }
  async function playFlight(e) {
    if (!$('blTrick')) return;
    var to = spotRect(e.seat), from = e.seat === cur.mySeat && pickRect ? pickRect : seatRect(e.seat);
    pickRect = null;
    if (!to || !from) return;
    if (e.seat === cur.mySeat) { var el = document.querySelector('#myHand [data-cid="' + e.card + '"]'); if (el) { from = rectOf(el); el.remove(); } }
    else { var se = seats[relOf(e.seat)]; if (se.row && se.row.lastChild) se.row.lastChild.remove(); }
    var g = ghost(Cards.belote(e.card), from, 70);
    Sfx.play();
    await glide(g, to, 340, 0);
    var s = document.querySelector('#blTrick .s-' + POS[relOf(e.seat)]);
    if (s) s.innerHTML = '<div class="card">' + cardImg(e.card) + '</div>';
    g.remove();
  }
  async function trickFlight(e) { // the winner's card shines, then the four cards go to that player
    var w = document.querySelector('#blTrick .s-' + POS[relOf(e.seat)]);
    if (w) w.classList.add('win');
    await wait(850);
    var to = seatRect(e.seat), all = [];
    document.querySelectorAll('#blTrick .bl-spot .card').forEach(function (c) {
      var g = ghost(c.firstChild.getAttribute('src'), rectOf(c), 60); c.remove();
      if (to) all.push(glide(g, to, 360, 0).then(function () { g.remove(); })); else g.remove();
    });
    if (w) w.classList.remove('win');
    Sfx.whoosh();
    await Promise.all(all);
    var r = plateRect(e.seat);
    if (r) { var d = document.createElement('div'); d.className = 'bl-plus ' + (e.seat % 2 === myTeam() ? 'us' : 'them'); d.textContent = '+' + e.pts; d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px'; $('fx').appendChild(d); setTimeout(function () { d.remove(); }, 1200); }
  }
  async function dealAnim(e) {
    var c = $('tableCards'), cw = cssPx('--cw', 60), from = cardBox(mid(rectOf($('blUp') || c)), cw), all = [], seat = e.first;
    for (var k = 0; k < e.n && active(); k++) {
      var to = seatRect(seat);
      if (to) {
        var g = ghost(Cards.back, from, 50 + k);
        if (k % 3 === 0) Sfx.deal(0);
        all.push(glide(g, { left: to.left + (Math.random() * 10 - 5), top: to.top + (Math.random() * 8 - 4), width: to.width, height: to.height }, 340, Math.random() * 16 - 8).then((function (x) { return function () { x.remove(); }; })(g)));
      }
      seat = (seat + 1) % 4;
      await wait(35);
    }
    await Promise.all(all);
  }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small';
    void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1350);
  }
  function shout(seat, text, gold) { // what a player says, over their picture
    var r = plateRect(seat); if (!r) return;
    document.querySelectorAll('.bl-shout[data-s="' + seat + '"]').forEach(function (o) { o.remove(); });
    var d = document.createElement('div'); d.className = 'bl-shout' + (gold ? ' gold' : ''); d.dataset.s = seat; d.textContent = text;
    $('fx').appendChild(d);
    var half = d.offsetWidth / 2 + 8;
    var mineS = seat === cur.mySeat, spot = mineS && document.querySelector('#blTrick .s-bottom'), y = spot ? rectOf(spot).top : r.top + r.height / 2; // mine: over the table, not in the corner
    d.style.left = (spot ? innerWidth / 2 : Math.max(half, Math.min(innerWidth - half, r.left + r.width / 2))) + 'px'; d.style.top = Math.max(40, y) + 'px';
    setTimeout(function () { d.remove(); }, 1400);
  }
  async function showAnn(e) { // the team that counts its announcements shows the cards
    var us = e.team === myTeam(), d = document.createElement('div');
    d.className = 'bl-annshow ' + (us ? 'us' : 'them');
    d.innerHTML = '<b>' + t(us ? 'blAnnUs' : 'blAnnThem', { n: e.pts }) + '</b>' + e.list.map(function (a) {
      return a.list.map(function (x) { return '<div><span>' + esc(nameOf(a.seat)) + ' · ' + t('blA_' + x.kind) + ' <i dir="ltr">' + x.v + '</i></span><p>' + x.cards.map(function (id) { return cardImg(id); }).join('') + '</p></div>'; }).join('');
    }).join('');
    $('fx').appendChild(d);
    if (us) Sfx.reward(); else Sfx.pop();
    await wait(2300);
    d.remove();
  }

  /* ---------- views ---------- */
  function push(v) { if (v && v.variant === 'belote') { queue.push(v); if (!busy) pump(); } }
  async function pump() {
    var g = gen;
    busy = true;
    while (queue.length && g === gen) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await apply(v, g); } catch (e) { console.error(e); if (g === gen) { cur = v; waiting = false; $('game').classList.remove('bl-dealing'); render(v); } }
    }
    if (g === gen) busy = false;
  }
  async function apply(v, g) {
    var live = function () { return active() && g === gen; };
    if (!live()) return;
    var ev = v.events || [], again = cur && v.seq === cur.seq; // the same picture sent again (reconnection): no animation twice
    var first = !cur || cur.mySeat !== v.mySeat;
    var fresh = !again && ev.some(function (e) { return e.type === 'roundStart'; });
    if (fresh) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      if (v.round === 1) document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; });
    }
    Social.setRoomSkin(v.skin || null);
    var show = !again && !document.hidden;
    for (var i = 0; i < ev.length && show && !first && live(); i++) {
      var e = ev[i];
      if (e.type === 'blPass') { shout(e.seat, t('blPass')); Sfx.pop(); await wait(300); }
      else if (e.type === 'blBid') { shout(e.seat, bidText(e), true); Sfx.pop(); await wait(520); }
      else if (e.type === 'blContre' || e.type === 'blSur') { shout(e.seat, t(e.type) + '!', true); banner(t(e.type) + '!'); Sfx.bought(); await wait(900); }
      else if (e.type === 'blContract') { banner(bidText(e) + (e.m > 1 ? ' ×' + e.m : '')); await wait(800); }
      else if (e.type === 'blSecond') { banner(t('blSecond')); await wait(450); }
      else if (e.type === 'blRedeal') { banner(t('blRedeal')); await wait(900); }
      else if (e.type === 'blTake') {
        shout(e.seat, t('blTakes') + ' ' + { h: '♥', d: '♦', c: '♣', s: '♠' }[e.suit] + '\uFE0E', true); Sfx.pop();
        var up = $('blUp'), to = seatRect(e.seat);
        if (up && to) { var gh = ghost(Cards.belote(e.up), rectOf(up), 70); up.style.visibility = 'hidden'; await wait(450); await glide(gh, to, 420, 0); gh.remove(); }
      }
      else if (e.type === 'blPlay') await playFlight(e);
      else if (e.type === 'blAnn') { shout(e.seat, kindsText(e.kinds) + '!', true); Sfx.bought(); await wait(600); }
      else if (e.type === 'blBelote') { shout(e.seat, t(e.re ? 'blRebelote' : 'blName') + '!', true); Sfx.bought(); await wait(600); }
      else if (e.type === 'blTrick') await trickFlight(e);
      else if (e.type === 'blAnnWin') await showAnn(e);
      else if (e.type === 'blDeal' && e.more) await dealAnim(e);
    }
    if (!live()) return;
    var deal = ev.filter(function (x) { return x.type === 'blDeal' && !x.more; })[0];
    cur = v; waiting = false;
    if (first) buildSeats();
    if (deal && show) {
      $('game').classList.add('bl-dealing');
      render(v);
      Sfx.whoosh();
      await dealAnim(deal);
      $('game').classList.remove('bl-dealing');
      if (!live() || cur !== v) return;
      document.querySelectorAll('#myHand .card, #blUp').forEach(function (el, k) { el.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 260, delay: k * 40, fill: 'backwards' }); });
    }
    render(v);
    if (!again && ev.some(function (x) { return x.type === 'blTake'; })) banner(t('blTrumpIs') + ' ' + { h: '♥', d: '♦', c: '♣', s: '♠' }[v.trump] + '\uFE0E');
    if (v.phase === 'matchEnd' || v.phase === 'roundEnd') { await wait(again ? 0 : 500); if (live()) showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat && !again) Sfx.turn();
  }

  /* ---------- result of a deal, and of the match ---------- */
  var paidSeq = -1, doneSeq = -1;
  function showResult(v) {
    var end = v.phase === 'matchEnd', a = v.mySeat % 2, b = 1 - a, r = v.res, won = end && v.winners.indexOf(v.mySeat) >= 0, tk = r.taker % 2, isNew = doneSeq !== v.seq;
    if (isNew) { doneSeq = v.seq; if (end ? won : r.got[a] > r.got[b]) { if (end) Sfx.win(); else Sfx.reward(); } else if (end) Sfx.lose(); if (end) Social.Stats.add('matches'); }
    function team(k) {
      return '<div class="bl-rteam ' + (k === a ? 'us' : 'them') + '"><span class="bl-ravs">' + [k, k + 2].map(function (i) { var c = AVATAR_COLORS[i]; return '<span class="bl-rav" style="background:radial-gradient(circle at 35% 30%,' + c[0] + ',' + c[1] + ')">' + avatarInner(v.players[i]) + '</span>'; }).join('') + '</span>' +
        '<b>' + t(k === a ? 'us' : 'them') + '</b><small>' + esc(nameOf(k)) + ' · ' + esc(nameOf(k + 2)) + '</small></div>';
    }
    function line(label, x, y, cls) { return '<tr class="' + (cls || '') + '"><td dir="ltr">' + x + '</td><th>' + label + '</th><td dir="ltr">' + y + '</td></tr>'; }
    var who = '<b>' + esc(nameOf(r.taker)) + '</b>', note = t((r.bid ? 'blResC_' : 'blRes_') + r.status, { name: who, suit: suitChip(r.trump), n: r.bid ? '<b dir="ltr">' + bidLabel(r.bid.v) + (r.bid.m > 1 ? ' ×' + r.bid.m : '') + '</b>' : '' }) + (r.capot >= 0 ? ' · ' + t('blCapot') : '');
    var html = '<h2 class="result-title">' + (end ? t(won ? 'teamWins' : 'teamLoses') : t('blRound', { n: r.round })) + '</h2><p class="sheet-note">' + note + '</p>' +
      '<div class="bl-rhead">' + team(a) + '<span class="bl-rvs">' + suitSvg(r.trump) + '</span>' + team(b) + '</div><table class="bl-rtable">' +
      line(t('blR_cards'), r.cards[a], r.cards[b]) +
      (r.ann[0] || r.ann[1] ? line(t('blR_ann'), r.ann[a], r.ann[b]) : '') +
      (r.bel[0] || r.bel[1] ? line(t('blR_bel'), r.bel[a], r.bel[b]) : '') +
      (r.hangIn ? line(t('blR_hang'), r.got[a] > r.got[b] ? r.hangIn : 0, r.got[b] > r.got[a] ? r.hangIn : 0) : '') +
      line(t('blR_got'), '+' + r.got[a], '+' + r.got[b], 'got') + line(t('blR_total') + ' <small dir="ltr">/' + v.target + '</small>', v.scores[a], v.scores[b], 'total') + '</table>' +
      (r.status === 'tie' ? '<p class="sheet-note">' + t('blHangs', { n: r.tot[tk] }) + '</p>' : '') +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="blNext">' + t(end ? 'playAgain' : 'rmNextRound') + '</button>' : '<div class="lobby-wait">' + t(end ? 'waitHost' : 'rmWaitNext') + '</div>') +
      '<button class="btn ghost" id="blMenu">' + t('menu') + '</button></div>';
    if (won && paidSeq !== v.seq && !window.SPECTATING && !window.OFFLINE_ROOM) {
      paidSeq = v.seq; Social.Stats.add('wins'); Social.Missions.track('win');
      setTimeout(function () { Social.Wallet.add(WIN_COINS, 'belote'); Sfx.coin(); if (window.App) App.toast('🪙 +' + WIN_COINS); }, 1200);
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-belote',
      onMount: function (sh) {
        var n = sh.querySelector('#blNext'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#blMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('tableCards').addEventListener('click', function (e) { if (active()) onTable(e); });
    $('myHand').addEventListener('click', function (e) { if (active()) onHand(e); });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur && !busy) render(cur); });
  }
  function wipe() { $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = ''; }

  var BeloteUI = {
    attach: function (s, o) {
      wire();
      BeloteUI.detach();
      [window.GameUI, window.M50UI, window.CheatUI, window.BehimUI, window.RamiUI, window.OunaUI].forEach(function (u) { if (u) u.detach(); });
      gen++;
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; pickRect = null; paidSeq = doneSeq = -1;
      $('game').classList.add('mode-belote');
      $('board').querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .un, .bl').forEach(function (e) { e.remove(); });
      wipe();
      Belote.newDeck().forEach(function (id) { Cards.keep(Cards.belote(id)); });
      var mg = gen; Cards.beloteReady().then(function () { if (gen === mg && cur && !busy) render(cur); });
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount);
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-belote')) return;
      gen++; $('game').classList.remove('bl-dealing');
      session = null; cur = null; queue = []; busy = false; deadline = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .bl, .bl-annshow').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-belote');
      wipe();
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.BeloteUI = BeloteUI;
})();
