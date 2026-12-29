/* RAMI (رامي) mode: the rules that can be adjusted, and everything about combinations and points.
   Pure functions, no DOM, used by the host (rami-engine.js), the computer players and the screen (rami-ui.js).

   Tunisian Rami, 71 points. Change the numbers below and every part of the mode follows.
   Card ids: suit + value + copy ("h10a", "s13b": values 1 = ace … 11 = J, 12 = Q, 13 = K); jokers are "J1" to "J4". */
(function () {
  'use strict';

  var CFG = {
    PLAYERS: [2, 4],           // 2 or 4 players, never 3
    HAND: 14,                  // cards dealt to each player
    FIRST_EXTRA: 1,            // the player who starts gets one card more: no draw, they throw the first card of the table
    FIRST_LAP_TAKE: false,     // may a thrown card be taken while everybody plays their first turn?
    DECKS: 2, JOKERS: 4,       // 2 x 52 + 4 = 108 cards
    // first deal of a match (round 1): nobody may start with this many twin pairs (same value and same suit, like 2h 2h)
    DEAL_PAIRS: 4,             // whatever the rest of the hand
    DEAL_PAIRS_JOKER: 3,       // when the hand also has a joker
    OPEN: 71,                  // points needed to open
    OPEN_ABOVE_LAST: true,     // after an opening of 81, the next player needs 82
    FULL_OPEN_BELOW: true,     // an opening that gets rid of the whole hand in the same turn only needs OPEN points, not more than the last one
    OPEN_NATURAL_RUN: false,   // true = the opening also needs a sequence without a joker (removed: the points are enough)
    JOKER_COUNTS: true,        // in an opening a joker is worth the card it stands for
    KEEP_LAST: true,           // new combinations never empty the hand: the last card is thrown, or added to a combination of the table
    MIN_NATURAL: 2,            // real cards in every combination
    TARGET: 500,               // the match ends when somebody reaches this; the lowest total wins
    NOT_OPENED: 100,           // a player who never opened takes this, whatever they hold
    ZALTA: 50,                 // getting rid of all the cards with the card the previous player just threw: that player takes this on top
    WRONG_THROW: 50,           // a player (opened or not) throws a card that fits a combination of the table: the card comes back and they take this (0 = no such rule)
    HAND_ACE: 10, HAND_FACE: 10, HAND_JOKER: 25, // cards left in the hand (2 to 10: their number)
    RESHUFFLES: 2,             // the thrown cards become a new pile this many times; then the round is a draw (0 points)
    VOTE_MS: 20000,            // "deal again" vote: no answer after this long counts as no
    FRESH_MS: 7000,            // a computer that starts waits this long before its first card, so the players can ask for a new deal
    TURN_MS: 60000             // online: time for a whole turn
  };

  var SUITS = ['c', 'd', 'h', 's'];
  function isJoker(id) { return String(id)[0] === 'J'; }
  function suitOf(id) { return String(id)[0]; }
  function rankOf(id) { return parseInt(String(id).slice(1), 10); }

  function newDeck() {
    var d = [], c, s, r;
    for (c = 0; c < CFG.DECKS; c++) for (s = 0; s < 4; s++) for (r = 1; r <= 13; r++) d.push(SUITS[s] + r + 'ab'[c]);
    for (c = 1; c <= CFG.JOKERS; c++) d.push('J' + c);
    return d;
  }

  // may a player start the match with this hand? (see DEAL_PAIRS)
  function fairHand(hand) {
    var seen = {}, pairs = 0, joker = false;
    hand.forEach(function (id) {
      if (isJoker(id)) { joker = true; return; }
      var k = suitOf(id) + rankOf(id);
      if (seen[k]) pairs++; else seen[k] = 1;
    });
    return pairs < (joker ? Math.min(CFG.DEAL_PAIRS, CFG.DEAL_PAIRS_JOKER) : CFG.DEAL_PAIRS);
  }

  // points on the table: an ace is 1 under a 2, and 10 over a king or in a group
  function posValue(p) { return p === 1 ? 1 : p >= 10 ? 10 : p; }
  function setValue(r) { return r === 1 || r >= 10 ? 10 : r; }
  // points of a card left in the hand
  function handValue(id) {
    if (isJoker(id)) return CFG.HAND_JOKER;
    var r = rankOf(id); return r === 1 ? CFG.HAND_ACE : r >= 11 ? CFG.HAND_FACE : r;
  }
  function handPoints(ids) { return ids.reduce(function (a, id) { return a + handValue(id); }, 0); }

  /* A combination: { kind: 'run', suit, lo, cards } — cards[k] stands at place lo + k (1 = low ace … 14 = high ace)
                 or { kind: 'set', rank, cards }.  Returns null when the cards are not a valid combination. */
  function makeSet(nat, jok) {
    var r = rankOf(nat[0]), suits = {};
    if (nat.length + jok.length < 3 || nat.length + jok.length > 4) return null;
    for (var i = 0; i < nat.length; i++) { if (rankOf(nat[i]) !== r || suits[suitOf(nat[i])]) return null; suits[suitOf(nat[i])] = 1; }
    nat = nat.slice().sort(function (a, b) { return SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)); });
    return { kind: 'set', rank: r, cards: nat.concat(jok) };
  }
  // put cards at their places; jokers fill the holes, the ones left over go to one end. at: { place: id } already fixed.
  function fillRun(suit, at, jok, end) {
    var ps = Object.keys(at).map(Number).sort(function (a, b) { return a - b; }), lo = ps[0], hi = ps[ps.length - 1], out = [], p;
    jok = jok.slice();
    for (p = lo; p <= hi; p++) { if (at[p]) out.push(at[p]); else if (jok.length) out.push(jok.shift()); else return null; }
    while (jok.length) {
      if ((end !== 'lo' && hi < 14) || lo <= 1) { if (hi >= 14) return null; hi++; out.push(jok.shift()); }
      else { lo--; out.unshift(jok.shift()); }
    }
    if (out.length < 3 || out.length > 13) return null;
    return { kind: 'run', suit: suit, lo: lo, cards: out };
  }
  // the same cards, with each ace low or high: the valid result worth the most points
  function runWith(suit, fixed, nat, jok, end) {
    var best = null, aces = nat.filter(function (id) { return rankOf(id) === 1; });
    if (aces.length > 1) return null; // a run never turns around the ace
    (aces.length ? [1, 14] : [0]).forEach(function (ace) {
      var at = {}, ok = true, k;
      for (k in fixed) at[k] = fixed[k];
      nat.forEach(function (id) {
        var p = rankOf(id) === 1 ? ace : rankOf(id);
        if (suitOf(id) !== suit || at[p]) ok = false; else at[p] = id;
      });
      if (!ok) return;
      var m = fillRun(suit, at, jok, end);
      if (m && (!best || points(m) > points(best))) best = m;
    });
    return best;
  }
  function split(ids) { return { nat: ids.filter(function (i) { return !isJoker(i); }), jok: ids.filter(isJoker) }; }
  function meld(ids) {
    var s = split(ids);
    if (ids.length < 3 || s.nat.length < CFG.MIN_NATURAL) return null;
    return makeSet(s.nat, s.jok) || runWith(suitOf(s.nat[0]), {}, s.nat, s.jok);
  }
  function points(m) {
    return m.cards.reduce(function (a, id, k) {
      if (isJoker(id) && !CFG.JOKER_COUNTS) return a;
      return a + (m.kind === 'set' ? setValue(m.rank) : posValue(m.lo + k));
    }, 0);
  }
  function naturalRun(m) { return m.kind === 'run' && !m.cards.some(isJoker); }

  /* Add cards to a combination on the table → { meld, back } (back = jokers that return to the hand), or null.
     - run: a real card takes the place of the joker that stands for it, or the cards make the run longer;
     - group: the joker comes back when the real cards complete the four suits: one card on 5 5 5 J, BOTH missing cards
       together on 5 5 J. One card alone on 5 5 J is only added next to the joker, which stays. */
  function extend(m, ids, end) {
    if (!ids.length) return null;
    var s = split(ids), nm;
    if (m.kind === 'set') {
      var old = split(m.cards), nat = old.nat.concat(s.nat);
      if (!s.jok.length && old.jok.length) {
        var full = nat.length === 4; // every suit is there: nothing left for a joker to stand for
        nm = makeSet(nat, full ? [] : old.jok);
        return nm ? { meld: nm, back: full ? old.jok.slice() : [] } : null;
      }
      nm = makeSet(nat, old.jok.concat(s.jok));
      return nm ? { meld: nm, back: [] } : null;
    }
    if (ids.length === 1 && s.nat.length === 1 && suitOf(ids[0]) === m.suit) {
      for (var k = 0; k < m.cards.length; k++) {
        var p = m.lo + k;
        if (isJoker(m.cards[k]) && (p === 14 ? 1 : p) === rankOf(ids[0])) {
          var c = m.cards.slice(), j = c[k]; c[k] = ids[0];
          return { meld: { kind: 'run', suit: m.suit, lo: m.lo, cards: c }, back: [j] };
        }
      }
    }
    var fixed = {}; m.cards.forEach(function (id, i) { fixed[m.lo + i] = id; });
    nm = runWith(m.suit, fixed, s.nat, s.jok, end);
    return nm ? { meld: nm, back: [] } : null;
  }

  // is this list of combinations a valid opening? need = points required now
  function opening(melds, need) {
    var pts = melds.reduce(function (a, m) { return a + points(m); }, 0), nat = melds.some(naturalRun);
    return { points: pts, natural: nat, ok: melds.length > 0 && pts >= need && (nat || !CFG.OPEN_NATURAL_RUN) };
  }

  // cards that may be thrown to end the turn: no joker while a real card is left, not the card just taken from the thrown pile
  function throwable(hand, took) {
    var nat = hand.filter(function (id) { return !isJoker(id); }), out = nat.length ? nat : hand.slice();
    var other = out.filter(function (id) { return id !== took; });
    return other.length ? other : out;
  }

  window.RamiRules = { CFG: CFG, SUITS: SUITS, isJoker: isJoker, suitOf: suitOf, rankOf: rankOf, newDeck: newDeck, fairHand: fairHand, handValue: handValue, handPoints: handPoints,
    posValue: posValue, setValue: setValue, meld: meld, points: points, naturalRun: naturalRun, extend: extend, opening: opening, throwable: throwable };
})();