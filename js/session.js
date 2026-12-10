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
    this._cheatWindow(); // CHEAT: sets the LIAR! window end before the views go out
    this.seats.forEach(function (s, i) {
      if (s.kind === 'local') self.emit('view', self._view(i));
      else if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send({ t: 'view', v: self._view(i) });
    });
    // spectators see the match through the eyes of the player they chose
    this.spectators.forEach(function (sp) { if (sp.seat >= 0 && sp.conn && sp.conn.open) sp.conn.send({ t: 'view', v: self._view(sp.seat) }); });
    this._botReact();
    this._botTarbeg();
    if (st.phase !== 'play') return;
    if (this.seats[seat].kind === 'bot') {
      // CHEAT with friends: a computer waits a little before playing, so the others still have time to call LIAR!
      var liarTime = this.E.closeWindow && st.overlap && st.last ? 2500 + Math.random() * 1500 : 0;
      this.timers.push(setTimeout(function () { self._auto(seat); }, 700 + this._animDelay() + liarTime));
    } else if (this.online) {
      this.timers.push(setTimeout(function () { self._auto(seat); }, st.deadline - Date.now()));
    }
  };

  HostGame.prototype._view = function (seat) {
    var v = this.E.viewFor(this.st, seat);
    v.timeLeft = this.st.deadline ? Math.max(0, this.st.deadline - Date.now()) : 0;
    if (this.st.windowEnd) v.windowLeft = Math.max(0, this.st.windowEnd - Date.now()); // CHEAT: LIAR! window
    // online rooms: everybody sees the host's table and card back
    if (this.online && window.Social && Social.mySkin) v.skin = Social.mySkin();
    if (this.st.phase === 'matchEnd' && this.E.matchTitles) v.titles = this.E.matchTitles(this.st, this.spent);
    return v;
  };

  HostGame.prototype._animDelay = function () {
    var d = 0;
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
      if (e.type === 'deal' || e.type === 'roundStart') d += 1100;
      if (e.chkobba) d += 1500;
    });
    return d;
  };

  HostGame.prototype._auto = function (seat) {
    if (this.st.phase !== 'play' || this.st.turn !== seat) return;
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
    if (typeof g !== 'string' || !/^[a-z]{2,10}$/.test(g)) return;
    if (!(to >= 0 && to < this.seats.length) || to === from) return;
    if (from >= 0) this.spent[from] = 1; // from = -1: a spectator's gift (flies from the eye)
    this.emit('gift', from, to, g);
    this._send({ t: 'gift', from: from, to: to, g: g });
  };
  HostGame.prototype.localGift = function (to, g) { this.gift(this.localSeat, to, g); };

  // Jukebox: a player paid to play a YouTube song for the whole room; the newest choice replaces the old one.
  HostGame.prototype.music = function (seat, id) {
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
    if (!this.E.challenge(this.st, seat)) return false;
    this._push();
    return true;
  };
  HostGame.prototype.localLiar = function (seen) { return this.liar(this.localSeat, seen); };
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

  HostGame.prototype.broadcastToast = function (key, vars) {
    this.emit('toast', key, vars);
    this.seats.forEach(function (s) { if (s.kind === 'remote' && s.conn && s.conn.open) s.conn.send({ t: 'toast', key: key, vars: vars }); });
  };

  HostGame.prototype.destroy = function () { this._clear(); (this.fxTimers || []).forEach(clearTimeout); this.fxTimers = []; this._h = {}; };

  /* ---------------- Online room (host side) ---------------- */
  // PeerJS broker: the free public server, or through Discord's proxy inside a Discord Activity.
  function peerOpts() {
    var o = { debug: 1 };
    if (window.IN_DISCORD) { o.host = location.hostname; o.port = 443; o.secure = true; o.path = '/.proxy/peerjs/'; }
    return o;
  }

  // fixedCode: a room code chosen in advance (Discord: one room per voice channel); if it is taken we emit 'taken'.
  // variant: 'classic' (Chkobba), 'm50' (Chkobba -50: mode = 2 or 4 players, empty seats = computer)
  //          or 'cheat' (CHEAT / bluff: always 4 seats, empty seats = computer)
  function HostRoom(name, fixedCode, variant) {
    emitter(this);
    var self = this;
    this.name = name;
    this.variant = variant === 'm50' || variant === 'cheat' ? variant : 'classic';
    this.mode = this.variant === 'cheat' ? 4 : 2; // CHEAT rooms: always 4 seats
    this.target = 11; this.rule = 'base'; // -50 rooms: 'base' or 'tarbeg'
    this.members = [{ id: 'local', name: name, local: true, uid: (window.Cloud && Cloud.uid()) || null, av: myAvatar() }];
    this.game = null;
    this.spectators = []; // people watching the match (full room / match already started)
    this.fixedCode = fixedCode || null;
    this._open(0);
    this.ping = setInterval(function () { self._heartbeat(); }, 4000);
  }

  HostRoom.prototype._open = function (attempt) {
    var self = this;
    this.code = this.fixedCode || genCode();
    this.peer = new Peer(PREFIX + this.code, peerOpts());
    this.peer.on('open', function () { self.emit('ready', self.code); self._broadcast(); });
    this.peer.on('connection', function (conn) { self._incoming(conn); });
    this.peer.on('error', function (err) {
      if (err && err.type === 'unavailable-id' && self.fixedCode) { self.peer.destroy(); self.closed = true; clearInterval(self.ping); self.emit('taken', self.code); return; }
      if (err && err.type === 'unavailable-id' && attempt < 5) { self.peer.destroy(); self._open(attempt + 1); return; }
      if (err && err.type === 'peer-unavailable') return; // a guest vanished; ignore
      self.emit('error', err);
    });
    this.peer.on('disconnected', function () { if (!self.closed) { try { self.peer.reconnect(); } catch (e) { /* ignore */ } } });
  };

  HostRoom.prototype._incoming = function (conn) {
    var self = this;
    conn.on('open', function () {
      var cap = self.variant !== 'classic' ? self.mode : (self.mode === 4 ? 4 : 2);
      if (self.game || self.members.length >= cap) { self._watchOffer(conn); return; } // full: they may watch instead
      var m = { id: conn.peer, name: '…', conn: conn, seen: Date.now() };
      self.members.push(m);
      conn.on('data', function (msg) {
        m.seen = Date.now();
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'hello') { m.name = String(msg.name || 'Player').slice(0, 16); m.uid = typeof msg.uid === 'string' && /^[0-9a-f-]{36}$/.test(msg.uid) ? msg.uid : null; m.av = safeAvatar(msg.av); self._broadcast(); }
        else if (msg.t === 'pong') { /* heartbeat */ }
        else if (self.game) self.game.onRemote(self._seatOf(m), msg);
      });
      conn.on('close', function () { self._left(m); });
      conn.on('error', function () { self._left(m); });
      self._broadcast();
    });
  };

  HostRoom.prototype._heartbeat = function () {
    var self = this, now = Date.now();
    this.members.forEach(function (m) {
      if (m.local) return;
      if (now - m.seen > 15000) self._left(m);
      else if (m.conn && m.conn.open) m.conn.send({ t: 'ping' });
    });
    this.spectators.slice().forEach(function (sp) {
      if (now - sp.seen > 15000) { try { sp.conn.close(); } catch (e) { /* ignore */ } self._specGone(sp); }
      else if (sp.conn && sp.conn.open) sp.conn.send({ t: 'ping' });
    });
  };

  HostRoom.prototype._left = function (m) {
    var i = this.members.indexOf(m);
    if (i < 0) return;
    var seat = this._seatOf(m);
    this.members.splice(i, 1);
    try { m.conn.close(); } catch (e) { /* ignore */ }
    if (this.game) this.game.remoteLeft(seat);
    else this._broadcast();
  };

  HostRoom.prototype._seatOrder = function () {
    if (this.variant !== 'classic') return [0, 1, 2, 3].slice(0, this.mode); // -50 / CHEAT: seats in join order
    return this.mode === 4 ? [0, 2, 1, 3] : [0, 1];
  };

  HostRoom.prototype._seatOf = function (m) {
    if (m.seat !== undefined && this.game) return m.seat;
    return this._seatOrder()[this.members.indexOf(m)];
  };

  HostRoom.prototype.seatList = function () {
    var m50 = this.variant !== 'classic'; // -50 and CHEAT: empty seats are computer players
    var n = m50 ? this.mode : (this.mode === 4 ? 4 : 2), order = this._seatOrder(), seats = [];
    for (var i = 0; i < n; i++) seats.push({ kind: m50 || this.mode === 4 ? 'bot' : 'empty', name: '' });
    this.members.forEach(function (m, idx) {
      if (idx < order.length) seats[order[idx]] = { kind: 'human', name: m.name, member: m };
    });
    return seats;
  };

  HostRoom.prototype.canStart = function () { return this.members.length >= 2 && !this.game; };
  HostRoom.prototype.canSet1v1 = function () { return this.members.length <= 2; };

  HostRoom.prototype.setMode = function (mode) {
    if (this.game) return;
    if (this.variant === 'cheat') return; // always 4
    if (this.variant === 'm50') { if ((mode === 2 || mode === 4) && mode >= this.members.length) { this.mode = mode; this._broadcast(); } return; }
    if (mode === 2 && !this.canSet1v1()) return;
    this.mode = mode; this._broadcast();
  };
  HostRoom.prototype.setTarget = function (tg) { if (!this.game) { this.target = tg; this._broadcast(); } };
  HostRoom.prototype.setRule = function (r) { if (!this.game && this.variant === 'm50') { this.rule = r === 'tarbeg' ? 'tarbeg' : 'base'; this._broadcast(); } };

  HostRoom.prototype._broadcast = function () {
    var self = this, seats = this.seatList();
    var pub = seats.map(function (s) { return { kind: s.kind, name: s.name }; });
    this.emit('lobby', { variant: this.variant, mode: this.mode, target: this.target, rule: this.rule, seats: pub, mySeat: 0, isHost: true, code: this.code });
    seats.forEach(function (s, i) {
      if (s.member && !s.member.local && s.member.conn.open) {
        s.member.conn.send({ t: 'lobby', variant: self.variant, mode: self.mode, target: self.target, rule: self.rule, seats: pub, mySeat: i, code: self.code,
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
    var specs = this.spectators;
    this.game = new HostGame({ mode: this.mode, target: this.target, rule: this.rule, seats: gseats, online: true, level: level,
      engine: this.variant === 'm50' ? window.M50 : this.variant === 'cheat' ? window.Cheat : undefined });
    this.game.spectators = specs;
    var self = this;
    specs.forEach(function (sp) { self._specList(sp); }); // those waiting can now pick a player
    setTimeout(function () { if (self.game) self.game.specCount(); }, 1500);
    return this.game;
  };

  /* ---------- spectators ----------
     Somebody who arrives when the room is full (or the match already started) is offered to watch. A spectator picks a
     real player and sees the match through their eyes; they can't play, but they can send gifts to anybody. */
  HostRoom.prototype._watchOffer = function (conn) {
    var self = this, sp = { conn: conn, name: '…', av: '', seat: -1, seen: Date.now(), watching: false };
    conn.send({ t: 'full', watch: true });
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
      } else if (msg.t === 'gift' && sp.watching && self.game) self.game.gift(-1, +msg.to, msg.g);
    });
    conn.on('close', function () { self._specGone(sp); });
    conn.on('error', function () { self._specGone(sp); });
  };
  // the players a spectator can follow (photos from their accounts); before the match starts: "wait"
  HostRoom.prototype._specList = function (sp) {
    if (!sp.conn || !sp.conn.open) return;
    if (!this.game) { sp.conn.send({ t: 'watchWait' }); return; }
    sp.conn.send({ t: 'watchList', variant: this.variant, players: this.game.seats.map(function (s, i) { return { seat: i, name: s.name, av: s.av || '', human: s.kind !== 'bot' }; }) });
  };
  HostRoom.prototype._specGone = function (sp) {
    var i = this.spectators.indexOf(sp);
    if (i < 0) return;
    this.spectators.splice(i, 1);
    if (this.game) this.game.specCount();
  };

  HostRoom.prototype.close = function () {
    this.closed = true;
    clearInterval(this.ping);
    if (this.game) this.game.destroy();
    this.members.forEach(function (m) { if (m.conn) { try { m.conn.close(); } catch (e) { /* ignore */ } } });
    this.spectators.forEach(function (sp) { try { sp.conn.close(); } catch (e) { /* ignore */ } });
    try { this.peer.destroy(); } catch (e) { /* ignore */ }
  };

  /* ---------------- GuestGame ---------------- */
  function GuestGame(code, name) {
    emitter(this);
    var self = this;
    this.code = code;
    this.lastSeen = Date.now();
    this.peer = new Peer(peerOpts());
    this.peer.on('open', function () {
      var conn = self.conn = self.peer.connect(PREFIX + code, { reliable: true });
      var opened = false;
      var to = setTimeout(function () { if (!opened) self.emit('error', 'roomNotFound'); }, 12000);
      conn.on('open', function () { opened = true; clearTimeout(to); conn.send({ t: 'hello', name: name, uid: (window.Cloud && Cloud.uid()) || null, av: myAvatar() }); self.emit('connected'); });
      conn.on('data', function (msg) {
        self.lastSeen = Date.now();
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'ping') conn.send({ t: 'pong' });
        else if (msg.t === 'lobby') self.emit('lobby', msg);
        else if (msg.t === 'view') self.emit('view', msg.v);
        else if (msg.t === 'emoji') self.emit('emoji', msg.seat, msg.e);
        else if (msg.t === 'gift') self.emit('gift', msg.from, msg.to, msg.g);
        else if (msg.t === 'music') self.emit('music', msg.seat, msg.id);
        else if (msg.t === 'toast') self.emit('toast', msg.key, msg.vars);
        else if (msg.t === 'full' && msg.watch) self.emit('canWatch'); // full / already playing: offer to watch
        else if (msg.t === 'full') { self.closed = true; self.emit('error', 'roomFull'); }
        else if (msg.t === 'watchWait') self.emit('watchWait');
        else if (msg.t === 'watchList') self.emit('watchList', msg.players || [], msg.variant);
        else if (msg.t === 'spec') self.emit('spec', msg.n | 0);
      });
      conn.on('close', function () { if (!self.closed) self.emit('hostLeft'); self.closed = true; });
    });
    this.peer.on('error', function (err) {
      if (self.closed) return;
      self.emit('error', err && err.type === 'peer-unavailable' ? 'roomNotFound' : 'netError');
    });
    this.watch = setInterval(function () {
      if (!self.closed && self.conn && self.conn.open && Date.now() - self.lastSeen > 15000) { self.closed = true; self.emit('hostLeft'); }
    }, 3000);
  }
  GuestGame.prototype.localPlay = function (mv) { if (this.conn && this.conn.open) this.conn.send({ t: 'move', mv: mv }); };
  // spectators: start watching, then follow one player (seat)
  // (not called 'watch': that name is already the connection watchdog timer of every GuestGame)
  GuestGame.prototype.watchMatch = function () { if (this.conn && this.conn.open) this.conn.send({ t: 'watch' }); };
  GuestGame.prototype.spectate = function (seat) { if (this.conn && this.conn.open) this.conn.send({ t: 'specSeat', seat: seat }); };
  GuestGame.prototype.localLiar = function (seen) { if (this.conn && this.conn.open) this.conn.send({ t: 'liar', seq: seen }); };
  GuestGame.prototype.localTarbeg =function (seen) { if (this.conn && this.conn.open) this.conn.send({ t: 'tarbeg', seq: seen }); };
  GuestGame.prototype.localEmoji =function (e) { if (this.conn && this.conn.open) this.conn.send({ t: 'emoji', e: e }); };
  GuestGame.prototype.localGift = function (to, g) { if (this.conn && this.conn.open) this.conn.send({ t: 'gift', to: to, g: g }); };
  GuestGame.prototype.localMusic = function (id) { if (this.conn && this.conn.open) this.conn.send({ t: 'music', id: id }); };
  GuestGame.prototype.next = function () { /* host drives round flow */ };
  GuestGame.prototype.close = function () {
    this.closed = true; clearInterval(this.watch);
    try { if (this.conn) this.conn.close(); } catch (e) { /* ignore */ }
    try { this.peer.destroy(); } catch (e) { /* ignore */ }
  };
  GuestGame.prototype.destroy = GuestGame.prototype.close;

  window.Session = { HostGame: HostGame, HostRoom: HostRoom, GuestGame: GuestGame, TURN_MS: TURN_MS, EMOTE_MS: EMOTE_MS };
})();
