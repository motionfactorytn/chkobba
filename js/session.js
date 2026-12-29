/* Game sessions: HostGame runs the engine (solo or online host); GuestGame mirrors a remote host.
   Online play uses PeerJS (free WebRTC broker), host-authoritative. */
(function () {
  'use strict';

  var TURN_MS = 12000;     // each turn lasts 12 seconds online
  var EMOTE_MS = 8000;     // a player can send one emote every 8 seconds
  var PREFIX = 'chkobba-tn-v1-';
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function genCode() {
    var s = '';
    for (var i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return s;
  }

  // Account pictures travel with the player's name; only plain https / Discord-proxy image URLs are accepted.
  function safeAvatar(u) { return typeof u === 'string' && /^(https:\/\/|\/\.proxy\/)[^"'<>\s\\]{1,400}$/.test(u) ? u : ''; }
  function myAvatar() { var u = window.Cloud && Cloud.user && Cloud.user(); return safeAvatar(u && u.avatar); }

  function emitter(obj) {
    obj._h = {};
    obj.on = function (ev, fn) { (obj._h[ev] = obj._h[ev] || []).push(fn); return obj; };
    obj.emit = function (ev) {
      var args = Array.prototype.slice.call(arguments, 1);
      (obj._h[ev] || []).forEach(function (fn) { fn.apply(null, args); });
    };
  }

  /* ---------------- HostGame ---------------- */
  // seats: [{name, kind:'local'|'bot'|'remote', conn?}]
  function HostGame(opts) {
    emitter(this);
    this.opts = opts;
    this.seats = opts.seats;
    this.localSeat = this.seats.findIndex(function (s) { return s.kind === 'local'; });
    this.online = !!opts.online;
    this.E = opts.engine || Engine; // rules engine: classic Chkobba by default, M50 for the -50 mode
    this.level = opts.level || 'normal';
    this.timers = [];
    this.spectators = []; // people watching (Discord rooms): { conn, name, av, seat } — the room fills this list
    this._newMatch();
  }

  HostGame.prototype._newMatch = function () {
    // keep the view counter growing across matches: screens drop views whose seq is older than the last one,
    // so restarting it at 0 made "play again" look frozen
    var prevSeq = this.st ? this.st.seq : 0;
    this.st = this.E.createMatch({
      mode: this.opts.mode, target: this.opts.target, rule: this.opts.rule, online: this.online,
      players: this.seats.map(function (s) { return { name: s.name, kind: s.kind === 'bot' ? 'bot' : 'human', uid: s.uid || null, av: s.av || '' }; })
    });
    this.st.seq = prevSeq + 1;
    this.spent = {}; // seats that sent a gift or a shop emote this match (else: the "poor" title)
  };

  HostGame.prototype.start = function () { this.E.startRound(this.st); this._push(); };

  HostGame.prototype._clear = function () { this.timers.forEach(clearTimeout); this.timers = []; };

  HostGame.prototype._push = function () {
    var st = this.st, self = this;
    this._clear();
    var seat = st.turn, humanTurn = st.phase === 'play' && this.seats[seat].kind !== 'bot';
    var kd = this._keepDeadline; this._keepDeadline = undefined; // a "Tarbeg" between turns keeps the running turn clock
    st.deadline = kd !== undefined ? kd : (this.online && humanTurn ? Date.now() + TURN_MS + this._animDelay() : 0);
    if (this.E.TURN_MS && st.deadline) { // RAMI: one longer clock for the whole turn (draw, combinations, throw)
      if (this._turnId !== st.tid) { this._turnId = st.tid; this._turnEnd = Date.now() + this.E.TURN_MS + this._animDelay(); }
      st.deadline = this._turnEnd;
    }
    if (st.vote) st.deadline = 0; // RAMI: the turn clock stands still during a "deal again" vote
    this._cheatWindow(); // CHEAT: sets the LIAR! window end before the views go out
    this.seats.forEach(function (s, i) {
      if (s.kind === 'local') self.emit('view', self._view(i));
      else if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send({ t: 'view', v: self._view(i) });
    });
    // spectators see the match through the eyes of the player they chose
    this.spectators.forEach(function (sp) { if (sp.seat >= 0 && sp.conn && sp.conn.open) sp.conn.send({ t: 'view', v: self._view(sp.seat) }); });
    this._botReact();
    this._botTarbeg();
    this._botCatch();
    if (st.phase !== 'play') return;
    if (st.vote) { this._voteTimers(); return; }
    if (this.E.onlyBots && this.E.onlyBots(st)) { // RAMI: every real player has finished
      this.timers.push(setTimeout(function () { if (self.E.skipToEnd(st, self.level)) self._push(); }, 1800 + this._animDelay()));
      return;
    }
    if (this.seats[seat].kind === 'bot') {
      // CHEAT with friends: a computer waits a little before playing, so the others still have time to call LIAR!
      var liarTime = this.E.closeWindow && st.overlap && st.last ? 2500 + Math.random() * 1500 : 0;
      if (this.E.botCatch && st.exposed >= 0) liarTime = 2600; // OUNA: time for a real player to press the button
      if (this.E.FRESH_MS && (st.events || []).some(function (e) { return e.type === 'rmDeal'; })) liarTime = this.E.FRESH_MS; // RAMI: time to ask for a new deal
      this.timers.push(setTimeout(function () { self._auto(seat); }, 700 + this._animDelay() + liarTime));
    } else if (this.online) {
      this.timers.push(setTimeout(function () { self._auto(seat); }, Math.max(this.E.TURN_MS ? 900 + this._animDelay() : 0, st.deadline - Date.now())));
    }
  };

  HostGame.prototype._view = function (seat) {
    var v = this.E.viewFor(this.st, seat);
    v.timeLeft = this.st.deadline ? Math.max(0, this.st.deadline - Date.now()) : 0;
    if (v.vote) v.voteLeft = Math.max(0, this._voteEnd - Date.now()); // RAMI: "deal again" vote
    if (this.st.windowEnd) v.windowLeft = Math.max(0, this.st.windowEnd - Date.now()); // CHEAT: LIAR! window
    // online rooms: everybody sees the host's table and card back
    if (this.online && window.Social && Social.mySkin) v.skin = Social.mySkin();
    if (this.st.phase === 'matchEnd' && this.E.matchTitles) v.titles = this.E.matchTitles(this.st, this.spent);
    return v;
  };

  // BELOTE: how long the screen shows each thing before the next player may act
  var BL_MS = { blBid: 570, blContre: 950, blSur: 950, blContract: 850, blDeal: 700, blPass: 350, blSecond: 500, blRedeal: 950, blTake: 950, blPlay: 400, blAnn: 650, blBelote: 650, blTrick: 1350, blAnnWin: 2400 };
  HostGame.prototype._animDelay = function () {
    var d = 0, st0 = this.st;
    (this.st.events || []).forEach(function (e) {
      if (e.type === 'capture') d += 700;
      if (e.type === 'drop') d += 350;
      if (e.type === 'penalty') d += 1700;
      if (e.type === 'take') d += 1500 + 380 * (e.cards ? e.cards.length : 1); // -50 mode: fly, absorb one by one, go to the pile
      if (e.type === 'pair' || e.type === 'stack') d += 700;
      if (e.type === 'triple') d += 3700 + 260 * Math.min(10, e.took ? e.took.length : 0); // -50: show, glow 1 s, take, come back
      if (e.type === 'feed') d += 700 + 250 * e.cards.length;
      if (e.type === 'cplay') d += 650;                        // CHEAT: cards fly to the pile
      if (e.type === 'decl') d += 2200;                        // CHEAT: the new announcement shows before anyone plays
      if (e.type === 'four') d += 1600;                        // CHEAT: four cards fly out of the game
      if (e.type === 'liar') d += 3200 + Math.min(1500, 60 * e.n); // CHEAT: reveal, verdict, the pile flies to the taker
      if (e.type === 'tarbeg') d += 1600 + 200 * e.parts.reduce(function (a, p) { return a + p.cards.length; }, 0);
      if (e.type === 'bhDraw') d += 1300 + (e.pair ? 1000 : 0);   // BEHIM: the card flies to the drawer (a pair: on to the pile)
      if (e.type === 'bhPairs') d += 500 + 260 * e.pairs.length; // BEHIM: pairs leave the hands after the deal
      if (e.type === 'bhOut') d += 700;
      if (e.type === 'bhDeal') d += 900 + 45 * e.n;              // BEHIM: the cards are dealt one by one from the middle
      if (e.type === 'rmRedeal') d += 1300;
      if (e.type === 'rmDeal') d += 900 + 25 * 14 * st0.n;        // RAMI
      if (e.type === 'rmOut') d += 1500 + (e.zalta >= 0 ? 1700 : 0);
      if (e.type === 'rmDraw' || e.type === 'rmThrow' || e.type === 'rmBack') d += 500;
      if (e.type === 'rmOpen' || e.type === 'rmMeld' || e.type === 'rmAdd') d += 600 + 45 * e.ids.length;
      if (BL_MS[e.type]) d += BL_MS[e.type] + (e.type === 'blDeal' ? 35 * e.n : 0); // BELOTE
      if (e.type === 'unDeal') d += 700 + 35 * e.n;              // OUNA: the deal, a card on the pile, cards drawn, a message
      if (e.type === 'unPlay') d += 450;
      if (e.type === 'unDraw') d += 420 + 85 * Math.min(10, e.n);
      if (e.type === 'unCaught' || e.type === 'unOut') d += 600;
      if (e.type === 'deal' || e.type === 'roundStart') d += 1100;
      if (e.chkobba) d += 1500;
    });
    return d;
  };

  HostGame.prototype._auto = function (seat) {
    if (this.st.phase !== 'play' || this.st.turn !== seat) return;
    if (this.E.autoMove && this.seats[seat].kind !== 'bot') { this.play(seat, this.E.autoMove(this.st, seat)); return; } // RAMI: time over
    this.play(seat, this.E.botMove(this.st, seat, this.seats[seat].kind === 'bot' ? this.level : 'normal'));
  };

  HostGame.prototype.play = function (seat, mv) {
    if (this.E.applyMove(this.st, seat, mv)) { this._push(); return true; }
    return false;
  };

  // Local player's own actions
  HostGame.prototype.localPlay = function (mv) { return this.play(this.localSeat, mv); };

  HostGame.prototype.next = function () {
    if (this.st.phase === 'roundEnd') { this.E.startRound(this.st); this._push(); }
    else if (this.st.phase === 'matchEnd') { this._newMatch(); this.start(); }
  };

  HostGame.prototype.emoji = function (seat, e) {
    if (window.OFFLINE_ROOM) return; // Bluetooth rooms: cards only
    var self = this;
    // host enforces the emote cooldown for everyone (small tolerance for network jitter)
    this._lastEmote = this._lastEmote || {};
    var now = Date.now();
    if (this._lastEmote[seat] && now - this._lastEmote[seat] < EMOTE_MS - 500) return;
    this._lastEmote[seat] = now;
    if (/^a:/.test(e)) this.spent[seat] = 1; // animated emotes are bought in the shop
    this.emit('emoji', seat, e);
    this._send({ t: 'emoji', seat: seat, e: e });
    void self;
  };
  HostGame.prototype.localEmoji = function (e) { this.emoji(this.localSeat, e); };

  HostGame.prototype._send = function (msg) {
    this.seats.forEach(function (s) { if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send(msg); });
    this.spectators.forEach(function (sp) { if (sp.conn && sp.conn.open) sp.conn.send(msg); });
  };
  // the number of spectators, for the eye shown to everybody in the room
  HostGame.prototype.specCount = function () {
    var n = this.spectators.length;
    this.emit('spec', n);
    this._send({ t: 'spec', n: n });
  };

  // Gifts: the sender already paid on their own device; the host just relays to everyone.
  HostGame.prototype.gift = function (from, to, g) {
    if (window.OFFLINE_ROOM) return;
    if (typeof g !== 'string' || !/^[a-z]{2,10}$/.test(g)) return;
    if (!(to >= 0 && to < this.seats.length) || to === from) return;
    if (from >= 0) this.spent[from] = 1; // from = -1: a spectator's gift (flies from the eye)
    this.emit('gift', from, to, g);
    this._send({ t: 'gift', from: from, to: to, g: g });
  };
  HostGame.prototype.localGift = function (to, g) { this.gift(this.localSeat, to, g); };

  // Jukebox: a player paid to play a YouTube song for the whole room; the newest choice replaces the old one.
  HostGame.prototype.music = function (seat, id) {
    if (window.OFFLINE_ROOM) return;
    if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return;
    this.emit('music', seat, id);
    this._send({ t: 'music', seat: seat, id: id });
  };
  HostGame.prototype.localMusic = function (id) { this.music(this.localSeat, id); };

  /* Bots sometimes throw a tomato at a REAL player who hurt them (never at another bot, never at a partner):
     classic: a chkobba (often) or a big capture (rarely); -50: taking cards from the bot's pile (often) or from the
     table (rarely). Each bot waits at least 20 s between two tomatoes. */
  HostGame.prototype._botReact = function () {
    var self = this, st = this.st, classic = this.E === Engine;
    this._tomatoAt = this._tomatoAt || {};
    var human = function (i) { return i >= 0 && self.seats[i] && self.seats[i].kind !== 'bot'; };
    var throwAt = function (bot, target, chance) {
      if (!self.seats[bot] || self.seats[bot].kind !== 'bot' || !human(target) || Math.random() >= chance) return;
      if (Date.now() - (self._tomatoAt[bot] || 0) < 20000) return;
      self._tomatoAt[bot] = Date.now();
      // kept apart from this.timers: the next move clears those, which used to cancel the tomato before it flew
      self.fxTimers = self.fxTimers || [];
      self.fxTimers.push(setTimeout(function () { self.gift(bot, target, 'tomato'); }, self._animDelay() + 700 + Math.random() * 900));
    };
    (st.events || []).forEach(function (e) {
      if (classic) {
        if (e.type !== 'capture' || !human(e.seat)) return;
        var big = (e.take ? e.take.length : 0) >= 3;
        self.seats.forEach(function (s, i) {
          if (Engine.teamOf(i) !== Engine.teamOf(e.seat)) throwAt(i, e.seat, e.chkobba ? .35 : big ? .08 : 0);
        });
      } else {
        if (e.type === 'take' || e.type === 'triple') {
          if (e.from === 'table') self.seats.forEach(function (s, i) { if (i !== e.seat) throwAt(i, e.seat, .04); });
          else throwAt(+e.from, e.seat, e.type === 'triple' ? .6 : .4);
        }
        if (e.type === 'tarbeg') e.parts.forEach(function (p) { if (p.from !== 'table') throwAt(+p.from, e.seat, .5); });
        // CHEAT: a computer player that had to take the pile because of a real player
        if (e.type === 'liar') throwAt(e.taker, e.taker === e.by ? e.seat : e.by, .45);
      }
    });
  };

  /* -50 "Tarbeg" rule: any player may press at any time; the first press wins the matching cards.
     seen = the view number the player was looking at: if the board changed since (somebody was faster) and there is
     nothing left to take, the press is simply ignored instead of punished. */
  HostGame.prototype.tarbeg = function (seat, seen) {
    var st = this.st, E = this.E;
    if (!E.tarbeg || st.rule !== 'tarbeg' || st.phase !== 'play') return false;
    if (typeof seen === 'number' && seen < st.seq && !E.tarbegValue(st, seat)) return false;
    var keep = st.deadline;
    var r = E.tarbeg(st, seat, Date.now());
    if (!r) return false;
    this._keepDeadline = keep ? keep + this._animDelay() : 0;
    this._push();
    return r;
  };
  HostGame.prototype.localTarbeg = function (seen) { return this.tarbeg(this.localSeat, seen); };

  /* BEHIM: a player puts the cards of their hand in another order. Only the views go out again: the turn clock and the
     computer players' timers keep running. */
  HostGame.prototype.reorder = function (seat, ids) {
    if (!this.E.reorder || !this.E.reorder(this.st, seat, ids)) return false;
    var self = this;
    this.seats.forEach(function (s, i) {
      if (s.kind === 'local') self.emit('view', self._view(i));
      else if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send({ t: 'view', v: self._view(i) });
    });
    this.spectators.forEach(function (sp) { if (sp.seat >= 0 && sp.conn && sp.conn.open) sp.conn.send({ t: 'view', v: self._view(sp.seat) }); });
    return true;
  };
  HostGame.prototype.localReorder = function (ids) { return this.reorder(this.localSeat, ids); };

  /* RAMI "fresh": a player asks everybody for a new deal (msg.ask), or answers the question (msg.id, msg.yes) */
  HostGame.prototype.fresh = function (seat, msg) {
    var st = this.st, E = this.E, now = Date.now();
    if (!E.ask || !msg) return false;
    if (msg.ask) {
      if (!E.ask(st, seat)) return false;
      this._voteEnd = now + E.VOTE_MS; this._voteAt = this.seats.map(function () { return now + 900 + Math.random() * 1600; }); // when each computer answers
      this._voteKeep = Math.max(20000, (this._turnEnd || 0) - now); // the running turn gets its time back afterwards
    } else {
      if (!E.answer(st, seat, +msg.id, msg.yes === true)) return false;
      if (!st.vote) this._turnEnd = now + this._voteKeep; // refused (a new deal starts a new clock by itself)
    }
    this._push();
    return true;
  };
  HostGame.prototype.localFresh = function (msg) { return this.fresh(this.localSeat, msg); };
  HostGame.prototype._voteTimers = function () {
    var self = this, st = this.st, E = this.E, id = st.vote.id;
    this.timers.push(setTimeout(function () {
      if (!self.st.vote || self.st.vote.id !== id || !E.voteTimeout(self.st)) return;
      self._turnEnd = Date.now() + self._voteKeep; self._push();
    }, Math.max(0, this._voteEnd - Date.now())));
    this.seats.forEach(function (s, i) {
      if (s.kind !== 'bot' || st.vote.yes[i]) return;
      self.timers.push(setTimeout(function () { if (self.seats[i].kind === 'bot') self.fresh(i, { id: id, yes: E.botAnswer(self.st, i) }); }, Math.max(300, self._voteAt[i] - Date.now())));
    });
  };

  /* CHEAT mode: after every play a "LIAR!" window opens for the others. The host closes it on time (the play stands)
     and lets the computer players decide whether to call LIAR!, after a human-like delay inside the window. */
  HostGame.prototype._cheatWindow = function () {
    var self = this, st = this.st, E = this.E;
    if (E.closeWindow && st.overlap && st.phase === 'play' && st.last) { // with friends: LIAR! stays open until the next play
      st.windowEnd = 0;
      var seq0 = st.seq;
      this.seats.forEach(function (s, i) {
        if (s.kind !== 'bot' || i === st.last.seat || !E.botChallenge(st, i, self.level)) return;
        self.timers.push(setTimeout(function () { if (self.st.seq === seq0) self.liar(i); }, self._animDelay() + 700 + Math.random() * 1600));
      });
      return;
    }
    if (!E.closeWindow || st.phase !== 'window' || !st.last) { st.windowEnd = 0; return; }
    var wait = this._animDelay() + E.WINDOW_MS, seq = st.seq;
    st.windowEnd = Date.now() + wait;
    this.timers.push(setTimeout(function () { if (self.st.seq === seq && E.closeWindow(self.st)) self._push(); }, wait));
    this.seats.forEach(function (s, i) {
      if (s.kind !== 'bot' || i === st.last.seat || !E.botChallenge(st, i, self.level)) return;
      var at = self._animDelay() + 700 + Math.random() * (E.WINDOW_MS - 1400);
      self.timers.push(setTimeout(function () { if (self.st.seq === seq) self.liar(i); }, at));
    });
  };
  // a LIAR! call; seen = the view number the caller was looking at (a late call on an older play is ignored)
  HostGame.prototype.liar = function (seat, seen) {
    if (!this.E.challenge) return false;
    if (typeof seen === 'number' && seen !== this.st.seq) return false;
    var keep = this.E.keepClock ? this.st.deadline : 0; // OUNA: the running turn keeps its clock
    if (!this.E.challenge(this.st, seat)) return false;
    if (keep && this.st.phase === 'play') this._keepDeadline = keep + this._animDelay();
    this._push();
    return true;
  };
  HostGame.prototype.localLiar = function (seen) { return this.liar(this.localSeat, seen); };
  // OUNA: a computer player may notice that somebody forgot to say it (a real player gets about 2 s to say it first)
  HostGame.prototype._botCatch = function () {
    var self = this, st = this.st, E = this.E, seq = st.seq;
    if (!E.botCatch || st.phase !== 'play' || st.exposed < 0) return;
    this.seats.forEach(function (s, i) {
      if (s.kind !== 'bot' || !E.botCatch(st, i, self.level)) return;
      self.timers.push(setTimeout(function () { if (self.st.seq === seq) self.liar(i); }, self._animDelay() + 1900 + Math.random() * 900));
    });
  };
  // computer players press too, after a human-like reaction time (they never press by mistake)
  HostGame.prototype._botTarbeg = function () {
    var self = this, st = this.st, E = this.E;
    if (!E.tarbeg || st.rule !== 'tarbeg' || st.phase !== 'play') return;
    var base = this._animDelay(), lv = this.level, now = Date.now();
    this.seats.forEach(function (s, i) {
      if (s.kind !== 'bot' || (st.ban[i] || 0) > now || !E.tarbegValue(st, i)) return;
      var react = lv === 'easy' ? 2600 + Math.random() * 3000 : lv === 'hard' ? 1000 + Math.random() * 1200 : 1700 + Math.random() * 2000;
      self.timers.push(setTimeout(function () { if (E.tarbegValue(self.st, i)) self.tarbeg(i); }, base + react));
    });
  };

  HostGame.prototype.onRemote = function (seat, msg) {
    if (!msg) return;
    if (msg.t === 'move') this.play(seat, msg.mv);
    else if (msg.t === 'tarbeg') this.tarbeg(seat, +msg.seq);
    else if (msg.t === 'liar') this.liar(seat, +msg.seq);
    else if (msg.t === 'fresh') this.fresh(seat, msg);
    else if (msg.t === 'order' && Array.isArray(msg.ids) && msg.ids.length <= 40) this.reorder(seat, msg.ids);
    else if (msg.t === 'emoji' && typeof msg.e === 'string' && msg.e.length <= 8) this.emoji(seat, msg.e);
    else if (msg.t === 'gift') this.gift(seat, +msg.to, msg.g);
    else if (msg.t === 'music') this.music(seat, msg.id);
  };

  HostGame.prototype.remoteLeft = function (seat) {
    var s = this.seats[seat];
    if (!s || s.kind !== 'remote') return;
    s.kind = 'bot'; s.conn = null;
    this.st.players[seat].kind = 'bot';
    this.broadcastToast('playerLeft', { name: s.name });
    if (this.st.phase === 'play') this._push();
  };

  // a player who was cut off is back in their seat: the computer gives it back
  HostGame.prototype.remoteBack = function (seat, conn) {
    var s = this.seats[seat], st = this.st;
    if (!s || s.kind === 'local') return false;
    s.kind = 'remote'; s.conn = conn; st.players[seat].kind = 'human';
    this.broadcastToast('playerBack', { name: s.name });
    if (st.phase === 'play' && st.turn === seat) { this._turnId = null; this._push(); } // their turn: a fresh clock
    return true;
  };
  // the current picture again, without touching the clocks (r: a screen that already has it ignores it)
  HostGame.prototype.sendView = function (seat, conn) { if (conn && conn.open) conn.send({ t: 'view', v: this._view(seat), r: 1 }); };
  HostGame.prototype.resync = function () {
    var self = this;
    this.seats.forEach(function (s, i) { if (s.kind === 'remote') self.sendView(i, s.conn); });
    this.spectators.forEach(function (sp) { if (sp.seat >= 0) self.sendView(sp.seat, sp.conn); });
  };

  HostGame.prototype.broadcastToast = function (key, vars) {
    this.emit('toast', key, vars);
    this.seats.forEach(function (s) { if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send({ t: 'toast', key: key, vars: vars }); });
  };

  HostGame.prototype.destroy = function () { this._clear(); (this.fxTimers || []).forEach(clearTimeout); this.fxTimers = []; this._h = {}; };

  /* ---------------- Online room (host side) ---------------- */
  function slog(m) { if (window.chkLog) window.chkLog(m); }

  // Primary transport: Supabase Realtime (Broadcast + Presence) over the same /.proxy/supabase channel used for login.
  // Avoids 0.peerjs.com outages, unpkg proxy issues, and WebRTC STUN/TURN blocks inside Discord Activities.
  var _rtClient = null;
  function getRtClient() {
    if (window.Cloud && Cloud.client) {
      var c = Cloud.client();
      if (c && typeof c.channel === 'function') return c;
    }
    if (_rtClient) return _rtClient;
    var cfg = window.CHKOBBA_CONFIG || {};
    if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && window.supabase.createClient) {
      _rtClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      return _rtClient;
    }
    return null;
  }

  function genCid(tag) {
    return (tag || 'c') + '-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
  }

  function clearOldChannel(sb, topic) {
    try {
      if (sb.getChannels) {
        sb.getChannels().forEach(function (ch) {
          if (ch && (ch.topic === topic || ch.topic === 'realtime:' + topic)) sb.removeChannel(ch);
        });
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------- private messages ----------
     Everybody in a room listens to the same Realtime channel, so what is meant for one player is encrypted: host and
     player exchange public keys (ECDH P-256) and share an AES-GCM key nobody else in the channel can compute.
     Only signals without any card stay readable: __join, __ack, __hostHere, __probe, __bye, __hostClose, ping, who. */
  var NET = window.CHKOBBA_NET || 0; // rooms only work between equal numbers (see config.js)
  var OUNA_NET = NET + 0.5, BELOTE_NET = NET + 0.7; // 0.7: the coinche way
  function b64(buf) { var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function newKeys() { // → { priv, pk }
    var c = window.crypto && window.crypto.subtle;
    if (!c) return Promise.reject(new Error('no-crypto'));
    return c.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']).then(function (kp) {
      return c.exportKey('raw', kp.publicKey).then(function (raw) { return { priv: kp.privateKey, pk: b64(raw) }; });
    });
  }
  // one private line. keys: promise of my keys; pk: the other side's public key; mine / theirs: 'h' or 'g' (who speaks); cid: the player
  function Box(keys, pk, mine, theirs, cid) {
    var c = window.crypto.subtle, enc = new TextEncoder(), n = 0, seen = {}, seenN = [];
    this.pk = pk;
    var key = keys.then(function (k) {
      return c.importKey('raw', unb64(pk), { name: 'ECDH', namedCurve: 'P-256' }, false, []).then(function (pub) {
        return c.deriveKey({ name: 'ECDH', public: pub }, k.priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
    });
    key.catch(function () { /* a broken public key: its messages are ignored */ });
    var outQ = Promise.resolve(), inQ = Promise.resolve();
    function aad(who, num) { return enc.encode(who + '|' + cid + '|' + num); }
    // messages leave and arrive in order, one after the other
    this.seal = function (msg, send) {
      var txt = enc.encode(JSON.stringify(msg)), num = ++n; // written down now: the game may change before it is encrypted
      outQ = outQ.then(function () { return key; }).then(function (k) {
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return c.encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad(mine, num) }, k, txt).then(function (ct) { send({ t: 'e', n: num, iv: b64(iv), c: b64(ct) }); });
      }).catch(function (e) { slog('seal: ' + (e && e.message)); });
    };
    this.open = function (d, got) {
      inQ = inQ.then(function () { return key; }).then(function (k) {
        if (seen[d.n]) return; // the same message played again by somebody else
        return c.decrypt({ name: 'AES-GCM', iv: unb64(d.iv), additionalData: aad(theirs, d.n) }, k, unb64(d.c)).then(function (buf) {
          seen[d.n] = 1; seenN.push(d.n); if (seenN.length > 2000) delete seen[seenN.shift()];
          var m = JSON.parse(new TextDecoder().decode(buf));
          if (m && typeof m === 'object') got(m);
        });
      }).catch(function (e) { slog('open: ' + (e && (e.message || e.name))); });
    };
  }

  // Virtual peer connection adapter over a Supabase Realtime Broadcast channel (matches PeerJS DataConnection interface).
  function RtConn(peerId, sendFn, onClosed) {
    emitter(this);
    this.peer = peerId;
    this.open = true;
    this._sendFn = sendFn;
    this._onClosed = onClosed;
  }
  RtConn.prototype.send = function (msg) {
    if (!this.open) return;
    this._sendFn(this.peer, msg);
  };
  RtConn.prototype.close = function (silent) {
    if (!this.open) return;
    this.open = false;
    if (!silent) { try { this._sendFn(this.peer, { t: '__bye' }); } catch (e) { /* ignore */ } }
    if (this._onClosed) this._onClosed(this.peer);
    this.emit('close');
  };

  // PeerJS broker fallback (used only when Supabase is disabled in config.js).
  function peerOpts() {
    var o = { debug: 1 };
    if (window.IN_DISCORD) { o.host = location.hostname; o.port = 443; o.secure = true; o.path = '/.proxy/peerjs/'; }
    return o;
  }

  // fixedCode: a room code chosen in advance (Discord: one room per voice channel); if it is taken we emit 'taken'.
  // variant: 'classic' (Chkobba), 'm50' (Chkobba -50: mode = 2 or 4 players, empty seats = computer)
  //          or 'cheat' (CHEAT / bluff: always 4 seats, empty seats = computer)
  // opts.public: a public room (listed in the Online window; join requests wait for the host's OK; invited friends skip it)
  function HostRoom(name, fixedCode, variant, opts) {
    emitter(this);
    var self = this;
    opts = opts || {};
    this.name = name;
    this.isPublic = !!opts.public;
    this._others = typeof opts.others === 'number' ? opts.others : -1; // open public rooms seen just before creating (-1: not known)
    this.invites = {}; // invitation token -> time (a friend I invited joins without waiting for my OK)
    this.variant = variant === 'm50' || variant === 'cheat' || variant === 'behim' || variant === 'rami' || variant === 'ouna' || variant === 'belote' ? variant : 'classic';
    this.mode = this.variant === 'cheat' || this.variant === 'behim' || this.variant === 'rami' || this.variant === 'ouna' || this.variant === 'belote' ? 4 : 2;
    if (opts.mode) this.mode = this.variant === 'cheat' || this.variant === 'belote' ? 4 : this.variant === 'behim' ? Math.max(3, Math.min(5, opts.mode)) : this.variant === 'ouna' ? Math.max(3, Math.min(6, Math.floor(+opts.mode) || 4)) : this.variant === 'rami' ? (opts.mode === 2 ? 2 : 4) : opts.mode === 4 ? 4 : 2; // CHEAT and BELOTE rooms: always 4 seats; BEHIM: 3 to 5 (4 to start); OUNA: 3 to 6 (4 to start); RAMI: 2 or 4
    this.target = 11; this.rule = this.variant === 'belote' ? 'coinche' : 'base'; // -50 rooms: 'base' or 'tarbeg'
    this.near = !!opts.nearby; // a room without internet (Bluetooth): no pictures, no account, nobody watching
    this.members = [{ id: 'local', name: name, local: true, uid: (!this.near && window.Cloud && Cloud.uid()) || null, av: this.near ? '' : myAvatar() }];
    this.game = null;
    this.spectators = []; // people watching the match (full room / match already started)
    this.gone = []; // players cut off during the match: their seat waits for them (a computer plays meanwhile)
    this.fixedCode = fixedCode || null;
    this._conns = {};
    this._open(0);
    this.ping = setInterval(function () { self._heartbeat(); }, 4000);
  }

  HostRoom.prototype._open = function (attempt) {
    if (this.near) { this._openNear(); return; }
    var sb = getRtClient();
    if (sb) { this._openRt(sb, attempt); return; }
    this._openPeer(attempt);
  };

  // Bluetooth (js/nearby.js): the phones around see this room and connect to it
  HostRoom.prototype._openNear = function () {
    var self = this;
    this.code = genCode();
    NearbyRooms.host(this.variant, this.code, this.name, function (line) { self._incoming(line); }).then(function () {
      if (self.closed) return;
      slog('room ready (nearby)'); self.emit('ready', self.code); self._broadcast();
    }, function (e) { slog('room nearby: ' + (e && (e.code || e.message))); if (!self.closed) self.emit('error', e || new Error('nearby')); });
  };

  HostRoom.prototype._openRt = function (sb, attempt) {
    var self = this;
    this.code = this.fixedCode || genCode();
    this.cid = genCid('h');
    this._hostAt = Date.now();
    this._claimed = false;
    this._conns = {};
    var boxes = {}; // one private line per player, kept when they are cut off
    var keys = this._keys = this._keys || newKeys(), myPk = '';
    var topic = 'chkobba-room-' + this.code;
    clearOldChannel(sb, topic);
    var ch = this._rtCh = sb.channel(topic, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.cid } }
    });
    this._rtSb = sb;

    function sendTo(toCid, data) {
      if (self.closed || self._rtCh !== ch) return;
      try { ch.send({ type: 'broadcast', event: 'msg', payload: { to: toCid, from: self.cid, d: data } }); } catch (e) { /* ignore */ }
    }

    // to one player, for their eyes only
    function sendPriv(toCid, data) {
      if (data && data.t === '__bye') { sendTo(toCid, data); return; }
      if (boxes[toCid]) boxes[toCid].seal(data, function (e) { sendTo(toCid, e); });
    }
    // OUNA and BELOTE rooms carry a slightly higher number: a game too old to know them then says "update" instead of opening a wrong screen
    function card(x) { x.pk = myPk; x.net = self.variant === 'ouna' ? OUNA_NET : self.variant === 'belote' ? BELOTE_NET : NET; return x; } // my public key and version, on every "I am the host"

    function otherHost() {
      var st = ch.presenceState ? ch.presenceState() : {};
      var keys = Object.keys(st), best = null;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === self.cid) continue;
        var metas = st[k] || [];
        for (var j = 0; j < metas.length; j++) {
          var m = metas[j];
          if (m && m.role === 'host') {
            if (!best || (m.hostAt || 0) < (best.hostAt || 0) || ((m.hostAt || 0) === (best.hostAt || 0) && k < best.cid)) {
              best = { cid: k, hostAt: m.hostAt || 0 };
            }
          }
        }
      }
      return best;
    }

    function yieldTaken() {
      if (self.closed || self._rtCh !== ch) return;
      clearTimeout(self._claimTo);
      try { sb.removeChannel(ch); } catch (e) { /* ignore */ }
      self._rtCh = null;
      if (self.fixedCode) {
        self.closed = true; clearInterval(self.ping);
        slog('room taken (rt): ' + self.code);
        self.emit('taken', self.code);
      } else if (attempt < 5) {
        self._openRt(sb, attempt + 1);
      } else {
        self.emit('error', new Error('room-taken'));
      }
    }

    function ensureConn(fromCid) {
      var c = self._conns[fromCid];
      if (!c) {
        c = self._conns[fromCid] = new RtConn(fromCid, sendPriv, function (id) { delete self._conns[id]; });
        self._incoming(c);
        c.emit('open');
      }
      return c;
    }

    ch.on('broadcast', { event: 'msg' }, function (pkt) {
      if (self.closed || self._rtCh !== ch) return;
      var p = pkt && pkt.payload;
      if (!p || !p.from || p.from === self.cid) return;
      if (p.to !== self.cid && p.to !== '*') return;
      var d = p.d;
      if (!d || typeof d !== 'object') return;
      if (d.t === '__hostHere') {
        if (!self._claimed) { yieldTaken(); return; }
        if (!self.game && (d.hostAt < self._hostAt || (d.hostAt === self._hostAt && p.from < self.cid))) yieldTaken();
        return;
      }
      if (d.t === '__probe') {
        if (self._claimed) sendTo(p.from, card({ t: '__hostHere', hostAt: self._hostAt }));
        return;
      }
      if (!self._claimed) return;
      if (d.t === '__bye') {
        if (self._conns[p.from]) self._conns[p.from].close(true);
        return;
      }
      if (d.t === '__join') {
        sendTo(p.from, card({ t: '__ack' }));
        return;
      }
      if (d.t === 'hello') { sendTo(p.from, { t: 'rejected', why: 'joinRejected' }); return; } // an old version: it cannot keep cards private
      if (d.t !== 'e' || typeof d.c !== 'string' || typeof d.iv !== 'string') return;
      var box = boxes[p.from];
      if (!box && typeof d.k === 'string' && d.k.length < 200) box = boxes[p.from] = new Box(keys, d.k, 'h', 'g', p.from); // the first key of a player stays theirs
      if (!box) { sendTo(p.from, { t: 'who' }); return; }
      box.open(d, function (m) {
        if (self.closed || self._rtCh !== ch) return;
        if (m.t === 'hello') {
          var c = ensureConn(p.from); c.last = Date.now();
          c.emit('data', m);
        } else if (self._conns[p.from]) { self._conns[p.from].last = Date.now(); self._conns[p.from].emit('data', m); }
        else if (m.t === 'pong' || m.t === 'sync' || m.t === 'move') sendTo(p.from, { t: 'who' }); // dropped here, but still there: say hello again
      });
    });
    // one ping for the whole room (every message is delivered to everybody anyway)
    this._pingAll = function () { if (self._claimed) sendTo('*', { t: 'ping', q: self.game ? self.game.st.seq : -1 }); };

    ch.on('presence', { event: 'leave' }, function (ev) {
      if (self.closed || self._rtCh !== ch || !ev || !ev.key) return;
      var c = self._conns[ev.key], at = Date.now();
      if (!c) return;
      // often only a short cut (phone changing network): wait a little before giving the seat to a computer
      setTimeout(function () {
        if (self.closed || self._conns[ev.key] !== c || (c.last || 0) > at || self._down) return;
        c.close(true);
      }, 8000);
    });

    function checkTie() {
      if (self.closed || self._rtCh !== ch || self.game) return;
      var other = otherHost();
      if (!other) return;
      if (!self._claimed) { yieldTaken(); return; }
      // Simultaneous Discord channel creation tie-breaker: earlier hostAt (or smaller cid) keeps host.
      if (other.hostAt < self._hostAt || (other.hostAt === self._hostAt && other.cid < self.cid)) yieldTaken();
    }
    ch.on('presence', { event: 'sync' }, checkTie);
    ch.on('presence', { event: 'join' }, checkTie);

    slog('opening room (rt): ' + this.code);
    keys.then(function (k) { myPk = k.pk; if (!self.closed && self._rtCh === ch) ch.subscribe(onStatus); }, function (e) { slog('room keys: ' + (e && e.message)); if (!self.closed) self.emit('error', e); });
    function onStatus(status, err) {
      if (self.closed || self._rtCh !== ch) return;
      if (self._claimed) { // the room is already running: a cut of my own connection, or its return
        if (status === 'SUBSCRIBED') {
          if (!self._down) return;
          clearTimeout(self._downTo); self._down = 0; self._alive();
          slog('room back (rt): ' + self.code);
          try { ch.track(card({ role: 'host', hostAt: self._hostAt, cid: self.cid })); } catch (e) { /* ignore */ }
          sendTo('*', card({ t: '__hostHere', hostAt: self._hostAt }));
          self.emit('net', true);
          if (self.game) self.game.resync(); else self._broadcast();
        } else if (!self._down) {
          self._down = Date.now(); slog('room cut (rt): ' + status);
          self.emit('net', false);
          self._downTo = setTimeout(function () { if (!self.closed && self._down) self.emit('error', err || new Error(status)); }, 60000);
        }
        return;
      }
      if (status === 'SUBSCRIBED') {
        if (otherHost()) { yieldTaken(); return; }
        // Fast broadcast probe: any active host replies immediately with __hostHere.
        sendTo('*', { t: '__probe' });
        var settle = self.fixedCode ? 450 : 180;
        self._claimTo = setTimeout(function () {
          if (self.closed || self._rtCh !== ch) return;
          if (otherHost()) { yieldTaken(); return; }
          self._claimed = true;
          sendTo('*', card({ t: '__hostHere', hostAt: self._hostAt }));
          var done = function () {
            if (self.closed || self._rtCh !== ch) return;
            slog('room ready (rt): ' + self.code);
            self.emit('ready', self.code);
            self._broadcast();
          };
          try {
            var tp = ch.track(card({ role: 'host', hostAt: self._hostAt, cid: self.cid }));
            if (tp && tp.then) tp.then(done, done); else done();
          } catch (e) { done(); }
        }, settle);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(self._claimTo);
        slog('room rt ' + status + (err ? ': ' + (err.message || err) : ''));
        self.emit('error', err || new Error(status));
      }
    }
  };

  HostRoom.prototype._openPeer = function (attempt) {
    var self = this;
    this.code = this.fixedCode || genCode();
    this.peer = new Peer(PREFIX + this.code, peerOpts());
    this.peer.on('open', function () { slog('room ready (peer): ' + self.code); self.emit('ready', self.code); self._broadcast(); });
    this.peer.on('connection', function (conn) { self._incoming(conn); });
    this.peer.on('error', function (err) {
      if (err && err.type === 'unavailable-id' && self.fixedCode) { self.peer.destroy(); self.closed = true; clearInterval(self.ping); self.emit('taken', self.code); return; }
      if (err && err.type === 'unavailable-id' && attempt < 5) { self.peer.destroy(); self._openPeer(attempt + 1); return; }
      if (err && err.type === 'peer-unavailable') return; // a guest vanished; ignore
      slog('room peer err: ' + (err && (err.type || err.message) || err));
      self.emit('error', err);
    });
    this.peer.on('disconnected', function () { if (!self.closed) { try { self.peer.reconnect(); } catch (e) { /* ignore */ } } });
  };

  HostRoom.prototype._incoming = function (conn) {
    var self = this;
    conn.on('open', function () {
      var cap = self.variant !== 'classic' ? self.mode : (self.mode === 4 ? 4 : 2);
      if (self.game) { self._late(conn); return; }                       // running: a player coming back, or somebody to watch
      if (self._acc().length >= cap) { self._watchOffer(conn); return; } // full: they may watch instead
      var m = { id: conn.peer, name: '…', conn: conn, seen: Date.now(), pending: self.isPublic };
      self.members.push(m);
      self._wire(m);
      self._broadcast();
    });
  };
  // everything a player of the room sends
  HostRoom.prototype._wire = function (m) {
    var self = this, conn = m.conn;
    (function () {
      conn.on('data', function (msg) {
        m.seen = Date.now();
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'hello') {
          if (self.game) { if (!m.pending && msg.seq !== self.game.st.seq) self.game.sendView(self._seatOf(m), conn); return; } // back before anybody noticed
          if (msg.again && m.asked) { if (!m.pending) self._broadcast(); return; }
          m.asked = true; m.rk = seatKey(msg.rk);
          if (msg.net !== NET) { self.reject(m.id, 'version'); return; }
          if (msg.watch && m.pending) { // came to watch (the eye), not to play
            var mi = self.members.indexOf(m); if (mi >= 0) self.members.splice(mi, 1);
            self._watchOffer(conn); return;
          }
          m.name = String(msg.name || 'Player').slice(0, 16); m.uid = typeof msg.uid === 'string' && /^[0-9a-f-]{36}$/.test(msg.uid) ? msg.uid : null; m.av = safeAvatar(msg.av);
          if (m.pending) {
            var tk = typeof msg.token === 'string' ? msg.token : '';
            if (tk && self.invites[tk]) { delete self.invites[tk]; m.pending = false; } // an invited friend comes straight in
            else if (m.uid && window.Online && Online.isBlocked(m.uid)) { self.reject(m.id); return; }
            else { conn.send({ t: 'waitOk' }); self.emit('request', { id: m.id, name: m.name, av: m.av, uid: m.uid }); return; }
          }
          self._broadcast();
          self._joined(m);
        }
        else if (msg.t === 'pong') { /* heartbeat */ }
        else if (msg.t === 'sync') { if (self.game && !m.pending) self.game.sendView(self._seatOf(m), conn); }
        else if (self.game && !m.pending) {
          if (msg.t === 'move' && msg.i > 0) { // numbered move: confirm it, and play it only once even when it arrives twice
            conn.send({ t: 'mk', i: msg.i });
            if (msg.i <= (m.lastMove || 0)) return;
            m.lastMove = msg.i;
          }
          self.game.onRemote(self._seatOf(m), msg);
        }
      });
      conn.on('close', function () { self._left(m); });
      conn.on('error', function () { self._left(m); });
    })();
  };

  // somebody arrives while the match is running: a player who was cut off gets their seat back, the others may watch
  HostRoom.prototype._late = function (conn) {
    var self = this, done = false;
    var to = setTimeout(function () { if (!done) { done = true; self._watchOffer(conn); } }, 2500);
    conn.on('data', function (msg) {
      if (done || !msg || msg.t !== 'hello') return;
      done = true; clearTimeout(to);
      if (msg.net !== NET) { conn.send({ t: 'rejected', why: 'version' }); setTimeout(function () { try { conn.close(); } catch (e) { /* ignore */ } }, 300); return; }
      if (self._resume(conn, msg)) return;
      if (msg.again && msg.seat >= 0) { self._watchOffer(conn, msg); return; } // a spectator coming back
      self._watchOffer(conn); conn.emit('data', msg);
    });
  };
  function seatKey(k) { return typeof k === 'string' && /^[a-z0-9]{16,64}$/.test(k) ? k : null; }
  HostRoom.prototype._resume = function (conn, msg) {
    var self = this, rk = seatKey(msg.rk);
    // the same player from a reloaded page, while the old connection is dead but not yet removed
    if (rk) this.members.slice().forEach(function (m) {
      if (m.local || m.rk !== rk || m.id === conn.peer) return;
      var st = self._rtCh && self._rtCh.presenceState ? self._rtCh.presenceState() : null;
      if (Date.now() - m.seen > 6000 || (st && !st[m.id])) self._left(m);
    });
    var g = this.gone.filter(function (x) { return x.id === conn.peer; })[0] || (rk && this.gone.filter(function (x) { return x.rk === rk; })[0]);
    if (!g || !this.game) return false;
    this.gone.splice(this.gone.indexOf(g), 1);
    var m = { id: conn.peer, rk: g.rk, name: g.name, uid: g.uid, av: g.av, conn: conn, seen: Date.now(), pending: false, seat: g.seat, shown: true, asked: true };
    this.members.push(m); this._wire(m);
    slog('player back: seat ' + g.seat);
    this.game.remoteBack(g.seat, conn);
    // a new page would count the coins of a finished match again: it waits for the next one
    if (!msg.again && this.game.st.phase === 'matchEnd') conn.send({ t: 'watchWait' });
    else this.game.sendView(g.seat, conn);
    conn.send({ t: 'spec', n: this.spectators.length });
    this._publish();
    return true;
  };
  // my own connection or my phone was asleep: nobody else is to blame for the silence
  HostRoom.prototype._alive = function () {
    var now = Date.now();
    this.members.forEach(function (m) { m.seen = now; });
    this.spectators.forEach(function (sp) { sp.seen = now; });
  };

  HostRoom.prototype._heartbeat = function () {
    var self = this, now = Date.now();
    if (this._beat && now - this._beat > 10000) this._alive();
    this._beat = now;
    if (this._down) return;
    var limit = this.game ? 15000 : 60000; // in the lobby people leave the game to send the code: more patience
    this.members.forEach(function (m) {
      if (m.local) return;
      if (now - m.seen > limit) self._left(m);
      else if (!self._pingAll && m.conn && m.conn.open) m.conn.send({ t: 'ping' });
    });
    this.spectators.slice().forEach(function (sp) {
      if (now - sp.seen > limit) { try { sp.conn.close(); } catch (e) { /* ignore */ } self._specGone(sp); }
      else if (!self._pingAll && sp.conn && sp.conn.open) sp.conn.send({ t: 'ping' });
    });
    if (this._pingAll && this.members.length + this.spectators.length > 1) this._pingAll();
  };

  HostRoom.prototype._left = function (m) {
    var i = this.members.indexOf(m);
    if (i < 0) return;
    var seat = this._seatOf(m);
    this.members.splice(i, 1);
    try { m.conn.close(); } catch (e) { /* ignore */ }
    if (this.game) {
      if (seat >= 0 && !m.pending) this.gone.push({ id: m.id, rk: m.rk || null, uid: m.uid || null, seat: seat, name: m.name, av: m.av || '' });
      this.game.remoteLeft(seat); this._publish();
    } else this._broadcast();
  };

  HostRoom.prototype._seatOrder = function () {
    if (this.variant === 'belote') return [0, 2, 1, 3]; // the first friend who joins is the host's partner
    if (this.variant !== 'classic') return [0, 1, 2, 3, 4, 5].slice(0, this.mode); // -50 / CHEAT / BEHIM / OUNA: seats in join order
    return this.mode === 4 ? [0, 2, 1, 3] : [0, 1];
  };

  HostRoom.prototype._acc = function () { return this.members.filter(function (m) { return !m.pending; }); }; // players in the room (not waiting for my OK)
  HostRoom.prototype._seatOf = function (m) {
    if (m.seat !== undefined && this.game) return m.seat;
    return this._seatOrder()[this._acc().indexOf(m)];
  };
  // public room: the host lets a player in, or sends them away
  HostRoom.prototype.accept = function (id) {
    var m = this.members.filter(function (x) { return x.id === id; })[0];
    if (!m || !m.pending || this.game) return;
    var cap = this.variant !== 'classic' ? this.mode : (this.mode === 4 ? 4 : 2);
    if (this._acc().length >= cap) { this.reject(id, 'roomFull'); return; }
    m.pending = false; this._broadcast(); this._joined(m);
  };
  // everybody in the room sees and hears who came in (once per player)
  HostRoom.prototype._joined = function (m) {
    if (m.shown || this.game) return;
    m.shown = true;
    var p = { name: m.name, av: m.av || '' };
    this.emit('joined', p);
    this._acc().forEach(function (x) { if (!x.local && x.conn && x.conn.open) x.conn.send({ t: 'joined', name: p.name, av: p.av }); });
  };
  HostRoom.prototype.reject = function (id, why) {
    var m = this.members.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    try { m.conn.send({ t: 'rejected', why: why || 'joinRejected' }); } catch (e) { /* ignore */ }
    var self = this;
    setTimeout(function () { var i = self.members.indexOf(m); if (i >= 0) { self.members.splice(i, 1); try { m.conn.close(); } catch (e) { /* ignore */ } } }, 300);
  };
  // a friend invited by me: the token in the invitation lets them in without asking
  HostRoom.prototype.newInvite = function () {
    var tk = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    this.invites[tk] = Date.now();
    return tk;
  };

  HostRoom.prototype.seatList = function () {
    var m50 = this.variant !== 'classic' || this.isPublic; // -50, CHEAT, BEHIM and public rooms: empty seats are computer players
    var n = m50 ? this.mode : (this.mode === 4 ? 4 : 2), order = this._seatOrder(), seats = [];
    for (var i = 0; i < n; i++) seats.push({ kind: m50 || this.mode === 4 ? 'bot' : 'empty', name: '' });
    this._acc().forEach(function (m, idx) {
      if (idx < order.length) seats[order[idx]] = { kind: 'human', name: m.name, av: m.av || '', member: m };
    });
    return seats;
  };

  HostRoom.prototype.canStart = function () { return this._acc().length >= (this.isPublic ? 1 : 2) && !this.game; }; // public: start any time, computers fill
  HostRoom.prototype.canSet1v1 = function () { return this._acc().length <= 2; };

  HostRoom.prototype.setMode = function (mode) {
    if (this.game) return;
    if (this.variant === 'cheat' || this.variant === 'belote') return; // always 4
    if (this.variant === 'behim') { if (mode >= 3 && mode <= 5 && mode >= this._acc().length) { this.mode = mode; this._broadcast(); } return; }
    if (this.variant === 'ouna') { if (mode >= 3 && mode <= 6 && mode >= this._acc().length) { this.mode = mode; this._broadcast(); } return; }
    if (this.variant === 'rami') { if ((mode === 2 || mode === 4) && mode >= this._acc().length) { this.mode = mode; this._broadcast(); } return; }
    if (this.variant === 'm50') { if ((mode === 2 || mode === 4) && mode >= this._acc().length) { this.mode = mode; this._broadcast(); } return; }
    if (mode === 2 && !this.canSet1v1()) return;
    this.mode = mode; this._broadcast();
  };
  HostRoom.prototype.setTarget = function (tg) { if (!this.game) { this.target = tg; this._broadcast(); } };
  HostRoom.prototype.setRule = function (r) {
    if (!this.game && this.variant === 'belote') { this.rule = r === 'classic' ? 'classic' : 'coinche'; this._broadcast(); return; }
    if (!this.game && this.variant === 'm50') { this.rule = r === 'tarbeg' ? 'tarbeg' : 'base'; this._broadcast(); } };

  /* public rooms are listed through one shared Realtime channel (presence): each open public room is one entry, and it
     disappears by itself when the host leaves. A started room stays listed (playing: true) so others can watch it. */
  HostRoom.prototype._publish = function () {
    if (!this.isPublic || this.closed || !this.code) return;
    var sb = getRtClient(); if (!sb) return;
    var self = this, me = this.members[0] || {};
    var meta = { code: this.code, variant: this.variant, mode: this.mode, n: this._acc().length, host: this.name, av: me.av || '', uid: me.uid || null,
                 at: this._pubAt || (this._pubAt = Date.now()), rule: this.rule, target: this.target, playing: !!this.game, net: NET };
    this._pubMeta = meta; // also what a reconnection sends again
    if (this._pubCh) { if (this._pubReady) { try { this._pubCh.track(meta); } catch (e) { /* ignore */ } } return; }
    this._pubSb = sb;
    var ch = this._pubCh = sb.channel('chkobba-public', { config: { presence: { key: 'r-' + this.code } } });
    ch.on('presence', { event: 'sync' }, function () { /* keeps presenceState() filled */ });
    ch.subscribe(function (status) {
      if (status !== 'SUBSCRIBED' || self._pubCh !== ch) return;
      self._pubReady = true;
      try { ch.track(self._pubMeta); } catch (e) { /* ignore */ }
      // was the public list empty before this room? then the phones get the "live games" notification (once)
      if (!self._pubChecked) {
        self._pubChecked = true;
        if (self._others >= 0) { // already known from the live list: no waiting
          if (!self._others) self.emit('firstPublic', { variant: self.variant, mode: self.mode });
          return;
        }
        setTimeout(function () {
          if (self._pubCh !== ch || self.closed || self.game) return;
          var st = ch.presenceState ? ch.presenceState() : {}, others = 0;
          Object.keys(st).forEach(function (k) { (st[k] || []).forEach(function (m) { if (m && m.code && m.code !== self.code && !m.playing) others++; }); });
          if (!others) self.emit('firstPublic', { variant: self.variant, mode: self.mode });
        }, 1200);
      }
    });
  };

  HostRoom.prototype._broadcast = function () {
    var self = this, seats = this.seatList();
    var pub = seats.map(function (s) { return { kind: s.kind, name: s.name, av: s.av || '' }; });
    this.emit('lobby', { variant: this.variant, mode: this.mode, target: this.target, rule: this.rule, seats: pub, mySeat: 0, isHost: true, code: this.code, isPublic: this.isPublic });
    this._publish();
    seats.forEach(function (s, i) {
      if (s.member && !s.member.local && s.member.conn.open) {
        s.member.conn.send({ t: 'lobby', variant: self.variant, mode: self.mode, target: self.target, rule: self.rule, seats: pub, mySeat: i, code: self.code, isPublic: self.isPublic,
          skin: window.Social && Social.mySkin ? Social.mySkin() : null }); // the host's table: ready before the game screen opens
      }
    });
  };

  HostRoom.prototype.startGame = function (level) {
    if (!this.canStart()) return null;
    var seats = this.seatList(), botN = 0;
    var gseats = seats.map(function (s) {
      if (s.kind === 'human') {
        s.member.seat = undefined;
        return s.member.local ? { name: s.name, kind: 'local', uid: s.member.uid, av: s.member.av } : { name: s.name, kind: 'remote', conn: s.member.conn, uid: s.member.uid, av: s.member.av };
      }
      botN++;
      return { name: t('bot') + ' ' + botN, kind: 'bot' };
    });
    seats.forEach(function (s, i) { if (s.member) s.member.seat = i; });
    var self0 = this;
    this.members.filter(function (m) { return m.pending; }).forEach(function (m) { self0.reject(m.id, 'roomStarted'); });
    var specs = this.spectators;
    this.game = new HostGame({ mode: this.mode, target: this.target, rule: this.rule, seats: gseats, online: true, level: level,
      engine: this.variant === 'm50' ? window.M50 : this.variant === 'cheat' ? window.Cheat : this.variant === 'behim' ? window.Behim : this.variant === 'rami' ? window.Rami : this.variant === 'ouna' ? window.Ouna : this.variant === 'belote' ? window.Belote : undefined });
    this.game.spectators = specs; this.gone = [];
    var self = this;
    specs.forEach(function (sp) { self._specList(sp); }); // those waiting can now pick a player
    setTimeout(function () { if (self.game) self.game.specCount(); }, 1500);
    this._publish(); // still listed, now as a running match (the eye)
    return this.game;
  };

  /* ---------- spectators ----------
     Somebody who arrives when the room is full (or the match already started) is offered to watch. A spectator picks a
     real player and sees the match through their eyes; they can't play, but they can send gifts to anybody. */
  HostRoom.prototype._watchOffer = function (conn, back) { // back: the hello of a spectator who was cut off
    if (this.near) { conn.send({ t: 'full' }); setTimeout(function () { try { conn.close(); } catch (e) { /* ignore */ } }, 400); return; }
    var self = this, sp = { conn: conn, name: '…', av: '', seat: -1, seen: Date.now(), watching: false };
    if (!back) conn.send({ t: 'full', watch: true });
    var to = setTimeout(function () { if (!sp.watching) { try { conn.close(); } catch (e) { /* ignore */ } } }, 90000);
    // keep the line alive while they decide (their screen drops a host that stays silent for 15 s)
    var pi = setInterval(function () { if (sp.watching || !conn.open) { clearInterval(pi); return; } conn.send({ t: 'ping' }); }, 4000);
    conn.on('data', function (msg) {
      sp.seen = Date.now();
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') { sp.name = String(msg.name || 'Player').slice(0, 16); sp.av = safeAvatar(msg.av); }
      else if (msg.t === 'watch' && !sp.watching) {
        sp.watching = true; clearTimeout(to);
        self.spectators.push(sp);
        self._specList(sp);
        if (self.game) self.game.specCount();
      } else if (msg.t === 'specSeat' && sp.watching) {
        var seat = +msg.seat;
        if (self.game && seat >= 0 && seat < self.game.seats.length) {
          sp.seat = seat;
          conn.send({ t: 'view', v: self.game._view(seat) });
          conn.send({ t: 'spec', n: self.spectators.length }); // their own eye count (their screen opens with this view)
        }
      } else if (msg.t === 'sync' && sp.watching && self.game && sp.seat >= 0) self.game.sendView(sp.seat, conn);
      else if (msg.t === 'gift' && sp.watching && self.game) self.game.gift(-1, +msg.to, msg.g);
    });
    if (back) {
      sp.name = String(back.name || 'Player').slice(0, 16); sp.av = safeAvatar(back.av); sp.watching = true; clearTimeout(to);
      sp.seat = back.seat < this.game.seats.length ? Math.floor(+back.seat) : 0;
      this.spectators.push(sp); this.game.sendView(sp.seat, conn); this.game.specCount();
    }
    conn.on('close', function () { self._specGone(sp); });
    conn.on('error', function () { self._specGone(sp); });
  };
  // the players a spectator can follow (photos from their accounts); before the match starts: "wait"
  HostRoom.prototype._specList = function (sp) {
    if (!sp.conn || !sp.conn.open) return;
    if (!this.game) { sp.conn.send({ t: 'watchWait' }); return; }
    sp.conn.send({ t: 'watchList', variant: this.variant, players: this.game.seats.map(function (s, i) { return { seat: i, name: s.name, av: s.av || '', uid: s.uid || null, human: s.kind !== 'bot' }; }) });
  };
  HostRoom.prototype._specGone = function (sp) {
    var i = this.spectators.indexOf(sp);
    if (i < 0) return;
    this.spectators.splice(i, 1);
    if (this.game) this.game.specCount();
  };

  HostRoom.prototype.close = function () {
    this.closed = true;
    if (this._pubCh) { var pc = this._pubCh, ps = this._pubSb; this._pubCh = null; try { ps.removeChannel(pc); } catch (e) { /* ignore */ } }
    clearInterval(this.ping);
    clearTimeout(this._claimTo); clearTimeout(this._downTo);
    if (this.near) { this.members.forEach(function (m) { if (m.conn && m.conn.open) m.conn.send({ t: '__hostClose' }); }); NearbyRooms.stopSoon(); }
    if (this.game) this.game.destroy();
    if (this._rtCh) {
      var ch = this._rtCh, sb = this._rtSb;
      this._rtCh = null;
      try { ch.send({ type: 'broadcast', event: 'msg', payload: { to: '*', from: this.cid, d: { t: '__hostClose' } } }); } catch (e) { /* ignore */ }
      setTimeout(function () { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } }, 150);
    }
    this.members.forEach(function (m) { if (m.conn) { try { m.conn.close(true); } catch (e) { /* ignore */ } } });
    this.spectators.forEach(function (sp) { try { sp.conn.close(true); } catch (e) { /* ignore */ } });
    if (this.peer) { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
  };

  /* ---------------- GuestGame ---------------- */
  // my secret for one room, kept on this device: after the page was closed or reloaded it gives me my seat back
  function mySeatKey(code) {
    try {
      var o = JSON.parse(localStorage.getItem('chkobba.seat') || 'null');
      if (o && o.code === code && /^[a-z0-9]{16,64}$/.test(o.key)) return o.key;
    } catch (e) { /* ignore */ }
    var k = '', u = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(u);
    for (var i = 0; i < 16; i++) k += ('0' + u[i].toString(16)).slice(-2);
    try { localStorage.setItem('chkobba.seat', JSON.stringify({ code: code, key: k })); } catch (e) { /* ignore */ }
    return k;
  }
  // opts.token: the invitation of a friend (lets me into a public room without waiting for the host's OK)
  function GuestGame(code, name, opts) {
    emitter(this);
    var self = this;
    this.token = (opts && opts.token) || '';
    this.wantWatch = !!(opts && opts.watch); // the eye: come in as a spectator
    this.code = code;
    this.name = name;
    this.rk = mySeatKey(code);
    this.lastSeen = Date.now();
    this.near = !!(opts && opts.nearby);
    var sb = this.near ? null : getRtClient();
    if (this.near) this._openNear(opts.nearby);
    else if (sb) this._openRt(sb, code, name);
    else this._openPeer(code, name);
    this.viewSeq = -1; this.specSeat = -1; this._beat = Date.now();
    // the host is silent: ask again for a while (the match goes on without me and my seat waits), then give up
    this.watch = setInterval(function () {
      var now = Date.now(), slept = now - self._beat > 9000; self._beat = now;
      if (self.closed || !self.conn || !self.conn.open) return;
      if (slept) { self.lastSeen = now; self._hello(true); return; } // the phone was asleep: that silence was mine
      var quiet = now - self.lastSeen;
      if (quiet > (self._rtCh ? 45000 : self.near ? 20000 : 15000) && !self._back) { self.closed = true; self.emit('hostLeft'); }
      else if (quiet > 9000 && self._rtCh) { self._net(false); self._hello(true); }
    }, 3000);
  }

  // who I am; again = after a cut: my seat, and the last picture I have
  GuestGame.prototype._hello = function (again) {
    if (!this.conn || !this.conn.open) return;
    var m = { t: 'hello', name: this.name, uid: (!this.near && window.Cloud && Cloud.uid()) || null, av: this.near ? '' : myAvatar(), token: this.token || undefined, watch: this.wantWatch || undefined, rk: this.rk, net: NET };
    if (again) { m.again = 1; m.seq = this.viewSeq; if (this.specSeat >= 0) m.seat = this.specSeat; }
    this.conn.send(m);
  };
  GuestGame.prototype._net = function (ok) { if (this._cut === !ok) return; this._cut = !ok; this.emit('net', ok); };
  GuestGame.prototype._handleMsg = function (msg) {
    var now = Date.now();
    this.lastSeen = now;
    if (this._cut) this._net(true);
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') {
      if (!this.conn || !this.conn.open) return;
      // the host is ahead of my picture for two pings in a row: one was lost, ask for it
      if (this.viewSeq >= 0 && msg.q > this.viewSeq) { if (this._behind) this.conn.send({ t: 'sync' }); this._behind = !this._behind; } else this._behind = false;
      if (now - (this._sent || 0) > 5500) { this._sent = now; this.conn.send({ t: 'pong' }); }
    }
    else if (msg.t === 'who') this._hello(true);
    else if (msg.t === 'mk') { if (this._mv && msg.i >= this._mv.i) this._mv = null; }
    else if (msg.t === 'lobby') this.emit('lobby', msg);
    else if (msg.t === 'joined') this.emit('joined', { name: String(msg.name || 'Player').slice(0, 16), av: safeAvatar(msg.av) });
    else if (msg.t === 'view') {
      if (!msg.v || (msg.r && msg.v.seq === this.viewSeq)) return; // sent again, and I already have it
      this.viewSeq = msg.v.seq; this.emit('view', msg.v);
    }
    else if (msg.t === 'emoji') this.emit('emoji', msg.seat, msg.e);
    else if (msg.t === 'gift') this.emit('gift', msg.from, msg.to, msg.g);
    else if (msg.t === 'music') this.emit('music', msg.seat, msg.id);
    else if (msg.t === 'toast') this.emit('toast', msg.key, msg.vars);
    else if (msg.t === 'full' && msg.watch) this.emit('canWatch'); // full / already playing: offer to watch
    else if (msg.t === 'full') { this.closed = true; this.emit('error', 'roomFull'); }
    else if (msg.t === 'watchWait') this.emit('watchWait');
    else if (msg.t === 'watchList') this.emit('watchList', msg.players || [], msg.variant);
    else if (msg.t === 'spec') this.emit('spec', msg.n | 0);
    else if (msg.t === 'waitOk') this.emit('waitOk'); // public room: the host has to let me in
    else if (msg.t === 'rejected') { this.closed = true; this.emit('error', msg.why === 'roomFull' || msg.why === 'roomStarted' ? msg.why : msg.why === 'version' ? 'verDiff' : 'joinRejected'); }
  };

  GuestGame.prototype._openRt = function (sb, code, name) {
    var self = this;
    this.cid = genCid('g');
    this._rtSb = sb;
    var topic = 'chkobba-room-' + code;
    clearOldChannel(sb, topic);
    var ch = this._rtCh = sb.channel(topic, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.cid } }
    });
    var opened = false, hostCid = null, box = null, myPk = '';
    var keys = newKeys();

    function sendRaw(toCid, data) {
      if (self.closed || self._rtCh !== ch) return;
      try { ch.send({ type: 'broadcast', event: 'msg', payload: { to: toCid, from: self.cid, d: data } }); } catch (e) { /* ignore */ }
    }

    // h: { cid, pk, net } of the host
    function connectTo(h) {
      if (opened || self.closed) return;
      if (!h.pk || (h.net !== NET && h.net !== OUNA_NET && h.net !== BELOTE_NET)) { // another version: its rules or its messages are different
        self.closed = true; clearTimeout(self._connTo); clearInterval(self._joinRetry);
        slog('room version ' + h.net + ', mine ' + NET);
        self.emit('error', h.pk && h.net > NET ? 'verMe' : 'verHost'); return;
      }
      opened = true;
      hostCid = h.cid;
      box = new Box(keys, h.pk, 'g', 'h', self.cid);
      clearTimeout(self._connTo);
      clearInterval(self._joinRetry);
      self.lastSeen = Date.now();
      self.conn = {
        peer: hostCid,
        open: true,
        send: function (m) { // private; a hello also carries my public key
          if (this.open) box.seal(m, function (e) { if (m.t === 'hello') e.k = myPk; sendRaw(hostCid, e); });
        },
        close: function () {
          if (!this.open) return;
          this.open = false;
          sendRaw(hostCid, { t: '__bye' });
        }
      };
      slog('guest connected (rt): ' + code);
      self._hello(false);
      self.emit('connected');
    }

    function findHostInPresence() {
      var st = ch.presenceState ? ch.presenceState() : {};
      var names = Object.keys(st);
      for (var i = 0; i < names.length; i++) {
        var metas = st[names[i]] || [];
        for (var j = 0; j < metas.length; j++) {
          if (metas[j] && metas[j].role === 'host') return { cid: names[i], pk: metas[j].pk, net: metas[j].net };
        }
      }
      return null;
    }

    self._connTo = setTimeout(function () {
      if (!opened && !self.closed) {
        slog('guest timeout (rt): ' + code);
        self.closed = true;
        self.emit('error', 'roomNotFound');
      }
    }, 12000);

    ch.on('broadcast', { event: 'msg' }, function (pkt) {
      if (self.closed || self._rtCh !== ch) return;
      var p = pkt && pkt.payload;
      if (!p || !p.from || p.from === self.cid) return;
      if (p.to !== self.cid && p.to !== '*') return;
      var d = p.d;
      if (!d || typeof d !== 'object') return;
      if (!opened) {
        // only the host may connect me: its answer to my join, or its "I am the host" announcement. (Before this check
        // any first message — another guest's "__join" or a new host's "__probe" — made me connect to the wrong person.)
        if (d.t === '__ack' || d.t === '__hostHere') connectTo({ cid: p.from, pk: d.pk, net: d.net });
        return;
      }
      if (p.from !== hostCid) return; // connected: only the host talks to me (nobody else can fake views or close my room)
      if (d.t === '__hostClose' || d.t === '__bye') {
        if (!self.closed) { self.closed = true; self.emit('hostLeft'); }
        return;
      }
      if (d.t === 'ping' || d.t === 'who') self._handleMsg(d); // signals without cards
      else if (d.t === 'e' && typeof d.c === 'string' && typeof d.iv === 'string') box.open(d, function (m) { if (!self.closed && self._rtCh === ch) self._handleMsg(m); });
    });

    ch.on('presence', { event: 'sync' }, function () {
      if (opened || self.closed) return;
      var h = findHostInPresence();
      if (h) connectTo(h);
    });

    ch.on('presence', { event: 'leave' }, function (ev) {
      if (self.closed || !hostCid || !ev || ev.key !== hostCid) return;
      // maybe only a cut: the watchdog waits for the host (one who really leaves says so with __hostClose)
      self.lastSeen = Math.min(self.lastSeen, Date.now() - 9000);
    });

    slog('joining room (rt): ' + code);
    keys.then(function (k) { myPk = k.pk; if (!self.closed && self._rtCh === ch) ch.subscribe(onStatus); }, function (e) { slog('guest keys: ' + (e && e.message)); if (!self.closed) { self.closed = true; self.emit('error', 'netError'); } });
    function onStatus(status, err) {
      if (self.closed || self._rtCh !== ch) return;
      if (status === 'SUBSCRIBED') {
        try { ch.track({ role: 'guest', cid: self.cid }); } catch (e) { /* ignore */ }
        if (opened) { self._hello(true); return; } // my connection is back
        var h = findHostInPresence();
        if (h) { connectTo(h); return; }
        sendRaw('*', { t: '__join' });
        self._joinRetry = setInterval(function () {
          if (opened || self.closed) { clearInterval(self._joinRetry); return; }
          var hh = findHostInPresence();
          if (hh) connectTo(hh);
          else sendRaw('*', { t: '__join' });
        }, 1200);
      } else if (opened) { self._net(false); // a cut: the connection comes back by itself, the watchdog counts
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(self._connTo); clearInterval(self._joinRetry);
        slog('guest rt ' + status + (err ? ': ' + (err.message || err) : ''));
        if (!self.closed) { self.closed = true; self.emit('error', 'netError'); }
      }
    }
  };

  // Bluetooth: connect to the phone I chose; when the line breaks, look for the same room again for 45 s (my seat waits)
  GuestGame.prototype._openNear = function (id) {
    var self = this, joined = false;
    function use(line) {
      if (self.closed) { line.close(); return; }
      self.conn = line; self.lastSeen = Date.now();
      line.on('data', function (msg) {
        if (self.closed || self.conn !== line || !msg) return;
        if (msg.t === '__hostClose') { self.closed = true; self.emit('hostLeft'); return; }
        if (self._back && msg.t === 'full') { line.close(); return; } // the host has not noticed the cut yet: try again
        if (self._back && msg.t !== 'ping') self._back = 0;
        self._handleMsg(msg);
      });
      line.on('close', function () { if (!self.closed && self.conn === line) { self.conn = null; again(); } });
      self._hello(joined);
      if (!joined) { joined = true; self.emit('connected'); }
    }
    function again() {
      if (self.closed) return;
      if (!self._back) { self._back = Date.now(); self._net(false); }
      if (Date.now() - self._back > 45000) { self.closed = true; self.emit('hostLeft'); return; }
      setTimeout(function () {
        if (self.closed) return;
        var busy = false, to = setTimeout(function () { if (!busy) { busy = true; NearbyRooms.stopScan(); again(); } }, 12000);
        NearbyRooms.scan(function (r) {
          if (busy || self.closed || r.lost || r.code !== self.code) return;
          busy = true; clearTimeout(to); NearbyRooms.stopScan();
          NearbyRooms.connect(r.id, self.name).then(use, again);
        }).catch(function () { if (!busy) { busy = true; clearTimeout(to); again(); } });
      }, 2000);
    }
    NearbyRooms.connect(id, this.name).then(use, function (e) { slog('guest nearby: ' + (e && (e.code || e.message))); if (!self.closed) { self.closed = true; self.emit('error', 'btNoConnect'); } });
  };

  GuestGame.prototype._openPeer = function (code, name) {
    var self = this;
    this.peer = new Peer(peerOpts());
    this.peer.on('open', function () {
      var conn = self.conn = self.peer.connect(PREFIX + code, { reliable: true });
      var opened = false;
      var to = setTimeout(function () { if (!opened) self.emit('error', 'roomNotFound'); }, 12000);
      conn.on('open', function () { opened = true; clearTimeout(to); self._hello(false); self.emit('connected'); });
      conn.on('data', function (msg) { self._handleMsg(msg); });
      conn.on('close', function () { if (!self.closed) self.emit('hostLeft'); self.closed = true; });
    });
    this.peer.on('error', function (err) {
      if (self.closed) return;
      slog('guest peer err: ' + (err && (err.type || err.message) || err));
      self.emit('error', err && err.type === 'peer-unavailable' ? 'roomNotFound' : 'netError');
    });
  };
  // a move is numbered and sent again when the host does not confirm it (the host never plays the same number twice)
  GuestGame.prototype.localPlay = function (mv) {
    if (!this.conn || !this.conn.open) return;
    var self = this, p = this._mv = { i: this._mvN = (this._mvN || 0) + 1, seq: this.viewSeq }, tries = 0;
    (function go() {
      if (self.closed || self._mv !== p || self.viewSeq !== p.seq || !self.conn || !self.conn.open) return;
      self._sent = Date.now();
      self.conn.send({ t: 'move', mv: mv, i: p.i });
      if (++tries < 4) setTimeout(go, 2000);
    })();
  };
  // spectators: start watching, then follow one player (seat)
  // (not called 'watch': that name is already the connection watchdog timer of every GuestGame)
  GuestGame.prototype.watchMatch = function () { if (this.conn && this.conn.open) this.conn.send({ t: 'watch' }); };
  GuestGame.prototype.spectate = function (seat) { this.specSeat = seat; this.viewSeq = -1; if (this.conn && this.conn.open) this.conn.send({ t: 'specSeat', seat: seat }); };
  GuestGame.prototype.localLiar = function (seen) { if (this.conn && this.conn.open) this.conn.send({ t: 'liar', seq: seen }); };
  GuestGame.prototype.localFresh = function (m) { if (this.conn && this.conn.open) this.conn.send({ t: 'fresh', ask: m.ask ? 1 : 0, id: m.id, yes: !!m.yes }); };
  GuestGame.prototype.localTarbeg =function (seen) { if (this.conn && this.conn.open) this.conn.send({ t: 'tarbeg', seq: seen }); };
  GuestGame.prototype.localEmoji =function (e) { if (this.conn && this.conn.open) this.conn.send({ t: 'emoji', e: e }); };
  GuestGame.prototype.localGift = function (to, g) { if (this.conn && this.conn.open) this.conn.send({ t: 'gift', to: to, g: g }); };
  GuestGame.prototype.localReorder = function (ids) { if (this.conn && this.conn.open) this.conn.send({ t: 'order', ids: ids }); };
  GuestGame.prototype.localMusic = function (id) { if (this.conn && this.conn.open) this.conn.send({ t: 'music', id: id }); };
  GuestGame.prototype.next = function () { /* host drives round flow */ };
  GuestGame.prototype.close = function () {
    if (this.near) NearbyRooms.stopSoon();
    try { if (this.conn) this.conn.close(); } catch (e) { /* ignore */ } // says goodbye: must go out before 'closed' stops all sending
    this.closed = true;
    clearInterval(this.watch);
    clearTimeout(this._connTo);
    clearInterval(this._joinRetry);
    if (this._rtCh) {
      var ch = this._rtCh, sb = this._rtSb;
      this._rtCh = null;
      setTimeout(function () { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } }, 120);
    }
    if (this.peer) { try { this.peer.destroy(); } catch (e) { /* ignore */ } }
  };
  GuestGame.prototype.destroy = GuestGame.prototype.close;

  window.Session = {
    HostGame: HostGame, HostRoom: HostRoom, GuestGame: GuestGame, rt: getRtClient,
    TURN_MS: TURN_MS, EMOTE_MS: EMOTE_MS,
    isAvailable: function () { return !!getRtClient() || typeof Peer !== 'undefined'; },
    transport: function () { return getRtClient() ? 'supabase' : (typeof Peer !== 'undefined' ? 'peerjs' : 'none'); }
  };
})();
