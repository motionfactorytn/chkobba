/* Synthesized sound effects + a small background music loop (no audio files needed). */
(function () {
  'use strict';
  var ctx = null, master = null, musicBus = null;
  var enabled = true, sfxVol = 0.8, musicVol = 0.7;
  function musicLevel() { return 0.23 * musicVol; }

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.62 * sfxVol;
      musicBus = ctx.createGain();
      musicBus.gain.value = 0;
      connectOut();
    }
    if (route === 'element' && outEl && outEl.paused) { var pe = outEl.play(); if (pe && pe.catch) pe.catch(function () {}); }
    if (ctx.state !== 'running' && ctx.resume) {
      var p = ctx.resume();
      if (p && p.then) p.then(audioLog, function (e) { alog('audio resume failed: ' + (e && e.name)); });
    } else audioLog();
    Object.keys(SAMPLES).forEach(loadSample);
    Music.sync();
    return ctx;
  }

  /* Output route. 'direct' = the normal speakers output. 'element' = the same sound sent through an <audio> element,
     like a video player: Discord on PC played no sound the direct way while its video activities were heard. */
  var ROUTE_KEY = 'chkobba.audioRoute', route = 'direct', outEl = null, outDest = null;
  try { route = localStorage.getItem(ROUTE_KEY) === 'element' ? 'element' : 'direct'; } catch (e) { /* ignore */ }
  function connectOut() {
    try { master.disconnect(); musicBus.disconnect(); } catch (e) { /* ignore */ }
    var target = ctx.destination;
    if (route === 'element' && ctx.createMediaStreamDestination) {
      if (!outDest) {
        outDest = ctx.createMediaStreamDestination();
        outEl = new Audio(); outEl.autoplay = true; outEl.srcObject = outDest.stream;
      }
      target = outDest;
      var p = outEl.play(); if (p && p.catch) p.catch(function (e) { alog('route play failed: ' + (e && e.name)); });
    } else if (outEl) outEl.pause();
    master.connect(target); musicBus.connect(target);
  }
  function setRoute(r) {
    route = r === 'element' ? 'element' : 'direct';
    try { localStorage.setItem(ROUTE_KEY, route); } catch (e) { /* ignore */ }
    if (ctx) connectOut();
    lastAudio = ''; audioLog();
  }

  // Discord diagnostics: the sound state is written once per change in the profile log
  var lastAudio = '';
  function alog(m) { if (window.chkLog) window.chkLog(m); }
  function audioLog() {
    var s = 'audio ' + (ctx ? ctx.state : 'none') + ' ' + (ctx ? ctx.sampleRate : '') + 'Hz ' + route + ' sfx=' + (enabled ? 'on' : 'off') + ' files=' + Object.keys(buffers).length;
    if (s !== lastAudio) { lastAudio = s; alog(s); }
  }

  function noise(dur, freq, q, vol, when, type, dest) {
    var c = ctx; if (!c || !enabled) return;
    var t = c.currentTime + (when || 0);
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    var g = c.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(dest || master);
    src.start(t);
  }

  function tone(freq, dur, type, vol, when, slideTo, dest) {
    var c = ctx; if (!c || !enabled) return;
    var t = c.currentTime + (when || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function sweep(dur, from, to, vol) {
    var c = ctx; if (!c || !enabled) return;
    var t = c.currentTime, len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    var g = c.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
  }

  /* ---------- recorded samples (decoded once, played through the effects volume) ---------- */
  var SAMPLES = { chkobba: 'assets/sfx/chkobba.mp3', haya: 'assets/sfx/haya.mp3', laugh: 'assets/sfx/laugh.mp3', slap: 'assets/sfx/slap.mp3',
    // Cheat (الكذّاب): the LIAR! call, and the verdict when the cards are shown
    cxLiar: 'assets/sfx/cx-liar.mp3', cxCaught: 'assets/sfx/cx-caught.mp3', cxTruth: 'assets/sfx/cx-truth.mp3',
    // menu / shop sounds
    click: 'assets/sfx/ui-click.mp3', open: 'assets/sfx/ui-open.mp3', swap: 'assets/sfx/ui-switch.mp3', coin: 'assets/sfx/ui-coin.mp3',
    equip: 'assets/sfx/ui-equip.mp3', unlock: 'assets/sfx/ui-unlock.mp3', reward: 'assets/sfx/ui-reward.mp3',
    // cards leaving the deck (three takes, so a deal does not repeat one sound), a player joins a room, Behim's donkey
    deal1: 'assets/sfx/deal-1.mp3', deal2: 'assets/sfx/deal-2.mp3', deal3: 'assets/sfx/deal-3.mp3', join: 'assets/sfx/join.mp3', bray: 'assets/sfx/bray.mp3' }, buffers = {}, loading = {};
  function loadSample(name) {
    if (!ctx || buffers[name] || loading[name] || !window.fetch) return;
    loading[name] = true;
    fetch(SAMPLES[name]).then(function (r) { return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); }); })
      .then(function (buf) { buffers[name] = buf; if (name === 'click') audioLog(); },
        function (e) { loading[name] = false; alog('sound file failed: ' + name + ' ' + (e && (e.name || e.message))); });
  }
  // o: { when: seconds from now, rate: speed / pitch, vol: gain }
  function playSample(name, o) {
    if (!ctx || !enabled || !buffers[name]) return false;
    var s = ctx.createBufferSource(); s.buffer = buffers[name];
    if (o) {
      var g = ctx.createGain(); g.gain.value = o.vol || 1; s.playbackRate.value = o.rate || 1;
      s.connect(g); g.connect(master); s.start(ctx.currentTime + (o.when || 0));
    } else { s.connect(master); s.start(); }
    return true;
  }

  // Any sound file by URL (emote sounds): decoded once, then played through the effects volume.
  var urlBufs = {}, urlLoading = {};
  function loadUrl(url) {
    if (!ctx || !window.fetch) return Promise.reject();
    if (urlBufs[url]) return Promise.resolve(urlBufs[url]);
    if (!urlLoading[url]) {
      urlLoading[url] = fetch(url).then(function (r) { return r.arrayBuffer(); })
        .then(function (ab) { return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); }); })
        .then(function (b) { urlBufs[url] = b; return b; }, function (e) { delete urlLoading[url]; throw e; });
    }
    return urlLoading[url];
  }

  /* ---------- background music: a short maqsum loop in D hijaz ---------- */
  var SCALE = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33];
  var MEL = [
    [0, -1, 2, 3, 4, -1, 3, 2, 1, -1, 2, -1, 0, -1, -1, -1, 4, -1, 5, 4, 3, -1, 2, 3, 2, 1, 2, -1, 0, -1, -1, -1],
    [4, -1, 4, 5, 6, -1, 5, 4, 3, -1, 4, 3, 2, -1, -1, -1, 2, -1, 3, 2, 1, -1, 2, 1, 0, -1, 1, -1, 0, -1, -1, -1]
  ];
  var STEP = 60 / 100 / 2; // eighth notes at 100 bpm
  var mus = { tune: 'menu', want: false, quiet: false, match: false, running: false, timer: 0, step: 0, next: 0 };

  function pluck(freq, t) {
    var c = ctx, o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o1.type = 'sawtooth'; o2.type = 'triangle';
    o1.frequency.value = freq; o2.frequency.value = freq * 1.003;
    f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(musicBus);
    o1.start(t); o2.start(t); o1.stop(t + 0.6); o2.stop(t + 0.6);
  }
  function drum(kind, t) {
    var c = ctx;
    if (kind === 'D') {
      var o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.32);
    } else {
      var len = Math.floor(c.sampleRate * 0.05), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      var s = c.createBufferSource(), f = c.createBiquadFilter(), g2 = c.createGain();
      s.buffer = buf; f.type = 'highpass'; f.frequency.value = 3000; g2.gain.value = kind === 'T' ? 0.35 : 0.16;
      s.connect(f); f.connect(g2); g2.connect(musicBus); s.start(t);
    }
  }
  function bass(freq, t) {
    var c = ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.75);
  }
  var PERC = ['D', 'T', '', 'T', 'D', 'k', 'T', 'k'];
  function scheduleStep(i, t) {
    var phrase = MEL[Math.floor(i / 32) % 2], n = phrase[i % 32];
    if (n >= 0) pluck(SCALE[n], t);
    var p = PERC[i % 8]; if (p) drum(p, t);
    if (i % 8 === 0) bass(73.42, t);
    if (i % 8 === 4) bass(110, t);
  }
  /* ---------- OUNA: its own match music, a quick cheerful funk tune (our own composition, 16th notes at 112 bpm) ---------- */
  var FUNK = 60 / 112 / 4;
  function noteHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function funkTone(type, freq, t, len, vol, cut, end) { // one short note with a filter that closes
    var c = ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(end || cut / 3, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f); f.connect(g); g.connect(musicBus); o.start(t); o.stop(t + len + 0.03);
  }
  var _ = -1;
  var F_BASS = [0, _, _, 0, _, _, 12, _, 0, _, _, 10, _, 7, 10, _], F_BASS2 = [0, _, 0, _, 12, _, 0, _, 7, _, 0, _, 10, _, 12, _];
  var F_CLAV = [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  // the root of each bar and its chord (steps above the root)
  var F_A = [[36, [16, 22, 24]], [36, [16, 22, 24]], [41, [16, 21, 27]], [43, [16, 22, 26]]], F_B = [[45, [12, 15, 19]], [41, [12, 16, 19]], [36, [16, 19, 24]], [43, [12, 17, 22]]];
  // the tunes, 4 bars each (midi notes)
  var F_M1 = [72, _, _, 76, _, 79, _, 76, _, _, 81, _, 79, _, _, _, _, _, 79, _, 76, _, 74, _, 72, _, 74, 76, _, _, _, _,
              77, _, _, 81, _, 84, _, 81, _, _, 79, _, 77, _, _, _, 79, _, 79, _, 77, _, 74, _, 71, _, 74, _, 67, _, _, _];
  var F_M2 = [84, _, _, _, 83, _, 81, _, _, _, 76, _, 81, _, _, _, 81, _, _, _, 79, _, 77, _, _, _, 72, _, 77, _, _, _,
              76, _, 79, _, 84, _, _, 79, _, _, 76, _, 72, _, _, _, 74, _, 74, 74, _, _, 77, _, 79, _, _, _, 83, _, _, _];
  function funkStep(i, t) {
    var bar = Math.floor(i / 16), s = i % 16, part = Math.floor(bar / 4) % 6, b = bar % 4; // parts: A A B A break B
    var isB = part === 2 || part === 5, brk = part === 4, ch = (isB ? F_B : F_A)[b];
    if (s % 2) t += FUNK * 0.16; // a little swing
    if (s === 0 || s === 8 || (s === 11 && b % 2) || (isB && s === 6)) drum('D', t);
    if (s === 4 || s === 12) { drum('T', t); drum('T', t + 0.012); }
    if (s % 2 === 0 ? !brk || s % 4 === 2 : b === 3) drum('k', t);
    if (brk && b === 3 && s > 11) drum('T', t); // a small roll before the tune comes back
    var n = (isB ? F_BASS2 : F_BASS)[s];
    if (n >= 0) funkTone('sawtooth', noteHz(ch[0] + n), t, 0.2, 0.3, 900, 160);
    if (F_CLAV[s] && !(brk && b < 2)) ch[1].forEach(function (x) { funkTone('square', noteHz(ch[0] + 12 + x), t, 0.09, 0.045, 2600, 700); });
    if (!brk) {
      var m = (isB ? F_M2 : F_M1)[b * 16 + s];
      if (m >= 0) { funkTone('triangle', noteHz(m), t, isB ? 0.34 : 0.22, 0.24, 5000, 1500); funkTone('square', noteHz(m + (part === 3 ? 12 : 0)), t, 0.14, 0.05, 3500, 900); }
    } else if (s === 0 || s === 3 || s === 6) [12, 16, 19].forEach(function (x) { funkTone('sawtooth', noteHz(ch[0] + 24 + x), t, 0.13, 0.06, 3200, 900); });
  }
  function tick() {
    while (mus.next < ctx.currentTime + 0.25) {
      if (mus.tune === 'ouna') { funkStep(mus.step++, mus.next); mus.next += FUNK; }
      else { scheduleStep(mus.step++, mus.next); mus.next += STEP; }
    }
  }

  /* ---------- match music: during a match one of the songs plays instead of the menu loop ---------- */
  var SONGS = ['assets/music/song1.mp3', 'assets/music/song2.mp3', 'assets/music/song3.mp3', 'assets/music/song4.mp3'];
  var song = { el: null, last: -1, on: false };
  function songEl() {
    if (!song.el) {
      song.el = new Audio(); song.el.preload = 'none';
      song.el.addEventListener('ended', function () { pickSong(); playSong(); }); // song over: another one
    }
    return song.el;
  }
  function pickSong() {
    var i; do { i = Math.floor(Math.random() * SONGS.length); } while (SONGS.length > 1 && i === song.last);
    song.last = i; songEl().src = SONGS[i];
  }
  function playSong() {
    var el = songEl();
    el.volume = Math.max(0, Math.min(1, musicVol * 0.85));
    var p = el.play(); if (p && p.catch) p.catch(function (e) { alog('song blocked: ' + (e && e.name)); /* retried by sync() on the next tap */ });
  }

  var Music = {
    want: function (v) { mus.want = !!v; Music.sync(); },
    // quiet = a player-chosen song is playing instead
    quiet: function (v) { mus.quiet = !!v; Music.sync(); },
    // a match starts / ends: a new random song each match, back to the menu loop afterwards
    // match('ouna'): that game's own tune instead of a song
    match: function (v) {
      var tune = v === 'ouna' ? 'ouna' : 'menu';
      if (tune !== mus.tune) { mus.tune = tune; mus.step = 0; }
      v = !!v;
      if (v && !mus.match && tune !== 'ouna') pickSong();
      mus.match = v;
      if (!v && song.el) { song.el.pause(); }
      Music.sync();
    },
    nextSong: function () { if (mus.match && mus.tune !== 'ouna') { pickSong(); Music.sync(); } },
    sync: function () {
      var songOn = mus.match && mus.tune !== 'ouna' && mus.want && !mus.quiet && enabled;
      if (song.el) { if (songOn) { if (song.el.paused) playSong(); } else if (!song.el.paused) song.el.pause(); }
      else if (songOn) playSong();
      if (!ctx) return;
      var on = mus.want && !mus.quiet && enabled && (!mus.match || mus.tune === 'ouna');
      if (on && !mus.running) {
        mus.running = true; mus.step = 0; mus.next = ctx.currentTime + 0.1;
        musicBus.gain.cancelScheduledValues(ctx.currentTime);
        musicBus.gain.setValueAtTime(0.0001, ctx.currentTime);
        musicBus.gain.linearRampToValueAtTime(musicLevel(), ctx.currentTime + 1.2);
        mus.timer = setInterval(tick, 60);
      } else if (!on && mus.running) {
        mus.running = false; clearInterval(mus.timer);
        musicBus.gain.cancelScheduledValues(ctx.currentTime);
        musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime);
        musicBus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
      }
    },
    isPlaying: function () { return mus.running; },
    setVolume: function (v) {
      musicVol = Math.max(0, Math.min(1, v));
      if (ctx && mus.running) { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.05); }
      if (song.el) song.el.volume = Math.max(0, Math.min(1, musicVol * 0.85));
    },
    getVolume: function () { return musicVol; }
  };

  var Sfx = {
    unlock: ensure,
    // sound test (Discord profile): choose an output route and play a test sound through it
    route: function () { return route; },
    testRoute: function (r) {
      ensure(); setRoute(r);
      setTimeout(function () { [523, 659, 784].forEach(function (f, i) { tone(f, 0.25, 'triangle', 0.25, i * 0.15); }); }, 120);
    },
    // a plain <audio> file test (the match songs play this way)
    testFile: function () {
      var a = new Audio('assets/sfx/ui-reward.mp3'); a.volume = 0.9;
      var p = a.play(); if (p && p.catch) p.catch(function (e) { alog('file test blocked: ' + (e && e.name)); });
    },
    setEnabled: function (v) { enabled = !!v; Music.sync(); },
    isEnabled: function () { return enabled; },
    setVolume: function (v) { sfxVol = Math.max(0, Math.min(1, v)); if (master) master.gain.setTargetAtTime(0.62 * sfxVol, ctx.currentTime, 0.03); },
    click: function () { if (!playSample('click')) tone(660, 0.06, 'triangle', 0.12); },
    open: function () { if (!playSample('open')) sweep(0.25, 600, 2200, 0.25); },        // a panel / sheet opens
    swap: function () { if (!playSample('swap')) sweep(0.2, 900, 2600, 0.2); },         // moving to another screen or tab
    equip: function () { if (!playSample('equip')) tone(880, 0.12, 'triangle', 0.12); }, // an item is put in use
    bought: function () { if (!playSample('unlock')) Sfx.coin(); },                       // an item was bought
    reward: function () { if (!playSample('reward')) Sfx.coin(); },                       // daily gift / mission reward
    deal: function (i) {
      var when = (i || 0) * 0.085;
      if (!playSample('deal' + (1 + Math.floor(Math.random() * 3)), { when: when, rate: 0.93 + Math.random() * 0.16, vol: 0.8 + Math.random() * 0.3 })) noise(0.07, 2400, 1.2, 0.5, when);
    },
    join: function () { if (!playSample('join')) [784, 1047, 1319, 1568].forEach(function (f, k) { tone(f, 0.35, 'triangle', 0.16, k * 0.08); }); },
    bray: function () { if (!playSample('bray')) Sfx.laugh(); },
    play: function () { noise(0.09, 1400, 0.8, 0.7); tone(180, 0.08, 'sine', 0.15); },
    capture: function () { noise(0.08, 2000, 1, 0.6); noise(0.08, 2600, 1, 0.5, 0.08); tone(520, 0.12, 'triangle', 0.12, 0.05, 780); },
    // recorded "chkobba" sound; the synth jingle is only a fallback (e.g. opened from file://)
    chkobba: function () { if (!playSample('chkobba')) [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.18, i * 0.09); }); },
    haya: function () { if (!playSample('haya')) { tone(880, 0.15, 'sine', 0.14); tone(1320, 0.25, 'sine', 0.12, 0.1); } },
    turn: function () { tone(740, 0.09, 'sine', 0.1); },
    win: function () { [523, 659, 784, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.25, 'square', 0.07, i * 0.13); }); },
    lose: function () { [392, 349, 311, 262].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.12, i * 0.18); }); },
    pop: function () { tone(400, 0.08, 'sine', 0.15, 0, 900); },
    // table damage
    // glass-like crack: a loud snap, a run of small splinter clicks spreading out, a crunchy tail and a low thump
    crack: function (level) {
      var lv = level || 1;
      noise(0.025, 5200, 0.8, 1.6, 0, 'highpass');                 // the snap
      noise(0.05, 2600, 1.2, 1.1, 0.005);
      tone(120, 0.18, 'sine', 0.45, 0, 45);                         // thump
      var tt = 0.03;
      for (var i = 0; i < 6 + lv * 3; i++) {                        // splinters, accelerating
        noise(0.012 + Math.random() * 0.02, 3000 + Math.random() * 6000, 3, 0.55 + Math.random() * 0.5, tt, i % 2 ? 'bandpass' : 'highpass');
        tt += 0.015 + Math.random() * 0.035;
      }
      noise(0.35 + lv * 0.08, 1800, 0.7, 0.35, 0.04);               // crunchy tail
    },
    shatter: function () {
      tone(70, 0.6, 'sine', 0.45, 0, 35); noise(0.5, 900, 0.6, 1.2);
      for (var i = 0; i < 14; i++) noise(0.05 + Math.random() * 0.08, 2000 + Math.random() * 5000, 2, 0.5, 0.05 + Math.random() * 0.7);
    },
    // the opponent laughs at a mistake; falls back to the "lose" jingle if the file isn't available
    laugh: function () { if (!playSample('laugh')) Sfx.lose(); },
    // -50 "Tarbeg": a hand slapping the table
    slap: function () { if (!playSample('slap')) noise(0.12, 900, 0.7, 0.9); },
    // Cheat: «تكذب!» when someone calls LIAR, «يا كاذب» when the liar is caught, «أبلع» when the player told the truth
    cxLiar: function () { if (!playSample('cxLiar')) Sfx.slap(); },
    cxCaught: function () { if (!playSample('cxCaught')) Sfx.laugh(); },
    cxTruth: function () { if (!playSample('cxTruth')) Sfx.reward(); },
    preloadUrl: function (url) { loadUrl(url).catch(function () {}); },
    playUrl: function (url) {
      if (!ctx || !enabled) return;
      var t0 = Date.now();
      loadUrl(url).then(function (b) {
        if (!enabled || Date.now() - t0 > 1500) return; // too late, the emote is already over
        var s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start();
      }, function () {});
    },
    coin: function () { if (!playSample('coin')) { tone(988, 0.08, 'square', 0.06); tone(1319, 0.22, 'square', 0.06, 0.07); } },
    // gifts
    whoosh: function () { sweep(0.6, 400, 2400, 0.5); },
    gift: function (id) {
      // new gifts reuse the closest sound
      id = { juice: 'drink', rose: 'kiss', choco: 'coffee', ring: 'crown', box: 'crown' }[id] || id;
      if (id === 'kiss') { noise(0.05, 1800, 2, 0.8); tone(900, 0.12, 'sine', 0.14, 0.03, 1500); [0, 1, 2].forEach(function (i) { tone(1046 + i * 262, 0.18, 'sine', 0.06, 0.15 + i * 0.08); }); }
      else if (id === 'coffee') { tone(2093, 0.35, 'sine', 0.1); tone(2637, 0.3, 'sine', 0.07, 0.02); tone(1568, 0.4, 'sine', 0.06, 0.12); }
      else if (id === 'drink') { tone(220, 0.08, 'sine', 0.2, 0, 900); noise(0.9, 5000, 0.6, 0.35, 0.05, 'highpass'); }
      else if (id === 'tomato') { noise(0.25, 300, 0.7, 1.4); noise(0.18, 900, 1, 0.7, 0.02); tone(120, 0.2, 'sine', 0.3, 0, 60); }
      else if (id === 'crown') { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.14, i * 0.08); }); tone(2093, 0.6, 'sine', 0.05, 0.4); }
    }
  };
  /* Ouna has its own set (made here, no recording): bright arcade sounds, nothing shared with Chkobba. */
  function run(notes, step, dur, type, vol, when) { notes.forEach(function (f, i) { tone(f, dur, type, vol, (when || 0) + i * step); }); }
  var OUNA = {
    play: function () { noise(0.03, 4200, 0.7, 0.5, 0, 'highpass'); noise(0.07, 1100, 0.9, 0.6, 0.006); tone(240, 0.09, 'sine', 0.3, 0, 90); },        // a card snaps on the pile
    draw: function () { noise(0.1, 3200 + Math.random() * 900, 1.4, 0.5); tone(520, 0.05, 'triangle', 0.06, 0.02, 760); },                             // a card slides out
    deal: function () { noise(0.05, 3800 + Math.random() * 1200, 1.6, 0.5); },
    start: function () { run([392, 523, 659, 784], 0.07, 0.16, 'triangle', 0.16); },
    turn: function () { run([988, 1319], 0.09, 0.16, 'triangle', 0.15); },                                                                             // your turn: ding-ding
    call: function () { run([784, 1047], 0.1, 0.14, 'square', 0.09); [1319, 1568, 2093].forEach(function (f) { tone(f, 0.5, 'triangle', 0.12, 0.2); }); noise(0.3, 7000, 0.7, 0.2, 0.2, 'highpass'); }, // OUNA!
    caught: function () { [0, 0.2].forEach(function (w) { tone(185, 0.16, 'sawtooth', 0.15, w); tone(196, 0.16, 'square', 0.08, w); }); },             // buzzer
    skip: function () { tone(620, 0.13, 'square', 0.1, 0, 310); tone(310, 0.2, 'square', 0.1, 0.13, 150); noise(0.06, 900, 1, 0.6, 0.13); },          // blocked
    reverse: function () { tone(440, 0.2, 'triangle', 0.2, 0, 1320); tone(1320, 0.24, 'triangle', 0.2, 0.2, 440); noise(0.4, 2600, 1.2, 0.25); },    // there and back
    wild: function () { run([523, 659, 784, 1047, 1319], 0.065, 0.28, 'triangle', 0.14); tone(2093, 0.5, 'sine', 0.06, 0.33); },                      // one note per colour, then a sparkle
    plus: function (n) { var k = Math.min(5, Math.max(2, n || 2)); for (var i = 0; i < k; i++) { tone(200 * Math.pow(1.19, i), 0.11, 'square', 0.1, i * 0.08); } tone(110, 0.4, 'sawtooth', 0.13, k * 0.08, 50); noise(0.2, 500, 0.7, 0.8, k * 0.08); }, // +2 +4 +5: that many hits, then a boom
    out: function () { run([659, 784, 1047], 0.09, 0.24, 'triangle', 0.16); },
    place: function () { run([523, 659, 784, 1047], 0.11, 0.26, 'triangle', 0.16); },
    win: function () { run([523, 523, 523, 698, 880, 784, 880, 1047], 0.12, 0.22, 'square', 0.08); [1047, 1319, 1568].forEach(function (f) { tone(f, 0.9, 'triangle', 0.12, 0.98); }); noise(0.6, 6500, 0.6, 0.2, 0.98, 'highpass'); },
    lose: function () { [466, 440, 415].forEach(function (f, i) { tone(f, 0.24, 'sawtooth', 0.15, i * 0.26); }); tone(392, 0.7, 'sawtooth', 0.15, 0.78, 294); }
  };
  Sfx.ouna = function (name, n) { if (OUNA[name]) OUNA[name](n); };

  window.Sfx = Sfx;
  window.Music = Music;
})();
