/* CHEAT (bluff) mode: rules engine. Completely separate from the Chkobba engines; it only reuses the same
   40-card deck (card ids like "c7": suit c/d/h/s + value 1..10, where 1 = Ace, 8 = Queen, 9 = Jack, 10 = King).
   Pure state, no DOM. The host runs it; every player only receives viewFor(st, seat) — nobody else's cards.

   Rules (as set by the game owner):
   - Exactly 4 players, 10 cards each, an empty face-down pile in the middle.
   - The game announces ONE value at random. That announcement stays the same for every turn until somebody
     calls "LIAR!" on someone.
   - On their turn a player puts 1 to 4 cards face down as that value (truth or bluff); then the next player plays.
   - After each play the others have a few seconds to call "LIAR!" (only the first call counts). The last play is shown:
       · caught lying  → the liar takes all the cards on the table; a NEW value is announced; the player who caught
                          the liar starts.
       · truthful      → the caller takes all the cards on the table; a NEW value is announced; the truthful player
                          starts.
   - When a player holds the 4 cards of one value (dealt or collected), those 4 cards leave the game: they go to the
     discard pile (bottom left of the screen) and that value is never announced again.
   - The game does not stop at the first player out of cards: places 1st, 2nd, 3rd go to the players as they run out of
     cards (playing your last cards only counts once the window closed without a call, or a call proved them truthful);
     the last player still holding cards is 4th. */
