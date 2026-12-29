/* BELOTE (بيلوت) mode: rules engine, two ways to choose trump: COINCHE (contrée, the default) and the classic turned-up card. Separate from the other engines; pure state,
   no DOM. The host runs it; every player only receives viewFor(st, seat): never anybody else's cards, nor the stock.

   Card ids: suit + number, as in RAMI ("h1" ace, "h7".."h10", "h11" jack, "h12" queen, "h13" king): 32 cards.

   Rules:
   - 4 players, two teams: seats 0 + 2 against 1 + 3. 5 cards each and one card turned up. In turn, starting after the
     dealer: take it (its suit becomes trump) or pass. Everybody passed: a second round where one may name another suit.
     Everybody passed again: new deal by the next dealer. The taker gets the turned card and 2 more, the others 3.
   - Follow suit. Cannot follow: trump, unless the partner is winning the trick. A trump must beat the highest trump of the
     trick when possible (also when trumps are led).
   - Trump: J 20, 9 14, A 11, 10 10, K 4, Q 3, 8 and 7 0. Other suits: A 11, 10 10, K 4, Q 3, J 2, the rest 0. Last trick +10.
   - K + Q of trump in one hand ("belote" and "rebelote"): 20, always kept by that team.
   - Announcements, declared by themselves in the first trick: run of 3 = 20, of 4 = 50, of 5 or more = 100;
     four J 200, four 9 150, four A / 10 / K / Q 100. Only the team with the best one counts its announcements.
   - The takers need more points than the others. Fewer ("dedans"): the others get 162 and all the announcements. Equal:
     the others keep theirs, the takers' points wait for the winner of the next deal. All 8 tricks: 250 instead of 162.
   - First team at the target (501 or 1001) at the end of a deal wins.

   COINCHE (rule 'coinche'): everybody gets 8 cards at once, no turned-up card. In turn, starting after the dealer, each
   player passes or bids points and a suit: 80, 90 ... 160, or 250 (all 8 tricks), always more than the last bid. Three
   passes after a bid: that is the contract. Four passes and no bid: new deal. An opponent may answer the last bid with
   "contré" (x2): the bidding stops, and the bidder, then the bidder's partner, may say "surcontré" (x4).
   - The takers need at least the points they bid (cards, announcements and belote) and more than the others; for 250, all
     the tricks. Made: they add the bid to their points. Down: the others get 162 + all the announcements + the bid.
   - After contré or surcontré the winners of the deal take it all: (162 or 250 + the bid) x2 or x4, + the announcements. */
