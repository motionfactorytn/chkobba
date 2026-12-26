/* OUNA (أونا) mode: rules engine. A colour-and-number shedding game with our own name, colours and card drawings.
   Separate from the other engines; pure state, no DOM. The host runs it; every player only receives viewFor(st, seat):
   never anybody else's cards, nor the draw pile.

   Card ids: colour + face + copy, e.g. "p7a", "tSb", "oP5a"; wild cards: "wWa" (choose a colour), "wP4c" (+4).
   Colours: p pink, o orange, t turquoise, v violet. Faces: 0-9, S skip, R reverse, P2 (+2), P5 (+5), W, P4.

   Rules (as set by the game owner):
   - 3 to 6 players, 7 cards each. 116 cards: per colour one 0, two of each 1-9, two skips, two reverses, two +2, two +5
     (8 cards "+5" in all), then 4 "choose a colour" and 4 "+4".
   - In turn: play a card of the same colour or the same face, or a wild card; otherwise draw one card. A drawn card that
     fits may be played at once, or kept (pass).
   - +2 / +5 / +4 stack: the next player may answer with the SAME kind; whoever cannot takes the whole sum and loses the turn.
   - One card left: say "OUNA!". Caught without saying it (before the next move): 2 cards.
   - One game, ranked: the first out is 1st, the others go on until only one still holds cards. If no card is left to draw at
     all, the game ends there: the players still in are ranked by the fewest cards. Once every real player is out, the
     computer players finish at once, so nobody waits for them. */
