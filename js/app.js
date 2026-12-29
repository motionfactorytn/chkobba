/* App shell: menu, settings, sheets, lobby and session lifecycle. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var ICONS = {
    cards: '<svg viewBox="0 0 48 48" fill="none"><rect x="6" y="10" width="20" height="28" rx="4" transform="rotate(-14 16 24)" fill="currentColor" opacity=".35"/><rect x="16" y="8" width="22" height="31" rx="4" fill="currentColor"/><path d="M27 15l4 6-4 6-4-6z" fill="#fff"/></svg>',
    friends: '<svg viewBox="0 0 48 48" fill="currentColor"><circle cx="17" cy="16" r="7"/><path d="M4 38c0-7.7 5.8-12 13-12s13 4.3 13 12z"/><circle cx="33" cy="17" r="6" opacity=".55"/><path d="M31 27c7 0 13 3.6 13 11H33c0-4.3-1.1-8-2-11z" opacity=".55"/></svg>',
    book: '<svg viewBox="0 0 48 48" fill="currentColor"><path d="M8 9c6-2 11-1 16 3v28c-5-4-10-5-16-3z"/><path d="M40 9c-6-2-11-1-16 3v28c5-4 10-5 16-3z" opacity=".55"/></svg>',
    gear: '<img class="gear-img" src="assets/ui/gear.png" alt="" draggable="false">',
    soundOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.3 10.8l7.4-4M8.3 13.2l7.4 4"/></svg>',
    door: '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M8 10l22-5v56L8 56z"/><path d="M34 8h10a4 4 0 014 4v10h-5v-9h-9zM34 51h9v-9h5v10a4 4 0 01-4 4H34z"/><path d="M40 29h14v-7l10 10-10 10v-7H40z"/></svg>',
    shop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16l-1.4 10.2a2 2 0 01-2 1.8H7.4a2 2 0 01-2-1.8z" fill="currentColor" fill-opacity=".25"/><path d="M8.5 9V7a3.5 3.5 0 017 0v2"/></svg>',
    music: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 17.5V6.2l11-2.7v11.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="6.5" cy="17.8" rx="3.3" ry="2.7"/><ellipse cx="17.5" cy="15" rx="3.3" ry="2.7"/></svg>',
    smile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 14.5c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/></svg>'
  };
  var BOT_NAMES = ['Sami', 'Mounir', 'Hedi', 'Leila', 'Nour', 'Aziz', 'Salma', 'Fethi', 'Rania', 'Karim'];

  /* ---------- settings ---------- */
  var S = { name: '', lang: 'ar', sound: true, mode: 2, target: 11, level: 'normal', musicVol: 0.7, sfxVol: 0.8 };
  function load() {
    try { var raw = localStorage.getItem('chkobba.settings'); if (raw) Object.assign(S, JSON.parse(raw)); } catch (e) { /* ignore */ }
  }
  function save() { try { localStorage.setItem('chkobba.settings', JSON.stringify(S)); } catch (e) { /* ignore */ } }

  /* ---------- screens ---------- */
  var shownScreen = null;
  function show(id) {
    if (shownScreen && shownScreen !== id) Sfx.swap(); // whoosh when moving between screens
    shownScreen = id;
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
  }

  /* ---------- modal ---------- */
  var modalState = {};
  var Modal = {
    open: function (html, o) {
      o = o || {};
      modalState = o;
      var sh = $('sheet');
      sh.className = 'sheet' + (o.wide ? ' wide' : '') + (o.cls ? ' ' + o.cls : '');
      sh.innerHTML = (o.dismissible === false ? '' : '<button class="icon-btn sheet-close" data-close type="button">' + ICONS.close + '</button>') + html;
      if (!o.result && !$('modal').classList.contains('open')) Sfx.open(); // swoosh when a panel opens (results have their own jingle)
      $('modal').classList.add('open');
      // any "close" button in the panel, also the ones added later (e.g. after opening the daily gift), closes it
      sh.onclick = function (e) {
        var b = e.target.closest && e.target.closest('[data-close]');
        if (b && sh.contains(b)) { Sfx.click(); Modal.close(); }
      };
      if (o.onMount) o.onMount(sh);
    },
    close: function () {
      $('modal').classList.remove('open');
      var cb = modalState.onClose; modalState = {};
      $('sheet').innerHTML = '';
      if (cb) cb();
    },
    isOpen: function () { return $('modal').classList.contains('open'); },
    isResult: function () { return Modal.isOpen() && !!modalState.result; }
  };
  window.Modal = Modal;

  var toastTimer = 0;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function seg(name, items, val) {
    return '<div class="seg" data-seg="' + name + '">' + items.map(function (it) {
      return '<button type="button" data-v="' + it.v + '" class="' + (String(it.v) === String(val) ? 'on' : '') + '"' + (it.disabled ? ' disabled' : '') + '>' + it.l + '</button>';
    }).join('') + '</div>';
  }
  function wireSeg(root, name, cb) {
    var el = root.querySelector('[data-seg="' + name + '"]');
    if (!el) return;
    el.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () {
        Sfx.click();
        el.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        var v = b.dataset.v; cb(isNaN(+v) ? v : +v);
      };
    });
  }
  var MODE_ITEMS = function (dis1) { return [{ v: 2, l: '<bdi dir="ltr">1 vs 1</bdi>', disabled: dis1 }, { v: 4, l: '<bdi dir="ltr">2 vs 2</bdi>' }]; };
  var TARGET_ITEMS = [{ v: 11, l: '11' }, { v: 21, l: '21' }];

  /* ---------- menu ---------- */
  function refreshMenu() {
    $('btnLang').querySelector('.lang-code').textContent = I18n.lang === 'ar' ? 'EN' : 'ع'; // the language a tap switches to
    $('btnSoundGame').innerHTML = S.sound ? ICONS.soundOn : ICONS.soundOff;
    Social.Wallet.refresh(); Social.Stats.refresh(); Social.Daily.refresh(); Social.Missions.refresh();
  }

  // Blurred cards scattered on a dark table, like the reference menu background.
  function buildMenuBg() {
    var ids = ['s1', 'h7', 'd3', 'c10', 'h1', 's6', 'd9', 'c4', 'h5', 'd1'];
    var spots = [[4, 8, -24], [22, 70, 18], [78, 6, 28], [88, 62, -16], [40, -6, 8], [60, 78, -30], [-4, 48, 40], [96, 30, -38], [30, 34, 12], [68, 40, -8]];
    var html = '<div class="mb-cards">' + spots.map(function (s, i) {
      return '<img alt="" src="' + Cards.url(ids[i]) + '" style="left:' + s[0] + '%;top:' + s[1] + '%;transform:rotate(' + s[2] + 'deg)">';
    }).join('') + '</div>';
    document.querySelectorAll('.menu-bg').forEach(function (el) { el.innerHTML = html; });
  }

  function applyVolumes() {
    Music.setVolume(S.musicVol); Sfx.setVolume(S.sfxVol); Social.Jukebox.setVolume(S.musicVol);
  }

  function cardRange(id, val) {
    return '<input type="range" class="card-range ' + id + '" id="' + id + '" min="0" max="100" value="' + Math.round(val * 100) + '" style="--v:' + Math.round(val * 100) + '%">';
  }

  function openSettings() {
    var keep = { musicVol: S.musicVol, sfxVol: S.sfxVol, lang: I18n.lang };
    var saved = false;
    var html = '<h2 class="outline">' + t('settingsTitle') + '</h2>' +
      '<div class="band"><label>' + t('music') + '</label>' + cardRange('volMusic', S.musicVol) + '</div>' +
      '<div class="band"><label>' + t('effects') + '</label>' + cardRange('volSfx', S.sfxVol) + '</div>' +
      '<div class="band slim"><label>' + t('language') + '</label>' + seg('lang', [{ v: 'ar', l: 'العربية' }, { v: 'en', l: 'English' }], I18n.lang) + '</div>' +
      (window.Push && Push.available() ? '<div class="band slim"><label>🔔 ' + t('pushSet') + '</label>' + seg('push', [{ v: 'on', l: '✓' }, { v: 'off', l: '✕' }], Push.isOn() ? 'on' : 'off') + '</div>' : '') +
      '<div class="sheet-foot"><button class="exit-icon small" id="setCancel" type="button">' + ICONS.door + '</button>' +
      '<button class="btn lime big" id="setSave">' + t('save') + '</button><span class="exit-spacer small"></span></div>' +
      '<div class="legal-links"><a href="privacy.html" target="_blank" rel="noopener">' + t('privacy') + '</a> · <a href="terms.html" target="_blank" rel="noopener">' + t('terms') + '</a></div>';
    Modal.open(html, {
      dismissible: false, wide: true, cls: 'settings-sheet',
      onMount: function (sh) {
        function wire(id, key, apply) {
          var r = sh.querySelector('#' + id);
          r.oninput = function () {
            r.style.setProperty('--v', r.value + '%');
            S[key] = r.value / 100; apply();
          };
          r.onchange = function () { if (key === 'sfxVol') Sfx.click(); };
        }
        wire('volMusic', 'musicVol', applyVolumes);
        wire('volSfx', 'sfxVol', applyVolumes);
        wireSeg(sh, 'lang', function (v) { I18n.set(v); refreshMenu(); GameUI.relabel(); updateModeDesc(); });
        wireSeg(sh, 'push', function (v) {
          Push.set(v === 'on', function (ok) {
            if (v === 'on' && !ok) { // Android refused (turned off in the phone settings): show it as off
              sh.querySelectorAll('[data-seg="push"] button').forEach(function (x) { x.classList.toggle('on', x.dataset.v === 'off'); });
              toast(t('pushDenied'));
            }
          });
        });
        sh.querySelector('#setSave').onclick = function () {
          saved = true; S.lang = I18n.lang; save(); Sfx.click(); Modal.close(); toast(t('savedOk'));
        };
        sh.querySelector('#setCancel').onclick = function () {
          Sfx.click();
          if (!saved) { S.musicVol = keep.musicVol; S.sfxVol = keep.sfxVol; applyVolumes(); if (I18n.lang !== keep.lang) setLang(keep.lang); }
          Modal.close();
        };
      }
    });
  }

  var GOOGLE_G = '<svg viewBox="0 0 48 48" width="22" height="22"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  function googleButton() {
    return '<button class="google-btn" id="btnGoogle" type="button">' + GOOGLE_G + '<span>' + t('signInGoogle') + '</span></button>';
  }
  function wireGoogle(root) {
    var b = root.querySelector('#btnGoogle');
    if (b) b.onclick = function () { Sfx.click(); Cloud.signIn().catch(loginError); };
  }

  // Signed-in state on the menu: Google picture on the profile button, login invitation when signed out.
  function refreshAccount() {
    var u = window.Cloud && Cloud.user();
    var pill = $('loginPill'), prof = $('btnProfile');
    if (pill) pill.classList.toggle('show', !!(window.Cloud && Cloud.enabled && !u));
    // top-centre tab: the account picture, or a plain person silhouette when signed out / no picture
    var ghost = '<span class="avatar-ghost"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="#4a4f52"/><circle cx="24" cy="18" r="8.5" fill="#fff"/><path d="M8.5 40c2.5-8 8.6-12 15.5-12s13 4 15.5 12A23.9 23.9 0 0 1 24 48 23.9 23.9 0 0 1 8.5 40z" fill="#fff"/></svg></span>';
    if (prof) prof.innerHTML = u && u.avatar ? '<img class="g-avatar" alt="" referrerpolicy="no-referrer" src="' + esc(u.avatar) + '">' : ghost;
    if (prof && u && u.avatar) { var im = prof.querySelector('img'); if (im) im.onerror = function () { prof.innerHTML = ghost; }; }
    if (u && !S.name) { S.name = (u.name || '').split(' ')[0].slice(0, 16); save(); }
    if (Modal.isOpen() && modalState.profile) openProfile();
  }

  /* ---------- messages from the dashboard ---------- */
  // Shown once each, only on the menu (never in the middle of a match). A first-time player only sees the last week's.
  var NOTICE_KEY = 'chkobba.notices.seen', noticeBusy = false;
  function checkNotices() {
    if (noticeBusy || !window.Cloud || !Cloud.notices) return;
    if (!$('menu').classList.contains('active') || Modal.isOpen()) return;
    noticeBusy = true;
    Cloud.notices().then(function (rows) {
      var seen = parseInt(localStorage.getItem(NOTICE_KEY) || '0', 10) || 0;
      var weekAgo = Date.now() - 7 * 86400000;
      var fresh = rows.filter(function (n) { return n.id > seen && (seen || new Date(n.created_at).getTime() > weekAgo); }).slice(0, 3);
      if (!fresh.length || !$('menu').classList.contains('active') || Modal.isOpen()) return;
      var top = Math.max.apply(null, rows.map(function (n) { return n.id; }));
      try { localStorage.setItem(NOTICE_KEY, String(top)); } catch (e) { /* ignore */ } // shown = seen
      Sfx.reward();
      Modal.open('<div class="notice-head"><span class="nh-bell">🔔</span><h2>' + t('noticesTitle') + '</h2></div>' +
        fresh.map(function (n) {
          return '<div class="notice"><b>' + esc(n.title) + '</b>' + (n.body ? '<p>' + esc(n.body) + '</p>' : '') + '</div>';
        }).join('') +
        '<div class="sheet-actions"><button class="btn green" data-close>' + t('noticeOk') + '</button></div>', { cls: 'notices' });
    }).catch(function () { /* no messages table yet */ }).then(function () { noticeBusy = false; });
  }

  // a failed sign-in: on the web a short message; in the Android app a window with the exact reason (Google or the
  // server), so a screenshot tells us what to fix
  function loginError(e) {
    var C = window.Capacitor, app = C && C.isNativePlatform && C.isNativePlatform();
    var why = String((e && (e.message || e.error_description || e.error)) || e || '').slice(0, 240);
    if (window.console) console.warn('sign-in failed:', why);
    if (!app || !why) { toast(t('loginFailed')); return; }
    function show(extra) {
      Modal.open('<h2>' + t('loginFailed') + '</h2><pre class="dbg login-why">' + esc(why + (extra || '')) + '</pre>' +
        '<div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>');
    }
    // the app's real signing fingerprint: it must match one of the Android OAuth clients in Google Cloud
    var G = C.Plugins && C.Plugins.GoogleAuth;
    if (!G || !G.signature) { show(); return; }
    G.signature().then(function (s) {
      show('\n\nSHA-1: ' + (s.sha1 || s.error || '?') + '\napp: ' + (s.pkg || '') + ' ' + (s.version || '') + '\nfrom: ' + (s.installer || ''));
    }, function () { show(); });
  }
  function openProfile() {
    var st = Social.Stats.get();
    var nm = S.name || playerName();
    var u = window.Cloud && Cloud.user();
    var acct = !(window.Cloud && Cloud.enabled) ? ''
      : u ? '<div class="acct"><img class="g-avatar" alt="" referrerpolicy="no-referrer" src="' + esc(u.avatar || '') + '"><div><b>' + esc(u.name || '') + '</b><small>' + esc(u.email || '') + '</small><small class="mf">Motion Factory ✓</small></div>' +
            '<button class="btn ghost small" id="btnLogout" type="button">' + t('signOut') + '</button></div>'
        : '<div class="acct out"><p>' + t('signInWhy') + '</p>' + googleButton() + '</div>';
    // Inside Discord: a manual "sign in with Discord" button + the login log (Discord has no developer console)
    // the technical log + sound test are hidden from players; tapping the "Profile" title 5 times shows/hides them
    var dev = false; try { dev = localStorage.getItem('chkobba.dev') === '1'; } catch (e) { /* ignore */ }
    if (window.IN_DISCORD && window.Cloud && !u) {
      acct = '<div class="acct out"><p>' + t('signInWhy') + '</p><button class="discord-btn" id="btnDiscord" type="button">' + t('signInDiscord') + '</button>' +
        (dev ? '<pre class="dbg" id="dbgLog">' + esc((Cloud.debugLog() || []).join('\n') || '—') + '</pre>' : '') + '</div>';
    }
    var html = '<h2 class="outline" id="profTitle">' + t('profile') + '</h2>' + acct +
      (u ? '' : '<div class="profile-head"><span class="avatar big" id="profAv">' + esc(nm.charAt(0).toUpperCase()) + '</span></div>') +
      '<div class="band slim"><label>' + t('yourName') + '</label><input class="input" id="setName" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<div class="stat-grid">' +
      '<div><b>' + st.matches + '</b><small>' + t('statMatches') + '</small></div>' +
      '<div><b>' + st.wins + '</b><small>' + t('statWins') + '</small></div>' +
      '<div><b>' + st.chk + '</b><small>' + t('statChk') + '</small></div>' +
      '<div><b>' + st.stars + '</b><small>' + t('statStars') + '</small></div></div>' +
      // Inside Discord (signed in too): the technical log, to find problems (Discord has no developer console)
      (dev && window.IN_DISCORD && window.Cloud && u ? '<pre class="dbg" id="dbgLog">' + esc((Cloud.debugLog() || []).join('\n') || '—') + '</pre>' : '') +
      // Inside Discord: sound test — each button plays a sound a different way and keeps that way for the game
      (dev && window.IN_DISCORD ? '<div class="snd-test"><b>' + t('sndTest') + '</b><div>' +
        '<button class="btn small" type="button" data-snd="direct">🔊 1</button>' +
        '<button class="btn small" type="button" data-snd="element">🔊 2</button>' +
        '<button class="btn small" type="button" data-snd="file">🔊 3</button></div><small>' + t('sndTestNote') + '</small></div>' : '') +
      '<div class="sheet-actions"><button class="btn lime" data-close>' + t('close') + '</button></div>';
    Modal.open(html, {
      profile: true,
      onMount: function (sh) {
        var inp = sh.querySelector('#setName');
        inp.oninput = function () {
          S.name = inp.value.trim().slice(0, 16); save();
          var av = sh.querySelector('#profAv'); if (av) av.textContent = (S.name || playerName()).charAt(0).toUpperCase();
        };
        wireGoogle(sh);
        var taps = 0, tapT = 0, ttl = sh.querySelector('#profTitle');
        if (ttl) ttl.onclick = function () {
          clearTimeout(tapT); tapT = setTimeout(function () { taps = 0; }, 1500);
          if (++taps < 5) return;
          try { localStorage.setItem('chkobba.dev', dev ? '0' : '1'); } catch (e) { /* ignore */ }
          Modal.close(); setTimeout(openProfile, 250);
        };
        sh.querySelectorAll('[data-snd]').forEach(function (b) {
          b.classList.toggle('green', b.dataset.snd === Sfx.route());
          b.onclick = function () {
            var m = b.dataset.snd;
            if (m === 'file') Sfx.testFile();
            else { Sfx.testRoute(m); sh.querySelectorAll('[data-snd]').forEach(function (x) { x.classList.toggle('green', x.dataset.snd === m); }); }
            setTimeout(function () { var l = sh.querySelector('#dbgLog'); if (l) l.textContent = Cloud.debugLog().join('\n'); }, 600);
          };
        });
        var db = sh.querySelector('#btnDiscord');
        if (db) db.onclick = function () {
          Sfx.click(); db.disabled = true;
          var timer = setInterval(function () { var l = sh.querySelector('#dbgLog'); if (l) l.textContent = Cloud.debugLog().join('\n'); }, 500);
          Cloud.discordSignIn().then(function () { setTimeout(function () { clearInterval(timer); db.disabled = false; }, 1500); });
        };
        var lo = sh.querySelector('#btnLogout');
        if (lo) lo.onclick = function () { Sfx.click(); Cloud.signOut().then(function () { location.reload(); }); };
      }
    });
  }

  function openTop() {
    var st = Social.Stats.get();
    var signedIn = window.Cloud && Cloud.user();
    var body = signedIn ? '<div class="top-list" id="topList"><div class="spinner"></div></div>'
      : '<div class="top-soon"><div class="top-podium"><i>2</i><i class="first">1</i><i>3</i></div><p>' +
        (window.Cloud && Cloud.enabled ? t('topSignIn') : t('topSoon')) + '</p>' +
        (window.Cloud && Cloud.enabled ? (window.IN_DISCORD ? '<button class="discord-btn" id="btnTopDiscord" type="button">' + t('signInDiscord') + '</button>' : googleButton()) : '') + '</div>';
    Modal.open('<h2 class="outline">' + t('top') + '</h2>' + body +
      '<div class="my-rank"><span class="avatar">' + esc(playerName().charAt(0).toUpperCase()) + '</span><b>' + esc(playerName()) + '</b>' +
      '<span class="rk"><img src="assets/ui/star.png" alt="">' + st.stars + '</span></div>' +
      '<div class="sheet-actions"><button class="btn lime" data-close>' + t('close') + '</button></div>', {
      wide: true,
      onMount: function (sh) {
        wireGoogle(sh);
        var td = sh.querySelector('#btnTopDiscord');
        if (td) td.onclick = function () { Sfx.click(); td.disabled = true; Cloud.discordSignIn().then(function () { td.disabled = false; if (Cloud.user()) openTop(); }); };
        if (!signedIn) return;
        Cloud.top().then(function (rows) {
          var list = sh.querySelector('#topList'); if (!list) return;
          list.innerHTML = (rows || []).map(function (r, i) {
            var medal = ['🥇', '🥈', '🥉'][i] || (i + 1);
            return '<div class="top-row' + (r.is_me ? ' me' : '') + '"><span class="pos">' + medal + '</span>' +
              (r.avatar ? '<img class="g-avatar" alt="" referrerpolicy="no-referrer" src="' + esc(r.avatar) + '">' : '<span class="avatar">' + esc((r.name || '?').charAt(0).toUpperCase()) + '</span>') +
              '<b>' + esc(r.name || '') + '</b><span class="rk"><img src="assets/ui/star.png" alt="">' + r.stars + '</span></div>';
          }).join('') || '<p class="sheet-note">' + t('topEmpty') + '</p>';
        }, function () { var list = sh.querySelector('#topList'); if (list) list.innerHTML = '<p class="sheet-note">' + t('serverError') + '</p>'; });
      }
    });
  }

  function openExit() {
    Modal.open('<h2 class="outline">' + t('exitConfirm') + '</h2><div class="sheet-actions"><button class="btn ghost" data-close>' + t('no') + '</button><button class="btn" id="btnYesExit">' + t('yes') + '</button></div>', {
      onMount: function (sh) {
        sh.querySelector('#btnYesExit').onclick = function () {
          Modal.close();
          Music.want(false);
          try { window.close(); } catch (e) { /* ignore */ }
          setTimeout(function () { Music.want(true); toast(t('closeTab')); }, 400);
        };
      }
    });
  }

  /* ---------- mode select ---------- */
  var chosenMode = 'classic';
  function updateModeDesc() {
    var d = $('modeDesc'); if (d) d.textContent = chosenMode === 'm50' ? t('m5Desc') : chosenMode === 'cheat' ? t('cxDesc') : chosenMode === 'behim' ? t('bhDesc') : chosenMode === 'rami' ? t('rmDesc') : chosenMode === 'ouna' ? t('unDesc') : chosenMode === 'belote' ? t('blDesc') : t('md_' + chosenMode);
    var ok = $('modeOk'); if (ok) ok.disabled = chosenMode === 'online';
  }
  function selectMode(m) {
    chosenMode = m;
    document.querySelectorAll('#modeTiles .mtile').forEach(function (b) { b.classList.toggle('sel', b.dataset.mode === m); });
    updateModeDesc();
  }
  function goMode() {
    if (chosenMode === 'classic' || chosenMode === 'bot') openSolo();
    else if (chosenMode === 'friends') openFriend();
    else if (chosenMode === 'shop') Social.openShop();
    else if (chosenMode === 'm50') openM50();
    else if (chosenMode === 'cheat') openCheat();
    else if (chosenMode === 'behim') openBehim();
    else if (chosenMode === 'rami') openRami();
    else if (chosenMode === 'ouna') openOuna();
    else if (chosenMode === 'belote') openBelote();
  }

  function setLang(l) { S.lang = l; save(); I18n.set(l); refreshMenu(); GameUI.relabel(); M50UI.relabel(); CheatUI.relabel(); BehimUI.relabel(); RamiUI.relabel(); OunaUI.relabel(); BeloteUI.relabel(); }
  function setSound(on) { S.sound = on; save(); Sfx.setEnabled(on); Social.Jukebox.setMuted(!on); refreshMenu(); }

  // How to play: one tab per game (with its card picture), each game explained on its own, and the credits footer
  var RULE_TABS = [
    { id: 'classic', img: 'assets/ui/tile-chkobba.png', name: 'gChkobba' },
    { id: 'm50', img: 'assets/ui/tile-m50.png', name: 'm5Name' },
    { id: 'cheat', img: 'assets/ui/tile-cheat.png', name: 'cxName' }
  ];
  var BEHIM_ON = true, RAMI_ON = true; // both games are shown everywhere (site, itch.io, Discord, app); false hides one
  if (BEHIM_ON) RULE_TABS.push({ id: 'behim', img: 'assets/ui/tile-behim.png', name: 'bhName' });
  if (RAMI_ON) RULE_TABS.push({ id: 'rami', img: 'assets/ui/tile-rami.png', name: 'rmName' });
  /* OUNA is being tried out: Discord and the owner's own computer only (the Android app also runs on "localhost", so it is
     left out by name). To show it everywhere: OUNA_ALL = true. */
  var OUNA_ALL = true;
  var OUNA_ON = OUNA_ALL || !!window.IN_DISCORD || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()));
  /* BELOTE: tried out in the same places as OUNA. To show it everywhere: BELOTE_ALL = true. */
  var BELOTE_ALL = true;
  var BELOTE_ON = BELOTE_ALL || !!window.IN_DISCORD || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()));
  if (BELOTE_ON) RULE_TABS.push({ id: 'belote', img: 'assets/ui/tile-belote.png', name: 'blName' });
  if (OUNA_ON) RULE_TABS.push({ id: 'ouna', img: 'assets/ui/tile-ouna.png', name: 'unName' });
  var DISCORD_INVITE = 'https://discord.gg/WxdVM9mt6w';
  var DISCORD_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.5 0L8.7 3a19.6 19.6 0 0 0-4.9 1.5C.7 9.1-.2 13.6.3 18.1a19.8 19.8 0 0 0 6 3l1.3-2.1a12.7 12.7 0 0 1-2-1l.5-.4a14.1 14.1 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.6-5.2-.9-9.7-3.6-13.7zM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z"/></svg>';
  function openRules() { // the games: tap one and learn it by playing (js/tuto.js)
    var seen = Tuto.learned();
    Modal.open('<h2>' + t('howTo') + '</h2><p class="sheet-note">' + t('ttPick') + '</p>' +
      '<div class="rule-tabs tuto-tabs">' + RULE_TABS.map(function (x) {
        return '<button type="button" class="rule-tab" data-rt="' + x.id + '"><img alt="" src="' + x.img + '"><span>' + t(x.name) + '</span>' + (seen[x.id] ? '<i class="rt-ok">✓</i>' : '') + '</button>';
      }).join('') + '</div>' +
      '<div class="rule-credits"><div class="rc-by">' + t('madeBy') + ' <b>Motion Factory</b></div>' +
      '<button type="button" class="rc-discord" id="btnDiscordInvite">' + DISCORD_SVG + '<span>' + t('joinDiscord') + '</span></button></div>' +
      '<div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', {
      wide: true, cls: 'rules-sheet',
      onMount: function (sh) {
        sh.querySelectorAll('[data-rt]').forEach(function (b) { b.onclick = function () { Sfx.unlock(); Sfx.click(); Tuto.open(b.dataset.rt, openRules); }; });
        sh.querySelector('#btnDiscordInvite').onclick = function () { Sfx.click(); if (window.Cloud && Cloud.openExternal) Cloud.openExternal(DISCORD_INVITE); else window.open(DISCORD_INVITE, '_blank', 'noopener'); };
      }
    });
  }
  Tuto.onPlay = function (g) { selectMode(g); show('modes'); goMode(); }; // the end of a lesson: play that game

  /* ---------- sessions ---------- */
  var solo = null, room = null, guest = null;

  var reqCards = []; // a public room's open join requests (closed when the room ends)
  function cleanup() {
    reqCards.forEach(function (c) { c.close(); }); reqCards = [];
    stopAuto();
    var nb = $('netBar'); if (nb) nb.remove();
    GameUI.detach();
    M50UI.detach();
    CheatUI.detach();
    BehimUI.detach();
    RamiUI.detach();
    OunaUI.detach();
    BeloteUI.detach();
    Spect.stop(); Spect.reset(); // not watching any more, no eye
    Social.setRoomSkin(null); // back to my own table (a room may have shown the host's)
    if (solo) { solo.destroy(); solo = null; }
    if (room) { room.close(); room = null; }
    if (guest) { guest.close(); guest = null; }
    offlineRoom(false);
  }

  /* ---------- playing without internet (Bluetooth, js/nearby.js): Android app only ---------- */
  // no gifts, emotes, music or coins while such a room is open
  function offlineRoom(on) { window.OFFLINE_ROOM = on; document.body.classList.toggle('offline-room', on); }

  function openNearby() { Online.open('near'); }
  // the Bluetooth tab of the "Live games" window
  function nearbyPane(sh) {
    var ok = NearbyRooms.supported();
    sh.innerHTML = '<div class="bt-pane"><p class="sheet-note">' + t('btNote') + '</p>' +
      (ok ? '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="btName" maxlength="16" autocomplete="off" value="' + esc(S.name || '') + '"></div>' +
        '<div class="bt-two"><button type="button" class="bt-big host" id="btHost"><i>📱</i><b>' + t('btCreate') + '</b><small>' + t('btCreateSub') + '</small></button>' +
        '<button type="button" class="bt-big join" id="btJoin"><i>🔍</i><b>' + t('btJoin') + '</b><small>' + t('btJoinSub') + '</small></button></div>' +
        '<div class="err" id="btErr"></div>'
        : '<p class="bt-only">📱 ' + t('btOnlyApp') + '</p>') +
      '<p class="sheet-note bt-rule">' + t('btNoExtras') + '</p></div>';
        if (!ok) return;
        function go(next) {
          return function () {
            Sfx.unlock(); Sfx.click();
            var inp = sh.querySelector('#btName'), n = inp.value.trim().slice(0, 16);
            if (!n) { inp.focus(); inp.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
            S.name = n; save(); refreshMenu();
            var err = sh.querySelector('#btErr'); err.innerHTML = '<div class="spinner"></div>' + t('btPreparing');
            NearbyRooms.prepare().then(function () { if (document.body.contains(err)) next(); }, function (k) { err.textContent = t(k); });
          };
        }
        sh.querySelector('#btHost').onclick = go(nearbyCreate);
        sh.querySelector('#btJoin').onclick = go(nearbyJoin);
  }
  // 1. choose the game and the players, then the room opens
  function nearbyCreate() {
    var games = ['classic', 'm50', 'cheat'].concat(BEHIM_ON ? ['behim'] : [], RAMI_ON ? ['rami'] : [], BELOTE_ON ? ['belote'] : [], OUNA_ON ? ['ouna'] : []), g = games[0], n = 2;
    (function draw() {
      var ps = g === 'cheat' || g === 'belote' ? [4] : g === 'behim' ? [3, 4, 5] : g === 'ouna' ? [3, 4, 5, 6] : [2, 4];
      if (ps.indexOf(n) < 0) n = ps[0];
      Modal.open('<h2>' + BT_ICON + ' ' + t('btCreate') + '</h2><div class="ol-games">' + games.map(function (v) {
        return '<button type="button" class="ol-gbtn ol-v-' + v + (v === g ? ' on' : '') + '" data-g="' + v + '"><img alt="" src="assets/ui/' + Online.GAME_IMG[v] + '.png"><span>' + t(Online.GAMES[v]) + '</span></button>'; }).join('') + '</div>' +
        '<div class="field"><label>' + t('m5Players') + '</label><div class="seg">' + ps.map(function (x) { return '<button type="button" data-n="' + x + '"' + (x === n ? ' class="on"' : '') + '>' + x + '</button>'; }).join('') + '</div></div>' +
        '<div class="sheet-actions"><button class="btn green" id="btGo">' + t('btOpenRoom') + '</button><button class="btn ghost" id="btBack">' + t('back') + '</button></div>', {
        cls: 'play-sheet online-create',
        onMount: function (sh) {
          sh.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { Sfx.click(); g = b.dataset.g; draw(); }; });
          sh.querySelectorAll('[data-n]').forEach(function (b) { b.onclick = function () { Sfx.click(); n = +b.dataset.n; draw(); }; });
          sh.querySelector('#btBack').onclick = function () { Sfx.click(); openNearby(); };
          sh.querySelector('#btGo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); createRoom(null, null, g, { nearby: true, mode: n }); };
        }
      });
    })();
  }
  // 2. the rooms of the phones around, tap one to join
  function nearbyJoin() {
    var rooms = [], shown = null, busy = false;
    function row(r) {
      return '<button type="button" class="bt-room ol-v-' + r.variant + '" data-id="' + esc(r.id) + '"' + (r.same ? '' : ' disabled') + '><img alt="" src="assets/ui/' + (Online.GAME_IMG[r.variant] || 'tile-play') + '.png">' +
        '<span><b>' + esc(r.host) + '</b><small>' + (r.same ? t(Online.GAMES[r.variant] || 'play') : t('verDiff')) + '</small></span><em>' + t('btEnter') + '</em></button>';
    }
    function draw() {
      if (!shown || !document.body.contains(shown) || busy) return;
      shown.innerHTML = rooms.map(row).join('') + '<div class="bt-look"><div class="spinner"></div>' + t(rooms.length ? 'btMore' : 'btLooking') + '</div>' +
        (rooms.length ? '' : '<ol class="bt-steps"><li>' + t('btStep1') + '</li><li>' + t('btStep2') + '</li><li>' + t('btStep3') + '</li></ol>');
      shown.querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { pick(rooms.filter(function (r) { return r.id === b.dataset.id; })[0]); }; });
    }
    function pick(r) {
      if (busy || !r) return; busy = true;
      Sfx.unlock(); Sfx.click(); NearbyRooms.stopScan();
      shown.innerHTML = '<div class="bt-look"><div class="spinner"></div>' + t('btConnecting', { name: esc(r.host) }) + '</div>';
      joinRoom(r.code, function (k) { busy = false; toast(t(k)); nearbyJoin(); }, { nearby: r.id });
    }
    cleanup();
    Modal.open('<h2>' + BT_ICON + ' ' + t('btJoin') + '</h2><div class="bt-list" id="btList"></div><div class="sheet-actions"><button class="btn ghost" id="btBack">' + t('back') + '</button></div>', {
      cls: 'play-sheet bt-sheet', dismissible: false,
      onMount: function (sh) {
        shown = sh.querySelector('#btList'); draw();
        sh.querySelector('#btBack').onclick = function () { Sfx.click(); cleanup(); NearbyRooms.stop(); openNearby(); };
        NearbyRooms.scan(function (r) {
          rooms = rooms.filter(function (x) { return x.id !== r.id && (r.lost || x.code !== r.code); });
          if (!r.lost) { rooms.push(r); Sfx.click(); }
          draw();
        }).catch(function () { if (document.body.contains(shown)) shown.innerHTML = '<div class="err">' + t('btNo') + '</div>'; });
      }
    });
  }
  var BT_ICON = '<svg class="bt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7l12 10-6 5V2l6 5L6 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';

  /* a public room full of real people starts by itself after a short countdown (the start button stays for earlier) */
  var autoT = 0, autoN = 0;
  function stopAuto() { clearInterval(autoT); autoT = 0; }
  function allHuman(st) { return st.seats.length > 0 && st.seats.every(function (s) { return s.kind === 'human'; }); }
  function autoLabel() { var e = $('lobbyAuto'); if (e && autoT) e.innerHTML = t('olAutoIn', { n: '<b>' + autoN + '</b>' }); }
  function autoStart(st) {
    if (!st.isPublic || !room || !room.canStart() || !allHuman(st)) { stopAuto(); return; }
    if (!autoT) {
      var r = room; autoN = 4;
      autoT = setInterval(function () {
        if (room !== r || !r.canStart()) { stopAuto(); return; }
        autoN--;
        if (autoN > 0) { Sfx.turn(); autoLabel(); return; }
        stopAuto();
        if (Modal.isOpen()) Modal.close();
        var b = $('btnStartOnline'); if (b) b.click();
      }, 1000);
    }
    autoLabel();
  }
  // somebody came into the room: their picture pops up with a bright sound
  function joinShow(p) {
    Sfx.join();
    var old = $('joinPop'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'joinPop'; d.className = 'join-pop';
    d.innerHTML = '<div class="jp-ring">' + Online.avatar(p.name, p.av, 'jp-av') + '</div><div class="jp-txt"><b>' + esc(p.name) + '</b><span>' + t('olJoined') + '</span></div>';
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add('out'); }, 2400);
    setTimeout(function () { d.remove(); }, 2800);
  }

  // "connection lost, trying again" strip, while a room waits for the network
  function netBar(ok) {
    var b = $('netBar');
    if (ok) { if (b) { b.remove(); toast(t('netBack')); } return; }
    if (b) return;
    b = document.createElement('div'); b.id = 'netBar'; b.className = 'net-bar';
    b.innerHTML = '<i class="spinner"></i><span>' + t('netTrying') + '</span>';
    document.body.appendChild(b);
  }
  // closing the page: tell the others at once instead of leaving them waiting
  window.addEventListener('pagehide', function (e) { if (!e.persisted) { if (room) room.close(); if (guest) guest.close(); } });

  function toMenu() { cleanup(); if (Modal.isOpen()) Modal.close(); show('menu'); refreshMenu(); }

  function playerName() { return S.name || (I18n.lang === 'ar' ? 'لاعب' : 'Player'); }

  function openSolo() {
    // the Chkobba card: settings, then play against the computer or with friends (like the -50 and Cheat cards)
    var html = '<h2>' + t('gChkobba') + '</h2><p class="sheet-note">' + t('md_classic') + '</p>' +
      '<div class="field"><label>' + t('mode') + '</label>' + seg('mode', MODE_ITEMS(false), S.mode) + '</div>' +
      '<div class="field"><label>' + t('target') + '</label>' + seg('target', TARGET_ITEMS, S.target) + '</div>' +
      '<div class="field"><label>' + t('difficulty') + '</label>' + seg('level', [{ v: 'easy', l: t('easy') }, { v: 'normal', l: t('normal') }, { v: 'hard', l: t('hard') }], S.level) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="btnStartSolo">' + t('vsComputer') + '</button><button class="btn" id="btnSoloFriends">' + t('m5Friends') + '</button></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'mode', function (v) { S.mode = v; save(); });
        wireSeg(sh, 'target', function (v) { S.target = v; save(); });
        wireSeg(sh, 'level', function (v) { S.level = v; save(); });
        sh.querySelector('#btnStartSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startSolo(); };
        sh.querySelector('#btnSoloFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openFriend(); };
      }
    });
  }

  function startSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user();
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < S.mode; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: S.mode, target: S.target, seats: seats, level: S.level });
    GameUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }

  /* ---------- Chkobba -50 (separate mode) ---------- */
  var M50_PLAYERS = [{ v: 2, l: '2' }, { v: 4, l: '4' }]; // 2 or 4 players only
  function M50_RULES() { return [{ v: 'base', l: t('m5RuleBase') }, { v: 'tarbeg', l: t('m5RuleTarbeg') }]; }
  function M50_GOALS() { return [{ v: 200, l: t('m5T200') }, { v: 500, l: t('m5T500') }]; } // 500: no round limit
  function openM50() {
    var n = S.m50n === 4 ? 4 : 2;
    var html = '<h2>' + t('m5Name') + '</h2><p class="sheet-note">' + t('m5Desc') + '</p>' +
      '<div class="field"><label>' + t('m5Players') + '</label>' + seg('m50n', M50_PLAYERS, n) + '</div>' +
      '<div class="field"><label>' + t('m5Target') + '</label>' + seg('m50t', M50_GOALS(), S.m50t === 500 ? 500 : 200) + '</div>' +
      '<div class="field"><label>' + t('m5RuleLabel') + '</label>' + seg('m50rule', M50_RULES(), S.m50rule === 'tarbeg' ? 'tarbeg' : 'base') + '</div>' +
      '<div class="field"><label>' + t('difficulty') + '</label>' + seg('level', [{ v: 'easy', l: t('easy') }, { v: 'normal', l: t('normal') }, { v: 'hard', l: t('hard') }], S.level) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="m5Solo">' + t('m5Solo') + '</button><button class="btn" id="m5Friends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="m5HowTo">' + t('howTo') + '</a></p>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'm50n', function (v) { S.m50n = v; save(); });
        wireSeg(sh, 'm50rule', function (v) { S.m50rule = v; save(); });
        wireSeg(sh, 'm50t', function (v) { S.m50t = v; save(); });
        wireSeg(sh, 'level', function (v) { S.level = v; save(); });
        sh.querySelector('#m5Solo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startM50Solo(); };
        sh.querySelector('#m5Friends').onclick = function () { Sfx.unlock(); Sfx.click(); openM50Friend(); };
        sh.querySelector('#m5HowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('m50', openM50);
        };
      }
    });
  }
  function startM50Solo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user(), n = S.m50n === 4 ? 4 : 2;
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < n; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: n, seats: seats, level: S.level, engine: window.M50, rule: S.m50rule === 'tarbeg' ? 'tarbeg' : 'base', target: S.m50t === 500 ? 500 : 200 });
    M50UI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  // "or enter a room code" under the create button, the same in every game (a code opens its room whatever the game)
  function codeRowHtml() {
    return '<div class="divider">' + t('or') + '</div>' +
      '<div class="row"><input class="input code" data-code maxlength="5" autocomplete="off" spellcheck="false" placeholder="•••••" aria-label="' + t('roomCode') + '">' +
      '<button class="btn" data-join>' + t('joinRoom') + '</button></div>';
  }
  function wireCodeRow(sh, nameIn, err) {
    var codeIn = sh.querySelector('[data-code]'), btn = sh.querySelector('[data-join]');
    if (!codeIn) return; // Discord: the voice channel is the room
    codeIn.oninput = function () { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    codeIn.onkeydown = function (e) { if (e.key === 'Enter') btn.click(); };
    btn.onclick = function () {
      Sfx.unlock();
      var nm = nameIn.value.trim().slice(0, 16), code = codeIn.value.trim();
      if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
      if (code.length !== 5) { codeIn.focus(); return; }
      S.name = nm; save(); refreshMenu();
      err.innerHTML = '<div class="spinner"></div>' + t('connecting');
      joinRoom(code, function (k) { err.textContent = t(k); });
    };
  }

  // friends: create a -50 room (others join with the code as usual; the lobby tells them it is a -50 room)
  function openM50Friend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-M50'; // guaranteed separate room per voice channel from Classic & Cheat
    var html = '<h2>' + t('m5Name') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="m5Name" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="m5Create">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="m5Err"></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#m5Name');
        wireCodeRow(sh, nameIn, sh.querySelector('#m5Err'));
        sh.querySelector('#m5Create').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#m5Err').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#m5Err').textContent = t(k); }); }, 'm50'); }
          else { Modal.close(); createRoom(null, null, 'm50'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderM50Lobby(st, c) {
    if (st.isHost && room) {
      var members = st.seats.filter(function (s) { return s.kind === 'human'; }).length;
      var items = M50_PLAYERS.map(function (x) { return { v: x.v, l: x.l, disabled: x.v < members }; });
      c.innerHTML = '<div class="m5-lobby-tag">' + t('m5Name') + '</div>' +
        '<div class="field"><label>' + t('m5Players') + '</label>' + seg('m50n', items, st.mode) + '</div>' +
        '<div class="field"><label>' + t('m5Target') + '</label>' + seg('m50t', M50_GOALS(), st.target === 500 ? 500 : 200) + '</div>' +
        '<div class="field"><label>' + t('m5RuleLabel') + '</label>' + seg('m50rule', M50_RULES(), st.rule || 'base') + '</div>' +
        '<p class="sheet-note m5-rule-note">' + t(st.rule === 'tarbeg' ? 'm5RuleTarbegNote' : 'm5RuleBaseNote') + '</p>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '<div class="lobby-wait">' + t('m5BotsFill') + '</div>' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      wireSeg(c, 'm50n', function (v) { room.setMode(v); });
      wireSeg(c, 'm50rule', function (v) { room.setRule(v); });
      wireSeg(c, 'm50t', function (v) { room.setTarget(v === 500 ? 500 : 200); });
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        M50UI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="m5-lobby-tag">' + t('m5Name') + '</div><div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' +
        t('m5Players') + ': <bdi dir="ltr">' + st.mode + '</bdi> · ' + t(st.rule === 'tarbeg' ? 'm5RuleTarbeg' : 'm5RuleBase') + ' · ' + t('m5Target') + ': <bdi dir="ltr">' + (st.target === 500 ? 500 : 200) + '</bdi></small></div>';
    }
  }

  /* ---------- CHEAT / bluff (separate mode, always 4 players) ---------- */
  function openCheat() {
    var html = '<h2>' + t('cxName') + '</h2><p class="sheet-note">' + t('cxDesc') + '</p>' +
      '<div class="field"><label>' + t('difficulty') + '</label>' + seg('level', [{ v: 'easy', l: t('easy') }, { v: 'normal', l: t('normal') }, { v: 'hard', l: t('hard') }], S.level) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="cxSolo">' + t('cxSolo') + '</button><button class="btn" id="cxFriends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="cxHowTo">' + t('howTo') + '</a></p>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'level', function (v) { S.level = v; save(); });
        sh.querySelector('#cxSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startCheatSolo(); };
        sh.querySelector('#cxFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openCheatFriend(); };
        sh.querySelector('#cxHowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('cheat', openCheat);
        };
      }
    });
  }
  function startCheatSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user();
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < 4; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: 4, seats: seats, level: S.level, engine: window.Cheat });
    CheatUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  // friends: a private CHEAT room with a code (friends join with the code as usual; empty seats become computers)
  function openCheatFriend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-CX'; // guaranteed separate room per voice channel from Classic & -50
    var html = '<h2>' + t('cxName') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="cxName" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="cxCreate">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="cxErr"></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#cxName');
        wireCodeRow(sh, nameIn, sh.querySelector('#cxErr'));
        sh.querySelector('#cxCreate').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#cxErr').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#cxErr').textContent = t(k); }); }, 'cheat'); }
          else { Modal.close(); createRoom(null, null, 'cheat'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderCheatLobby(st, c) {
    if (st.isHost && room) {
      c.innerHTML = '<div class="m5-lobby-tag cx-tag">' + t('cxName') + '</div>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '<div class="lobby-wait">' + t('m5BotsFill') + '</div>' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        CheatUI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="m5-lobby-tag cx-tag">' + t('cxName') + '</div><div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '</div>';
    }
  }

  /* ---------- RAMI (رامي): 2 or 4 players, 71 points to open ---------- */
  var RM_PLAYERS = [{ v: 2, l: '2' }, { v: 4, l: '4' }];
  function ramiN() { return S.rmn === 2 ? 2 : 4; }
  function openRami() {
    Modal.open('<h2>' + t('rmName') + '</h2><p class="sheet-note">' + t('rmDesc') + '</p>' +
      '<div class="field"><label>' + t('m5Players') + '</label>' + seg('rmn', RM_PLAYERS, ramiN()) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="rmSolo">' + t('vsComputer') + '</button><button class="btn" id="rmFriends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="rmHowTo">' + t('howTo') + '</a></p>', { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'rmn', function (v) { S.rmn = v; save(); });
        sh.querySelector('#rmSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startRamiSolo(); };
        sh.querySelector('#rmFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openRamiFriend(); };
        sh.querySelector('#rmHowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('rami', openRami);
        };
      }
    });
  }
  function startRamiSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; }), me = window.Cloud && Cloud.user && Cloud.user(), n = ramiN();
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < n; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: n, seats: seats, level: S.level, engine: window.Rami });
    RamiUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  function openRamiFriend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-RM'; // its own room per voice channel, apart from the other games
    Modal.open('<h2>' + t('rmName') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="rmNameIn" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="rmCreate">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="rmErr"></div>', { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#rmNameIn');
        wireCodeRow(sh, nameIn, sh.querySelector('#rmErr'));
        sh.querySelector('#rmCreate').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#rmErr').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#rmErr').textContent = t(k); }); }, 'rami'); }
          else { Modal.close(); createRoom(null, null, 'rami'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderRamiLobby(st, c) {
    var tag = '<div class="m5-lobby-tag rm-tag">' + t('rmName') + '</div>';
    if (!(st.isHost && room)) {
      c.innerHTML = tag + '<div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' + t('m5Players') + ': <bdi dir="ltr">' + st.mode + '</bdi></small></div>';
      return;
    }
    var members = st.seats.filter(function (s) { return s.kind === 'human'; }).length, ok = room.canStart();
    c.innerHTML = tag + '<div class="field"><label>' + t('m5Players') + '</label>' + seg('rmn', RM_PLAYERS.map(function (x) { return { v: x.v, l: x.l, disabled: x.v < members }; }), st.mode) + '</div>' +
      '<button class="btn green wide" id="btnStartOnline"' + (ok ? '' : ' disabled') + '>' + t('start') + '</button><div class="lobby-wait">' + t(ok ? 'm5BotsFill' : 'needFriend') + '</div>';
    wireSeg(c, 'rmn', function (v) { room.setMode(v); });
    c.querySelector('#btnStartOnline').onclick = function () {
      Sfx.unlock(); Sfx.click();
      var game = room.startGame(S.level);
      if (!game) return;
      RamiUI.attach(game, { canNext: true, onLeave: toMenu });
      show('game');
      game.start();
    };
  }

  /* ---------- BEHIM (بهيم): 3 to 5 players, draw from the player on your right, the last with the King of hearts loses ---------- */
  var BH_PLAYERS = [{ v: 3, l: '3' }, { v: 4, l: '4' }, { v: 5, l: '5' }];
  function openBehim() {
    var n = S.bhn >= 3 && S.bhn <= 5 ? S.bhn : 4;
    var html = '<h2>' + t('bhName') + '</h2><p class="sheet-note">' + t('bhDesc') + '</p>' +
      '<div class="field"><label>' + t('m5Players') + '</label>' + seg('bhn', BH_PLAYERS, n) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="bhSolo">' + t('vsComputer') + '</button><button class="btn" id="bhFriends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="bhHowTo">' + t('howTo') + '</a></p>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'bhn', function (v) { S.bhn = v; save(); });
        sh.querySelector('#bhSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startBehimSolo(); };
        sh.querySelector('#bhFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openBehimFriend(); };
        sh.querySelector('#bhHowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('behim', openBehim);
        };
      }
    });
  }
  function startBehimSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user(), n = S.bhn >= 3 && S.bhn <= 5 ? S.bhn : 4;
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < n; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: n, seats: seats, level: S.level, engine: window.Behim });
    BehimUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  function openBehimFriend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-BH'; // its own room per voice channel, apart from the other games
    var html = '<h2>' + t('bhName') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="bhNameIn" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="bhCreate">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="bhErr"></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#bhNameIn');
        wireCodeRow(sh, nameIn, sh.querySelector('#bhErr'));
        sh.querySelector('#bhCreate').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#bhErr').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#bhErr').textContent = t(k); }); }, 'behim'); }
          else { Modal.close(); createRoom(null, null, 'behim'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderBehimLobby(st, c) {
    if (st.isHost && room) {
      var members = st.seats.filter(function (s) { return s.kind === 'human'; }).length;
      var items = BH_PLAYERS.map(function (x) { return { v: x.v, l: x.l, disabled: x.v < members }; });
      c.innerHTML = '<div class="m5-lobby-tag bh-tag">' + t('bhName') + '</div>' +
        '<div class="field"><label>' + t('m5Players') + '</label>' + seg('bhn', items, st.mode) + '</div>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '<div class="lobby-wait">' + t('m5BotsFill') + '</div>' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      wireSeg(c, 'bhn', function (v) { room.setMode(v); });
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        BehimUI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="m5-lobby-tag bh-tag">' + t('bhName') + '</div><div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' + t('m5Players') + ': <bdi dir="ltr">' + st.mode + '</bdi></small></div>';
    }
  }

  /* ---------- OUNA (أونا) ---------- */
  var UN_PLAYERS = [{ v: 3, l: '3' }, { v: 4, l: '4' }, { v: 5, l: '5' }, { v: 6, l: '6' }];
  function openOuna() {
    var n = S.unn >= 3 && S.unn <= 6 ? S.unn : 4;
    var html = '<h2>' + t('unName') + '</h2><p class="sheet-note">' + t('unDesc') + '</p>' +
      '<div class="field"><label>' + t('m5Players') + '</label>' + seg('unn', UN_PLAYERS, n) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="unSolo">' + t('vsComputer') + '</button><button class="btn" id="unFriends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="unHowTo">' + t('howTo') + '</a></p>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'unn', function (v) { S.unn = v; save(); });
        sh.querySelector('#unSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startOunaSolo(); };
        sh.querySelector('#unFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openOunaFriend(); };
        sh.querySelector('#unHowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('ouna', openOuna);
        };
      }
    });
  }
  function startOunaSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user(), n = S.unn >= 3 && S.unn <= 6 ? S.unn : 4;
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < n; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: n, seats: seats, level: S.level, engine: window.Ouna });
    OunaUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  function openOunaFriend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-ON'; // its own room per voice channel, apart from the other games
    var html = '<h2>' + t('unName') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="unNameIn" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="unCreate">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="unErr"></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#unNameIn');
        wireCodeRow(sh, nameIn, sh.querySelector('#unErr'));
        sh.querySelector('#unCreate').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#unErr').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#unErr').textContent = t(k); }); }, 'ouna'); }
          else { Modal.close(); createRoom(null, null, 'ouna'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderOunaLobby(st, c) {
    if (st.isHost && room) {
      var members = st.seats.filter(function (s) { return s.kind === 'human'; }).length;
      var items = UN_PLAYERS.map(function (x) { return { v: x.v, l: x.l, disabled: x.v < members }; });
      c.innerHTML = '<div class="m5-lobby-tag un-tag">' + t('unName') + '</div>' +
        '<div class="field"><label>' + t('m5Players') + '</label>' + seg('unn', items, st.mode) + '</div>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '<div class="lobby-wait">' + t('m5BotsFill') + '</div>' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      wireSeg(c, 'unn', function (v) { room.setMode(v); });
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        OunaUI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="m5-lobby-tag un-tag">' + t('unName') + '</div><div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' + t('m5Players') + ': <bdi dir="ltr">' + st.mode + '</bdi></small></div>';
    }
  }

  /* ---------- BELOTE (بيلوت), always 4 players in two teams ---------- */
  function BL_GOALS() { return [{ v: 501, l: '501' }, { v: 1001, l: '1001' }]; }
  function BL_RULES() { return [{ v: 'coinche', l: t('blRuleCo') }, { v: 'classic', l: t('blRuleCl') }]; }
  function openBelote() {
    var html = '<h2>' + t('blName') + '</h2><p class="sheet-note">' + t('blDesc') + '</p>' +
      '<div class="field"><label>' + t('blRuleLabel') + '</label>' + seg('blr', BL_RULES(), S.blr === 'classic' ? 'classic' : 'coinche') + '</div>' +
      '<div class="field"><label>' + t('m5Target') + '</label>' + seg('blt', BL_GOALS(), S.blt === 1001 ? 1001 : 501) + '</div>' +
      '<div class="field"><label>' + t('difficulty') + '</label>' + seg('level', [{ v: 'easy', l: t('easy') }, { v: 'normal', l: t('normal') }, { v: 'hard', l: t('hard') }], S.level) + '</div>' +
      '<div class="sheet-actions"><button class="btn green" id="blSolo">' + t('vsComputer') + '</button><button class="btn" id="blFriends">' + t('m5Friends') + '</button></div>' +
      '<p class="sheet-note"><a href="#" id="blHowTo">' + t('howTo') + '</a></p>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        wireSeg(sh, 'blr', function (v) { S.blr = v === 'classic' ? 'classic' : 'coinche'; save(); });
        wireSeg(sh, 'blt', function (v) { S.blt = v === 1001 ? 1001 : 501; save(); });
        wireSeg(sh, 'level', function (v) { S.level = v; save(); });
        sh.querySelector('#blSolo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); startBeloteSolo(); };
        sh.querySelector('#blFriends').onclick = function () { Sfx.unlock(); Sfx.click(); openBeloteFriend(); };
        sh.querySelector('#blHowTo').onclick = function (e) {
          e.preventDefault();
          Sfx.click(); Tuto.open('belote', openBelote);
        };
      }
    });
  }
  function startBeloteSolo() {
    cleanup();
    var names = BOT_NAMES.slice().sort(function () { return Math.random() - .5; });
    var me = window.Cloud && Cloud.user && Cloud.user(), n = 4;
    var seats = [{ name: playerName(), kind: 'local', uid: (window.Cloud && Cloud.uid()) || null, av: (me && me.avatar) || '' }];
    for (var i = 1; i < n; i++) seats.push({ name: names[i], kind: 'bot' });
    solo = new Session.HostGame({ mode: n, seats: seats, level: S.level, engine: window.Belote, rule: S.blr === 'classic' ? 'classic' : 'coinche', target: S.blt === 1001 ? 1001 : 501 });
    BeloteUI.attach(solo, { canNext: true, onLeave: toMenu });
    show('game');
    solo.start();
  }
  function openBeloteFriend() {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    if (dcode) dcode = dcode + '-BL'; // its own room per voice channel, apart from the other games
    var html = '<h2>' + t('blName') + ' · ' + t('m5Friends') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="blNameIn" maxlength="16" value="' + esc(S.name) + '"></div>' +
      '<button class="btn green wide" id="blCreate">' + (dcode ? '🎧 ' + t('playChannel') : t('createRoom')) + '</button>' +
      (dcode ? '' : codeRowHtml()) + '<div class="err" id="blErr"></div>';
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#blNameIn');
        wireCodeRow(sh, nameIn, sh.querySelector('#blErr'));
        sh.querySelector('#blCreate').onclick = function () {
          Sfx.unlock();
          var nm = nameIn.value.trim().slice(0, 16);
          if (!nm) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return; }
          S.name = nm; save(); refreshMenu();
          if (dcode) { sh.querySelector('#blErr').innerHTML = '<div class="spinner"></div>' + t('connecting'); createRoom(dcode, function () { joinRoom(dcode, function (k) { sh.querySelector('#blErr').textContent = t(k); }); }, 'belote'); }
          else { Modal.close(); createRoom(null, null, 'belote'); }
        };
        if (!S.name) nameIn.focus();
      }
    });
  }
  function renderBeloteLobby(st, c) {
    if (st.isHost && room) {
      c.innerHTML = '<div class="m5-lobby-tag bl-tag">' + t('blName') + '</div>' +
        '<p class="sheet-note">' + t('blTeams') + '</p><div class="field"><label>' + t('blRuleLabel') + '</label>' + seg('blr', BL_RULES(), st.rule === 'classic' ? 'classic' : 'coinche') + '</div><div class="field"><label>' + t('m5Target') + '</label>' + seg('blt', BL_GOALS(), st.target === 1001 ? 1001 : 501) + '</div>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '<div class="lobby-wait">' + t('m5BotsFill') + '</div>' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      wireSeg(c, 'blr', function (v) { room.setRule(v); });
      wireSeg(c, 'blt', function (v) { room.setTarget(v === 1001 ? 1001 : 501); });
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        BeloteUI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="m5-lobby-tag bl-tag">' + t('blName') + '</div><div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' + t('blTeams') + '<br><b>' + t(st.rule === 'classic' ? 'blRuleCl' : 'blRuleCo') + '</b><br>' + t('m5Target') + ': <bdi dir="ltr">' + (st.target === 1001 ? 1001 : 501) + '</bdi></small></div>';
    }
  }

  // Discord Activity: everyone in the same voice channel shares Discord's instance_id → same room code.
  function discordRoomCode() {
    var m = /[?&]instance_id=([^&]+)/.exec(location.search);
    if (!m) return null;
    var id = decodeURIComponent(m[1]), h = 2166136261, chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', out = '';
    for (var i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    for (var k = 0; k < 5; k++) { out += chars[h % chars.length]; h = Math.floor(h / chars.length) ^ (k * 2654435761 >>> 0); h >>>= 0; }
    return out;
  }

  function openFriend(prefill) {
    var dcode = window.IN_DISCORD ? discordRoomCode() : null;
    var html = '<h2>' + t('withFriend') + '</h2>' +
      '<div class="field"><label>' + t('yourName') + '</label><input class="input" id="frName" maxlength="16" value="' + esc(S.name) + '"></div>' +
      (dcode ? '<button class="btn green wide" id="btnChannel">🎧 ' + t('playChannel') + '</button><p class="sheet-note" style="margin-top:10px">' + t('playChannelNote') + '</p>' +
        '<div class="err" id="frErr"></div>' : '') +
      (dcode ? '' : '<button class="btn green wide" id="btnCreate">' + t('createRoom') + '</button>') +
      (dcode ? '' : '<div class="divider">' + t('or') + '</div>' +
      '<div class="row"><input class="input code" id="frCode" maxlength="5" autocomplete="off" spellcheck="false" placeholder="•••••" value="' + esc(prefill || '') + '">' +
      '<button class="btn" id="btnJoin">' + t('joinRoom') + '</button></div>' +
      '<div class="err" id="frErr"></div>');
    Modal.open(html, { cls: 'play-sheet',
      onMount: function (sh) {
        var nameIn = sh.querySelector('#frName'), codeIn = sh.querySelector('#frCode'), err = sh.querySelector('#frErr');
        function takeName() {
          var n = nameIn.value.trim().slice(0, 16);
          if (!n) { nameIn.focus(); nameIn.style.boxShadow = 'inset 0 0 0 2px #ee5a3f'; return false; }
          S.name = n; save(); refreshMenu(); return true;
        }
        if (dcode) {
          // first player of the voice channel becomes the host; the next ones join that room
          sh.querySelector('#btnChannel').onclick = function () {
            Sfx.unlock(); if (!takeName()) return;
            err.innerHTML = '<div class="spinner"></div>' + t('connecting');
            createRoom(dcode, function () { joinRoom(dcode, function (k) { err.textContent = t(k); }); });
          };
          if (!S.name) nameIn.focus();
          return;
        }
        codeIn.oninput = function () { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
        sh.querySelector('#btnCreate').onclick = function () { Sfx.unlock(); if (!takeName()) return; Modal.close(); createRoom(); };
        sh.querySelector('#btnJoin').onclick = function () {
          Sfx.unlock();
          if (!takeName()) return;
          var code = codeIn.value.trim();
          if (code.length !== 5) { codeIn.focus(); return; }
          err.innerHTML = '<div class="spinner"></div>' + t('connecting');
          joinRoom(code, function (msgKey) { err.textContent = t(msgKey); });
        };
        if (!S.name) nameIn.focus(); else if (prefill) sh.querySelector('#btnJoin').focus();
      }
    });
  }

  function needPeer() {
    if (!window.Session || !Session.isAvailable()) { toast(t('netError')); return false; }
    return true;
  }

  // fixedCode + onTaken: Discord voice-channel room — if someone already hosts it, onTaken() joins instead.
  function createRoom(fixedCode, onTaken, variant, opts) {
    var near = !!(opts && opts.nearby);
    if (!near && !needPeer()) return;
    cleanup();
    if (near) offlineRoom(true);
    var r = room = new Session.HostRoom(playerName(), fixedCode, variant, opts);
    // public room: somebody asks to come in, I let them in or not
    r.on('request', function (req) {
      var card = Online.requestCard(req, function () { if (room === r) r.accept(req.id); }, function () { if (room === r) r.reject(req.id); });
      reqCards.push(card);
    });
    // first public room while the list was empty → phones with the app get one notification (the server limits it too)
    r.on('firstPublic', function (info) { if ((info.variant === 'ouna' && !OUNA_ALL) || (info.variant === 'belote' && !BELOTE_ALL)) return; /* phones cannot open this game yet */ if (window.Cloud && Cloud.fn) Cloud.fn('notify-room', info).catch(function () { /* no notification, the room still works */ }); });
    $('lobbyCode').textContent = '·····';
    function enterLobby() {
      if (Modal.isOpen()) Modal.close();
      renderLobby({ variant: r.variant, mode: r.mode, target: r.target, rule: r.rule, seats: r.seatList(), mySeat: 0, isHost: true, isPublic: r.isPublic });
      show('lobby');
    }
    if (!fixedCode) enterLobby();
    r.on('taken', function () { if (room === r) room = null; if (onTaken) onTaken(); });
    r.on('ready', function (code) { if (fixedCode) enterLobby(); $('lobbyCode').textContent = code.split('-')[0]; });
    r.on('lobby', function (st) { renderLobby(st); autoStart(st); });
    r.on('joined', joinShow);
    r.on('net', function (ok) { if (room === r) netBar(ok); });
    r.on('error', function (err) { if (window.chkLog) window.chkLog('createRoom err: ' + (err && (err.message || err.type) || err)); toast(t(near ? 'btNo' : 'netError')); toMenu(); });
  }

  function joinRoom(code, onErr, opts) {
    var near = !!(opts && opts.nearby);
    if (!near && !needPeer()) return;
    cleanup();
    if (near) offlineRoom(true);
    var g = guest = new Session.GuestGame(code, playerName(), opts);
    // public room: wait until the host lets me in
    g.on('waitOk', function () {
      if (guest !== g) return;
      show('menu');
      Modal.open('<h2>🌐 ' + t('olWaitTitle') + '</h2><div class="lobby-wait"><div class="spinner"></div>' + t('olWaitApproval') + '</div><div class="sheet-actions"><button class="btn ghost" id="olCancelJoin">' + t('cancel') + '</button></div>', {
        dismissible: false, onMount: function (sh) { sh.querySelector('#olCancelJoin').onclick = function () { Sfx.click(); toMenu(); }; }
      });
    });
    var attached = false;
    /* spectators: the room is full or already playing — watch the match through a chosen player's eyes */
    var eye = !!(opts && opts.watch); // came through the eye of a running public match: straight to the host's view
    var spect = { on: false, list: [], seat: -1, reattach: false };
    function waitSheet(key) {
      Modal.open('<h2>👁 ' + t('spectate') + '</h2><div class="lobby-wait"><div class="spinner"></div>' + t(key) + '</div>' +
        '<div class="sheet-actions"><button class="btn ghost" id="btnNoWatch">' + t('menu') + '</button></div>', {
        dismissible: false, onMount: function (sh) { sh.querySelector('#btnNoWatch').onclick = function () { Sfx.click(); toMenu(); }; }
      });
    }
    function choosePlayer() {
      Spect.pick(t('specWho'), spect.list, function (seat) { spect.seat = seat; spect.on = true; spect.reattach = true; g.spectate(seat); });
    }
    function giftAnyone() {
      Spect.pick(t('specGiftWho'), spect.list.map(function (p) { return { seat: p.seat, name: p.name, av: p.av, human: true }; }), function (seat) {
        var p = spect.list.filter(function (x) { return x.seat === seat; })[0] || {};
        Social.openGiftPicker(p.name || '', function (gift) { g.localGift(seat, gift); }, p.uid || null);
      });
    }
    if (eye) { show('menu'); waitSheet('specWaiting'); }
    g.on('joined', function (p) { if (guest === g) joinShow(p); });
    g.on('net', function (ok) { if (guest === g) netBar(ok); });
    g.on('canWatch', function () {
      if (guest !== g) return;
      show('menu');
      if (eye) { g.watchMatch(); waitSheet('specWaiting'); return; }
      Modal.open('<h2>' + t('specFullTitle') + '</h2><p class="sheet-note">' + t('specFullNote') + '</p>' +
        '<div class="sheet-actions"><button class="btn green" id="btnWatch">👁 ' + t('spectate') + '</button><button class="btn ghost" id="btnNoWatch">' + t('menu') + '</button></div>', {
        dismissible: false,
        onMount: function (sh) {
          sh.querySelector('#btnWatch').onclick = function () { Sfx.unlock(); Sfx.click(); g.watchMatch(); waitSheet('specWaiting'); };
          sh.querySelector('#btnNoWatch').onclick = function () { Sfx.click(); toMenu(); };
        }
      });
    });
    g.on('watchWait', function () { if (guest === g) waitSheet('specWaitStart'); });
    g.on('watchList', function (list) { if (guest !== g) return; spect.list = list; if (spect.on) return;
      if (eye) { spect.seat = 0; spect.on = true; spect.reattach = true; g.spectate(0); } else choosePlayer(); });
    g.on('lobby', function (st) {
      if (Modal.isOpen() && !Modal.isResult()) Modal.close();
      $('lobbyCode').textContent = String(st.code || code).split('-')[0];
      if (st.skin) Social.setRoomSkin(st.skin); // load the host's table now, not when the first move arrives
      st.isHost = false;
      renderLobby(st);
      show('lobby');
    });
    g.on('view', function (v) {
      var m50 = v && v.variant === 'm50', cheat = v && v.variant === 'cheat', behim = v && v.variant === 'behim', rami = v && v.variant === 'rami', ouna = v && v.variant === 'ouna', belote = v && v.variant === 'belote';
      // a spectator switched player: start the screen again from that player's view
      if (spect.reattach) { spect.reattach = false; attached = false; GameUI.detach(); M50UI.detach(); CheatUI.detach(); BehimUI.detach(); RamiUI.detach(); OunaUI.detach(); BeloteUI.detach(); }
      if (!attached) {
        attached = true;
        if (spect.on) { var who = spect.list.filter(function (x) { return x.seat === spect.seat; })[0]; Spect.start(who ? who.name : '', choosePlayer, giftAnyone); }
        if (Modal.isOpen()) Modal.close();
        if (belote) { BeloteUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else if (ouna) { OunaUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else if (rami) { RamiUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else if (behim) { BehimUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else if (cheat) { CheatUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else if (m50) { M50UI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
        else { GameUI.attach(g, { canNext: false, views: false, onLeave: toMenu }); show('game'); }
      }
      if (belote) BeloteUI.push(v); else if (ouna) OunaUI.push(v); else if (rami) RamiUI.push(v); else if (behim) BehimUI.push(v); else if (cheat) CheatUI.push(v); else if (m50) M50UI.push(v); else GameUI.push(v);
    });
    g.on('error', function (key) {
      if (guest !== g) return;
      cleanup();
      if (onErr && Modal.isOpen()) onErr(key); else { toast(t(key)); toMenu(); }
    });
    g.on('hostLeft', function () {
      if (guest !== g) return;
      cleanup();
      show('menu');
      Modal.open('<h2>' + t('hostLeft') + '</h2><div class="sheet-actions"><button class="btn green" data-close>' + t('menu') + '</button></div>', { dismissible: false });
    });
  }

  function renderLobby(st) {
    var seats = st.seats.map(function (s, i) {
      var me = i === st.mySeat;
      var letter = s.kind === 'human' ? esc((s.name || '?').charAt(0).toUpperCase()) : s.kind === 'bot' ? '🤖' : '?';
      var sub = s.kind === 'empty' ? t('waiting') : s.kind === 'bot' ? t('bot') : (me ? t('you') : '') + (i === 0 ? (me ? ' · ' : '') + t('host') : '');
      var pic = s.kind === 'human' ? Online.avatarUrl(s.av) : '';
      if (pic) letter = '<img alt="" referrerpolicy="no-referrer" src="' + esc(pic) + '">';
      var name = s.kind === 'human' ? esc(s.name) : s.kind === 'bot' ? t('bot') : '—';
      return '<div class="lobby-seat ' + ((st.mode === 4 && st.variant === 'classic') || st.variant === 'belote' ? 'team' + (i % 2) : '') + '">' +
        '<span class="avatar' + (s.kind === 'empty' ? ' empty' : '') + '">' + letter + '</span>' +
        '<span class="who"><b>' + name + '</b><small>' + sub + '</small></span></div>';
    });
    // show partners side by side in 2v2: seats 0 & 2 on one row, 1 & 3 on the other
    var order = st.variant === 'belote' ? [0, 2, 1, 3] : st.variant !== 'classic' ? st.seats.map(function (s, i) { return i; }) : st.mode === 4 ? [0, 2, 1, 3] : [0, 1];
    $('lobbySeats').innerHTML = order.map(function (i) { return seats[i]; }).join('');

    var c = $('lobbyControls');
    if (st.variant === 'm50') { renderM50Lobby(st, c); return lobbyExtras(st, c); }
    if (st.variant === 'cheat') { renderCheatLobby(st, c); return lobbyExtras(st, c); }
    if (st.variant === 'rami') { renderRamiLobby(st, c); return lobbyExtras(st, c); }
    if (st.variant === 'belote') { renderBeloteLobby(st, c); return lobbyExtras(st, c); }
    if (st.variant === 'ouna') { renderOunaLobby(st, c); return lobbyExtras(st, c); }
    if (st.variant === 'behim') { renderBehimLobby(st, c); return lobbyExtras(st, c); }
    if (st.isHost && room) {
      c.innerHTML =
        '<div class="field"><label>' + t('mode') + '</label>' + seg('mode', MODE_ITEMS(!room.canSet1v1()), st.mode) + '</div>' +
        '<div class="field"><label>' + t('target') + '</label>' + seg('target', TARGET_ITEMS, st.target) + '</div>' +
        '<button class="btn green wide" id="btnStartOnline"' + (room.canStart() ? '' : ' disabled') + '>' + t('start') + '</button>' +
        (room.canStart() ? '' : '<div class="lobby-wait">' + t('needFriend') + '</div>');
      wireSeg(c, 'mode', function (v) { room.setMode(v); });
      wireSeg(c, 'target', function (v) { room.setTarget(v); });
      c.querySelector('#btnStartOnline').onclick = function () {
        Sfx.unlock(); Sfx.click();
        var game = room.startGame(S.level);
        if (!game) return;
        GameUI.attach(game, { canNext: true, onLeave: toMenu });
        show('game');
        game.start();
      };
    } else {
      c.innerHTML = '<div class="lobby-wait"><div class="spinner"></div>' + t('waitHost') + '<br><small>' +
        '<bdi dir="ltr">' + (st.mode === 4 ? '2 vs 2' : '1 vs 1') + ' · ' + st.target + '</bdi></small></div>';
    }
    lobbyExtras(st, c);
  }
  // public-room tag, and the host's "invite friends" button next to the room code
  function lobbyExtras(st, c) {
    if (st.isPublic) c.insertAdjacentHTML('afterbegin', '<div class="ol-pubtag">🌐 ' + t('olPublicRoom') + '</div>');
    if (st.isPublic && allHuman(st)) c.insertAdjacentHTML('beforeend', '<div class="ol-auto" id="lobbyAuto">' + t('olAutoSoon') + '</div>');
    $('nearHint').innerHTML = window.OFFLINE_ROOM ? (st.isHost ? '<b>' + BT_ICON + ' ' + t('btVisible', { name: esc(playerName()) }) + '</b><span>' + t('btTell') + '</span>' : '<b>' + BT_ICON + ' ' + t('btConnected') + '</b><span>' + t('btStay') + '</span>') : '';
    $('btnInviteFriend').hidden = !(st.isHost && room); // only the host can let friends straight in
  }

  function copyText(txt) {
    function done() { toast(t('copied')); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      ta.remove();
    }
  }

  /* ---------- boot ---------- */
  function fillIcons() {
    document.querySelectorAll('[data-icon]').forEach(function (el) { if (ICONS[el.dataset.icon]) el.innerHTML = ICONS[el.dataset.icon]; });
  }

  function boot() {
    load();
    Cards.preload();
    I18n.set(S.lang);
    Sfx.setEnabled(S.sound);
    Social.Jukebox.setMuted(!S.sound);
    applyVolumes();
    Music.want(true);
    document.addEventListener('pointerdown', function () { Sfx.unlock(); }, { once: true });
    fillIcons();
    buildMenuBg();
    refreshMenu();
    GameUI.init();
    Social.applyTable();
    if (Social.Jukebox.off && Social.Jukebox.off()) document.documentElement.classList.add('in-app'); // Android app: no YouTube music
    if (window.IN_DISCORD) { document.documentElement.classList.add('in-discord'); } // no YouTube jukebox / external links inside Discord
    // Motion Factory account (Supabase + Google). Does nothing if config.js has no keys.
    if (window.Cloud) {
      Cloud.onChange(function () { refreshAccount(); refreshMenu(); });
      Cloud.init();
      Online.init(); // friends, invitations, who is online
      if (window.IN_DISCORD) setTimeout(function () { Online.liveInvite(); }, 3000); // "there are matches you can join"
      if (window.Push) Push.init(); // Android app: "live games" phone notifications
      var lp = $('loginPill');
      if (lp) lp.onclick = function () { Sfx.unlock(); Sfx.click(); Cloud.signIn().catch(loginError); };
    }
    refreshAccount(); // fills the profile tab (picture or silhouette) even without an account system
    if (window.Cloud && Cloud.enabled) {
      // shop items / prices from the dashboard
      Cloud.catalog().then(Social.addCatalog).catch(function () { /* keep the built-in shop */ });
      // dashboard messages: on start, after signing in, and every 2 minutes
      setTimeout(checkNotices, 2500);
      setInterval(checkNotices, 120000);
      Cloud.onChange(function () { setTimeout(checkNotices, 1500); });
    }
    if (!BEHIM_ON && $('tileBehim')) $('tileBehim').remove();
    if (!BELOTE_ON && $('tileBelote')) $('tileBelote').remove();
    if (!OUNA_ON && $('tileOuna')) $('tileOuna').remove();
    if (!RAMI_ON && $('tileRami')) $('tileRami').remove();
    selectMode('classic');

    function tap(id, fn) { $(id).onclick = function () { Sfx.unlock(); Sfx.click(); fn(); }; }
    tap('tilePlay', function () { selectMode(chosenMode); show('modes'); });
    tap('tileRules', openRules);
    tap('tileMissions', Social.openMissions);
    tap('tileShop', Social.openShop);
    tap('btnCoins', Social.openShop);
    tap('tileOnline', function () { Online.open(); });
    tap('btnSettings', openSettings);
    tap('btnProfile', openProfile);
    tap('btnStars', openProfile);
    tap('btnDaily', Social.openDaily);
    tap('btnTop', openTop);
    tap('modesBack', function () { show('menu'); });
    tap('modeOk', goMode);
    document.querySelectorAll('#modeTiles .mtile').forEach(function (b) {
      b.onclick = function () {
        Sfx.unlock(); Sfx.click();
        if (b.classList.contains('sel') && b.dataset.mode !== 'online') goMode(); else selectMode(b.dataset.mode);
      };
    });
    $('btnLang').onclick = function () { setLang(I18n.lang === 'ar' ? 'en' : 'ar'); updateModeDesc(); Sfx.click(); };
    $('btnSoundGame').onclick = function () { Sfx.unlock(); setSound(!S.sound); Sfx.click(); };
    $('lobbyBack').onclick = function () { Sfx.click(); toMenu(); };
    $('btnCopyCode').onclick = function () { var c = $('lobbyCode').textContent; if (c.indexOf('·') < 0) copyText(c); };
    $('btnInviteFriend').onclick = function () {
      if (!room || $('lobbyCode').textContent.indexOf('·') >= 0) return; // the room is not open yet
      Sfx.click();
      if (Online.canInvite()) Online.openInvite(room); else toast('🔒 ' + t('fNeedLogin'));
    };
    $('btnLeave').onclick = function () {
      Sfx.click();
      Modal.open('<h2>' + t('leaveConfirm') + '</h2><div class="sheet-actions"><button class="btn ghost" data-close>' + t('no') + '</button><button class="btn" id="btnYesLeave">' + t('yes') + '</button></div>', {
        onMount: function (sh) { sh.querySelector('#btnYesLeave').onclick = function () { Modal.close(); toMenu(); }; }
      });
    };
    $('modal').addEventListener('click', function (e) {
      if (e.target === $('modal') && modalState.dismissible !== false) Modal.close();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && Modal.isOpen() && modalState.dismissible !== false) Modal.close(); });

    var m = /[?&]room=([A-Za-z0-9]{5})/.exec(location.search);
    if (m) openFriend(m[1].toUpperCase());
  }

  window.App = { nearbyPane: nearbyPane, btIcon: BT_ICON, toast: toast, show: show, openSettings: function () { openSettings(); }, checkNotices: checkNotices,
    behimOn: BEHIM_ON, ramiOn: RAMI_ON, ounaOn: OUNA_ON, beloteOn: BELOTE_ON,
    signIn: function () { if (window.IN_DISCORD) Cloud.discordSignIn(); else Cloud.signIn().catch(loginError); },
    // Online window: create a public room / ask to join one / join a friend's room from an invitation
    createPublic: function (variant, mode) { var n = Online.openCount(); Online.stopRooms(); createRoom(null, null, variant, { public: true, mode: mode, others: n }); },
    watchPublic: function (code) { joinRoom(code, null, { watch: true }); },
    joinPublic: function (code) { joinRoom(code); },
    joinInvite: function (code, token) { joinRoom(code, null, { token: token }); }
  };
  document.addEventListener('DOMContentLoaded', boot);
})();
