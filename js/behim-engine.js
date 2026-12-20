/* BEHIM (بهيم) mode: rules engine. Separate from the other engines; it only reuses the same card ids
   ("h10": suit c/d/h/s + value 1..10, where 10 = the King / الري).
   Pure state, no DOM. The host runs it; every player only receives viewFor(st, seat) — never anybody else's cards.

   Rules (as set by the game owner):
   - 3, 4 or 5 players. The deck is the 40 Chkobba cards without the Kings of clubs, diamonds and spades:
     only the King of hearts stays, so 37 cards — the King of hearts can never make a pair.
   - All the cards are dealt (some players get one card more when 37 does not divide evenly).
   - Every pair of the same value in a hand leaves the game at once (two 3s, two 7s…), face up on the pile in the middle.
     After that every player must still hold at least 3 cards, otherwise the cards are dealt again.
   - In turn, each player draws one face-down card from the hand of the player on their right (the player before them).
     If it makes a pair with one of their cards, both leave the game; otherwise it stays in their hand.
   - A player with no cards left is safe and sits out. The last player holding the King of hearts loses: «البهيم». */
(function () {
  'use strict';

  var SUITS = ['c', 'd', 'h', 's'];
  var BEHIM = 'h10', MIN_HAND = 3;

  function newDeck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 10; r++) if (r !== 10 || s === 'h') d.push(s + r); });
    return d; // 37 cards
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function rankOf(id) { return parseInt(String(id).slice(1), 10); }
  function pushLog(st, e) { st.log.push(e); if (st.log.length > 30) st.log.shift(); }

  function createMatch(opts) {
    var n = Math.max(3, Math.min(5, (opts.players || []).length || 4));
    var st = { variant: 'behim', n: n, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', seq: 0, events: [],
               pile: [], order: [], loser: -1, log: [], winners: null };
    for (var i = 0; i < n; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [] });
    }
    return st;
  }

  // pairs of one hand: [[a, b], ...] — never the King of hearts (it has no partner)
  function pairsIn(hand) {
    var by = {}, out = [];
    hand.forEach(function (id) { var r = rankOf(id); (by[r] = by[r] || []).push(id); });
    Object.keys(by).forEach(function (r) { var c = by[r]; for (var k = 0; k + 1 < c.length; k += 2) out.push([c[k], c[k + 1]]); });
    return out;
  }

  function active(st, i) { return st.order.indexOf(i) < 0 && i !== st.loser; }
  function nextActive(st, from) { for (var k = 1; k <= st.n; k++) { var s = (from + k) % st.n; if (active(st, s)) return s; } return from; }
  function prevActive(st, from) { for (var k = 1; k <= st.n; k++) { var s = (from - k + st.n * 2) % st.n; if (active(st, s)) return s; } return from; }
  function activeCount(st) { var c = 0; for (var i = 0; i < st.n; i++) if (active(st, i)) c++; return c; }

  // players with no cards left are safe; when only one player still has cards, they are the Behim
  function finishCheck(st, events, first) {
    var seats = []; for (var i = 0; i < st.n; i++) seats.push(i);
    if (first !== undefined) seats.sort(function (a, b) { return (b === first) - (a === first); });
    seats.forEach(function (i) {
      if (active(st, i) && !st.players[i].hand.length) {
        st.order.push(i);
        events.push({ type: 'bhOut', seat: i, place: st.order.length });
        pushLog(st, { k: 'out', seat: i });
      }
    });
    if (activeCount(st) > 1) return false;
    for (var j = 0; j < st.n; j++) if (active(st, j)) st.loser = j;
    st.phase = 'matchEnd';
    st.winners = st.order.slice();
    if (st.loser >= 0) { events.push({ type: 'bhLoser', seat: st.loser }); pushLog(st, { k: 'behim', seat: st.loser }); }
    return true;
  }

  // one game = one "round" (the shared session code calls startRound)
  function startRound(st) {
    st.round += 1;
    // the Behim of the last game starts the next one
    st.starter = st.round === 1 || st.loser < 0 ? Math.floor(Math.random() * st.n) : st.loser;
    var tries = 0, removed;
    do {
      var deck = shuffle(newDeck());
      st.players.forEach(function (p) { p.hand = []; });
      deck.forEach(function (id, k) { st.players[(st.starter + k) % st.n].hand.push(id); });
      removed = st.players.map(function (p) {
        var pr = pairsIn(p.hand), gone = [];
        pr.forEach(function (x) { gone.push(x[0], x[1]); });
        p.hand = shuffle(p.hand.filter(function (id) { return gone.indexOf(id) < 0; }));
        return pr;
      });
      tries++;
    } while (tries < 500 && st.players.some(function (p) { return p.hand.length < MIN_HAND; }));
    st.pile = []; st.order = []; st.loser = -1; st.winners = null; st.phase = 'play';
    st.log = [{ k: 'start', seat: st.starter }];
    var events = [{ type: 'roundStart', starter: st.starter }, { type: 'bhDeal', n: 37, first: st.starter, counts: st.players.map(function (p, i) { return p.hand.length + 2 * removed[i].length; }) }];
    removed.forEach(function (pr, seat) {
      if (!pr.length) return;
      pr.forEach(function (x) { st.pile.push(x[0], x[1]); });
      events.push({ type: 'bhPairs', seat: seat, pairs: pr });
      pushLog(st, { k: 'pairs', seat: seat, n: pr.length });
    });
    st.turn = st.starter;
    finishCheck(st, events);
    st.events = events;
    st.seq++;
  }

  /* ---------- the move: { type: 'draw', idx } — take the card at position idx (face down) from the player on the right */
  function applyMove(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv || mv.type !== 'draw') return false;
    var from = prevActive(st, seat); if (from === seat) return false;
    var src = st.players[from].hand, idx = Math.floor(+mv.idx);
    if (!(idx >= 0 && idx < src.length)) return false;
    var card = src.splice(idx, 1)[0], me = st.players[seat], mate = null;
    for (var k = 0; k < me.hand.length; k++) if (rankOf(me.hand[k]) === rankOf(card) && card !== BEHIM) { mate = me.hand[k]; break; }
    var at = -1;
    if (mate) { me.hand.splice(me.hand.indexOf(mate), 1); st.pile.push(mate, card); }
    else { at = Math.floor(Math.random() * (me.hand.length + 1)); me.hand.splice(at, 0, card); } // somewhere in the hand: nobody can follow it
    var events = [{ type: 'bhDraw', seat: seat, from: from, idx: idx, card: card, at: at, pair: mate ? [mate, card] : null }];
    pushLog(st, { k: mate ? 'drawPair' : 'draw', seat: seat, from: from, r: mate ? rankOf(card) : 0 });
    if (!finishCheck(st, events, from)) {
      st.turn = nextActive(st, seat);
      // only two players left after somebody got out: the one with fewer cards draws first (same number: order as usual)
      var outNow = events.some(function (e) { return e.type === 'bhOut'; });
      if (outNow && activeCount(st) === 2) {
        var two = []; for (var i = 0; i < st.n; i++) if (active(st, i)) two.push(i);
        var a = st.players[two[0]].hand.length, b = st.players[two[1]].hand.length;
        if (a !== b) { st.turn = a < b ? two[0] : two[1]; events.push({ type: 'bhTwo', seat: st.turn }); pushLog(st, { k: 'two', seat: st.turn }); }
      }
    }
    st.events = events;
    st.seq++;
    return true;
  }

  /* the owner of a hand may put their cards in any order (drag and drop); the player who draws from them sees the same order.
     Not a turn: it can happen any time, and only changes the order of the same cards. */
  function reorder(st, seat, ids) {
    if (st.phase !== 'play' || !(seat >= 0 && seat < st.n) || !Array.isArray(ids)) return false;
    var h = st.players[seat].hand; ids = ids.map(String);
    if (ids.length !== h.length || h.some(function (id) { return ids.indexOf(id) < 0; })) return false;
    if (ids.join() === h.join()) return false;
    st.players[seat].hand = ids;
    st.events = [{ type: 'bhOrder', seat: seat }];
    st.seq++;
    return true;
  }

  function viewFor(st, seat) {
    var drawFrom = st.phase === 'play' ? prevActive(st, st.turn) : -1;
    return {
      variant: 'behim', seq: st.seq, n: st.n, mySeat: seat, phase: st.phase, round: st.round, starter: st.starter, turn: st.turn,
      drawFrom: drawFrom, loser: st.loser,
      pile: st.pile.slice(-6), pileCount: st.pile.length, // pairs that left the game are public (face up)
      hand: seat >= 0 ? st.players[seat].hand.slice() : [],
      players: st.players.map(function (p, i) { return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', count: p.hand.length, place: st.order.indexOf(i) + 1, behim: i === st.loser }; }),
      log: st.log.slice(-8), winners: st.winners ? st.winners.slice() : null,
      // a drawn card is only known by the one who drew it and the one it was taken from (unless it made a pair: then all see it)
      events: (st.events || []).map(function (e) {
        if (e.type !== 'bhDraw' || e.pair || seat === e.seat) return e;
        // the player it was taken from knows the card, but not where it went in the other hand
        if (seat === e.from) return { type: 'bhDraw', seat: e.seat, from: e.from, idx: e.idx, at: -1, card: e.card, pair: null };
        return { type: 'bhDraw', seat: e.seat, from: e.from, idx: e.idx, at: -1, card: null, pair: null };
      })
    };
  }

  // computer players: they cannot see the cards, so any card is as good as another
  function botMove(st, seat) {
    var from = prevActive(st, seat), n = st.players[from].hand.length;
    return { type: 'draw', idx: Math.floor(Math.random() * Math.max(1, n)) };
  }

  window.Behim = {
    createMatch: createMatch, startRound: startRound, applyMove: applyMove, viewFor: viewFor, botMove: botMove, reorder: reorder,
    rankOf: rankOf, newDeck: newDeck, BEHIM: BEHIM, MIN: 3, MAX: 5
  };
})();
