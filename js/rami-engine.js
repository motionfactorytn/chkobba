/* RAMI (رامي) mode: the game itself (turns, table, end of a round and of the match) and the computer players.
   Same contract as the other engines (createMatch, startRound, applyMove, viewFor, botMove), so rooms, spectators and
   computer players work as they do for the other games. The host runs it; a player only receives viewFor(st, seat).
   Combinations and points are in rami-rules.js.

   A turn is several moves by the same seat:
     { type: 'draw', from: 'stock' | 'disc' }      first
     { type: 'back' }                              not opened and the taken card does not help: put it back, draw from the pile
     { type: 'open', melds: [[ids], …] }           first combinations (71 points)
     { type: 'meld', ids }                         one more combination
     { type: 'add', m, ids, end }                  cards onto a combination of the table (or a real card for its joker)
     { type: 'throw', id }                         ends the turn */
(function () {
  'use strict';
  var R = window.RamiRules, CFG = R.CFG;

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pushLog(st, e) { st.log.push(e); if (st.log.length > 30) st.log.shift(); }

  function createMatch(opts) {
    var n = (opts.players || []).length === 2 ? 2 : 4;
    var st = { variant: 'rami', n: n, players: [], round: 0, starter: -1, turn: 0, phase: 'lobby', step: 'draw', seq: 0, events: [], log: [],
               stock: [], disc: [], melds: [], need: CFG.OPEN, shuffles: 0, took: null, tookFrom: -1, drawn: null, noDisc: false, thrower: -1, results: null, winners: null };
    for (var i = 0; i < n; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [], opened: false, openPts: 0, total: 0 });
    }
    return st;
  }

  // first deal of a match: is every hand fair (the starter's with its 15 cards)?
  function fairDeal(deck, n, starter) {
    for (var i = 0; i < n; i++) {
      var h = deck.slice(i * CFG.HAND, (i + 1) * CFG.HAND);
      if (i === starter) h = h.concat(deck.slice(n * CFG.HAND, n * CFG.HAND + CFG.FIRST_EXTRA));
      if (!R.fairHand(h)) return false;
    }
    return true;
  }
  function startRound(st) {
    st.round += 1;
    st.starter = st.round === 1 ? Math.floor(Math.random() * st.n) : (st.starter + 1) % st.n;
    deal(st);
  }
  function deal(st) {
    st.vote = null; st.asked = {};
    st.stock = shuffle(R.newDeck());
    if (st.round === 1) for (var k = 0; k < 500 && !fairDeal(st.stock, st.n, st.starter); k++) shuffle(st.stock);
    st.players.forEach(function (p) { p.hand = st.stock.splice(0, CFG.HAND); p.opened = false; p.openPts = 0; p.pen = 0; p.zal = 0; p.place = 0; });
    st.disc = []; // the first player throws the first card
    st.melds = []; st.need = CFG.OPEN; st.shuffles = 0; st.results = null; st.winners = null;
    st.phase = 'play'; st.turn = st.starter; st.thrower = -1;
    st.lap = -1; newTurn(st);
    // they start with 15 cards and do not draw
    var fp = st.players[st.starter]; fp.hand = fp.hand.concat(st.stock.splice(0, CFG.FIRST_EXTRA)); st.step = 'play';
    st.log = [{ k: 'start', seat: st.starter }];
    st.events = [{ type: 'roundStart', starter: st.starter }, { type: 'rmDeal' }];
    st.seq++;
  }

  /* ---------- "fresh" (فريش): until the first card is thrown, a player may ask for a new deal ----------
     Everybody has to say yes. One no (or no answer in time) and the round goes on. Each player may ask once per deal. */
  function canAsk(st, seat) { return st.phase === 'play' && st.lap === 0 && !st.vote && seat >= 0 && seat < st.n && !st.asked[seat]; }
  function ask(st, seat) {
    if (!canAsk(st, seat)) return false;
    st.voteId = (st.voteId || 0) + 1; st.asked[seat] = 1;
    st.vote = { id: st.voteId, by: seat, yes: st.players.map(function (_, i) { return i === seat; }) };
    st.events = [{ type: 'rmAsk', seat: seat }]; st.seq++;
    return true;
  }
  function answer(st, seat, id, yes) {
    var v = st.vote;
    if (!v || v.id !== id || !(seat >= 0 && seat < st.n) || v.yes[seat]) return false;
    if (!yes) { st.vote = null; st.events = [{ type: 'rmRefuse', seat: seat }]; st.seq++; return true; }
    v.yes[seat] = true;
    if (v.yes.every(Boolean)) { deal(st); st.events.unshift({ type: 'rmRedeal' }); return true; }
    st.events = [{ type: 'rmYes', seat: seat }]; st.seq++;
    return true;
  }
  // time is over: whoever did not answer counts as no
  function voteTimeout(st) {
    if (!st.vote) return false;
    var seat = st.vote.yes.indexOf(false);
    st.vote = null; st.events = [{ type: 'rmRefuse', seat: seat, late: true }]; st.seq++;
    return true;
  }
  // a computer player only refuses with a hand that can open right away (or when it has already opened)
  function botAnswer(st, seat) { var p = st.players[seat]; return !p.opened && !solve(p.hand, { need: st.need }); }

  function newTurn(st) { st.tid = (st.tid || 0) + 1; // one number per turn: the turn clock does not restart at every step
    st.step = 'draw'; st.took = null; st.tookFrom = -1; st.drawn = null; st.low = false;
    st.lap++; // turns played in this round: 0 to n - 1 = everybody's first turn
    st.noDisc = !CFG.FIRST_LAP_TAKE && st.lap < st.n; }

  /* ---------- end of a round / match ---------- */
  function alive(st) { return st.players.filter(function (p) { return !p.place; }).length; }
  function nextSeat(st, seat) { do { seat = (seat + 1) % st.n; } while (st.players[seat].place); return seat; }
  // a player got rid of all their cards: they take the next place and the others go on, until only one is left
  function goOut(st, seat, ev, thrown) {
    var p = st.players[seat], z = st.took && st.tookFrom >= 0 && st.tookFrom !== seat && !st.players[st.tookFrom].place ? st.tookFrom : -1;
    p.place = st.n - alive(st) + 1;
    if (z >= 0) st.players[z].zal += CFG.ZALTA;
    ev.push({ type: 'rmOut', seat: seat, place: p.place, zalta: z });
    pushLog(st, { k: 'close', seat: seat });
    if (z >= 0) pushLog(st, { k: 'zalta', seat: z });
    if (alive(st) <= 1) { endRound(st, seat, ev); return; }
    if (!thrown) st.thrower = -1; // the card on top was not thrown just now: no zalta with it
    st.turn = nextSeat(st, seat); newTurn(st);
  }
  function endRound(st, closer, ev) { // closer -1: no cards left to draw
    var none = st.players.every(function (p) { return !p.place; });
    st.results = st.players.map(function (p) {
      var pts = none || p.place ? 0 : p.opened ? R.handPoints(p.hand) : CFG.NOT_OPENED;
      pts += (p.zal || 0) + (p.pen || 0); // also for a player who finished
      p.total += pts;
      return { pts: pts, hand: p.hand.slice(), opened: p.opened, zalta: p.zal > 0, zal: p.zal || 0, pen: p.pen || 0, closer: p.place === 1, place: p.place };
    });
    ev.push({ type: 'rmClose', seat: closer, zalta: -1 });
    if (closer < 0) pushLog(st, { k: 'void' });
    var tot = st.players.map(function (p) { return p.total; }), min = Math.min.apply(null, tot);
    var best = tot.map(function (_, i) { return i; }).filter(function (i) { return tot[i] === min; });
    // somebody reached the limit: the lowest total wins (two players equal: one more round)
    if (Math.max.apply(null, tot) >= CFG.TARGET && best.length === 1) { st.phase = 'matchEnd'; st.winners = best; } else st.phase = 'roundEnd';
  }

  // the pile is empty: the thrown cards (but the top one) are shuffled again. False: no more cards, the round is a draw.
  function refill(st, ev) {
    if (st.stock.length) return true;
    if (st.shuffles >= CFG.RESHUFFLES || st.disc.length < 2) return false;
    var top = st.disc.pop();
    st.stock = shuffle(st.disc); st.disc = [top]; st.shuffles++;
    ev.push({ type: 'rmShuffle' }); pushLog(st, { k: 'shuffle' });
    return true;
  }

  function own(hand, ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 15) return false;
    return ids.every(function (id, i) { return typeof id === 'string' && hand.indexOf(id) >= 0 && ids.indexOf(id) === i; });
  }
  function without(hand, ids) { return hand.filter(function (id) { return ids.indexOf(id) < 0; }); }

  // nobody may throw a card that fits a combination of the table. A player who has not opened cannot lay it either: when every
  // card they may throw fits, they throw one without a penalty.
  function onTable(table, id) { return table.some(function (m) { return !!R.extend(m, [id]); }); }
  function wrongThrow(st, seat, id) {
    var p = st.players[seat];
    if (!(CFG.WRONG_THROW > 0) || !onTable(st.melds, id)) return false;
    return p.opened || R.throwable(p.hand, st.took).some(function (x) { return !onTable(st.melds, x); });
  }

  // Can this hand be finished now, adding cards to the combinations of the table and throwing the last one (or adding it too, when it fits)? → the next move, or null
  function finish(table, hand) {
    var nodes = 0;
    return (function go(tb, h) {
      if (h.length === 1) {
        if (CFG.WRONG_THROW > 0) for (var q = 0; q < tb.length; q++) if (R.extend(tb[q], h)) return { type: 'add', m: q, ids: h.slice(), end: 'hi' }; // in place of a joker: the joker is then the last card
        return { type: 'throw', id: h[0] };
      }
      if (!h.length || h.length > 6) return null;
      for (var k = 0; k < h.length; k++) for (var i = 0; i < tb.length; i++) for (var e = 0; e < 2; e++) {
        if (++nodes > 4000) return null;
        var end = e ? 'lo' : 'hi', x = R.extend(tb[i], [h[k]], end);
        if (!x || x.back.length) continue;
        var t2 = tb.slice(); t2[i] = x.meld;
        if (go(t2, without(h, [h[k]]))) return { type: 'add', m: i, ids: [h[k]], end: end };
      }
      return null;
    })(table, hand);
  }
  // "full" opening: below the highest one is allowed (never below 71) when the whole hand goes in this turn
  function fullOpening(table, ms, rest) { return !!(CFG.FULL_OPEN_BELOW && R.opening(ms, CFG.OPEN).ok && finish(table.concat(ms), rest)); }
  function mustFinish(st, hand) { return !!st.low && hand.length > 1 && !!finish(st.melds, hand); }

  function applyMove(st, seat, mv) {
    if (st.phase !== 'play' || st.vote || st.turn !== seat || !mv || typeof mv !== 'object') return false;
    var p = st.players[seat], ev = [], i, m;

    if (st.step === 'draw') {
      if (mv.type !== 'draw') return false;
      if (mv.from === 'disc') {
        if (st.noDisc || !st.disc.length) return false;
        st.took = st.drawn = st.disc.pop(); st.tookFrom = st.thrower;
        p.hand.push(st.took);
        ev.push({ type: 'rmDraw', seat: seat, from: 'disc', card: st.took });
        pushLog(st, { k: 'take', seat: seat, card: st.took });
      } else if (mv.from === 'stock') {
        if (!refill(st, ev)) { endRound(st, -1, ev); st.events = ev; st.seq++; return true; }
        st.drawn = st.stock.pop();
        p.hand.push(st.drawn);
        ev.push({ type: 'rmDraw', seat: seat, from: 'stock', card: st.drawn });
        pushLog(st, { k: 'draw', seat: seat });
      } else return false;
      st.step = 'play';
      st.events = ev; st.seq++;
      return true;
    }

    if (mv.type === 'back') {
      if (!st.took || p.opened) return false;
      p.hand = without(p.hand, [st.took]); st.disc.push(st.took);
      ev.push({ type: 'rmBack', seat: seat, card: st.took });
      st.took = st.drawn = null; st.tookFrom = -1; st.noDisc = true; st.step = 'draw';
    } else if (mv.type === 'open') {
      if (p.opened || !Array.isArray(mv.melds) || !mv.melds.length || mv.melds.length > 5 || !mv.melds.every(Array.isArray)) return false;
      var all = [].concat.apply([], mv.melds);
      if (!own(p.hand, all) || (CFG.KEEP_LAST && all.length >= p.hand.length)) return false; // a card must stay for the end of the turn
      var ms = mv.melds.map(R.meld);
      if (ms.some(function (x) { return !x; })) return false;
      var o = R.opening(ms, st.need), low = !o.ok && fullOpening(st.melds, ms, without(p.hand, all));
      if ((!o.ok && !low) || (st.took && all.indexOf(st.took) < 0)) return false; // the taken card must be part of the opening
      p.hand = without(p.hand, all); p.opened = true; p.openPts = o.points; st.low = low;
      var first = st.melds.length;
      ms.forEach(function (x) { x.owner = seat; st.melds.push(x); });
      if (CFG.OPEN_ABOVE_LAST) st.need = Math.max(st.need, o.points + 1); // above the highest opening so far
      ev.push({ type: 'rmOpen', seat: seat, first: first, n: ms.length, ids: all, points: o.points });
      pushLog(st, { k: 'open', seat: seat, n: o.points });
    } else if (mv.type === 'meld') {
      if (!p.opened || !own(p.hand, mv.ids) || (CFG.KEEP_LAST && mv.ids.length >= p.hand.length) || !(m = R.meld(mv.ids))) return false;
      p.hand = without(p.hand, mv.ids); m.owner = seat; st.melds.push(m);
      ev.push({ type: 'rmMeld', seat: seat, m: st.melds.length - 1, ids: mv.ids.slice() });
      pushLog(st, { k: 'meld', seat: seat, n: mv.ids.length });
    } else if (mv.type === 'add') {
      i = Math.floor(+mv.m);
      if (!p.opened || !(i >= 0 && i < st.melds.length) || !own(p.hand, mv.ids)) return false;
      var x = R.extend(st.melds[i], mv.ids, mv.end === 'lo' ? 'lo' : 'hi');
      if (!x) return false;
      x.meld.owner = st.melds[i].owner; st.melds[i] = x.meld;
      p.hand = without(p.hand, mv.ids).concat(x.back);
      ev.push({ type: 'rmAdd', seat: seat, m: i, ids: mv.ids.slice(), back: x.back });
      pushLog(st, { k: x.back.length ? 'joker' : 'add', seat: seat });
    } else if (mv.type === 'throw') {
      if (!own(p.hand, [mv.id]) || (st.took && !p.opened) || R.throwable(p.hand, st.took).indexOf(mv.id) < 0) return false;
      if (mustFinish(st, p.hand)) return false; // opened below the others: they promised to get rid of everything
      if (wrongThrow(st, seat, mv.id)) { // the card comes back, the turn goes on
        p.pen = (p.pen || 0) + CFG.WRONG_THROW;
        st.events = [{ type: 'rmWrong', seat: seat, card: mv.id, n: CFG.WRONG_THROW }]; st.seq++;
        pushLog(st, { k: 'wrong', seat: seat, card: mv.id, n: CFG.WRONG_THROW });
        return true;
      }
      p.hand = without(p.hand, [mv.id]); st.disc.push(mv.id); st.thrower = seat;
      ev.push({ type: 'rmThrow', seat: seat, card: mv.id });
      pushLog(st, { k: 'throw', seat: seat, card: mv.id });
      if (p.hand.length) { st.turn = nextSeat(st, seat); newTurn(st); }
    } else return false;

    if (!p.hand.length) goOut(st, seat, ev, mv.type === 'throw');
    st.events = ev; st.seq++;
    return true;
  }

  function viewFor(st, seat) {
    var end = st.phase === 'roundEnd' || st.phase === 'matchEnd';
    return {
      variant: 'rami', seq: st.seq, n: st.n, mySeat: seat, phase: st.phase, step: st.step, round: st.round, starter: st.starter, turn: st.turn,
      tid: st.tid, need: st.need, low: !!st.low, target: CFG.TARGET, stock: st.stock.length, disc: st.disc.slice(-3), discCount: st.disc.length,
      took: st.took, noDisc: st.noDisc, firstLap: st.lap < st.n, first: st.lap === 0, fresh: canAsk(st, seat), vote: st.vote ? { id: st.vote.id, by: st.vote.by, yes: st.vote.yes.slice() } : null, drawn: seat === st.turn ? st.drawn : null,
      melds: st.melds.map(function (m) { return { kind: m.kind, suit: m.suit, lo: m.lo, rank: m.rank, owner: m.owner, cards: m.cards.slice() }; }),
      hand: seat >= 0 ? st.players[seat].hand.slice() : [],
      players: st.players.map(function (p) { return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', count: p.hand.length, opened: p.opened, openPts: p.openPts, pen: p.pen || 0, place: p.place || 0, total: p.total }; }),
      results: end ? st.results : null, winners: st.winners ? st.winners.slice() : null, log: st.log.slice(-8),
      // a card from the pile is only known by the player who drew it
      events: (st.events || []).map(function (e) {
        return e.type === 'rmDraw' && e.from === 'stock' && e.seat !== seat ? { type: 'rmDraw', seat: e.seat, from: 'stock', card: null } : e;
      })
    };
  }

  /* ---------- finding combinations in a hand (computer players, and the "arrange" button) ----------
     Looks for the separate combinations that remove the most points from the hand.
     o: { need, natural } for an opening, { must: id } a card that has to be used. */
  function solve(hand, o) {
    o = o || {};
    var by = {}, jok = [], cands = [], key;
    hand.forEach(function (id) { if (R.isJoker(id)) jok.push(id); else { key = R.suitOf(id) + R.rankOf(id); (by[key] = by[key] || []).push(id); } });
    function add(keys, miss, v, run, len) {
      if (miss > 1 || miss > jok.length || keys.length < CFG.MIN_NATURAL) return;
      cands.push({ keys: keys, j: miss, v: v, run: run && !miss, w: keys.reduce(function (a, k) { return a + R.handValue(k); }, 0) + miss * 4 + len * .01 });
    }
    R.SUITS.forEach(function (s) {
      for (var lo = 1; lo <= 12; lo++) for (var len = 3; len <= 5 && lo + len - 1 <= 14; len++) { // longer runs = several of these
        var ks = [], v = 0;
        for (var p = lo; p < lo + len; p++) { key = s + (p === 14 ? 1 : p); if (by[key]) ks.push(key); v += by[key] || CFG.JOKER_COUNTS ? R.posValue(p) : 0; }
        add(ks, len - ks.length, v, true, len);
      }
    });
    for (var r = 1; r <= 13; r++) {
      var have = R.SUITS.filter(function (s) { return by[s + r]; }), sv = R.setValue(r);
      for (var mask = 1; mask < 1 << have.length; mask++) {
        var ks2 = have.filter(function (_, b) { return mask >> b & 1; }).map(function (s) { return s + r; });
        if (ks2.length >= 3) add(ks2, 0, sv * ks2.length, false, ks2.length);
        if (ks2.length >= 2 && ks2.length < 4) add(ks2, 1, sv * (ks2.length + (CFG.JOKER_COUNTS ? 1 : 0)), false, ks2.length + 1);
      }
    }
    cands.sort(function (a, b) { return b.w - a.w; });
    var left = {}, jl = jok.length, best = null, bestW = -1, pick = [], nodes = 0, mustKey = o.must ? (R.isJoker(o.must) ? 'J' : R.suitOf(o.must) + R.rankOf(o.must)) : null;
    for (key in by) left[key] = by[key].length;
    var total = hand.reduce(function (a, id) { return a + (R.isJoker(id) ? 4 : R.handValue(id)); }, 0) + 1;
    (function go(i, w, v, nat, must, rest) {
      if (++nodes > 12000) return;
      if (w > bestW && pick.length && (!o.need || (v >= o.need && (nat || !CFG.OPEN_NATURAL_RUN))) && (!mustKey || must)) { bestW = w; best = pick.slice(); }
      if (w + rest <= bestW) return;
      for (; i < cands.length; i++) {
        var c = cands[i], k, ok = c.j <= jl;
        for (k = 0; ok && k < c.keys.length; k++) if (!left[c.keys[k]]) ok = false;
        if (!ok) continue;
        for (k = 0; k < c.keys.length; k++) left[c.keys[k]]--;
        jl -= c.j; pick.push(c);
        go(i, w + c.w, v + c.v, nat || c.run, must || c.keys.indexOf(mustKey) >= 0 || (mustKey === 'J' && c.j > 0), rest - c.w + .05);
        pick.pop(); jl += c.j;
        for (k = 0; k < c.keys.length; k++) left[c.keys[k]]++;
      }
    })(0, 0, 0, false, false, total);
    if (!best) return null;
    // back from values to the cards of the hand (the taken card first, when there are two of the same)
    var pool = {}, jp = jok.slice();
    for (key in by) pool[key] = by[key].slice().sort(function (a, b) { return (b === o.must) - (a === o.must); });
    if (mustKey === 'J') jp.sort(function (a, b) { return (b === o.must) - (a === o.must); });
    var melds = best.map(function (c) { return c.keys.map(function (k) { return pool[k].shift(); }).concat(jp.splice(0, c.j)); });
    return { melds: melds, used: melds.reduce(function (a, x) { return a + x.length; }, 0), weight: bestW };
  }

  /* ---------- computer players: they only look at their own hand and at what everybody sees ---------- */
  function fits(st, id) { // where on the table a real card goes: { m, back }
    for (var i = 0, best = null; i < st.melds.length; i++) {
      var x = R.extend(st.melds[i], [id]);
      if (x && (!best || x.back.length > best.back.length)) best = { m: i, back: x.back };
    }
    return best;
  }
  // the two missing cards of a group with a joker (5 5 J), both in this hand: { m, ids }
  function jokerPair(st, hand) {
    for (var i = 0; i < st.melds.length; i++) {
      var m = st.melds[i];
      if (m.kind !== 'set' || !m.cards.some(R.isJoker)) continue;
      var suits = {}, ids = [];
      m.cards.forEach(function (id) { if (!R.isJoker(id)) suits[R.suitOf(id)] = 1; });
      hand.forEach(function (id) { if (!R.isJoker(id) && R.rankOf(id) === m.rank && !suits[R.suitOf(id)]) { suits[R.suitOf(id)] = 1; ids.push(id); } });
      if (ids.length < 2) continue;
      var x = R.extend(m, ids);
      if (x && x.back.length) return { m: i, ids: ids };
    }
    return null;
  }
  // how much a card may still help to build something (same value in other suits, neighbours of its suit)
  function links(hand, id) {
    var s = R.suitOf(id), r = R.rankOf(id), n = 0;
    hand.forEach(function (o) {
      if (o === id || R.isJoker(o)) return;
      var r2 = R.rankOf(o), d = Math.abs(r2 - r);
      if (R.suitOf(o) === s) { if (r === 1 || r2 === 1) d = Math.min(d, Math.abs((r === 1 ? 14 : r) - (r2 === 1 ? 14 : r2))); n += d === 1 ? 3 : d === 2 ? 2 : 0; }
      else if (r2 === r) n += 2;
    });
    return n;
  }
  function addMove(st, id) { for (var i = 0; i < st.melds.length; i++) if (R.extend(st.melds[i], [id])) return { type: 'add', m: i, ids: [id] }; return null; }
  function pickThrow(st, seat, level) {
    var p = st.players[seat], ok = R.throwable(p.hand, st.took), good = ok.filter(function (id) { return !wrongThrow(st, seat, id); }), sol = solve(p.hand), keep = sol ? [].concat.apply([], sol.melds) : [];
    var rivals = st.players.some(function (q, i) { return i !== seat && q.opened; });
    if (!good.length) return addMove(st, ok[0]);
    var best = null, bs = Infinity;
    good.forEach(function (id) {
      var v = (keep.indexOf(id) >= 0 ? 60 : 0) + links(p.hand, id) * (level === 'easy' ? 1 : 4) - R.handValue(id) * (p.opened || st.melds.length ? 1 : .4);
      if (level !== 'easy' && rivals && !R.isJoker(id) && fits(st, id)) v += level === 'hard' ? 14 : 7; // the next player could use it
      v += Math.random() * (level === 'easy' ? 6 : .5);
      if (v < bs) { bs = v; best = id; }
    });
    return { type: 'throw', id: best };
  }
  // the smallest opening among the combinations found: opening with everything would ask the next players for far too many
  // points. The other combinations are laid right after, in the same turn.
  function smallestOpening(melds, need, must) {
    var ms = melds.map(R.meld), best = null, bp = Infinity;
    for (var mask = 1; mask < 1 << melds.length; mask++) {
      var pick = melds.filter(function (_, i) { return mask >> i & 1; }), o = R.opening(ms.filter(function (_, i) { return mask >> i & 1; }), need);
      if (o.ok && o.points < bp && (!must || pick.some(function (g) { return g.indexOf(must) >= 0; }))) { bp = o.points; best = pick; }
    }
    return best || melds;
  }
  // a combination that would empty the hand: the same one without a card that can be added to it right after, or null
  function shorter(g) {
    for (var i = 0; i < g.length; i++) {
      var rest = g.filter(function (_, k) { return k !== i; }), x = R.isJoker(g[i]) ? null : R.meld(rest), y = x && R.extend(x, [g[i]]);
      if (y && !y.back.length) return rest;
    }
    return null;
  }
  // the opening of a computer player, always leaving a card in the hand; null when that is not possible
  function botOpening(st, hand) {
    var sol = solve(hand, { need: st.need, must: st.took }); if (!sol) return null;
    var ms = smallestOpening(sol.melds, st.need, st.took);
    if (!CFG.KEEP_LAST || ms.reduce(function (a, g) { return a + g.length; }, 0) < hand.length) return ms;
    for (var i = 0; i < ms.length; i++) {
      var g = shorter(ms[i]); if (!g) continue;
      var out = ms.slice(); out[i] = g;
      if (R.opening(out.map(R.meld), st.need).ok && (!st.took || out.some(function (q) { return q.indexOf(st.took) >= 0; }))) return out;
    }
    return null;
  }
  // below the highest opening, when it finishes the hand
  function botFull(st, hand, must) {
    var sol = CFG.FULL_OPEN_BELOW && st.need > CFG.OPEN ? solve(hand, { need: CFG.OPEN, must: must }) : null; if (!sol) return null;
    var tries = [sol.melds];
    sol.melds.forEach(function (g, i) { var s = shorter(g); if (s) { var o = sol.melds.slice(); o[i] = s; tries.push(o); } });
    for (var k = 0; k < tries.length; k++) {
      var used = [].concat.apply([], tries[k]);
      if ((!must || used.indexOf(must) >= 0) && used.length < hand.length && fullOpening(st.melds, tries[k].map(R.meld), without(hand, used))) return tries[k];
    }
    return null;
  }
  function botMove(st, seat, level) {
    var p = st.players[seat], top = st.disc[st.disc.length - 1], sol, i, x;
    if (st.step === 'draw') {
      var take = false;
      if (top && !st.noDisc && !(level === 'easy' && Math.random() < .5)) {
        var plus = p.hand.concat(top);
        if (!p.opened) take = !!solve(plus, { need: st.need, must: top }) || !!botFull(st, plus, top);
        else {
          sol = solve(p.hand); var sol2 = solve(plus, { must: top });
          take = R.isJoker(top) || !!fits(st, top) || (sol2 && sol2.used > (sol ? sol.used : 0) + 1);
        }
      }
      return { type: 'draw', from: take ? 'disc' : 'stock' };
    }
    if (!p.opened) {
      sol = botOpening(st, p.hand) || botFull(st, p.hand, st.took);
      if (sol) return { type: 'open', melds: sol };
      if (st.took) return { type: 'back' };
      return pickThrow(st, seat, level);
    }
    if (st.low && (x = finish(st.melds, p.hand))) return x;
    sol = solve(p.hand);
    if (sol) {
      var lay = sol.melds.slice().sort(function (a, b) { return a.length - b.length; })[0]; // the longest one last: it can give a card
      if (CFG.KEEP_LAST && lay.length >= p.hand.length) lay = shorter(lay);
      if (lay) return { type: 'meld', ids: lay };
    }
    var pr = jokerPair(st, p.hand);
    if (pr) return { type: 'add', m: pr.m, ids: pr.ids };
    var nat = p.hand.filter(function (id) { return !R.isJoker(id); }), jok = p.hand.filter(R.isJoker);
    for (i = 0; i < nat.length; i++) if ((x = fits(st, nat[i]))) return { type: 'add', m: x.m, ids: [nat[i]] };
    // a joker goes to the table when it helps to finish, or when somebody else is about to
    var hurry = st.players.some(function (q, k) { return k !== seat && !q.place && q.hand.length <= 3; });
    if (jok.length && (nat.length <= 1 || hurry)) for (i = 0; i < st.melds.length; i++) if (R.extend(st.melds[i], [jok[0]])) return { type: 'add', m: i, ids: [jok[0]] };
    return pickThrow(st, seat, level);
  }
  // a real player whose time is over: draw from the pile and throw that card, nothing else is decided for them
  function autoMove(st, seat) {
    var p = st.players[seat];
    if (st.step === 'draw') return { type: 'draw', from: 'stock' };
    if (st.took && !p.opened) return { type: 'back' };
    if (mustFinish(st, p.hand)) return finish(st.melds, p.hand);
    var ok = R.throwable(p.hand, st.took), all = ok;
    ok = ok.filter(function (id) { return !wrongThrow(st, seat, id); }); // never a penalty for a turn played by the clock
    if (!ok.length) return addMove(st, all[0]);
    return { type: 'throw', id: ok.indexOf(st.drawn) >= 0 ? st.drawn : ok[ok.length - 1] };
  }

  // every real player has finished: the computers play the rest at once (the host does not make anybody watch it)
  function skipToEnd(st, level) {
    if (st.phase !== 'play' || st.vote || st.players.some(function (p) { return p.kind !== 'bot' && !p.place; }) || !st.players.some(function (p) { return p.kind !== 'bot'; })) return false;
    var keep = [];
    for (var i = 0; i < 6000 && st.phase === 'play'; i++) {
      if (!applyMove(st, st.turn, botMove(st, st.turn, level))) return i > 0;
      st.events.forEach(function (e) { if (e.type === 'rmOut' || e.type === 'rmClose') keep.push(e); });
    }
    st.events = keep;
    return true;
  }
  function onlyBots(st) { return st.phase === 'play' && st.players.some(function (p) { return p.kind !== 'bot'; }) && st.players.every(function (p) { return p.kind === 'bot' || p.place; }); }

  window.Rami = { skipToEnd: skipToEnd, onlyBots: onlyBots, createMatch: createMatch, startRound: startRound, applyMove: applyMove, viewFor: viewFor, botMove: botMove, autoMove: autoMove,
    ask: ask, answer: answer, voteTimeout: voteTimeout, botAnswer: botAnswer, VOTE_MS: CFG.VOTE_MS, FRESH_MS: CFG.FRESH_MS,
    fullOpening: fullOpening, finish: finish, solve: solve, fits: fits, TURN_MS: CFG.TURN_MS };
})();