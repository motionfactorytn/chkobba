/* ONLINE: public rooms, friends, invitations, block & report.
   - Public rooms: every open public room is one presence entry on the Realtime channel "chkobba-public" (session.js
     publishes it); this window only listens to that channel, so the list is live and a room vanishes with its host.
   - Friends: stored on the server (supabase/online.sql). Who is online: presence on "chkobba-online" (signed-in players).
   - Messages between players (friend request, invitation): a broadcast on the receiver's own channel "chkobba-inbox-<id>".
   - Block: the server drops the friendship; here we also ignore their invitations / requests / public rooms / join requests.
   Everything keeps the game's look: same sheets, buttons and game colours as the mode cards. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var GAMES = { classic: 'gChkobba', m50: 'm5Name', cheat: 'cxName', behim: 'bhName', rami: 'rmName', ouna: 'unName', belote: 'blName' };
  var GAME_IMG = { classic: 'tile-chkobba', m50: 'tile-m50', cheat: 'tile-cheat', behim: 'tile-behim', rami: 'tile-rami', ouna: 'tile-ouna', belote: 'tile-belote' };

  var me = null;                    // { uid, name, av } when signed in
  var friends = [], blocked = {}, myCode = '', onlineUids = {}, invites = [], rooms = [];
  var inboxCh = null, onlineCh = null, pubCh = null, sheet = null, tab = 'rooms';

  function signedIn() { return !!(window.Cloud && Cloud.user && Cloud.user()); }
  function rt() { return window.Session && Session.rt ? Session.rt() : null; }
  function call(name, args) { return Cloud.call(name, args || {}); }
  function img(u) { return window.Cloud && Cloud.img ? Cloud.img(u) : u; }
  function avatarUrl(av) { var a = img(av); return a && /^(https:\/\/|\/\.proxy\/)/.test(a) ? a : ''; }
  function avatar(name, av, cls) {
    var a = img(av);
    if (a && /^(https:\/\/|\/\.proxy\/)/.test(a)) return '<span class="ol-av ' + (cls || '') + '"><img alt="" referrerpolicy="no-referrer" src="' + esc(a) + '"></span>';
    return '<span class="ol-av ' + (cls || '') + '">' + esc((name || '?').trim().charAt(0).toUpperCase() || '?') + '</span>';
  }
  function ramiOn() { return !!(window.App && App.ramiOn); }
  function beloteOn() { return !!(window.App && App.beloteOn); }
  function ounaOn() { return !!(window.App && App.ounaOn); }
  function behimOn() { return !!(window.App && App.behimOn); }

  /* ---------- connection (signed-in players only) ---------- */
  function connect() {
    var u = Cloud.user(), uid = Cloud.uid(), sb = rt();
    if (!u || !uid || !sb) return;
    if (me && me.uid === uid) return;
    disconnect();
    me = { uid: uid, name: (u.name || u.display_name || 'Player').slice(0, 16), av: u.avatar || '' };
    // my inbox: friend requests and invitations
    inboxCh = sb.channel('chkobba-inbox-' + uid, { config: { broadcast: { self: false } } });
    inboxCh.on('broadcast', { event: 'm' }, function (pkt) { onInbox(pkt && pkt.payload); });
    inboxCh.subscribe();
    // who is online
    onlineCh = sb.channel('chkobba-online', { config: { presence: { key: uid } } });
    onlineCh.on('presence', { event: 'sync' }, function () {
      var st = onlineCh.presenceState ? onlineCh.presenceState() : {};
      onlineUids = {}; Object.keys(st).forEach(function (k) { onlineUids[k] = true; });
      if (sheet && tab === 'friends') renderBody();
    });
    onlineCh.subscribe(function (status) { if (status === 'SUBSCRIBED') { try { onlineCh.track({ name: me.name }); } catch (e) { /* ignore */ } } });
    refresh();
  }
  function disconnect() {
    var sb = rt();
    [inboxCh, onlineCh].forEach(function (c) { if (c && sb) { try { sb.removeChannel(c); } catch (e) { /* ignore */ } } });
    inboxCh = onlineCh = null; me = null; friends = []; blocked = {}; myCode = ''; onlineUids = {}; invites = [];
    badge();
  }
  function refresh() {
    if (!signedIn()) return Promise.resolve();
    return Promise.all([
      call('chk_friends').then(function (r) { friends = r || []; }).catch(function () {}),
      call('chk_blocked').then(function (r) { blocked = {}; (r || []).forEach(function (b) { blocked[b.uid] = b; }); }).catch(function () {}),
      myCode ? null : call('chk_my_code').then(function (c) { myCode = c || ''; }).catch(function () {})
    ]).then(function () { badge(); if (sheet) renderBody(); });
  }
  function sendTo(uid, msg) {
    var sb = rt(); if (!sb || !uid) return;
    var ch = sb.channel('chkobba-inbox-' + uid, { config: { broadcast: { self: false } } });
    ch.subscribe(function (status) {
      if (status !== 'SUBSCRIBED') return;
      try { ch.send({ type: 'broadcast', event: 'm', payload: msg }); } catch (e) { /* ignore */ }
      setTimeout(function () { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } }, 1500);
    });
  }
  function isFriend(uid) { return friends.some(function (f) { return f.uid === uid && f.status === 'accepted'; }); }
  function onInbox(m) {
    if (!m || !m.from || typeof m.from.uid !== 'string' || blocked[m.from.uid]) return;
    var nm = String(m.from.name || 'Player').slice(0, 16);
    if (m.t === 'freq') { refresh(); toast(t('fReqFrom', { name: nm })); Sfx.reward(); }
    else if (m.t === 'faccept') { refresh(); toast(t('fAccepted', { name: nm })); Sfx.coin(); }
    else if (m.t === 'invite' && /^[A-Z0-9]{5}(-[A-Z0-9]{2,3})?$/.test(m.code || '')) { // Discord rooms carry the game: ABCDE-CX
      refresh().then(function () {
        if (!isFriend(m.from.uid)) return; // only friends can invite me
        var inv = { from: { uid: m.from.uid, name: nm, av: m.from.av || '' }, code: m.code, token: String(m.token || '').slice(0, 30), variant: GAMES[m.variant] ? m.variant : 'classic', at: Date.now() };
        invites = invites.filter(function (x) { return x.from.uid !== inv.from.uid; }).concat([inv]);
        badge(); inviteCard(inv);
        if (sheet && tab === 'friends') renderBody();
      });
    }
  }
  function toast(s) { if (window.App) App.toast(s); }
  function badge() {
    var b = $('onlineBadge'); if (!b) return;
    var n = friends.filter(function (f) { return f.incoming && f.status === 'pending'; }).length + invites.length;
    b.textContent = n || ''; b.classList.toggle('show', n > 0);
  }

  /* ---------- floating cards: an invitation for me / somebody asking to enter my public room ---------- */
  function floatCard(html, onYes, onNo, ms) {
    var box = $('olCards');
    if (!box) { box = document.createElement('div'); box.id = 'olCards'; box.className = 'ol-cards'; document.body.appendChild(box); }
    var c = document.createElement('div'); c.className = 'ol-card'; c.innerHTML = html +
      '<div class="ol-card-btns"><button type="button" class="btn green" data-y>' + t('olAccept') + '</button><button type="button" class="btn ghost" data-n>' + t('olRefuse') + '</button></div>';
    box.appendChild(c);
    var done = false, end = function (yes) { if (done) return; done = true; c.classList.add('out'); setTimeout(function () { c.remove(); }, 300); (yes ? onYes : onNo)(); };
    c.querySelector('[data-y]').onclick = function () { Sfx.unlock(); Sfx.click(); end(true); };
    c.querySelector('[data-n]').onclick = function () { Sfx.click(); end(false); };
    if (ms) setTimeout(function () { end(false); }, ms);
    Sfx.reward();
    return { close: function () { if (!done) { done = true; c.remove(); } } };
  }
  function inviteCard(inv) {
    floatCard(avatar(inv.from.name, inv.from.av) + '<div class="ol-card-txt"><b>' + esc(inv.from.name) + '</b><span>' + t('olInvitedYou', { game: t(GAMES[inv.variant]) }) + '</span></div>',
      function () { invites = invites.filter(function (x) { return x !== inv; }); badge(); if (window.App) App.joinInvite(inv.code, inv.token); },
      function () { /* stays in the friends tab for a while */ }, 30000);
  }
  // the host of a public room decides: let them in, or not
  function requestCard(req, onYes, onNo) {
    if (req.uid && blocked[req.uid]) { onNo(); return { close: function () {} }; }
    return floatCard(avatar(req.name, req.av) + '<div class="ol-card-txt"><b>' + esc(req.name) + '</b><span>' + t('olWantsJoin') + '</span></div>', onYes, onNo, 60000);
  }

  /* ---------- the Online window ---------- */
  // Bluetooth rooms: in the Android app (and on the computer where the game is made, to see the tab)
  function nearOn() { return !!window.NearbyRooms && (NearbyRooms.supported() || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !window.Capacitor)); }
  function open(which) {
    tab = which || (nearOn() && navigator.onLine === false ? 'near' : tab) || 'rooms'; // no internet: straight to Bluetooth
    if (tab === 'near' && !nearOn()) tab = 'rooms';
    Modal.open('<h2 class="ol-title"><span class="ol-dot"></span>' + t('online') + '</h2>' +
      '<div class="ol-tabs"><button type="button" data-tab="rooms">🌐 ' + t('olRooms') + '</button><button type="button" data-tab="friends">👥 ' + t('olFriends') + '<i class="ol-tbadge"></i></button>' +
      (nearOn() ? '<button type="button" data-tab="near">' + App.btIcon + ' ' + t('btTab') + '</button>' : '') + '</div>' +
      '<div class="ol-body" id="olBody"></div><div class="ol-foot" id="olFoot"></div>', {
      wide: true, cls: 'online-sheet',
      onMount: function (sh) {
        sheet = sh;
        sh.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { Sfx.click(); tab = b.dataset.tab; renderBody(); }; });
        listenRooms();
        renderBody();
        if (signedIn()) refresh();
      },
      onClose: function () { sheet = null; }
    });
  }
  /* One listener for the public list, open while the menu is on screen: it feeds the Online window, the red live dot on the
     menu card and the Discord question. It closes when a match or a room opens (my own room uses the same channel). */
  var roomsReady = false, pubKey = '';
  function listenRooms() {
    var sb = rt(); if (!sb || pubCh) return;
    pubKey = 'v-' + Math.random().toString(36).slice(2); roomsReady = false;
    pubCh = sb.channel('chkobba-public', { config: { presence: { key: pubKey } } });
    var mine = pubCh;
    pubCh.on('presence', { event: 'sync' }, function () {
      if (pubCh !== mine) return;
      var st = pubCh.presenceState ? pubCh.presenceState() : {}, list = [];
      Object.keys(st).forEach(function (k) { (st[k] || []).forEach(function (m) { if (m && m.code) list.push(m); }); });
      rooms = list;
      if (st[pubKey]) roomsReady = true; // the server answers with the whole list once I am in it
      liveDot();
      if (sheet && tab === 'rooms') renderBody();
    });
    // the server only sends the presence list to clients that are present themselves: a small 'viewer' entry (no room code)
    var ch = pubCh;
    pubCh.subscribe(function (status) { if (status === 'SUBSCRIBED' && pubCh === ch) { try { ch.track({ viewer: 1 }); } catch (e) { /* ignore */ } } });
  }
  function stopRooms() { var sb = rt(); if (pubCh && sb) { try { sb.removeChannel(pubCh); } catch (e) { /* ignore */ } } pubCh = null; rooms = []; roomsReady = false; liveDot(); }
  function onMenu() { return ['menu', 'modes'].some(function (id) { var e = $(id); return e && e.classList.contains('active'); }); }
  function watchMenu() { if (onMenu()) listenRooms(); else if (pubCh) { sheet = null; stopRooms(); } }
  // the phone put the app to sleep: its connection may be dead, so ask for the list again on return
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (pubCh && hiddenAt && Date.now() - hiddenAt > 5000) { stopRooms(); setTimeout(watchMenu, 400); }
  });
  function liveDot() { var d = $('liveDot'); if (d) d.classList.toggle('show', visibleRooms(rooms).length > 0); }
  function openCount() { return roomsReady ? rooms.filter(function (r) { return !r.playing; }).length : -1; }
  function maxOf(r) { return r.variant === 'cheat' || r.variant === 'belote' ? 4 : r.mode; }
  function sameNet(r) { return (r.net || 0) === (window.CHKOBBA_NET || 0); } // another version cannot play or watch here
  function canJoin(r) { return sameNet(r) && !r.playing && (r.n | 0) < maxOf(r); }

  function renderBody() {
    if (!sheet) return;
    if (!sheet.querySelector('#olBody')) { sheet = null; return; } // another panel replaced the Online window
    sheet.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    var tb = sheet.querySelector('.ol-tbadge'), n = friends.filter(function (f) { return f.incoming && f.status === 'pending'; }).length + invites.length;
    tb.textContent = n || ''; tb.classList.toggle('on', n > 0);
    var body = sheet.querySelector('#olBody'), foot = sheet.querySelector('#olFoot');
    if (tab === 'near') { if (!body.querySelector('.bt-pane')) { foot.innerHTML = ''; foot.hidden = true; App.nearbyPane(body); } return; } // drawn once: a refresh must not erase the name being typed
    foot.hidden = false;
    if (tab === 'rooms') renderRooms(body, foot); else renderFriends(body, foot);
  }

  function visibleRooms(src) {
    return src.filter(function (r) { return GAMES[r.variant] && (r.variant !== 'behim' || behimOn()) && (r.variant !== 'rami' || ramiOn()) && (r.variant !== 'ouna' || ounaOn()) && (r.variant !== 'belote' || beloteOn()) && !(r.uid && blocked[r.uid]); }) // my own account's room is shown too: the same person can be in Discord and on the phone
      .sort(function (a, b) { return (canJoin(b) ? 1 : 0) - (canJoin(a) ? 1 : 0) || (b.at || 0) - (a.at || 0); }); // rooms to join first, then matches to watch
  }

  /* ---------- Discord: on opening, "there are matches you can join" ---------- */
  // Asks once per start, only on the menu, when some public room still has a free seat.
  var liveAsked = false;
  function liveInvite(tries) {
    if (liveAsked) return;
    tries = tries || 0;
    var menu = $('menu'), list = visibleRooms(rooms).filter(canJoin);
    if (!list.length || !menu.classList.contains('active') || Modal.isOpen()) { if (tries < 12) setTimeout(function () { liveInvite(tries + 1); }, 2500); return; }
    (function () {
      liveAsked = true;
      var games = {}; list.forEach(function (r) { games[r.variant] = 1; });
      Sfx.reward();
      Modal.open('<div class="ol-live-ask"><img alt="" src="assets/ui/tile-online.png"><h2>' + t('olLiveQ') + '</h2>' +
        '<p class="sheet-note">' + t('olLiveSub', { n: list.length }) + '</p>' +
        '<div class="ol-live-games">' + Object.keys(games).map(function (v) { return '<span class="ol-v-' + v + '"><img alt="" src="assets/ui/' + GAME_IMG[v] + '.png">' + t(GAMES[v]) + '</span>'; }).join('') + '</div>' +
        '<div class="sheet-actions"><button class="btn green big" id="olLiveGo">' + t('olLiveGo') + '</button><button class="btn ghost" data-close>' + t('olLiveNo') + '</button></div></div>', {
        cls: 'online-sheet',
        onMount: function (sh) { sh.querySelector('#olLiveGo').onclick = function () { Sfx.unlock(); Sfx.click(); open('rooms'); }; }
      });
    })();
  }

  function renderRooms(body, foot) {
    var list = visibleRooms(rooms);
    body.innerHTML = list.length ? '<div class="ol-rooms">' + list.map(function (r) {
      var max = maxOf(r), join = canJoin(r);
      return '<div class="ol-room ol-v-' + r.variant + '"><img class="ol-gimg" alt="" src="assets/ui/' + GAME_IMG[r.variant] + '.png">' +
        '<div class="ol-rinfo"><b>' + t(GAMES[r.variant]) + '</b><span>' + avatar(r.host, r.av, 'sm') + esc(r.host) + (me && r.uid === me.uid ? ' · ' + t('olMyAccount') : '') + '</span>' + (r.playing ? '<em class="ol-now"><i></i>' + t('olPlaying') + '</em>' : '') + '</div>' +
        '<span class="ol-rn" dir="ltr">👤 ' + (r.n | 0) + '/' + max + '</span>' +
        (!sameNet(r) ? '<span class="ol-oldver">' + t((r.net || 0) > (window.CHKOBBA_NET || 0) ? 'olUpdate' : 'olOldVer') + '</span>' : join ? '<button type="button" class="btn green ol-join" data-code="' + esc(r.code) + '">' + t('olJoin') + '</button>'
          : '<button type="button" class="btn ol-join ol-eye" data-watch="1" data-code="' + esc(r.code) + '" title="' + esc(t('spectate')) + '" aria-label="' + esc(t('spectate')) + '">👁</button>') + '</div>';
    }).join('') + '</div>' : '<div class="ol-empty">🃏<b>' + t('olNoRooms') + '</b><span>' + t('olNoRoomsSub') + '</span></div>';
    body.querySelectorAll('.ol-join').forEach(function (b) { b.onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); if (b.dataset.watch) App.watchPublic(b.dataset.code); else App.joinPublic(b.dataset.code); }; });
    foot.innerHTML = '<button type="button" class="btn lime big ol-create" id="olCreate">＋ ' + t('olCreate') + '</button>';
    foot.querySelector('#olCreate').onclick = function () { Sfx.click(); createSheet(); };
  }

  function needLogin(foot, body) {
    body.innerHTML = '<div class="ol-empty">🔒<b>' + t('olNeedLogin') + '</b><span>' + t('olNeedLoginSub') + '</span></div>';
    foot.innerHTML = '<button type="button" class="btn green big" id="olLogin">' + t(window.IN_DISCORD ? 'signInDiscord' : 'signInGoogle') + '</button>';
    foot.querySelector('#olLogin').onclick = function () { Sfx.unlock(); Sfx.click(); if (window.App) App.signIn(); };
  }

  function createSheet() {
    if (!signedIn()) { tab = 'rooms'; needLogin(sheet.querySelector('#olFoot'), sheet.querySelector('#olBody')); return; }
    if (Cloud.warm) Cloud.warm('notify-room'); // wake the notification sender up now, so it is quick when the room opens
    var games = ['classic', 'm50', 'cheat'].concat(behimOn() ? ['behim'] : []).concat(ramiOn() ? ['rami'] : []).concat(beloteOn() ? ['belote'] : []).concat(ounaOn() ? ['ouna'] : []), g = games[0], n = 2;
    function players(v) { return v === 'cheat' || v === 'belote' ? [4] : v === 'behim' ? [3, 4, 5] : v === 'ouna' ? [3, 4, 5, 6] : [2, 4]; }
    function draw() {
      var ps = players(g); if (ps.indexOf(n) < 0) n = ps[ps.length > 1 ? (g === 'behim' || g === 'ouna' ? 1 : 0) : 0];
      Modal.open('<h2>＋ ' + t('olCreate') + '</h2>' +
        '<div class="ol-games">' + games.map(function (v) { return '<button type="button" class="ol-gbtn ol-v-' + v + (v === g ? ' on' : '') + '" data-g="' + v + '"><img alt="" src="assets/ui/' + GAME_IMG[v] + '.png"><span>' + t(GAMES[v]) + '</span></button>'; }).join('') + '</div>' +
        '<div class="field"><label>' + t('m5Players') + '</label><div class="seg">' + ps.map(function (x) { return '<button type="button" data-n="' + x + '"' + (x === n ? ' class="on"' : '') + '>' + x + '</button>'; }).join('') + '</div></div>' +
        '<p class="sheet-note">' + t('olCreateNote') + '</p>' +
        '<div class="sheet-actions"><button class="btn green" id="olGo">' + t('olCreateGo') + '</button><button class="btn ghost" id="olBack">' + t('back') + '</button></div>', {
        cls: 'play-sheet online-create',
        onMount: function (sh) {
          sh.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { Sfx.click(); g = b.dataset.g; draw(); }; });
          sh.querySelectorAll('[data-n]').forEach(function (b) { b.onclick = function () { Sfx.click(); n = +b.dataset.n; draw(); }; });
          sh.querySelector('#olBack').onclick = function () { Sfx.click(); open('rooms'); };
          sh.querySelector('#olGo').onclick = function () { Sfx.unlock(); Sfx.click(); Modal.close(); App.createPublic(g, n); };
        }
      });
    }
    draw();
  }

  function renderFriends(body, foot) {
    if (!signedIn()) { needLogin(foot, body); return; }
    var acc = friends.filter(function (f) { return f.status === 'accepted'; }).sort(function (a, b) { return (onlineUids[b.uid] ? 1 : 0) - (onlineUids[a.uid] ? 1 : 0); });
    var inc = friends.filter(function (f) { return f.status === 'pending' && f.incoming; });
    var out = friends.filter(function (f) { return f.status === 'pending' && !f.incoming; });
    var bl = Object.keys(blocked).map(function (k) { return blocked[k]; });
    function row(f, btns, sub) {
      return '<div class="ol-frow" data-uid="' + esc(f.uid) + '">' + avatar(f.name, f.avatar) + (onlineUids[f.uid] && f.status === 'accepted' ? '<i class="ol-live"></i>' : '') +
        '<div class="ol-fname"><b>' + esc(f.name) + '</b><small>' + (sub || '') + '</small></div>' + btns + '</div>';
    }
    var html = '';
    if (invites.length) html += '<h3 class="ol-h">📨 ' + t('olInvites') + '</h3>' + invites.map(function (inv, i) {
      return '<div class="ol-frow ol-v-' + inv.variant + '">' + avatar(inv.from.name, inv.from.av) + '<div class="ol-fname"><b>' + esc(inv.from.name) + '</b><small>' + t('olInvitedYou', { game: t(GAMES[inv.variant]) }) + '</small></div>' +
        '<button type="button" class="btn green sm" data-inv="' + i + '">' + t('olPlay') + '</button><button type="button" class="ol-x" data-invx="' + i + '">✕</button></div>';
    }).join('');
    if (inc.length) html += '<h3 class="ol-h">🔔 ' + t('olRequests') + '</h3>' + inc.map(function (f) { return row(f, '<button type="button" class="btn green sm" data-acc>' + t('olAccept') + '</button><button type="button" class="ol-x" data-ref>✕</button>', t('olWantsFriend')); }).join('');
    html += '<h3 class="ol-h">👥 ' + t('olFriendsList') + ' <small dir="ltr">' + acc.length + '</small></h3>' +
      (acc.length ? acc.map(function (f) { return row(f, '<button type="button" class="ol-x" data-rm title="' + esc(t('olRemove')) + '">✕</button>', onlineUids[f.uid] ? '<span class="ol-on">' + t('olOnlineNow') + '</span>' : t('olOffline')); }).join('') : '<p class="sheet-note">' + t('olNoFriends') + '</p>');
    if (out.length) html += '<h3 class="ol-h">⏳ ' + t('olSentReq') + '</h3>' + out.map(function (f) { return row(f, '<button type="button" class="ol-x" data-rm>✕</button>', t('olWaiting')); }).join('');
    if (bl.length) html += '<details class="ol-blocked"><summary>🚫 ' + t('olBlocked') + ' (' + bl.length + ')</summary>' + bl.map(function (b) { return row({ uid: b.uid, name: b.name, avatar: b.avatar }, '<button type="button" class="btn ghost sm" data-unb>' + t('olUnblock') + '</button>'); }).join('') + '</details>';
    body.innerHTML = html;
    foot.innerHTML = '<div class="ol-code"><span>' + t('olMyCode') + '</span><b dir="ltr" id="olMyCode">' + esc(myCode || '······') + '</b><button type="button" class="icon-btn" id="olCopy" aria-label="copy">⧉</button></div>' +
      '<div class="ol-add"><input class="input code" id="olAddIn" maxlength="6" placeholder="' + esc(t('olAddPh')) + '" autocomplete="off" spellcheck="false"><button type="button" class="btn green" id="olAddGo">' + t('olAdd') + '</button></div><div class="err" id="olErr"></div>';
    var input = foot.querySelector('#olAddIn');
    input.oninput = function () { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    foot.querySelector('#olCopy').onclick = function () { if (!myCode) return; Sfx.click(); try { navigator.clipboard.writeText(myCode).then(function () { toast(t('copied')); }); } catch (e) { /* ignore */ } };
    foot.querySelector('#olAddGo').onclick = function () { var c = input.value.trim(); if (c.length !== 6) { input.focus(); return; } Sfx.click(); addFriend({ p_code: c }, foot.querySelector('#olErr')); };
    body.querySelectorAll('[data-inv]').forEach(function (b) { b.onclick = function () { var inv = invites[+b.dataset.inv]; if (!inv) return; Sfx.unlock(); invites.splice(+b.dataset.inv, 1); badge(); Modal.close(); App.joinInvite(inv.code, inv.token); }; });
    body.querySelectorAll('[data-invx]').forEach(function (b) { b.onclick = function () { invites.splice(+b.dataset.invx, 1); badge(); renderBody(); }; });
    body.querySelectorAll('[data-acc]').forEach(function (b) { b.onclick = function () { var u = b.closest('[data-uid]').dataset.uid; Sfx.click(); call('chk_friend_respond', { p_uid: u, p_accept: true }).then(function () { sendTo(u, { t: 'faccept', from: me }); refresh(); }); }; });
    body.querySelectorAll('[data-ref]').forEach(function (b) { b.onclick = function () { var u = b.closest('[data-uid]').dataset.uid; Sfx.click(); call('chk_friend_respond', { p_uid: u, p_accept: false }).then(refresh); }; });
    body.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { var u = b.closest('[data-uid]').dataset.uid; Sfx.click(); call('chk_friend_remove', { p_uid: u }).then(refresh); }; });
    body.querySelectorAll('[data-unb]').forEach(function (b) { b.onclick = function () { var u = b.closest('[data-uid]').dataset.uid; Sfx.click(); call('chk_unblock', { p_uid: u }).then(refresh); }; });
  }

  function addFriend(args, errEl) {
    return call('chk_friend_add', args).then(function (r) {
      r = r || {};
      if (r.status === 'sent') { sendTo(r.uid, { t: 'freq', from: me }); toast(t('fSent', { name: r.name || '' })); }
      else if (r.status === 'accepted') { sendTo(r.uid, { t: 'faccept', from: me }); toast(t('fAccepted', { name: r.name || '' })); }
      else { var k = { notfound: 'fNotFound', self: 'fSelf', already: 'fAlready', blocked: 'fBlockedErr', toomany: 'fTooMany' }[r.status] || 'serverError'; if (errEl) errEl.textContent = t(k); else toast(t(k)); return; }
      if (errEl) errEl.textContent = '';
      return refresh();
    }).catch(function () { if (errEl) errEl.textContent = t('serverError'); else toast(t('serverError')); });
  }

  /* ---------- a player's picture (in a room): add friend / block / report ---------- */
  function playerActionsHtml(uid) {
    if (!uid) return '';
    if (!signedIn()) return '<div class="ol-pa"><span class="ol-pa-tag">🔒 ' + t('fNeedLogin') + '</span></div>'; // signing in now would leave the match
    if (uid === Cloud.uid()) return '';
    var f = friends.filter(function (x) { return x.uid === uid; })[0];
    var add = blocked[uid] ? '' : f && f.status === 'accepted' ? '<span class="ol-pa-tag">✓ ' + t('fIsFriend') + '</span>' : f ? '<span class="ol-pa-tag">⏳ ' + t('olWaiting') + '</span>' : '<button type="button" class="btn green sm" data-pa="add">➕ ' + t('fAdd') + '</button>';
    return '<div class="ol-pa">' + add + '<button type="button" class="btn ghost sm" data-pa="block">🚫 ' + t(blocked[uid] ? 'olUnblock' : 'fBlock') + '</button><button type="button" class="btn ghost sm" data-pa="report">⚠️ ' + t('fReport') + '</button></div>';
  }
  function wirePlayerActions(sh, uid, name) {
    var b;
    if ((b = sh.querySelector('[data-pa="add"]'))) b.onclick = function () { Sfx.click(); b.disabled = true; addFriend({ p_uid: uid }).then(function () { b.outerHTML = '<span class="ol-pa-tag">⏳ ' + t('olWaiting') + '</span>'; }); };
    if ((b = sh.querySelector('[data-pa="block"]'))) b.onclick = function () {
      Sfx.click();
      if (blocked[uid]) { call('chk_unblock', { p_uid: uid }).then(refresh); Modal.close(); return; }
      Modal.open('<h2>🚫 ' + t('fBlockQ', { name: esc(name) }) + '</h2><p class="sheet-note">' + t('fBlockNote') + '</p><div class="sheet-actions"><button class="btn" id="olBy">' + t('fBlock') + '</button><button class="btn ghost" data-close>' + t('no') + '</button></div>', {
        onMount: function (s2) { s2.querySelector('#olBy').onclick = function () { Sfx.click(); call('chk_block', { p_uid: uid }).then(function () { blocked[uid] = { uid: uid, name: name }; toast(t('fBlocked', { name: name })); refresh(); }).catch(function () { toast(t('serverError')); }); Modal.close(); }; }
      });
    };
    if ((b = sh.querySelector('[data-pa="report"]'))) b.onclick = function () {
      Sfx.click();
      var reasons = ['fR1', 'fR2', 'fR3', 'fR4'];
      Modal.open('<h2>⚠️ ' + t('fReportQ', { name: esc(name) }) + '</h2><div class="ol-reasons">' + reasons.map(function (k) { return '<button type="button" class="btn ghost" data-r="' + k + '">' + t(k) + '</button>'; }).join('') + '</div><div class="sheet-actions"><button class="btn ghost" data-close>' + t('back') + '</button></div>', {
        onMount: function (s2) {
          s2.querySelectorAll('[data-r]').forEach(function (x) {
            x.onclick = function () { Sfx.click(); call('chk_report', { p_uid: uid, p_reason: x.dataset.r + ': ' + t(x.dataset.r) }).then(function (r) { toast(t(r && r.ok ? 'fReported' : r && r.limited ? 'fReportLimit' : 'serverError')); }).catch(function () { toast(t('serverError')); }); Modal.close(); };
          });
        }
      });
    };
  }

  /* ---------- invite a friend into my room (from the lobby) ---------- */
  function openInvite(room) {
    if (!signedIn() || !room) return;
    refresh().then(function () {
      var acc = friends.filter(function (f) { return f.status === 'accepted'; }).sort(function (a, b) { return (onlineUids[b.uid] ? 1 : 0) - (onlineUids[a.uid] ? 1 : 0); });
      Modal.open('<h2>📨 ' + t('olInviteFriend') + '</h2>' + (acc.length ? '<div class="ol-flist">' + acc.map(function (f) {
        return '<div class="ol-frow" data-uid="' + esc(f.uid) + '">' + avatar(f.name, f.avatar) + (onlineUids[f.uid] ? '<i class="ol-live"></i>' : '') +
          '<div class="ol-fname"><b>' + esc(f.name) + '</b><small>' + (onlineUids[f.uid] ? '<span class="ol-on">' + t('olOnlineNow') + '</span>' : t('olOffline')) + '</small></div>' +
          '<button type="button" class="btn green sm" data-invite' + (onlineUids[f.uid] ? '' : ' disabled') + '>' + t('olInvite') + '</button></div>';
      }).join('') + '</div>' : '<p class="sheet-note">' + t('olNoFriends') + '</p>') +
        '<div class="sheet-actions"><button class="btn ghost" data-close>' + t('close') + '</button></div>', {
        wide: true, cls: 'online-sheet',
        onMount: function (sh) {
          sh.querySelectorAll('[data-invite]').forEach(function (b) {
            b.onclick = function () {
              var u = b.closest('[data-uid]').dataset.uid; Sfx.click();
              sendTo(u, { t: 'invite', from: me, code: String(room.code), variant: room.variant, token: room.newInvite() });
              b.disabled = true; b.textContent = '✓ ' + t('olInviteSent');
            };
          });
        }
      });
    });
  }

  window.Online = {
    GAMES: GAMES, GAME_IMG: GAME_IMG,
    init: function () {
      if (!window.Cloud || !Cloud.enabled) return;
      setInterval(watchMenu, 1500); setTimeout(watchMenu, 300);
      Cloud.onChange(function () { if (signedIn()) connect(); else disconnect(); });
      if (signedIn()) connect();
    },
    open: open, openInvite: openInvite, requestCard: requestCard, liveInvite: liveInvite, avatar: avatar, avatarUrl: avatarUrl, openCount: openCount, stopRooms: stopRooms,
    isBlocked: function (uid) { return !!blocked[uid]; },
    canInvite: function () { return signedIn(); },
    playerActionsHtml: playerActionsHtml, wirePlayerActions: wirePlayerActions
  };
})();
