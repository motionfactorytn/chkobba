/* Chkobba -50: rules engine (independent from the classic Chkobba engine).
   Pure state + rules, no DOM. The host runs it; guests only receive views.

   Rules (as agreed with the game owner):
   - 40-card deck, 2 or 4 players, each player alone (no teams).
   - Each round: 4 cards face up on the table, stacked on top of each other (one pile, the top card shows);
     3 cards to every player; new hands of 3 until the deck is empty. A card that takes nothing goes on top of the table stack.
   - Playing a card is a forced capture when its value matches the TOP card of the table stack or of an opponent's
     exposed pile; same value only (no sums). If several targets are possible the player picks one.
     From either stack the consecutive cards of that value on top are taken (chain).
     The taken cards and the played card go face up on top of the player's own exposed pile.
     No match → the card stays on the table.
   - A card with the same value as the top of the player's OWN pile may also be put on top of it (optional;
     if a capture is forced, the player chooses between that capture and their own pile).
   - Two cards of the same value in hand: instead of playing a card, the player may lay both on their pile.
   - Three cards of the same value in hand: instead of playing, the player may lay the three on their pile
     AND take either one opponent's whole pile or all the table cards (special ability).
   - A round ends when every card has been played. Cards left on the table count for nobody.
   - Scoring per round: values 1..7 = 5 points each, 8/9/10 = 10 points each, on the player's exposed pile.
     A player with zero exposed cards gets −50 (−100 if they were the round's first player).
   - The starting player rotates every round. When somebody's total goes above 200 the game ends and the
     LOWEST total wins. */
