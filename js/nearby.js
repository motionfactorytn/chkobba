/* Rooms without internet (Android app): phones next to each other over Bluetooth, through the app's NearbyRoom plugin.
   A line to another phone looks like the other room lines (js/session.js): { peer, open, send(object), close(), on(...) }.
   Messages are cut into pieces of at most 20 000 characters and put together again in their order.
   No gifts, emotes, music or coins in these rooms: window.OFFLINE_ROOM is true while one is open. */
(function () {
  'use strict';

  var VER = 'CK1'; // raise it when the rules or the messages change: only phones with the same number see each other's rooms
  var PIECE = 20000;

  function plugin() {
    if (window.NearbyFake) return window.NearbyFake; // tests on the computer
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
    try { return (C.Plugins && C.Plugins.NearbyRoom) || (C.registerPlugin && C.registerPlugin('NearbyRoom')) || null; } catch (e) { return null; }
  }

  var gen = 0, conns = {}, wired = false, host = null, scanCb = null, waiting = null;

  function Line(id) { this.peer = id; this.open = true; this._h = {}; this._out = 0; this._in = 1; this._box = {}; }
  Line.prototype.on = function (ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; };
  Line.prototype.emit = function (ev, x) { (this._h[ev] || []).slice().forEach(function (f) { try { f(x); } catch (e) { console.error(e); } }); };
  Line.prototype.send = function (o) {
    if (!this.open) return;
    var s = JSON.stringify(o), n = ++this._out, k = Math.max(1, Math.ceil(s.length / PIECE)), P = plugin();
    for (var i = 0; i < k; i++) P.send({ id: this.peer, data: n + '|' + i + '|' + k + '|' + s.substr(i * PIECE, PIECE) }).catch(function () { /* 'gone' follows */ });
  };
  Line.prototype._piece = function (d) {
    var m = /^(\d+)\|(\d+)\|(\d+)\|/.exec(d); if (!m) return;
    var n = +m[1], b = this._box[n] = this._box[n] || { k: +m[3], got: 0, p: [] };
    if (n < this._in || b.p[+m[2]] !== undefined) return;
    b.p[+m[2]] = d.slice(m[0].length); b.got++;
    while ((b = this._box[this._in]) && b.got === b.k) {
      delete this._box[this._in++];
      var o = null; try { o = JSON.parse(b.p.join('')); } catch (e) { continue; }
      this.emit('data', o);
    }
  };
  Line.prototype.close = function () {
    if (!this.open) return;
    var self = this, P = plugin(); this.open = false;
    if (conns[this.peer] === this) delete conns[this.peer];
    setTimeout(function () { if (P && !conns[self.peer]) P.drop({ id: self.peer }).catch(function () { /* already gone */ }); }, 150);
    this.emit('close');
  };

  function wire() {
    if (wired) return; wired = true;
    var P = plugin();
    P.addListener('found', function (e) {
      var m = /^([^|]+)\|([a-z0-9]+)\|([A-Z0-9]+)\|(.*)$/.exec(e.name || '');
      if (scanCb && m) scanCb({ id: e.id, same: m[1] === VER, variant: m[2], code: m[3], host: m[4].slice(0, 16) });
    });
    P.addListener('lost', function (e) { if (scanCb) scanCb({ id: e.id, lost: true }); });
    P.addListener('conn', function (e) {
      if (e.incoming) {
        if (!e.ok) return;
        if (!host) { P.drop({ id: e.id }).catch(function () { /* gone */ }); return; }
        var l = conns[e.id] = new Line(e.id);
        host(l); l.emit('open');
      } else if (waiting && waiting.id === e.id) {
        var w = waiting; waiting = null;
        if (e.ok) w.ok(conns[e.id] = new Line(e.id)); else w.no(new Error('refused'));
      }
    });
    P.addListener('msg', function (e) { var c = conns[e.id]; if (c) c._piece(String(e.data)); });
    P.addListener('gone', function (e) { var c = conns[e.id]; if (c) { c.open = false; delete conns[e.id]; c.emit('close'); } });
  }

  var NearbyRooms = {
    supported: function () { return !!plugin(); },
    // permissions, Bluetooth and location; rejected with one of: 'btNoPermission', 'btOff', 'btLocation', 'btNo'
    prepare: function () {
      var P = plugin(); if (!P) return Promise.reject('btNo');
      return P.prepare().then(wire, function (e) {
        var c = e && e.code; throw c === 'permission' ? 'btNoPermission' : c === 'bluetooth' ? 'btOff' : c === 'location' ? 'btLocation' : 'btNo';
      });
    },
    // the other phones now see "name"; onLine(line) for each one that connects
    host: function (variant, code, name, onLine) {
      wire(); gen++; conns = {}; host = onLine; scanCb = null;
      return plugin().host({ name: [VER, variant, code, String(name).replace(/\|/g, ' ').slice(0, 16)].join('|') });
    },
    scan: function (cb) { wire(); gen++; conns = {}; host = null; scanCb = cb; return plugin().scan(); },
    stopScan: function () { scanCb = null; var P = plugin(); if (P) P.stopScan().catch(function () { /* not looking */ }); },
    connect: function (id, name) {
      return new Promise(function (ok, no) {
        waiting = { id: id, ok: ok, no: no };
        plugin().connect({ id: id, name: String(name).slice(0, 16) }).catch(function (e) { if (waiting && waiting.id === id) { waiting = null; no(e); } });
        setTimeout(function () { if (waiting && waiting.id === id) { waiting = null; no(new Error('timeout')); } }, 20000);
      });
    },
    // after the last messages have left; not when a new room was opened meanwhile
    stopSoon: function () { var g = gen; host = null; scanCb = null; setTimeout(function () { if (g === gen) NearbyRooms.stop(); }, 500); },
    stop: function () {
      gen++;
      host = null; scanCb = null; waiting = null;
      Object.keys(conns).forEach(function (k) { conns[k].open = false; }); conns = {};
      var P = plugin(); if (P && wired) P.stop().catch(function () { /* nothing open */ });
    }
  };
  window.NearbyRooms = NearbyRooms;
})();
