/* Chkobba rules engine (pure logic, no DOM). Runs on the host / in solo games. */
(function () {
  'use strict';

  var SUITS = ['c', 'd', 'h', 's'];
  var HAND_SIZE = 3;
  var TABLE_START = 4;

  function card(id) { return { id: id, s: id[0], r: parseInt(id.slice(1), 10) }; }

  function newDeck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 10; r++) d.push(card(s + r)); });
    return d;
  }

  function rand(n) {
    if (window.crypto && window.crypto.getRandomValues) {
      var a = new Uint32Array(1); window.crypto.getRandomValues(a); return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* Capture options for playing `c` onto `table`.
     A same-rank card must be taken alone (it has priority over sums). */
  function captureOptions(c, table) {
    var same = table.filter(function (t) { return t.r === c.r; });
    if (same.length) return same.map(function (t) { return [t.id]; });
    var res = [];
    var items = table.slice();
    (function dfs(start, sum, picked) {
      if (sum === c.r && picked.length >= 2) { res.push(picked.slice()); return; }
      if (sum >= c.r) return;
      for (var i = start; i < items.length; i++) {
        if (sum + items[i].r > c.r) continue;
        picked.push(items[i].id); dfs(i + 1, sum + items[i].r, picked); picked.pop();
      }
    })(0, 0, []);
    return res;
  }

  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort().join(','), y = b.slice().sort().join(',');
    return x === y;
  }

  function teamOf(seat) { return seat % 2; }

  // The 4th chkobba of the match breaks the table; after that every 2nd one breaks the new table (6th, 8th, 10th…).
  function isTableBreak(k) { return k === 4 || (k > 4 && (k - 4) % 2 === 0); }

  // Per-player totals over the whole match, used for the end-of-match titles.
  function newMatchStats() { return { sevens: 0, aces: 0, dinari: 0, sixes: 0, chk: 0, faults: 0, breaks: 0, big7: 0, kibik: 0 }; }

  function createMatch(opts) {
    var n = opts.mode === 4 ? 4 : 2;
    var st = {
      n: n,
      target: opts.target || 11,
      players: [],
      teamScores: [0, 0],
      round: 0,
      dealer: rand(n),
      phase: 'lobby',
      seq: 0,
      events: [],
      history: []
    };
    for (var i = 0; i < n; i++) {
      var p = opts.players[i] || {};
      st.players.push({ name: p.name || ('P' + (i + 1)), kind: p.kind || 'bot', uid: p.uid || null, av: p.av || '', hand: [], captured: [], chk: 0, ms: newMatchStats() });
    }
    st.matchChk = 0; // all chkobbas of the match: every 4th one breaks the table
    return st;
  }

  function dealHands(st) {
    for (var k = 0; k < HAND_SIZE; k++) {
      for (var i = 1; i <= st.n; i++) {
        var seat = (st.dealer + i) % st.n;
        st.players[seat].hand.push(st.deck.pop());
      }
    }
  }

  function startRound(st) {
    st.round += 1;
    st.dealer = (st.dealer + 1) % st.n;
    st.players.forEach(function (p) { p.hand = []; p.captured = []; p.chk = 0; });
    // Redeal if 3+ cards of the same rank land on the table.
    var tries = 0;
    do {
      st.deck = shuffle(newDeck());
      st.table = st.deck.splice(st.deck.length - TABLE_START, TABLE_START);
      var counts = {};
      var bad = st.table.some(function (c) { counts[c.r] = (counts[c.r] || 0) + 1; return counts[c.r] >= 3; });
      tries++;
    } while (bad && tries < 20);
    dealHands(st);
    st.turn = (st.dealer + 1) % st.n;
    st.lastCapturer = null;
    st.phase = 'play';
    st.roundResult = null;
    st.events = [{ type: 'roundStart', round: st.round }];
    st.seq++;
  }

  // Rules:
  // - A same-rank card on the table MUST be taken (it's the only forced capture).
  // - Otherwise a sum capture is the player's job to spot: dropping the card while a sum was possible
  //   is a fault ("ghalta") — the card and that sum go to the opponent.
  function hasSameRank(c, table) { return table.some(function (t) { return t.r === c.r; }); }

  function legalMoves(st, seat) {
    var p = st.players[seat], out = [];
    p.hand.forEach(function (c) {
      var opts = captureOptions(c, st.table);
      opts.forEach(function (o) { out.push({ card: c.id, take: o }); });
      if (!hasSameRank(c, st.table)) out.push({ card: c.id, take: [], fault: opts.length > 0 });
    });
    return out;
  }

  function isLegal(st, seat, mv) {
    if (st.phase !== 'play' || st.turn !== seat || !mv) return false;
    var p = st.players[seat];
    var c = p.hand.filter(function (h) { return h.id === mv.card; })[0];
    if (!c) return false;
    var opts = captureOptions(c, st.table);
    var take = Array.isArray(mv.take) ? mv.take : [];
    if (!take.length) return !hasSameRank(c, st.table); // dropping is allowed unless a same-rank card is there
    return opts.some(function (o) { return sameSet(o, take); });
  }

  function applyMove(st, seat, mv) {
    if (!isLegal(st, seat, mv)) return false;
    var p = st.players[seat];
    var idx = p.hand.findIndex(function (h) { return h.id === mv.card; });
    var c = p.hand.splice(idx, 1)[0];
    var events = [];
    var lastPlayOfRound = st.deck.length === 0 && st.players.every(function (q) { return q.hand.length === 0; });

    if (mv.take.length) {
      var taken = st.table.filter(function (t) { return mv.take.indexOf(t.id) >= 0; });
      st.table = st.table.filter(function (t) { return mv.take.indexOf(t.id) < 0; });
      p.captured.push(c);
      taken.forEach(function (t) { p.captured.push(t); });
      st.lastCapturer = seat;
      var chk = st.table.length === 0 && !lastPlayOfRound;
      if (chk) {
        p.chk += 1; p.ms.chk += 1;
        st.matchChk += 1;
        if (isTableBreak(st.matchChk)) p.ms.breaks += 1; // same rule as the table effects
      }
      var haya = c.id === 'd7' || mv.take.indexOf('d7') >= 0;
      events.push({ type: 'capture', seat: seat, card: c.id, take: mv.take.slice(), chkobba: chk, haya: haya });
    } else {
      var missed = captureOptions(c, st.table);
      if (missed.length) {
        // Fault: the opponent (next player) collects the dropped card plus the sum that was possible.
        var best = missed.slice().sort(function (a, b) { return b.length - a.length; })[0];
        var to = (seat + 1) % st.n;
        var lost = st.table.filter(function (t) { return best.indexOf(t.id) >= 0; });
        st.table = st.table.filter(function (t) { return best.indexOf(t.id) < 0; });
        st.players[to].captured.push(c);
        lost.forEach(function (t) { st.players[to].captured.push(t); });
        st.lastCapturer = to;
        p.ms.faults += 1;
        events.push({ type: 'penalty', seat: seat, to: to, card: c.id, take: best.slice() });
      } else {
        st.table.push(c);
        events.push({ type: 'drop', seat: seat, card: c.id });
      }
    }

    var allEmpty = st.players.every(function (q) { return q.hand.length === 0; });
    if (allEmpty) {
      if (st.deck.length) {
        dealHands(st);
        events.push({ type: 'deal' });
        st.turn = (seat + 1) % st.n;
      } else {
        if (st.table.length && st.lastCapturer !== null) {
          var rest = st.table.map(function (t) { return t.id; });
          st.table.forEach(function (t) { st.players[st.lastCapturer].captured.push(t); });
          st.table = [];
          events.push({ type: 'sweep', seat: st.lastCapturer, cards: rest });
        }
        endRound(st);
        events.push({ type: 'roundEnd' });
      }
    } else {
      st.turn = (seat + 1) % st.n;
    }
    st.events = events;
    st.seq++;
    return true;
  }

  function countBy(cards, fn) { return cards.filter(fn).length; }

  function scoreRound(st) {
    var teams = [0, 1].map(function (t) {
      var cards = [], chk = 0;
      st.players.forEach(function (p, i) { if (teamOf(i) === t) { cards = cards.concat(p.captured); chk += p.chk; } });
      return {
        cards: cards.length,
        dinari: countBy(cards, function (c) { return c.s === 'd'; }),
        haya: cards.some(function (c) { return c.id === 'd7'; }),
        sevens: countBy(cards, function (c) { return c.r === 7; }),
        sixes: countBy(cards, function (c) { return c.r === 6; }),
        chkobba: chk
      };
    });
    var pts = [
      { karta: 0, dinari: 0, haya: 0, bermila: 0, chkobba: teams[0].chkobba },
      { karta: 0, dinari: 0, haya: 0, bermila: 0, chkobba: teams[1].chkobba }
    ];
    function award(key, a, b) { if (a > b) pts[0][key] = 1; else if (b > a) pts[1][key] = 1; }
    award('karta', teams[0].cards, teams[1].cards);
    award('dinari', teams[0].dinari, teams[1].dinari);
    pts[teams[0].haya ? 0 : 1].haya = 1;
    if (teams[0].sevens !== teams[1].sevens) award('bermila', teams[0].sevens, teams[1].sevens);
    else award('bermila', teams[0].sixes, teams[1].sixes);
    pts.forEach(function (p) { p.total = p.karta + p.dinari + p.haya + p.bermila + p.chkobba; });
    return { teams: teams, points: pts };
  }

  function addRoundStats(st) {
    st.players.forEach(function (p, i) {
      var cap = p.captured;
      var sev = countBy(cap, function (c) { return c.r === 7; });
      p.ms.sevens += sev;
      p.ms.sixes += countBy(cap, function (c) { return c.r === 6; });
      p.ms.aces += countBy(cap, function (c) { return c.r === 1; });
      p.ms.dinari += countBy(cap, function (c) { return c.s === 'd'; });
      if (sev >= 3) p.ms.big7 += 1;                                  // took more than two 7s in one round
      if (st.n === 4 && sev === 4) st.players[(i + 2) % 4].ms.kibik += 1; // the partner took the whole bermila alone
    });
  }

  // End-of-match titles: exactly one per player, [{ seat, id, n }] (n = tables broken, for the coin penalty).
  // A player who qualifies for several keeps the highest one in TITLE_ORDER; nobody qualifying → 'wal3a'.
  // `spent[seat]` = that player sent a gift or a shop emote this match.
  var TITLE_ORDER = ['kassar', 'chkabji', 'dinari', 'barmila', 'lsousa', 'hseb', 'kibik', 'fakir', 'bhim'];
  function matchTitles(st, spent) {
    var P = st.players;
    var earned = P.map(function () { return {}; });
    function most(key, id) {
      var best = Math.max.apply(null, P.map(function (p) { return p.ms[key]; }));
      if (best > 0) P.forEach(function (p, i) { if (p.ms[key] === best) earned[i][id] = true; });
    }
    most('breaks', 'kassar');
    most('chk', 'chkabji');
    most('dinari', 'dinari');
    most('big7', 'barmila');
    most('aces', 'lsousa');
    P.forEach(function (p, i) {
      if (p.ms.faults > 0) earned[i].hseb = true;
      if (p.ms.kibik > 0) earned[i].kibik = true;
      if (p.kind !== 'bot' && !(spent && spent[i])) earned[i].fakir = true;
      if (!p.ms.sevens && !p.ms.sixes && !p.ms.dinari) earned[i].bhim = true;
    });
    return P.map(function (p, i) {
      var id = TITLE_ORDER.filter(function (k) { return earned[i][k]; })[0] || 'wal3a';
      return { seat: i, id: id, n: id === 'kassar' ? p.ms.breaks : 0 };
    });
  }

  function endRound(st) {
    addRoundStats(st);
    var res = scoreRound(st);
    st.teamScores[0] += res.points[0].total;
    st.teamScores[1] += res.points[1].total;
    res.totals = st.teamScores.slice();
    st.history.push(res);
    st.roundResult = res;
    var a = st.teamScores[0], b = st.teamScores[1];
    if ((a >= st.target || b >= st.target) && a !== b) {
      st.phase = 'matchEnd';
      st.winner = a > b ? 0 : 1;
    } else {
      st.phase = 'roundEnd';
    }
  }

  function viewFor(st, seat) {
    return {
      seq: st.seq,
      n: st.n,
      target: st.target,
      mySeat: seat,
      myTeam: teamOf(seat),
      phase: st.phase,
      round: st.round,
      turn: st.turn,
      dealer: st.dealer,
      deckCount: st.deck ? st.deck.length : 0,
      table: (st.table || []).map(function (c) { return c.id; }),
      hand: seat >= 0 ? st.players[seat].hand.map(function (c) { return c.id; }) : [],
      players: st.players.map(function (p, i) {
        return { name: p.name, kind: p.kind, uid: p.uid || null, av: p.av || '', team: teamOf(i), handCount: p.hand.length, capturedCount: p.captured.length, chk: p.chk };
      }),
      teamScores: st.teamScores.slice(),
      events: st.events || [],
      roundResult: st.roundResult || null,
      winner: st.phase === 'matchEnd' ? st.winner : null,
      deadline: st.deadline || 0
    };
  }

  /* ---------------- Bot ---------------- */

  function seenIds(st, seat) {
    var seen = {};
    st.players[seat].hand.forEach(function (c) { seen[c.id] = 1; });
    st.table.forEach(function (c) { seen[c.id] = 1; });
    st.players.forEach(function (p) { p.captured.forEach(function (c) { seen[c.id] = 1; }); });
    return seen;
  }

  // Probability-ish risk that the next opponent holds a card of rank r.
  function rankRisk(st, seat, r) {
    if (r < 1 || r > 10) return 0;
    var seen = seenIds(st, seat);
    var unseen = 0, unseenR = 0;
    newDeck().forEach(function (c) { if (!seen[c.id]) { unseen++; if (c.r === r) unseenR++; } });
    if (!unseen) return 0;
    var opp = st.players[(seat + 1) % st.n].hand.length;
    return Math.min(1, unseenR * opp / unseen);
  }

  function evalMove(st, seat, mv) {
    var p = st.players[seat];
    var c = p.hand.filter(function (h) { return h.id === mv.card; })[0];
    var lastPlay = st.deck.length === 0 && st.players.every(function (q, i) { return i === seat ? q.hand.length === 1 : q.hand.length === 0; });
    var remaining, sc = 0;
    if (mv.take.length) {
      var got = [c].concat(st.table.filter(function (t) { return mv.take.indexOf(t.id) >= 0; }));
      remaining = st.table.filter(function (t) { return mv.take.indexOf(t.id) < 0; });
      sc += 12 + got.length * 1.3;
      sc += countBy(got, function (x) { return x.s === 'd'; }) * 2.2;
      sc += countBy(got, function (x) { return x.r === 7; }) * 4 + countBy(got, function (x) { return x.r === 6; }) * 1.5;
      if (got.some(function (x) { return x.id === 'd7'; })) sc += 25;
      if (remaining.length === 0 && !lastPlay) sc += 35;
    } else {
      remaining = st.table.concat([c]);
      if (c.id === 'd7') sc -= 30;
      if (c.r === 7) sc -= 7;
      if (c.s === 'd') sc -= 2.5;
      if (c.r === 6) sc -= 1.5;
      sc += c.r * 0.15; // prefer dumping big cards: harder to combine
    }
    if (remaining.length && !lastPlay) {
      var sum = remaining.reduce(function (a, x) { return a + x.r; }, 0);
      if (sum <= 10) sc -= 18 * rankRisk(st, seat, sum) + 3;
      if (remaining.some(function (x) { return x.id === 'd7'; })) sc -= 10 * rankRisk(st, seat, 7) + 2;
    }
    return sc;
  }

  function botMove(st, seat, level) {
    var all = legalMoves(st, seat);
    // Bots don't make faults — except an easy bot, now and then.
    var allowFault = level === 'easy' && Math.random() < 0.08;
    var moves = all.filter(function (m) { return !m.fault || allowFault; });
    if (!moves.length) moves = all;
    var noise = level === 'easy' ? 14 : level === 'hard' ? 0 : 4;
    var scored = moves.map(function (m) { return { m: m, s: evalMove(st, seat, m) + Math.random() * noise }; });
    scored.sort(function (a, b) { return b.s - a.s; });
    return { card: scored[0].m.card, take: scored[0].m.take };
  }

  window.Engine = {
    card: card,
    captureOptions: captureOptions,
    createMatch: createMatch,
    startRound: startRound,
    legalMoves: legalMoves,
    isLegal: isLegal,
    applyMove: applyMove,
    viewFor: viewFor,
    matchTitles: matchTitles,
    isTableBreak: isTableBreak,
    botMove: botMove,
    teamOf: teamOf,
    sameSet: sameSet
  };
})();