(function () {
  'use strict';

  var SUITS = ['c', 'd', 'h', 's'];
  var HAND = 3, TABLE_START = 4, END_AT = 200;
  var MAX_ROUNDS = 10; // safety stop (to be confirmed): with top-card-only taking, careful players can avoid taking forever

  function newDeck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 10; r++) d.push({ id: s + r, s: s, r: r }); });
    return d;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function card(id) { return { id: id, s: id[0], r: parseInt(id.slice(1), 10) }; }
  function rankOf(id) { return parseInt(String(id).slice(1), 10); }
  function points(c) { return c.r >= 8 ? 10 : 5; }
  function pilePoints(pile) { return pile.reduce(function (a, c) { return a + points(c); }, 0); }

  function createMatch(opts) {
    var n = (opts.mode | 0) === 4 ? 4 : 2; // 2 or 4 players
    var st = { variant: 'm50', n: n, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', seq: 0, events: [], history: [], table: [], deck: [] };
    for (var i = 0; i < n; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [], pile: [], total: 0 });
    }
    return st;
  }

  function dealHands(st) {
    for (var k = 0; k < HAND; k++) {
      for (var i = 0; i < st.n; i++) {
        var seat = (st.starter + i) % st.n;
        if (st.deck.length) st.players[seat].hand.push(st.deck.pop());
      }
    }
  }

  function startRound(st) {
    st.round += 1;
    st.starter = st.round === 1 ? 0 : (st.starter + 1) % st.n; // round 1: player 1, then the next player each round
    st.deck = shuffle(newDeck());
    st.table = st.deck.splice(st.deck.length - TABLE_START, TABLE_START);
    st.players.forEach(function (p) { p.hand = []; p.pile = []; });
    dealHands(st);
    st.turn = st.starter;
    st.phase = 'play';
    st.roundResult = null;
    st.events = [{ type: 'roundStart', round: st.round, starter: st.starter }];
    st.seq++;
  }

  /* ---------- legal moves ---------- */
  // Capture targets for a card value: 'table' and/or opponent seats whose pile top has that value.
  function targetsFor(st, seat, r) {
    var out = [];
    if (st.table.length && st.table[st.table.length - 1].r === r) out.push('table');
    st.players.forEach(function (p, i) {
      if (i !== seat && p.pile.length && p.pile[p.pile.length - 1].r === r) out.push(i);
    });
    return out;
  }
  // a card may also go on top of the player's OWN pile when its top card has the same value (optional)
  function ownOk(st, seat, r) { var pl = st.players[seat].pile; return pl.length > 0 && pl[pl.length - 1].r === r; }
  function groups(hand) { var g = {}; hand.forEach(function (c) { (g[c.r] = g[c.r] || []).push(c); }); return g; }

  function legalMoves(st, seat) {
    var p = st.players[seat], out = [];
    p.hand.forEach(function (c) {
      var tg = targetsFor(st, seat, c.r);
      if (!tg.length) out.push({ type: 'play', card: c.id, target: null });
      else tg.forEach(function (t) { out.push({ type: 'play', card: c.id, target: t }); });
      if (ownOk(st, seat, c.r)) out.push({ type: 'play', card: c.id, target: seat });
    });
    var g = groups(p.hand);
    Object.keys(g).forEach(function (r) {
      if (g[r].length === 2) out.push({ type: 'pair', rank: +r });
      if (g[r].length >= 3) {
        out.push({ type: 'triple', rank: +r, target: 'table' });
        st.players.forEach(function (q, i) { if (i !== seat) out.push({ type: 'triple', rank: +r, target: i }); });
      }
    });
    return out;
  }

  function sameTarget(a, b) { return a === b || (a !== null && b !== null && String(a) === String(b)); }

  // Normalises and validates a move; returns the cleaned move or null.
  function check(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv || typeof mv !== 'object') return null;
    var p = st.players[seat];
    if (mv.type === 'play') {
      var c = p.hand.filter(function (h) { return h.id === mv.card; })[0];
      if (!c) return null;
      var tg = targetsFor(st, seat, c.r), own = ownOk(st, seat, c.r);
      var t = mv.target === 'table' ? 'table' : (mv.target === null || mv.target === undefined ? null : +mv.target);
      if (t === seat) return own ? { type: 'play', card: c.id, target: seat } : null; // onto my own pile
      if (!tg.length) return t === null ? { type: 'play', card: c.id, target: null } : null;
      if (t === null) { if (tg.length === 1 && !own) t = tg[0]; else return null; } // several choices: the player must pick one
      if (!tg.some(function (x) { return sameTarget(x, t); })) return null;
      return { type: 'play', card: c.id, target: t };
    }
    var g = groups(p.hand), r = mv.rank | 0, have = (g[r] || []).length;
    if (mv.type === 'pair' && have === 2) return { type: 'pair', rank: r };
    if (mv.type === 'triple' && have >= 3) {
      var tt = mv.target === 'table' ? 'table' : +mv.target;
      if (tt !== 'table' && !(tt >= 0 && tt < st.n && tt !== seat)) return null;
      return { type: 'triple', rank: r, target: tt };
    }
    return null;
  }

  function takeFromHand(p, ids) {
    var out = [];
    ids.forEach(function (id) { var i = p.hand.findIndex(function (h) { return h.id === id; }); if (i >= 0) out.push(p.hand.splice(i, 1)[0]); });
    return out;
  }

  function applyMove(st, seat, raw) {
    var mv = check(st, seat, raw);
    if (!mv) return false;
    var p = st.players[seat], events = [];

    if (mv.type === 'play') {
      var c = takeFromHand(p, [mv.card])[0];
      if (mv.target === null) {
        st.table.push(c);
        events.push({ type: 'drop', seat: seat, card: c.id });
      } else if (mv.target === seat) {
        p.pile.push(c);
        events.push({ type: 'stack', seat: seat, card: c.id });
      } else {
        var taken = [];
        if (mv.target === 'table') {
          while (st.table.length && st.table[st.table.length - 1].r === c.r) taken.unshift(st.table.pop()); // the run on top of the table stack
        } else {
          var op = st.players[mv.target];
          while (op.pile.length && op.pile[op.pile.length - 1].r === c.r) taken.unshift(op.pile.pop()); // the chain on top
        }
        taken.forEach(function (x) { p.pile.push(x); });
        p.pile.push(c);
        events.push({ type: 'take', seat: seat, card: c.id, from: mv.target, cards: taken.map(function (x) { return x.id; }) });
      }
    } else if (mv.type === 'pair') {
      var two = p.hand.filter(function (h) { return h.r === mv.rank; }).slice(0, 2);
      takeFromHand(p, two.map(function (x) { return x.id; })).forEach(function (x) { p.pile.push(x); });
      events.push({ type: 'pair', seat: seat, cards: two.map(function (x) { return x.id; }) });
    } else if (mv.type === 'triple') {
      var three = p.hand.filter(function (h) { return h.r === mv.rank; }).slice(0, 3);
      takeFromHand(p, three.map(function (x) { return x.id; }));
      var took;
      if (mv.target === 'table') { took = st.table; st.table = []; }
      else { took = st.players[mv.target].pile; st.players[mv.target].pile = []; }
      took.forEach(function (x) { p.pile.push(x); });
      three.forEach(function (x) { p.pile.push(x); });
      events.push({ type: 'triple', seat: seat, cards: three.map(function (x) { return x.id; }), from: mv.target, took: took.map(function (x) { return x.id; }) });
    }

    // next player who still has cards; new hands when everybody is empty; round over when the deck is empty too
    var anyHand = st.players.some(function (q) { return q.hand.length; });
    if (!anyHand && st.deck.length) { dealHands(st); events.push({ type: 'deal' }); anyHand = true; }
    if (anyHand) {
      var t = seat;
      for (var k = 0; k < st.n; k++) { t = (t + 1) % st.n; if (st.players[t].hand.length) break; }
      st.turn = t;
    } else {
      endRound(st);
      events.push({ type: 'roundEnd' });
    }
    st.events = events;
    st.seq++;
    return true;
  }

  function endRound(st) {
    var rows = st.players.map(function (p, i) {
      var pts = pilePoints(p.pile), pen = 0;
      if (!p.pile.length) { pen = -50; if (i === st.starter) pen -= 50; }
      p.total += pts + pen;
      return { cards: p.pile.length, low: p.pile.filter(function (c) { return c.r <= 7; }).length, high: p.pile.filter(function (c) { return c.r >= 8; }).length,
               pts: pts, pen: pen, round: pts + pen, total: p.total };
    });
    var res = { round: st.round, starter: st.starter, rows: rows, left: st.table.map(function (c) { return c.id; }) };
    st.history.push(res);
    st.roundResult = res;
    if (st.players.some(function (p) { return p.total > END_AT; }) || st.round >= MAX_ROUNDS) {
      var low = Math.min.apply(null, st.players.map(function (p) { return p.total; }));
      st.winners = st.players.map(function (p, i) { return p.total === low ? i : -1; }).filter(function (i) { return i >= 0; });
      st.phase = 'matchEnd';
    } else st.phase = 'roundEnd';
  }

  function viewFor(st, seat) {
    return {
      variant: 'm50', seq: st.seq, n: st.n, mySeat: seat, phase: st.phase, round: st.round, starter: st.starter, turn: st.turn,
      deckCount: st.deck.length, table: st.table.map(function (c) { return c.id; }),
      hand: seat >= 0 ? st.players[seat].hand.map(function (c) { return c.id; }) : [],
      players: st.players.map(function (p) {
        return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', handCount: p.hand.length,
                 pile: p.pile.map(function (c) { return c.id; }), total: p.total, live: pilePoints(p.pile) };
      }),
      events: st.events || [], roundResult: st.roundResult || null, history: st.history.slice(),
      winners: st.phase === 'matchEnd' ? st.winners.slice() : null, endAt: END_AT, maxRounds: MAX_ROUNDS
    };
  }

  /* ---------- bot: lowest score wins, so it avoids taking cards ---------- */
  function cost(st, seat, mv) {
    var p = st.players[seat];
    if (mv.type === 'play') {
      var c = p.hand.filter(function (h) { return h.id === mv.card; })[0];
      if (mv.target === seat) return points(c) + 1; // onto my own pile: only adds my card
      if (mv.target === null) {
        // dropping is free now, but a dropped card may later be forced on someone: prefer dropping
        // values nobody can match soon; small random to vary play
        return -0.2 * (c.r >= 8 ? 1 : 0) + Math.random() * 0.1;
      }
      var gain = points(c);
      if (mv.target === 'table') { for (var j = st.table.length - 1; j >= 0 && st.table[j].r === c.r; j--) gain += points(st.table[j]); }
      else { var op = st.players[mv.target].pile; for (var i = op.length - 1; i >= 0 && op[i].r === c.r; i--) gain += points(op[i]); }
      return gain + (p.pile.length ? 0 : 25); // the first capture also loses the −50 bonus
    }
    if (mv.type === 'pair') return 10 + (p.pile.length ? 0 : 25) + 5;
    if (mv.type === 'triple') {
      var took = mv.target === 'table' ? pilePoints(st.table) : pilePoints(st.players[mv.target].pile);
      return 15 + took + (p.pile.length ? 0 : 25);
    }
    return 99;
  }
  function botMove(st, seat, level) {
    var moves = legalMoves(st, seat);
    if (!moves.length) return null;
    if (level === 'easy' && Math.random() < 0.35) return moves[Math.floor(Math.random() * moves.length)];
    var best = null, bc = Infinity;
    moves.forEach(function (m) { var c = cost(st, seat, m); if (c < bc) { bc = c; best = m; } });
    return best;
  }

  window.M50 = {
    createMatch: createMatch, startRound: startRound, applyMove: applyMove, viewFor: viewFor, botMove: botMove,
    legalMoves: legalMoves, points: points, rankOf: rankOf, END_AT: END_AT,
    // for the screen: capture targets of a card from a view ('table' / seat numbers)
    targetsInView: function (v, cardId) {
      var r = rankOf(cardId), out = []; // forced targets only (see ownInView for the optional own pile)
      if (v.table.length && rankOf(v.table[v.table.length - 1]) === r) out.push('table');
      v.players.forEach(function (p, i) { if (i !== v.mySeat && p.pile.length && rankOf(p.pile[p.pile.length - 1]) === r) out.push(i); });
      return out;
    },
    // can this card go on top of my own pile (same value as its top card)?
    ownInView: function (v, cardId) { var pl = v.players[v.mySeat].pile; return pl.length > 0 && rankOf(pl[pl.length - 1]) === rankOf(cardId); },
    // values the player holds 2 / 3+ times (special actions)
    specialsInView: function (v) {
      var g = {}; v.hand.forEach(function (id) { var r = rankOf(id); g[r] = (g[r] || 0) + 1; });
      var pairs = [], triples = [];
      Object.keys(g).forEach(function (r) { if (g[r] === 2) pairs.push(+r); if (g[r] >= 3) triples.push(+r); });
      return { pairs: pairs, triples: triples };
    },
    _card: card
  };
})();