(function () {
  'use strict';

  var COLORS = ['p', 'o', 't', 'v'], HAND = 7, FORGOT = 2;
  var ADD = { P2: 2, P5: 5, P4: 4 };

  function colorOf(id) { return id.charAt(0); }
  function faceOf(id) { return id.slice(1, -1); }
  function isWild(id) { return id.charAt(0) === 'w'; }

  function newDeck() {
    var d = [];
    COLORS.forEach(function (c) {
      d.push(c + '0a');
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'P2', 'P5'].forEach(function (f) { d.push(c + f + 'a', c + f + 'b'); });
    });
    ['a', 'b', 'c', 'd'].forEach(function (k) { d.push('wW' + k, 'wP4' + k); });
    return d; // 116 cards
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pushLog(st, e) { st.log.push(e); if (st.log.length > 30) st.log.shift(); }

  function createMatch(opts) {
    var n = Math.max(3, Math.min(6, (opts.players || []).length || 4));
    var st = { variant: 'ouna', n: n, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', seq: 0, events: [],
               stock: [], discard: [], color: '', dir: 1, pend: 0, pendFace: '', drawn: null, exposed: -1, called: {},
               order: [], loser: -1, log: [], winners: null };
    for (var i = 0; i < n; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [] });
    }
    return st;
  }

  function active(st, i) { return st.order.indexOf(i) < 0; }
  function activeCount(st) { return st.n - st.order.length; }
  // the player `steps` turns after `from`, in the present direction, over the players still in the game
  function nextSeat(st, from, steps) {
    var s = from;
    for (var k = 0; k < (steps || 1); k++) { do { s = (s + st.dir + st.n) % st.n; } while (!active(st, s)); }
    return s;
  }
  function top(st) { return st.discard[st.discard.length - 1]; }

  // may this card go on the pile now? (only the look of the card: turn and hand are checked by the caller)
  function fits(st, id) {
    if (st.pend) return faceOf(id) === st.pendFace; // answering a +2 / +5 / +4: only the same kind
    if (isWild(id)) return true;
    return colorOf(id) === st.color || faceOf(id) === faceOf(top(st));
  }
  function legal(st, seat) {
    if (st.phase !== 'play' || st.turn !== seat) return [];
    return st.players[seat].hand.filter(function (id) { return st.drawn ? id === st.drawn : fits(st, id); });
  }

  // take up to n cards from the stock; the thrown cards (all but the top one) are shuffled back in when it runs out
  function take(st, seat, n) {
    var got = [];
    while (got.length < n) {
      if (!st.stock.length) {
        if (st.discard.length < 2) { st.empty = true; break; } // every card is in somebody's hand
        var t = st.discard.pop(); st.stock = shuffle(st.discard); st.discard = [t];
        pushLog(st, { k: 'shuffle' });
      }
      got.push(st.stock.pop());
    }
    st.players[seat].hand = st.players[seat].hand.concat(got);
    if (st.players[seat].hand.length > 1) delete st.called[seat];
    return got;
  }

  // one game = one "round" (the shared session code calls startRound)
  function startRound(st) {
    st.round += 1;
    st.starter = Math.floor(Math.random() * st.n);
    st.stock = shuffle(newDeck());
    st.players.forEach(function (p) { p.hand = st.stock.splice(-HAND); });
    // the first card on the table is always a plain number
    var k = st.stock.length - 1; while (!/^\d$/.test(faceOf(st.stock[k]))) k--;
    st.discard = st.stock.splice(k, 1);
    st.color = colorOf(st.discard[0]); st.dir = 1; st.pend = 0; st.pendFace = ''; st.drawn = null; st.exposed = -1; st.called = {};
    st.empty = false; st.order = []; st.loser = -1; st.winners = null; st.phase = 'play'; st.turn = st.starter;
    st.log = [{ k: 'start', seat: st.starter }];
    st.events = [{ type: 'roundStart', starter: st.starter }, { type: 'unDeal', n: HAND * st.n, first: st.starter, each: HAND }];
    st.seq++;
  }

  /* ---------- moves: { type: 'play', id, color?, call? } · { type: 'draw', end? } · { type: 'pass' } */
  function applyMove(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv) return false;
    var me = st.players[seat], ev = [];

    if (mv.type === 'play') {
      var id = String(mv.id);
      if (legal(st, seat).indexOf(id) < 0) return false;
      var f = faceOf(id), wild = isWild(id);
      if (wild && COLORS.indexOf(mv.color) < 0) return false;
      me.hand.splice(me.hand.indexOf(id), 1);
      st.discard.push(id);
      st.color = wild ? mv.color : colorOf(id);
      st.drawn = null; st.exposed = -1;
      ev.push({ type: 'unPlay', seat: seat, card: id, color: st.color, wild: wild });
      pushLog(st, { k: 'play', seat: seat, card: id, color: wild ? st.color : '' });
      if (ADD[f]) { st.pend += ADD[f]; st.pendFace = f; ev.push({ type: 'unPend', n: st.pend }); }

      if (!me.hand.length) {
        st.order.push(seat);
        ev.push({ type: 'unOut', seat: seat, place: st.order.length });
        pushLog(st, { k: 'out', seat: seat, place: st.order.length });
        if (activeCount(st) < 2) return finish(st, ev);
        if (!st.fast && st.players[seat].kind !== 'bot' && !st.players.some(function (p, i) { return active(st, i) && p.kind !== 'bot'; })) return botsOnly(st, seat, f, ev);
      } else if (me.hand.length === 1) {
        if (mv.call) { st.called[seat] = 1; ev.push({ type: 'unCall', seat: seat }); pushLog(st, { k: 'call', seat: seat }); }
        else st.exposed = seat; // forgot to say it: anybody may catch them before the next move
      }
      var steps = 1;
      if (f === 'S') { steps = 2; ev.push({ type: 'unSkip', seat: nextSeat(st, seat, 1) }); }
      if (f === 'R') {
        st.dir = -st.dir;
        ev.push({ type: 'unReverse', dir: st.dir });
        if (activeCount(st) === 2 && active(st, seat)) steps = 2; // two players: the same player goes again
      }
      st.turn = nextSeat(st, seat, steps);
    } else if (mv.type === 'draw') {
      if (st.drawn && !mv.end) return false;
      if (st.drawn) { st.drawn = null; st.turn = nextSeat(st, seat, 1); ev.push({ type: 'unPass', seat: seat }); } // time over after drawing
      else {
        st.exposed = -1;
        var n = st.pend || 1, forced = !!st.pend, got;
        got = take(st, seat, n);
        st.pend = 0; st.pendFace = '';
        ev.push({ type: 'unDraw', seat: seat, n: got.length, cards: got, forced: forced });
        pushLog(st, { k: forced ? 'forced' : 'draw', seat: seat, n: got.length });
        if (st.empty) return finish(st, ev);
        if (!forced && !mv.end && got.length && fits(st, got[0])) st.drawn = got[0]; // may play it now, or pass
        else st.turn = nextSeat(st, seat, 1);
      }
    } else if (mv.type === 'pass') {
      if (!st.drawn) return false;
      st.drawn = null; st.exposed = -1;
      st.turn = nextSeat(st, seat, 1);
      ev.push({ type: 'unPass', seat: seat });
    } else return false;

    st.events = ev;
    st.seq++;
    return true;
  }

  function finish(st, ev) {
    var left = []; for (var i = 0; i < st.n; i++) if (active(st, i)) left.push(i);
    left.sort(function (a, b) { return st.players[a].hand.length - st.players[b].hand.length; }); // only after st.empty can there be several
    if (left.length > 1) { ev.push({ type: 'unEmpty' }); pushLog(st, { k: 'empty' }); }
    st.loser = left.pop();
    left.forEach(function (i) { st.order.push(i); });
    st.phase = 'matchEnd'; st.pend = 0; st.pendFace = ''; st.exposed = -1;
    st.winners = st.order.slice();
    pushLog(st, { k: 'last', seat: st.loser });
    st.events = ev;
    st.seq++;
    return true;
  }

  // the last real player is out: the computers play the rest without showing it
  function botsOnly(st, seat, f, ev) {
    if (f === 'R') st.dir = -st.dir;
    st.turn = nextSeat(st, seat, f === 'S' ? 2 : 1);
    st.fast = true;
    for (var k = 0; st.phase === 'play' && k < 20000; k++) if (!applyMove(st, st.turn, botMove(st, st.turn, 'normal'))) break;
    st.fast = false;
    if (st.phase === 'play') finish(st, []);
    st.events = ev;
    return true;
  }

  /* the OUNA button, outside the turns: the player who forgot saves themselves, anybody else catches them (2 cards) */
  function challenge(st, seat) {
    var x = st.exposed;
    if (st.phase !== 'play' || x < 0 || !(seat >= 0 && seat < st.n)) return false;
    st.exposed = -1;
    if (seat === x) {
      st.called[x] = 1;
      st.events = [{ type: 'unCall', seat: x }];
      pushLog(st, { k: 'call', seat: x });
    } else {
      var got = take(st, x, FORGOT);
      st.events = [{ type: 'unCaught', seat: x, by: seat, n: got.length }, { type: 'unDraw', seat: x, n: got.length, cards: got, forced: true }];
      pushLog(st, { k: 'caught', seat: x, by: seat, n: got.length });
      if (st.empty) return finish(st, st.events);
    }
    st.seq++;
    return true;
  }

  function viewFor(st, seat) {
    var mine = seat >= 0 && st.turn === seat;
    return {
      variant: 'ouna', seq: st.seq, n: st.n, mySeat: seat, phase: st.phase, round: st.round, starter: st.starter, turn: st.turn,
      dir: st.dir, color: st.color, pend: st.pend, pendFace: st.pendFace, exposed: st.exposed, loser: st.loser,
      pile: st.discard.slice(-4), stock: st.stock.length,
      hand: seat >= 0 ? st.players[seat].hand.slice() : [],
      can: seat >= 0 ? legal(st, seat) : [], drawn: mine ? st.drawn : null,
      players: st.players.map(function (p, i) { return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', count: p.hand.length, place: st.order.indexOf(i) + 1, called: !!st.called[i] }; }),
      log: st.log.slice(-8), winners: st.winners ? st.winners.slice() : null,
      // drawn cards are only known by the one who drew them
      events: (st.events || []).map(function (e) {
        return e.type === 'unDraw' && e.seat !== seat ? { type: 'unDraw', seat: e.seat, n: e.n, cards: null, forced: e.forced } : e;
      })
    };
  }

  /* ---------- computer players: they only look at their own hand, the pile and the number of cards of the others ---------- */
  function bestColor(hand, not) {
    var c = {}, best = null;
    hand.forEach(function (id) { if (!isWild(id) && id !== not) c[colorOf(id)] = (c[colorOf(id)] || 0) + 1; });
    COLORS.slice().sort(function () { return Math.random() - .5; }).forEach(function (k) { if (best === null || (c[k] || 0) > (c[best] || 0)) best = k; });
    return best;
  }
  function botMove(st, seat, level) {
    var hand = st.players[seat].hand, can = legal(st, seat);
    if (!can.length) return st.drawn ? { type: 'pass' } : { type: 'draw' };
    var danger = st.players[nextSeat(st, seat, 1)].hand.length <= 2;
    var count = {}; hand.forEach(function (id) { count[colorOf(id)] = (count[colorOf(id)] || 0) + 1; });
    var pick = can.map(function (id) {
      var f = faceOf(id), s = Math.random() * (level === 'easy' ? 12 : 2);
      if (isWild(id)) s -= danger || hand.length <= 2 ? 0 : 6;         // keep the wild cards for later
      else s += (count[colorOf(id)] || 0);                             // stay in my strongest colour
      if (level !== 'easy' && (ADD[f] || f === 'S' || f === 'R')) s += danger ? 8 : 1; // stop a player who is about to finish
      return { id: id, s: s };
    }).sort(function (a, b) { return b.s - a.s; })[0].id;
    var mv = { type: 'play', id: pick };
    if (isWild(pick)) mv.color = bestColor(hand, pick);
    if (hand.length === 2) mv.call = Math.random() < (level === 'easy' ? .7 : level === 'hard' ? .98 : .88);
    return mv;
  }
  // does this computer player notice that somebody forgot to say OUNA?
  function botCatch(st, seat, level) {
    return st.exposed >= 0 && seat !== st.exposed && Math.random() < (level === 'easy' ? .15 : level === 'hard' ? .55 : .3);
  }
  // a real player whose time is over: takes their card(s) and the turn goes on
  function autoMove() { return { type: 'draw', end: true }; }

  window.Ouna = {
    createMatch: createMatch, startRound: startRound, applyMove: applyMove, viewFor: viewFor, botMove: botMove, autoMove: autoMove,
    challenge: challenge, botCatch: botCatch, keepClock: true,
    newDeck: newDeck, legal: legal, colorOf: colorOf, faceOf: faceOf, isWild: isWild, COLORS: COLORS, ADD: ADD, MIN: 3, MAX: 6
  };
})();