(function () {
  'use strict';

  var SUITS = ['s', 'h', 'c', 'd'], NUMS = [7, 8, 9, 10, 11, 12, 13, 1];
  var PT = { 11: 20, 9: 14, 1: 11, 10: 10, 13: 4, 12: 3, 8: 0, 7: 0 }, PP = { 1: 11, 10: 10, 13: 4, 12: 3, 11: 2, 9: 0, 8: 0, 7: 0 };
  var OT = [7, 8, 12, 13, 10, 1, 9, 11], OP = [7, 8, 9, 11, 12, 13, 10, 1]; // from the weakest to the strongest
  var CARRE = { 11: 200, 9: 150, 1: 100, 10: 100, 13: 100, 12: 100 }, CARRE_ORDER = [12, 13, 10, 1, 9, 11];

  function suitOf(id) { return id.charAt(0); }
  function numOf(id) { return parseInt(id.slice(1), 10); }
  function teamOf(seat) { return seat % 2; }
  function points(id, trump) { return (suitOf(id) === trump ? PT : PP)[numOf(id)]; }
  function strength(id, trump) { return (suitOf(id) === trump ? OT : OP).indexOf(numOf(id)); }
  function newDeck() { var d = []; SUITS.forEach(function (s) { NUMS.forEach(function (n) { d.push(s + n); }); }); return d; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function pushLog(st, e) { st.log.push(e); if (st.log.length > 30) st.log.shift(); }

  function createMatch(opts) {
    var st = { variant: 'belote', rule: opts.rule === 'classic' ? 'classic' : 'coinche', bid: null, passes: 0, n: 4, target: +opts.target === 1001 ? 1001 : 501, players: [], round: 0, dealer: -1, turn: 0, phase: 'lobby', stage: '',
               seq: 0, events: [], stock: [], up: '', trump: '', taker: -1, trick: [], last: null, lead: 0, tricks: [0, 0], pts: [0, 0], played: [],
               ann: [], annTeam: -1, belote: -1, belSaid: 0, scores: [0, 0], hang: 0, res: null, log: [], winners: null };
    for (var i = 0; i < 4; i++) {
      var p = (opts.players || [])[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [], bid: '' });
    }
    return st;
  }

  function deal(st) {
    st.dealer = st.dealer < 0 ? Math.floor(Math.random() * 4) : (st.dealer + 1) % 4;
    st.stock = shuffle(newDeck());
    var co = st.rule === 'coinche';
    st.players.forEach(function (p) { p.hand = st.stock.splice(co ? -8 : -5); p.bid = ''; });
    st.up = co ? '' : st.stock.pop(); st.bid = null; st.passes = 0;
    st.trump = ''; st.taker = -1; st.trick = []; st.last = null; st.tricks = [0, 0]; st.pts = [0, 0]; st.played = [];
    st.ann = []; st.annTeam = -1; st.belote = -1; st.belSaid = 0; st.res = null;
    st.phase = 'play'; st.stage = co ? 'bid' : 'bid1'; st.turn = (st.dealer + 1) % 4; st.lead = st.turn;
    pushLog(st, { k: 'deal', seat: st.dealer });
  }
  function dealEvent(st) { return { type: 'blDeal', n: st.up ? 20 : 32, first: st.turn, up: st.up }; }
  function startRound(st) {
    st.round += 1; st.log = [];
    deal(st);
    st.events = [{ type: 'roundStart' }, dealEvent(st)];
    st.seq++;
  }

  /* ---------- announcements ---------- */
  function runsOf(hand) {
    var out = [];
    SUITS.forEach(function (s) {
      var run = [];
      NUMS.concat(0).forEach(function (n) {
        if (n && hand.indexOf(s + n) >= 0) { run.push(s + n); return; }
        if (run.length >= 3) out.push({ kind: run.length >= 5 ? 'cent' : run.length === 4 ? 'fifty' : 'tierce', v: run.length >= 5 ? 100 : run.length === 4 ? 50 : 20, len: Math.min(5, run.length), hi: NUMS.indexOf(numOf(run[run.length - 1])), suit: s, cards: run });
        run = [];
      });
    });
    return out;
  }
  function foursOf(hand) {
    return CARRE_ORDER.filter(function (n) { return SUITS.every(function (s) { return hand.indexOf(s + n) >= 0; }); })
      .map(function (n) { return { kind: 'carre', v: CARRE[n], len: 9, hi: CARRE_ORDER.indexOf(n), suit: '', num: n, cards: SUITS.map(function (s) { return s + n; }) }; });
  }
  function sum(l) { return l.reduce(function (a, x) { return a + x.v; }, 0); }
  // a card counts only once: fours first or runs first, whichever is worth more
  function announces(hand) {
    var f = foursOf(hand), left = function (l) { return hand.filter(function (id) { return !l.some(function (x) { return x.cards.indexOf(id) >= 0; }); }); };
    var a = f.concat(runsOf(left(f))), r = runsOf(hand), b = r.concat(foursOf(left(r)));
    return sum(a) >= sum(b) ? a : b;
  }
  // is x better than y? (same kind and height: trump wins, then the one who plays first keeps it)
  function better(x, y, trump) {
    if (x.len !== y.len) return x.len > y.len;
    if (x.hi !== y.hi) return x.hi > y.hi;
    return x.suit === trump && y.suit !== trump;
  }

  /* ---------- playing ---------- */
  function winnerOf(trick, trump) {
    var led = suitOf(trick[0].card), w = trick[0];
    trick.slice(1).forEach(function (x) {
      var s = suitOf(x.card), ws = suitOf(w.card);
      if (s === ws ? strength(x.card, trump) > strength(w.card, trump) : s === trump) w = x;
    });
    void led;
    return w;
  }
  function legal(st, seat) {
    if (st.phase !== 'play' || st.stage !== 'cards' || st.turn !== seat) return [];
    var hand = st.players[seat].hand, T = st.trump;
    if (!st.trick.length) return hand.slice();
    var led = suitOf(st.trick[0].card), w = winnerOf(st.trick, T);
    var trumps = hand.filter(function (id) { return suitOf(id) === T; });
    var best = st.trick.reduce(function (m, x) { return suitOf(x.card) === T ? Math.max(m, strength(x.card, T)) : m; }, -1);
    var over = trumps.filter(function (id) { return strength(id, T) > best; });
    if (led === T) return over.length ? over : trumps.length ? trumps : hand.slice();
    var same = hand.filter(function (id) { return suitOf(id) === led; });
    if (same.length) return same;
    if (teamOf(w.seat) === teamOf(seat) || !trumps.length) return hand.slice();
    return over.length ? over : trumps;
  }

  /* ---------- the coinche bidding: { type: 'bid', v, suit } · { type: 'pass' } · { type: 'contre' } · { type: 'sur' } */
  var CAPOT = 250;
  function minBid(st) { return !st.bid ? 80 : st.bid.v >= 160 ? CAPOT : st.bid.v + 10; }
  function canContre(st, seat) { return st.stage === 'bid' && !!st.bid && teamOf(st.bid.seat) !== teamOf(seat); }
  function beginCards(st, ev) {
    var b = st.bid;
    st.trump = b.suit; st.taker = b.seat;
    st.players.forEach(function (p, k) { if (p.hand.indexOf(b.suit + 13) >= 0 && p.hand.indexOf(b.suit + 12) >= 0) st.belote = k; });
    st.stage = 'cards'; st.turn = st.lead = (st.dealer + 1) % 4;
    ev.push({ type: 'blContract', seat: b.seat, v: b.v, suit: b.suit, m: b.m });
    pushLog(st, { k: 'contract', seat: b.seat, n: b.v, suit: b.suit });
  }
  function bidMove(st, seat, mv, ev) {
    var me = st.players[seat], b = st.bid;
    if (st.stage === 'sur') { // contré was said: surcontré, or play
      if (mv.type === 'sur') { b.m = 4; me.bid = 'sur'; ev.push({ type: 'blSur', seat: seat }); pushLog(st, { k: 'sur', seat: seat }); beginCards(st, ev); return true; }
      if (mv.type !== 'pass') return false;
      me.bid = 'pass'; ev.push({ type: 'blPass', seat: seat });
      if (seat === b.seat) st.turn = (seat + 2) % 4; else beginCards(st, ev);
      return true;
    }
    if (mv.type === 'pass') {
      me.bid = 'pass'; st.passes++;
      ev.push({ type: 'blPass', seat: seat }); pushLog(st, { k: 'pass', seat: seat });
      if (b && st.passes >= 3) beginCards(st, ev);
      else if (!b && st.passes >= 4) { ev.push({ type: 'blRedeal' }); pushLog(st, { k: 'redeal' }); deal(st); ev.push(dealEvent(st)); }
      else st.turn = (seat + 1) % 4;
      return true;
    }
    if (mv.type === 'contre') {
      if (!canContre(st, seat)) return false;
      b.m = 2; b.by = seat; me.bid = 'contre'; st.stage = 'sur'; st.turn = b.seat;
      ev.push({ type: 'blContre', seat: seat }); pushLog(st, { k: 'contre', seat: seat });
      return true;
    }
    if (mv.type !== 'bid') return false;
    var v = +mv.v, suit = String(mv.suit);
    if (SUITS.indexOf(suit) < 0 || !(v === CAPOT || (v >= 80 && v <= 160 && v % 10 === 0)) || (b && v <= b.v)) return false;
    st.bid = { seat: seat, v: v, suit: suit, m: 1, by: -1 }; st.passes = 0;
    me.bid = { v: v, suit: suit };
    ev.push({ type: 'blBid', seat: seat, v: v, suit: suit }); pushLog(st, { k: 'bid', seat: seat, n: v, suit: suit });
    st.turn = (seat + 1) % 4;
    return true;
  }

  /* ---------- moves: { type: 'take', suit? } · { type: 'pass' } · { type: 'play', id } */
  function applyMove(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv) return false;
    var me = st.players[seat], ev = [];

    if (st.stage === 'bid' || st.stage === 'sur') {
      if (!bidMove(st, seat, mv, ev)) return false;
    } else if (st.stage === 'bid1' || st.stage === 'bid2') {
      if (mv.type === 'pass') {
        me.bid = 'pass';
        ev.push({ type: 'blPass', seat: seat }); pushLog(st, { k: 'pass', seat: seat });
        if (seat === st.dealer) {
          if (st.stage === 'bid1') { st.stage = 'bid2'; st.players.forEach(function (p) { p.bid = ''; }); st.turn = (st.dealer + 1) % 4; ev.push({ type: 'blSecond' }); }
          else { ev.push({ type: 'blRedeal' }); pushLog(st, { k: 'redeal' }); deal(st); ev.push(dealEvent(st)); }
        } else st.turn = (seat + 1) % 4;
      } else if (mv.type === 'take') {
        var suit = st.stage === 'bid1' ? suitOf(st.up) : String(mv.suit);
        if (SUITS.indexOf(suit) < 0 || (st.stage === 'bid2' && suit === suitOf(st.up))) return false;
        st.trump = suit; st.taker = seat; me.bid = suit;
        me.hand.push(st.up);
        for (var i = 1; i <= 4; i++) { var s = (st.dealer + i) % 4; st.players[s].hand = st.players[s].hand.concat(st.stock.splice(-(s === seat ? 2 : 3))); }
        st.players.forEach(function (p, k) { if (p.hand.indexOf(suit + 13) >= 0 && p.hand.indexOf(suit + 12) >= 0) st.belote = k; });
        st.stage = 'cards'; st.turn = st.lead = (st.dealer + 1) % 4;
        ev.push({ type: 'blTake', seat: seat, suit: suit, up: st.up }, { type: 'blDeal', n: 11, first: st.turn, more: true });
        pushLog(st, { k: 'take', seat: seat, suit: suit });
      } else return false;
    } else {
      var id = String(mv.id);
      if (mv.type !== 'play' || legal(st, seat).indexOf(id) < 0) return false;
      var first = me.hand.length === 8, list = first ? announces(me.hand) : [];
      me.hand.splice(me.hand.indexOf(id), 1);
      st.trick.push({ seat: seat, card: id }); st.played.push(id);
      ev.push({ type: 'blPlay', seat: seat, card: id });
      if (list.length) {
        st.ann.push({ seat: seat, list: list });
        ev.push({ type: 'blAnn', seat: seat, kinds: list.map(function (x) { return x.kind; }) });
        pushLog(st, { k: 'ann', seat: seat, kinds: list.map(function (x) { return x.kind; }) });
      }
      if (seat === st.belote && suitOf(id) === st.trump && (numOf(id) === 12 || numOf(id) === 13)) { st.belSaid++; ev.push({ type: 'blBelote', seat: seat, re: st.belSaid === 2 }); if (st.belSaid === 1) pushLog(st, { k: 'belote', seat: seat }); }
      if (st.trick.length < 4) st.turn = (seat + 1) % 4;
      else endTrick(st, ev);
    }
    st.events = ev;
    st.seq++;
    return true;
  }

  function endTrick(st, ev) {
    var w = winnerOf(st.trick, st.trump), tm = teamOf(w.seat), p = st.trick.reduce(function (a, x) { return a + points(x.card, st.trump); }, 0);
    var lastOne = !st.players[w.seat].hand.length;
    if (lastOne) p += 10;
    st.pts[tm] += p; st.tricks[tm]++;
    ev.push({ type: 'blTrick', seat: w.seat, pts: p, cards: st.trick.slice() });
    pushLog(st, { k: 'trick', seat: w.seat, n: p });
    st.last = { seat: w.seat, cards: st.trick };
    if (st.tricks[0] + st.tricks[1] === 1 && st.ann.length) {
      // the best announcement decides which team counts; on a tie the player who announced first
      var best = null;
      st.ann.forEach(function (a) { a.list.forEach(function (x) { if (!best || better(x, best.x, st.trump)) best = { x: x, seat: a.seat }; }); });
      st.annTeam = teamOf(best.seat);
      var won = st.ann.filter(function (a) { return teamOf(a.seat) === st.annTeam; });
      ev.push({ type: 'blAnnWin', team: st.annTeam, pts: won.reduce(function (s, a) { return s + sum(a.list); }, 0), list: won });
    }
    st.trick = []; st.turn = st.lead = w.seat;
    if (lastOne) endRound(st, ev);
  }

  function endRound(st, ev) {
    var tk = teamOf(st.taker), df = 1 - tk, ann = [0, 0], bel = [0, 0], card = st.pts.slice(), got = [0, 0];
    if (st.annTeam >= 0) ann[st.annTeam] = st.ann.reduce(function (s, a) { return s + (teamOf(a.seat) === st.annTeam ? sum(a.list) : 0); }, 0);
    if (st.belote >= 0) bel[teamOf(st.belote)] = 20;
    var capot = st.tricks[0] === 8 ? 0 : st.tricks[1] === 8 ? 1 : -1;
    if (capot >= 0) card[capot] = 250;
    var tot = [0, 1].map(function (k) { return card[k] + ann[k] + bel[k]; }), hangOut = 0, status;
    var b = st.bid;
    if (b) { // coinche: did the takers make what they said?
      var made = (b.v === CAPOT ? capot === tk : tot[tk] >= b.v) && tot[tk] > tot[df], win = made ? tk : df;
      status = made ? 'made' : 'down';
      if (b.m > 1) { got[win] = ((capot === win ? 250 : 162) + b.v) * b.m + ann[0] + ann[1] + bel[win]; got[1 - win] = bel[1 - win]; }
      else if (made) { got = tot.slice(); got[tk] += b.v; }
      else { got[df] = (capot === df ? 250 : 162) + b.v + ann[0] + ann[1] + bel[df]; got[tk] = bel[tk]; }
    }
    else if (tot[tk] > tot[df]) { status = 'made'; got = tot.slice(); }
    else if (tot[tk] === tot[df]) { status = 'tie'; got[df] = tot[df]; got[tk] = 0; hangOut = tot[tk]; }
    else { status = 'down'; got[df] = (capot === df ? 250 : 162) + ann[0] + ann[1] + bel[df]; got[tk] = bel[tk]; }
    var hangIn = 0;
    if (status !== 'tie' && st.hang) { hangIn = st.hang; got[got[0] > got[1] ? 0 : 1] += st.hang; st.hang = 0; }
    st.hang += hangOut;
    st.scores[0] += got[0]; st.scores[1] += got[1];
    st.res = { round: st.round, taker: st.taker, trump: st.trump, status: status, capot: capot, cards: card, ann: ann, bel: bel, tot: tot, got: got, hangIn: hangIn, hang: st.hang, bid: b ? { v: b.v, m: b.m, by: b.by } : null };
    pushLog(st, { k: 'end', seat: st.taker, status: status });
    var a = st.scores[0], b = st.scores[1];
    if ((a >= st.target || b >= st.target) && a !== b) { st.phase = 'matchEnd'; st.winners = a > b ? [0, 2] : [1, 3]; }
    else st.phase = 'roundEnd';
    ev.push({ type: 'blEnd' });
  }

  function viewFor(st, seat) {
    return {
      variant: 'belote', rule: st.rule, bid: st.bid ? { seat: st.bid.seat, v: st.bid.v, suit: st.bid.suit, m: st.bid.m, by: st.bid.by } : null,
      minBid: st.stage === 'bid' ? minBid(st) : 0, contre: seat >= 0 && st.turn === seat && canContre(st, seat), seq: st.seq, n: 4, mySeat: seat, phase: st.phase, stage: st.stage, round: st.round, dealer: st.dealer, turn: st.turn, target: st.target,
      up: st.stage === 'bid1' || st.stage === 'bid2' ? st.up : '', trump: st.trump, taker: st.taker, trick: st.trick.slice(), last: st.last, tricks: st.tricks.slice(), pts: st.pts.slice(),
      scores: st.scores.slice(), hang: st.hang, res: st.res, annTeam: st.annTeam,
      hand: seat >= 0 ? st.players[seat].hand.slice() : [], can: seat >= 0 ? legal(st, seat) : [],
      players: st.players.map(function (p) { return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', count: p.hand.length, bid: p.bid }; }),
      log: st.log.slice(-6), winners: st.winners ? st.winners.slice() : null, events: st.events || []
    };
  }

  /* ---------- computer players: only their own hand and what everybody saw ---------- */
  // how good is this hand if `T` is trump? (up = the turned card, which would come with it)
  function handValue(hand, T, up) {
    var h = up ? hand.concat(up) : hand, tr = h.filter(function (id) { return suitOf(id) === T; }), v = 0;
    var has = function (id) { return h.indexOf(id) >= 0; };
    tr.forEach(function (id) { v += 7 + { 11: 24, 9: has(T + 11) || tr.length > 3 ? 15 : 9, 1: 8, 10: 6, 13: 3, 12: 3, 8: 0, 7: 0 }[numOf(id)]; });
    if (has(T + 13) && has(T + 12)) v += 12;
    SUITS.forEach(function (s) {
      if (s === T) return;
      if (has(s + 1)) v += 13;
      if (has(s + 10)) v += has(s + 1) ? 9 : 3;
      if (!h.some(function (id) { return suitOf(id) === s; }) && tr.length > 2) v += 6;
    });
    return tr.length < 3 ? v - 25 : v;
  }
  // coinche: about how many points would my team make with this trump? (the numbers come from many simulated deals)
  function expect(hand, T) { return EXP[0] + EXP[1] * handValue(hand, T); }
  var EXP = [30, 0.9];
  // what 8 cards are worth against somebody else's trump
  function defence(hand, T) {
    var v = 0, tr = hand.filter(function (id) { return suitOf(id) === T; }), has = function (id) { return hand.indexOf(id) >= 0; };
    if (has(T + 11)) v += 34;
    if (has(T + 9)) v += tr.length > 1 ? 26 : 10;
    if (has(T + 1)) v += tr.length > 2 ? 16 : 8;
    v += tr.length * 4;
    SUITS.forEach(function (s) { if (s !== T) { if (has(s + 1)) v += 18; if (has(s + 10) && has(s + 1)) v += 10; } });
    return v;
  }
  function bidBot(st, seat, level) {
    var hand = st.players[seat].hand, b = st.bid, noise = (Math.random() - .5) * (level === 'easy' ? 40 : level === 'hard' ? 6 : 16);
    var my = teamOf(seat), pb = st.players[(seat + 2) % 4].bid, best = null, bv = -1;
    if (st.stage === 'sur') return level !== 'easy' && b.seat === seat && expect(hand, b.suit) + noise >= b.v + 34 ? { type: 'sur' } : { type: 'pass' };
    SUITS.forEach(function (s) {
      var v = expect(hand, s) + sum(announces(hand)) * .6;
      // my partner bid this suit: my own strength helps that contract
      if (pb && pb.suit === s) v = Math.max(v, pb.v - 4 + SUITS.filter(function (x) { return x !== s && hand.indexOf(x + 1) >= 0; }).length * 9 + (hand.indexOf(s + 11) >= 0 ? 16 : 0) + (hand.indexOf(s + 9) >= 0 ? 12 : 0) + (hand.indexOf(s + 1) >= 0 ? 6 : 0));
      if (v > bv) { bv = v; best = s; }
    });
    var top = Math.floor((bv + noise) / 10) * 10, need = minBid(st), partnerHas = b && teamOf(b.seat) === my;
    if (b && !partnerHas && defence(hand, b.suit) + noise + (b.v - 80) * .8 >= CONTRE) return { type: 'contre' };
    if (need > 160 || top < need) return { type: 'pass' };
    if (partnerHas && best !== b.suit && top < need + 10) return { type: 'pass' }; // do not fight my own partner
    // first bid: near what the hand is worth; later: only just enough
    return { type: 'bid', v: Math.min(160, b ? need : Math.max(80, Math.min(top - 10, 120))), suit: best };
  }
  var CONTRE = 112;
  function botMove(st, seat, level) {
    if (st.stage === 'bid' || st.stage === 'sur') return bidBot(st, seat, level);
    var hand = st.players[seat].hand, T = st.trump, noise = level === 'easy' ? 26 : level === 'hard' ? 3 : 9;
    if (st.stage !== 'cards') {
      var need = 54 + (Math.random() - .5) * noise;
      if (st.stage === 'bid1') return handValue(hand, suitOf(st.up), st.up) - (teamOf(st.dealer) === teamOf(seat) ? 0 : 2) >= need ? { type: 'take' } : { type: 'pass' };
      var best = null, bv = -1;
      SUITS.forEach(function (s) { if (s === suitOf(st.up)) return; var v = handValue(hand, s); if (v > bv) { bv = v; best = s; } });
      return bv >= need - 7 ? { type: 'take', suit: best } : { type: 'pass' };
    }
    var can = legal(st, seat);
    if (can.length === 1 || (level === 'easy' && Math.random() < .35)) return { type: 'play', id: can[Math.floor(Math.random() * can.length)] };
    var pt = function (id) { return points(id, T); }, low = function (a, b) { return cost(a) - cost(b); };
    function cost(id) { return pt(id) + strength(id, T) / 10 + (suitOf(id) === T ? 12 : 0); } // what it costs to give this card away
    var unseen = newDeck().filter(function (id) { return st.played.indexOf(id) < 0 && hand.indexOf(id) < 0; });
    var trumpsOut = unseen.filter(function (id) { return suitOf(id) === T; }).length;
    function master(id) { var s = suitOf(id); return !unseen.some(function (u) { return suitOf(u) === s && strength(u, T) > strength(id, T); }); }
    var sorted = can.slice().sort(low);
    if (!st.trick.length) {
      var mineT = can.filter(function (id) { return suitOf(id) === T; }), myTeamTook = teamOf(st.taker) === teamOf(seat);
      if (myTeamTook && trumpsOut && mineT.length) { // pull the trumps out
        var mt = mineT.filter(master); if (mt.length) return { type: 'play', id: mt[0] };
        if (seat === st.taker && mineT.length > 2) return { type: 'play', id: mineT.slice().sort(low)[0] };
      }
      var good = can.filter(function (id) { return suitOf(id) !== T && master(id); }).sort(function (a, b) { return pt(b) - pt(a); });
      if (good.length) return { type: 'play', id: good[0] };
      var plain = sorted.filter(function (id) { return suitOf(id) !== T && numOf(id) !== 10; });
      return { type: 'play', id: (plain.length ? plain : sorted)[0] };
    }
    var w = winnerOf(st.trick, T), lastPlayer = st.trick.length === 3, partner = teamOf(w.seat) === teamOf(seat);
    var wins = can.filter(function (id) { return winnerOf(st.trick.concat({ seat: seat, card: id }), T).seat === seat; });
    if (partner && (lastPlayer || (master(w.card) && (suitOf(w.card) === T || !trumpsOut || st.trick.length === 3)) || !wins.length)) {
      // the partner has it: give points, but keep trumps and master cards when there is a choice
      var give = can.filter(function (id) { return suitOf(id) !== T; });
      if (lastPlayer || master(w.card)) return { type: 'play', id: (give.length ? give : can).slice().sort(function (a, b) { return (pt(b) - (master(b) && !lastPlayer ? 6 : 0)) - (pt(a) - (master(a) && !lastPlayer ? 6 : 0)); })[0] };
      return { type: 'play', id: sorted[0] };
    }
    if (wins.length) {
      if (lastPlayer) { var pw = wins.filter(function (id) { return suitOf(id) !== T; }); return { type: 'play', id: pw.length ? pw.sort(function (a, b) { return pt(b) - pt(a); })[0] : wins.sort(low)[0] }; }
      var sure = wins.filter(master);
      if (sure.length) return { type: 'play', id: sure.sort(low)[0] };
      if (suitOf(wins[0]) === T) return { type: 'play', id: wins.sort(low)[0] };
    }
    return { type: 'play', id: sorted[0] };
  }
  // time over for a real player: pass, or a sensible card
  function autoMove(st, seat) { return st.stage === 'cards' ? botMove(st, seat, 'normal') : { type: 'pass' }; }

  window.Belote = {
    createMatch: createMatch, startRound: startRound, applyMove: applyMove, viewFor: viewFor, botMove: botMove, autoMove: autoMove, minBid: minBid, handValue: handValue, defence: defence, EXP: EXP,
    newDeck: newDeck, legal: legal, announces: announces, winnerOf: winnerOf, points: points, strength: strength, suitOf: suitOf, numOf: numOf, teamOf: teamOf, SUITS: SUITS
  };
})();