(function () {
  'use strict';

  var SUITS = ['c', 'd', 'h', 's'];
  var N = 4, HAND = 10, MAX_PLAY = 4;
  var WINDOW_MS = 5000; // how long the others have to call LIAR!

  function newDeck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 10; r++) d.push(s + r); });
    return d;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function rankOf(id) { return parseInt(String(id).slice(1), 10); }
  function byRank(a, b) { return rankOf(a) - rankOf(b) || (a < b ? -1 : 1); }
  function pushLog(st, e) { st.log.push(e); if (st.log.length > 30) st.log.shift(); }

  function createMatch(opts) {
    var st = { variant: 'cheat', n: N, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', seq: 0, events: [],
               pile: [], last: null, decl: 7, claimed: 0, out: [], dead: [], log: [], winners: null, order: [],
               overlap: !!opts.online }; // with friends: no waiting, LIAR! stays open during the next player's turn
    for (var i = 0; i < N; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [] });
    }
    return st;
  }

  // a random value still in the game (not discarded), different from the current one when possible
  function newDecl(st, avoid) {
    var alive = [];
    for (var r = 1; r <= 10; r++) if (st.dead.indexOf(r) < 0) alive.push(r);
    var pick = alive.filter(function (r) { return r !== avoid; });
    if (!pick.length) pick = alive;
    st.decl = pick.length ? pick[Math.floor(Math.random() * pick.length)] : 7;
    st.claimed = 0;
    pushLog(st, { k: 'decl', r: st.decl });
  }
  // the 4 cards of one value in one hand leave the game
  function discardFours(st, events) {
    st.players.forEach(function (p, seat) {
      var c = {}; p.hand.forEach(function (id) { var r = rankOf(id); c[r] = (c[r] || 0) + 1; });
      Object.keys(c).forEach(function (k) {
        if (c[k] < 4) return;
        var r = +k, four = p.hand.filter(function (id) { return rankOf(id) === r; });
        p.hand = p.hand.filter(function (id) { return rankOf(id) !== r; });
        four.forEach(function (id) { st.out.push(id); });
        if (st.dead.indexOf(r) < 0) st.dead.push(r);
        events.push({ type: 'four', seat: seat, r: r, cards: four });
        pushLog(st, { k: 'four', seat: seat, r: r });
      });
    });
  }
  /* Places (asked by the game owner): the game does not stop at the first winner. Whoever has no cards left gets the
     next place and sits out; when only one player still has cards, they are 4th and the match ends. */
  function active(st, i) { return st.order.indexOf(i) < 0; }
  function nextActive(st, from) { for (var k = 1; k <= N; k++) { var s = (from + k) % N; if (active(st, s)) return s; } return from; }
  // returns true when the match is over
  function finishCheck(st, events, first) {
    var seats = [0, 1, 2, 3];
    if (first !== undefined) seats.sort(function (a, b) { return (a === first ? -1 : 0) - (b === first ? -1 : 0); }); // the player who just played first
    seats.forEach(function (i) {
      if (active(st, i) && !st.players[i].hand.length) {
        st.order.push(i);
        events.push({ type: 'cfinish', seat: i, place: st.order.length });
        pushLog(st, { k: 'finish', seat: i, place: st.order.length });
      }
    });
    if (st.order.length < N - 1) return false;
    for (var i = 0; i < N; i++) if (active(st, i)) { st.order.push(i); events.push({ type: 'cfinish', seat: i, place: N }); }
    st.phase = 'matchEnd';
    st.winners = st.order.slice(); // seats by place: 1st, 2nd, 3rd, 4th
    return true;
  }

  // one game = one "round" (the shared session code calls startRound to begin)
  function startRound(st) {
    st.round += 1;
    st.starter = st.round === 1 ? Math.floor(Math.random() * N) : (st.starter + 1) % N;
    var deck = shuffle(newDeck());
    st.players.forEach(function (p, i) { p.hand = deck.slice(i * HAND, (i + 1) * HAND).sort(byRank); });
    st.pile = []; st.last = null; st.out = []; st.dead = []; st.order = []; st.turn = st.starter; st.phase = 'play'; st.winners = null;
    st.log = [{ k: 'start', seat: st.starter }];
    var events = [{ type: 'roundStart', starter: st.starter }];
    discardFours(st, events);
    newDecl(st, 0);
    events.push({ type: 'decl', r: st.decl });
    finishCheck(st, events);
    st.events = events;
    st.seq++;
  }

  /* ---------- actions (each returns true when accepted) ---------- */
  // play: { type: 'play', cards: [ids] } — 1..4 of the player's own cards, during their turn only
  function applyMove(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv || mv.type !== 'play' || !Array.isArray(mv.cards)) return false;
    var p = st.players[seat], ids = mv.cards.map(String);
    if (!ids.length || ids.length > MAX_PLAY) return false;
    var uniq = ids.filter(function (id, i) { return ids.indexOf(id) === i; });
    if (uniq.length !== ids.length || !ids.every(function (id) { return p.hand.indexOf(id) >= 0; })) return false;
    st.last = null; // with friends: playing accepts the previous play (nobody called LIAR! in time)
    p.hand = p.hand.filter(function (id) { return ids.indexOf(id) < 0; });
    ids.forEach(function (id) { st.pile.push(id); });
    st.last = { seat: seat, cards: ids, decl: st.decl };
    st.claimed += ids.length;
    // a timed LIAR! window — with friends only for someone's last cards; otherwise the next player plays at once
    if (st.overlap && p.hand.length) st.turn = nextActive(st, seat); else st.phase = 'window';
    st.events = [{ type: 'cplay', seat: seat, n: ids.length, decl: st.decl, last: !p.hand.length }];
    pushLog(st, { k: 'play', seat: seat, n: ids.length, r: st.decl });
    st.seq++;
    return true;
  }

  // the challenge window closed without a LIAR! call: the next player plays, same announcement
  function closeWindow(st) {
    if (st.phase !== 'window' || !st.last) return false;
    var who = st.last.seat, events = [];
    if (st.overlap) st.last = null; // with friends a call stays possible during the next turn: the closed play is final
    if (finishCheck(st, events, who)) { st.events = events; st.seq++; return true; }
    st.turn = nextActive(st, who);
    st.phase = 'play';
    events.push({ type: 'cnext', seat: st.turn, decl: st.decl });
    st.events = events;
    st.seq++;
    return true;
  }

  // a LIAR! call by `seat` against the last play
  function challenge(st, seat) {
    var open = st.phase === 'window' || (st.overlap && st.phase === 'play');
    if (!open || !st.last || !(seat >= 0 && seat < N) || seat === st.last.seat || !active(st, seat)) return false;
    var L = st.last, truth = L.cards.every(function (id) { return rankOf(id) === L.decl; });
    var taker = truth ? seat : L.seat, n = st.pile.length;
    st.pile.forEach(function (id) { st.players[taker].hand.push(id); });
    st.players[taker].hand.sort(byRank);
    st.pile = [];
    var events = [{ type: 'liar', by: seat, seat: L.seat, cards: L.cards.slice(), decl: L.decl, truth: truth, taker: taker, n: n }];
    pushLog(st, { k: 'liar', by: seat, seat: L.seat });
    pushLog(st, { k: truth ? 'truth' : 'caught', seat: L.seat });
    pushLog(st, { k: 'took', seat: taker, n: n });
    st.last = null;
    discardFours(st, events);
    if (!finishCheck(st, events, L.seat)) {
      newDecl(st, L.decl);
      events.push({ type: 'decl', r: st.decl });
      var starter = truth ? L.seat : seat; // truthful player starts / whoever caught the liar starts
      st.turn = active(st, starter) ? starter : nextActive(st, starter);
      st.phase = 'play';
    }
    st.events = events;
    st.seq++;
    return true;
  }


  function viewFor(st, seat) {
    return {
      variant: 'cheat', seq: st.seq, n: N, mySeat: seat, phase: st.phase, round: st.round, starter: st.starter, turn: st.turn,
      decl: st.decl, claimed: st.claimed, pileCount: st.pile.length, maxPlay: MAX_PLAY, overlap: !!st.overlap,
      out: st.out.slice(), dead: st.dead.slice(), // discarded fours are public (face up)
      last: st.last ? { seat: st.last.seat, n: st.last.cards.length, decl: st.last.decl } : null, // never the cards
      hand: seat >= 0 ? st.players[seat].hand.slice() : [],
      players: st.players.map(function (p, i) { return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', count: p.hand.length, place: st.order.indexOf(i) + 1 }; }),
      log: st.log.slice(-8), events: st.events || [], winners: st.winners ? st.winners.slice() : null
    };
  }

  /* ---------- computer players: they only use what a real player could know ---------- */
  function botMove(st, seat, level) {
    var p = st.players[seat], d = st.decl, cnt = {};
    p.hand.forEach(function (id) { var r = rankOf(id); cnt[r] = (cnt[r] || 0) + 1; });
    var real = p.hand.filter(function (id) { return rankOf(id) === d; });
    // bluff cards: first the values held alone (pairs / triples are kept, they may become a four and leave the game)
    var others = p.hand.filter(function (id) { return rankOf(id) !== d; }).sort(function (a, b) { return cnt[rankOf(a)] - cnt[rankOf(b)]; });
    var cards;
    if (real.length) {
      cards = real.slice(0, MAX_PLAY);
      var extra = level === 'hard' ? 0.3 : level === 'easy' ? 0.05 : 0.15; // sometimes slip a wrong card in with true ones
      if (others.length && cards.length < MAX_PLAY && p.hand.length > cards.length + 1 && Math.random() < extra) cards.push(others[0]);
    } else {
      var two = p.hand.length > 6 && Math.random() < (level === 'easy' ? 0.15 : 0.35); // must bluff: 1 card, sometimes 2
      cards = others.slice(0, two ? 2 : 1);
    }
    return { type: 'play', cards: cards };
  }
  // should `seat` call LIAR! on the last play? (its own cards + what was announced in public only)
  function botChallenge(st, seat, level) {
    var L = st.last; if (!L || L.seat === seat || !active(st, seat)) return false;
    var mine = st.players[seat].hand.filter(function (id) { return rankOf(id) === L.decl; }).length;
    var possible = 4 - mine, n = L.cards.length;
    if (n > possible) return Math.random() < (level === 'easy' ? 0.7 : 0.97); // impossible: certainly a lie
    // under the same announcement more cards were claimed than can exist → somebody lied, maybe this one
    var over = st.claimed + mine > 4;
    var p = 0.01 + 0.04 * (n - 1) + 0.08 * (mine / 4) + (n === possible ? 0.1 : 0) + (over ? 0.14 : 0);
    if (!st.players[L.seat].hand.length) p += 0.35;           // their last cards: stop the win
    else if (st.players[L.seat].hand.length <= 2) p += 0.08;
    p -= Math.min(0.08, st.pile.length * 0.006);                // a big pile makes a wrong call expensive
    p *= level === 'easy' ? 0.6 : level === 'hard' ? 1.1 : 0.85;
    return Math.random() < Math.max(0.01, Math.min(0.9, p));
  }

  window.Cheat = {
    createMatch: createMatch, startRound: startRound, applyMove: applyMove, closeWindow: closeWindow, challenge: challenge,
    viewFor: viewFor, botMove: botMove, botChallenge: botChallenge, rankOf: rankOf,
    WINDOW_MS: WINDOW_MS, MAX_PLAY: MAX_PLAY, N: N
  };
})();
