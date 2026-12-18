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
   - Three cards of the same value in hand (optional — the player may also just play one card, or lay two of them):
     instead of playing, the player may lay the three on their pile
     AND take either one opponent's whole pile or all the table cards (special ability).
   - A round ends when every card has been played. Cards left on the table count for nobody.
   - Scoring per round: values 1..7 = 5 points each, 8/9/10 = 10 points each, on the player's exposed pile.
     A player with zero exposed cards gets −50 (−100 if they were the round's first player).
   - The starting player rotates every round. The first player to reach 200 points wins; if nobody reaches 200
     in 10 rounds, the highest total wins. The winner gets 10 coins (paid on the winner's own device). */
(function () {
  'use strict';

  var SUITS = ['c', 'd', 'h', 's'];
  var HAND = 3, TABLE_START = 4, END_AT = 200;
  var MAX_ROUNDS = 10; // the game ends after 10 rounds (confirmed by the game owner)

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
    var st = { variant: 'm50', n: n, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', seq: 0, events: [], history: [], table: [], deck: [],
               rule: opts.rule === 'tarbeg' ? 'tarbeg' : 'base', ban: {},
               // goal chosen when the match is set up: 200 points (max 10 rounds) or 500 points (no round limit)
               endAt: +opts.target === 500 ? 500 : END_AT, maxRounds: +opts.target === 500 ? 0 : MAX_ROUNDS };
    for (var i = 0; i < n; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [], pile: [], total: 0 });
    }
    // which neighbours get linked on each deal: a new random order for every match
    st.linkOrder = shuffle(Array.apply(null, Array(n)).map(function (x, i) { return i; }));
    return st;
  }

  /* ---------- weighted dealing (asked by the game owner) ----------
     Every deal of 3 cards links two players that follow each other in turn order: with a high chance they each
     get a card of the same value. Which pair is linked changes every deal, in an order shuffled for every match
     (e.g. deal 1: players 2&3, deal 2: 1&2, deal 3: 3&4, deal 4: 4&1 …).
     Deals 2 and 3 of a round have the biggest chance that one player gets two cards of the same value; the last
     deal, if nobody has exposed cards yet, has a big chance that one player gets two or three of the same value. */
  var ODDS = { link: 0.7, pairEarly: 0.5, pairOther: 0.15, lastBig: 0.75, lastTriple: 0.4 };
  function takeRank(st, r, avoid) {
    for (var i = st.deck.length - 1; i >= 0; i--) if (st.deck[i].r === r && avoid.indexOf(st.deck[i]) < 0) return st.deck.splice(i, 1)[0];
    return null;
  }
  function rankWith(st, n) { // a value with at least n cards left in the deck
    var c = {}; st.deck.forEach(function (x) { c[x.r] = (c[x.r] || 0) + 1; });
    var ok = Object.keys(c).filter(function (r) { return c[r] >= n; });
    return ok.length ? +ok[Math.floor(Math.random() * ok.length)] : 0;
  }
  /* Exposure goals (asked by the game owner): by the end of deal 2 at least two players have exposed cards; by the
     end of deal 4 (deal 3, the last one, with 4 players) at least one more player too. On those deals the players
     still without exposed cards get hands that force them to take (the table's top value, or an opponent's top value);
     several candidate deals are played out in advance and the first one that reaches the goal is used. */
  function exposureGoal(st, dealNo, last) {
    if (dealNo === 0) return 1;             // a head start: someone takes during deal 1
    if (dealNo === 1) return 2;
    if (st.n === 2 && dealNo >= 2 && dealNo <= 3) return 2;
    if (st.n === 4 && (dealNo === 2 || last)) return 3;
    return 0;
  }
  function forceHands(st, hands, first, give) {
    var n = st.n, goal = exposureGoal(st, st.dealNo || 0, st.deck.length <= HAND * n);
    if (st.players.filter(function (p) { return p.pile.length; }).length >= goal) return;
    var top = st.table.length ? st.table[st.table.length - 1].r : 0, below = 0;
    for (var i = st.table.length - 1; i >= 0; i--) if (st.table[i].r !== top) { below = st.table[i].r; break; }
    var fillers = []; // values of the "escape" cards given so far: the next player gets those, so escaping feeds them
    for (var j = 0; j < n; j++) {
      var seat = (first + j) % n;
      if (st.players[seat].pile.length || Math.random() < 0.15) continue;
      var opts = [top, below].concat(fillers);
      st.players.forEach(function (q, s) { if (s !== seat && q.pile.length) opts.push(q.pile[q.pile.length - 1].r); });
      opts = opts.filter(function (x) { return x; });
      // the first needy player usually aims at the table top; later ones usually at an earlier player's escape card
      var main = j === 0 && Math.random() < 0.7 ? top : (fillers.length && Math.random() < 0.6 ? fillers[fillers.length - 1] : opts[Math.floor(Math.random() * opts.length)]);
      if (!main) continue;
      var want = Math.random() < 0.5 ? 2 : 3, c;
      while (hands[seat].length < want && (c = takeRank(st, main, []))) give(seat, c);
      while (hands[seat].length < HAND && st.deck.length) { c = st.deck.splice(Math.floor(Math.random() * st.deck.length), 1)[0]; give(seat, c); fillers.push(c.r); }
    }
  }
  // One candidate deal, taken from st.deck (the caller works on a copy of the deck).
  function makeHands(st, first, force) {
    var n = st.n, hands = [];
    for (var i = 0; i < n; i++) hands.push([]);
    var dealNo = st.dealNo || 0, last = st.deck.length <= HAND * n;
    var give = function (seat, c) { if (c && hands[seat].length < HAND) hands[seat].push(c); };
    if (force) forceHands(st, hands, first, give);
    // 1) the linked neighbours share a value
    if (st.deck.length >= HAND * n && Math.random() < ODDS.link) {
      var a = st.linkOrder[dealNo % st.linkOrder.length], b = (a + 1) % n, r = rankWith(st, 2);
      if (r && hands[a].length < HAND && hands[b].length < HAND) { give(a, takeRank(st, r, [])); give(b, takeRank(st, r, [])); }
    }
    // 2) two (or three) of the same value in one hand
    var noneExposed = st.players.every(function (p) { return !p.pile.length; });
    var big = 0;
    if (last && noneExposed && Math.random() < ODDS.lastBig) big = Math.random() < ODDS.lastTriple ? 3 : 2;
    else if (Math.random() < (dealNo === 1 || dealNo === 2 ? ODDS.pairEarly : ODDS.pairOther)) big = 2;
    if (big) {
      var who = Math.floor(Math.random() * n), room = HAND - hands[who].length, r2 = rankWith(st, Math.min(big, room));
      if (r2 && room >= 2) for (var k = 0; k < Math.min(big, room); k++) give(who, takeRank(st, r2, []));
    }
    // 3) the rest at random, in the usual order starting from the round's first player
    for (var k2 = 0; k2 < HAND; k2++) {
      for (var j = 0; j < n; j++) {
        var seat = (st.starter + j) % n;
        if (hands[seat].length <= k2 && st.deck.length) hands[seat].push(st.deck.pop());
      }
    }
    return hands.map(function (h) { return shuffle(h); });
  }
  // Plays the coming deal out in advance (everyone playing like the computer) and counts the exposed players.
  function lookAhead(st, hands, first) {
    var sim = { variant: 'm50', n: st.n, round: st.round, starter: st.starter, turn: first, phase: 'play', seq: 0, events: [], history: [],
                table: st.table.slice(), deck: [], dealNo: 99, linkOrder: st.linkOrder,
                players: st.players.map(function (p, i) { return { name: p.name, kind: 'bot', hand: hands[i].slice(), pile: p.pile.slice(), total: p.total }; }) };
    for (var guard = 0; sim.phase === 'play' && guard < 60; guard++) {
      var mv = botMove(sim, sim.turn, 'normal'); if (!mv || !applyMove(sim, sim.turn, mv)) break;
    }
    return sim.players.filter(function (p) { return p.pile.length; }).length;
  }
  function dealHands(st, first) {
    var n = st.n, dealNo = st.dealNo || 0;
    if (first === undefined) first = st.starter;
    var goal = exposureGoal(st, dealNo, st.deck.length <= HAND * n);
    var exposed = st.players.filter(function (p) { return p.pile.length; }).length;
    var tries = goal > exposed ? 150 : 1, best = null, bestScore = -1, saved = st.deck;
    for (var t = 0; t < tries; t++) {
      st.deck = saved.slice();
      var hands = makeHands(st, first, tries > 1 && t % 3 !== 2); // mostly forced hands, sometimes a plain weighted deal
      var cand = { hands: hands, deck: st.deck };
      st.deck = saved;
      if (tries === 1) { best = cand; break; }
      var score = Math.min(lookAhead(st, hands, first), lookAhead(st, hands, first)); // must work twice (players are a bit random)
      if (score > bestScore) { bestScore = score; best = cand; }
      if (score >= goal) break;
    }
    st.deck = best.deck;
    best.hands.forEach(function (h, s) { h.forEach(function (c) { st.players[s].hand.push(c); }); });
    st.dealNo = dealNo + 1;
  }

  function startRound(st) {
    st.round += 1;
    st.starter = st.round === 1 ? 0 : (st.starter + 1) % st.n; // round 1: player 1, then the next player each round
    st.deck = shuffle(newDeck());
    st.table = st.deck.splice(st.deck.length - TABLE_START, TABLE_START);
    st.players.forEach(function (p) { p.hand = []; p.pile = []; });
    st.dealNo = 0;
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
      if (g[r].length >= 2) out.push({ type: 'pair', rank: +r }); // with three, laying just two is allowed too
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
    if (mv.type === 'pair' && have >= 2) return { type: 'pair', rank: r }; // three of a kind: the special ability is optional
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

    // base rule: a table top that matches somebody's exposed card goes to that pile by itself
    if (st.rule !== 'tarbeg') autoFeed(st, seat, mv.type === 'play' && mv.target !== null && mv.target !== 'table' ? mv.target : null, events);

    // next player who still has cards; new hands when everybody is empty; round over when the deck is empty too
    var anyHand = st.players.some(function (q) { return q.hand.length; });
    if (!anyHand && st.deck.length) { dealHands(st, (seat + 1) % st.n); events.push({ type: 'deal' }); anyHand = true; }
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

  /* Base rule (asked by the game owner): whenever the table stack's top card has the same value as a player's exposed
     card (any player, the mover included), the table's cards of that value go straight onto that player's pile.
     If several players match: first the player whose pile just changed, then in turn order from the mover. */
  function topR(a) { return a.length ? a[a.length - 1].r : 0; }
  function popRun(a, r) { var out = []; while (a.length && a[a.length - 1].r === r) out.unshift(a.pop()); return out; }
  function autoFeed(st, mover, prefer, events) {
    for (var guard = 0; guard < 12; guard++) {
      var r = topR(st.table); if (!r) return;
      var order = prefer !== null && prefer !== undefined ? [prefer] : [];
      for (var k = 0; k < st.n; k++) { var s = (mover + k) % st.n; if (order.indexOf(s) < 0) order.push(s); }
      var who = order.filter(function (s2) { return topR(st.players[s2].pile) === r; })[0];
      if (who === undefined) return;
      var run = popRun(st.table, r), pl = st.players[who].pile;
      run.forEach(function (x) { pl.push(x); });
      events.push({ type: 'feed', from: 'table', to: who, cards: run.map(function (x) { return x.id; }) });
    }
  }

  /* "Tarbeg" rule (room option): whenever two exposed tops show the same value (the table stack and/or players'
     piles), the FIRST player in the room to press "Tarbeg" — at any time, not only on their turn — gets all those
     cards of that value (their own pile keeps its cards). Pressing with nothing to take: no Tarbeg for 1 minute. */
  var BAN_MS = 60000;
  function tarbegValue(st, seat) {
    var src = [];
    if (st.table.length) src.push({ from: 'table', a: st.table });
    st.players.forEach(function (p, i) { if (p.pile.length) src.push({ from: i, a: p.pile }); });
    var best = 0, bestN = 0;
    src.forEach(function (s) {
      var r = topR(s.a), same = src.filter(function (x) { return topR(x.a) === r; });
      if (same.length < 2) return;
      var n = 0; same.forEach(function (x) { if (x.from !== seat) for (var i = x.a.length - 1; i >= 0 && x.a[i].r === r; i--) n++; });
      if (n > bestN) { bestN = n; best = r; }
    });
    return best;
  }
  function tarbeg(st, seat, now) {
    if (st.rule !== 'tarbeg' || st.phase !== 'play' || !(seat >= 0 && seat < st.n)) return null;
    if ((st.ban[seat] || 0) > now) return null;
    var r = tarbegValue(st, seat);
    if (!r) { st.ban[seat] = now + BAN_MS; st.events = [{ type: 'tarbegFail', seat: seat }]; st.seq++; return 'fail'; }
    var pl = st.players[seat].pile, parts = [];
    if (topR(st.table) === r) parts.push({ from: 'table', cards: popRun(st.table, r) });
    st.players.forEach(function (p, i) { if (i !== seat && topR(p.pile) === r) parts.push({ from: i, cards: popRun(p.pile, r) }); });
    parts.forEach(function (pt) { pt.cards.forEach(function (x) { pl.push(x); }); pt.cards = pt.cards.map(function (x) { return x.id; }); });
    st.events = [{ type: 'tarbeg', seat: seat, rank: r, parts: parts }];
    st.seq++;
    return 'ok';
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
    // the first to reach 200 points wins (checked when the round's points are counted; if several pass 200 in the
    // same round, the highest total wins). Nobody at 200 after 10 rounds: the highest total wins.
    var high = Math.max.apply(null, st.players.map(function (p) { return p.total; }));
    var goal = st.endAt || END_AT, maxR = st.maxRounds === undefined ? MAX_ROUNDS : st.maxRounds;
    if (high >= goal || (maxR && st.round >= maxR)) {
      res.by200 = high >= goal;
      st.winners = st.players.map(function (p, i) { return p.total === high ? i : -1; }).filter(function (i) { return i >= 0; });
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
      winners: st.phase === 'matchEnd' ? st.winners.slice() : null, endAt: st.endAt || END_AT, maxRounds: st.maxRounds === undefined ? MAX_ROUNDS : st.maxRounds,
      rule: st.rule || 'base', banLeft: seat >= 0 && st.ban ? Math.max(0, (st.ban[seat] || 0) - Date.now()) : 0
    };
  }

  /* ---------- bot: the HIGHEST score wins, so it collects (and steals from opponents when it can) ---------- */
  function cost(st, seat, mv) { // lower = better
    var p = st.players[seat], first = p.pile.length ? 0 : 50; // the first exposed card also avoids the −50
    if (mv.type === 'play') {
      var c = p.hand.filter(function (h) { return h.id === mv.card; })[0];
      if (mv.target === null) return Math.random() * 0.5;           // dropping gains nothing
      if (mv.target === seat) return -(points(c) + first);          // onto my own pile
      var gain = points(c), stolen = 0;
      if (mv.target === 'table') { for (var j = st.table.length - 1; j >= 0 && st.table[j].r === c.r; j--) gain += points(st.table[j]); }
      else { var op = st.players[mv.target].pile; for (var i = op.length - 1; i >= 0 && op[i].r === c.r; i--) { gain += points(op[i]); stolen += points(op[i]); } }
      return -(gain + stolen + first);                               // cards taken from an opponent count twice
    }
    if (mv.type === 'pair') { var pr = p.hand.filter(function (h) { return h.r === mv.rank; }).slice(0, 2); return -(points(pr[0]) + points(pr[1]) + first) + 1; }
    if (mv.type === 'triple') {
      var took = mv.target === 'table' ? pilePoints(st.table) : pilePoints(st.players[mv.target].pile) * 2;
      var tr = p.hand.filter(function (h) { return h.r === mv.rank; }).slice(0, 3).reduce(function (a, x) { return a + points(x); }, 0);
      return -(tr + took + first);
    }
    return 99;
  }  function botMove(st, seat, level) {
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
    tarbeg: tarbeg, tarbegValue: tarbegValue, BAN_MS: BAN_MS,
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
      Object.keys(g).forEach(function (r) { if (g[r] >= 2) pairs.push(+r); if (g[r] >= 3) triples.push(+r); });
      return { pairs: pairs, triples: triples };
    },
    _card: card
  };
})();
