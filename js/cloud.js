/* Supabase connection: Google sign-in (Motion Factory account) and server-side coins/purchases.
   If config.js has no Supabase keys, everything stays offline and this module does nothing. */
(function () {
  'use strict';

  var cfg = window.CHKOBBA_CONFIG || {};
  var sb = null, user = null, listeners = [];

  function emit() { listeners.forEach(function (fn) { try { fn(user); } catch (e) { console.error(e); } }); }

  function rpc(name, args) {
    if (!sb || !user) return Promise.reject(new Error('offline'));
    return sb.rpc(name, args || {}).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  // Server row → game state (coins, stats, purchases, chosen table/back)
  function apply(row) {
    if (row && row.banned) { showBanned(row.ban_reason); return row; }
    if (row && window.Social) Social.applyServer(row);
    return row;
  }

  // A banned account can't play while signed in (the server also refuses every change).
  var banShown = false;
  function showBanned(reason) {
    if (banShown || !window.Modal) return;
    banShown = true;
    if (window.Social) Social.setCloud(null);
    var esc = function (s) { return String(s || '').replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    Modal.open('<div class="banned"><div class="ban-ic">🚫</div><h2>' + t('bannedTitle') + '</h2><p>' + t('bannedText') + '</p>' +
      (reason ? '<p class="ban-reason">' + esc(reason) + '</p>' : '') +
      '<div class="sheet-actions"><button class="btn" id="btnBanOut">' + t('signOut') + '</button></div></div>', {
      dismissible: false,
      onMount: function (sh) { sh.querySelector('#btnBanOut').onclick = function () { Cloud.signOut().then(function () { location.reload(); }); }; }
    });
  }

  // Play time: one ping a minute while the game is open and visible.
  setInterval(function () {
    if (user && !banShown && document.visibilityState === 'visible') rpc('chk_ping').then(apply).catch(function () {});
  }, 60000);

  // Where the game is played from (admin panel statistics): app, discord, itch, web or other.
  function source() {
    var c = window.Capacitor, h = location.hostname;
    if (c && c.isNativePlatform && c.isNativePlatform()) return 'app';
    if (window.IN_DISCORD) return 'discord';
    if (/(^|\.)(itch\.io|itch\.zone|hwcdn\.net)$/.test(h)) return 'itch';
    return /\.github\.io$/.test(h) ? 'web' : 'other';
  }

  function loadPlayer() {
    return rpc('chk_me').then(apply).catch(function (e) { console.warn('chk_me failed', e); });
  }

  function onSession(session) {
    var u = session && session.user;
    if (!u) {
      if (user) { user = null; if (window.Social) Social.setCloud(null); emit(); }
      return;
    }
    if (user && user.id === u.id) return;
    var md = u.user_metadata || {};
    user = { id: u.id, name: md.full_name || md.name || (u.email || '').split('@')[0], avatar: img(md.avatar_url || md.picture || ''), email: /@discord\.motionfactory$/.test(u.email || '') ? 'Discord' : u.email };
    if (window.Social) Social.setCloud(Cloud);
    emit();
    loadPlayer().then(function () { emit(); rpc('chk_ping').catch(function () {}); rpc('chk_source', { p_source: source() }).catch(function () {}); });
  }

  /* Android app (Capacitor): native "Sign in with Google" (Credential Manager, GoogleAuthPlugin.java), because Google
     blocks its login page inside apps and there is no web address to come back to. Google issues an ID token for the
     WEB client (the same one the website uses), Supabase exchanges it for a session: same Google account = same player
     on the web, in Discord and on Android. The nonce protects the token from being replayed. */
  function nativeGoogle() {
    var C = window.Capacitor;
    return !!(C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.GoogleAuth && cfg.googleWebClientId);
  }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function nativeSignIn() {
    var GA = window.Capacitor.Plugins.GoogleAuth;
    var raw = hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (h) {
      var hash = hex(h), t0 = Date.now();
      var ask = function (mode) { return GA.signIn({ serverClientId: cfg.googleWebClientId, nonce: hash, mode: mode }); };
      // some phones answer the "button" flow with an instant bare cancel: then try Google's account sheet instead
      return ask('button').catch(function (e) {
        var instant = Date.now() - t0 < 1500;
        if ((e && e.code !== 'CANCELED') || instant) return ask('onetap');
        throw e;
      }).catch(function (e) { // the reason is shown to the player (and to us), to know which side refused
        throw new Error('Google [' + ((e && e.code) || '?') + '] ' + ((e && (e.message || e.errorMessage)) || ''));
      });
    }).then(function (res) {
      return sb.auth.signInWithIdToken({ provider: 'google', token: res.idToken, nonce: raw }).then(function (r) {
        if (r.error) throw new Error('Supabase [' + (r.error.status || r.error.code || '?') + '] ' + (r.error.message || ''));
        return r;
      });
    }).then(function (r) {
      onSession(r.data && r.data.session);
    });
  }

  // Popup login (works on itch.io too, where Google refuses to load inside the game iframe).
  function signIn() {
    if (!sb) return Promise.reject(new Error('offline'));
    if (nativeGoogle()) return nativeSignIn(); // Android app
    var redirectTo = new URL('auth-callback.html', location.href).href;
    return sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } }
    }).then(function (res) {
      if (res.error) throw res.error;
      var w = window.open(res.data.url, 'chkobba-login', 'width=480,height=680');
      if (!w) location.href = res.data.url; // popup blocked: full-page redirect instead
    });
  }

  /* ---------- Discord Activity login ----------
     Discord SDK → one-time code → our Edge Function "discord-auth" (holds the secret) → Supabase session.
     Same email as a Google account = same Motion Factory account. */
  var discordSdk = null, sdkReady = null, dlog = [];
  // Small step-by-step log shown in the profile inside Discord (Discord has no developer console).
  function dbg(msg) {
    var d = new Date();
    dlog.push(('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + ' ' + msg);
    if (dlog.length > 14) dlog.shift();
    console.log('[discord]', msg);
  }
  window.chkLog = function (m) { if (window.IN_DISCORD) dbg(m); }; // other parts (audio) can write to the Discord log too
  function errMsg(e) { return (e && (e.message || e.error || e.code)) ? String(e.message || e.error || e.code) : JSON.stringify(e); }

  function discordLogin(haveSession, manual) {
    if (!window.DiscordSDK) { dbg('SDK not loaded'); return Promise.resolve(); }
    if (!sb) { dbg('Supabase lib not loaded'); return Promise.resolve(); }
    try { discordSdk = discordSdk || new window.DiscordSDK(cfg.discordClientId); }
    catch (e) { dbg('SDK init error: ' + errMsg(e)); return Promise.resolve(); }
    if (!sdkReady) { dbg('waiting for Discord…'); sdkReady = discordSdk.ready().then(function () { dbg('Discord ready'); }); }
    return sdkReady.then(function () {
      if (haveSession && !manual) { dbg('already signed in'); return; }
      dbg('asking permission…');
      return discordSdk.commands.authorize({
        client_id: cfg.discordClientId, response_type: 'code', state: '', prompt: 'none', scope: ['identify', 'email']
      }).then(function (res) {
        dbg('got code, contacting server…');
        return fetch(cfg.supabaseUrl + '/functions/v1/discord-auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey },
          body: JSON.stringify({ code: res.code })
        }).then(function (r) { dbg('server answered ' + r.status); return r.json(); });
      }).then(function (data) {
        if (!data || !data.access_token) throw new Error((data && (JSON.stringify(data.detail || '') + ' ' + (data.error || ''))) || 'discord-auth failed');
        if (data.discord_access_token) discordSdk.commands.authenticate({ access_token: data.discord_access_token }).catch(function (e) { dbg('authenticate: ' + errMsg(e)); });
        return sb.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      }).then(function (r) {
        if (r && r.error) throw r.error;
        dbg('signed in ✓'); if (r && r.data) onSession(r.data.session);
      });
    }).catch(function (e) { dbg('FAILED: ' + errMsg(e)); if (window.App) App.toast(t('loginFailed')); });
  }

  // Inside Discord, outside images (profile pictures) must go through Discord's proxy too.
  function img(u) {
    if (!u) return '';
    // a picture sent by a player inside Discord carries Discord's proxy address: back to the real one outside Discord
    if (!window.IN_DISCORD) return u.replace(/^\/\.proxy\/discordcdn\//, 'https://cdn.discordapp.com/').replace(/^\/\.proxy\/googleusercontent\//, 'https://lh3.googleusercontent.com/');
    return u.replace('https://cdn.discordapp.com/', '/.proxy/discordcdn/').replace(/^https:\/\/lh3\.googleusercontent\.com\//, '/.proxy/googleusercontent/');
  }

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'chkobba-auth' || !sb) return;
    if (e.data.access_token) {
      sb.auth.setSession({ access_token: e.data.access_token, refresh_token: e.data.refresh_token })
        .then(function (r) { if (r.error) throw r.error; onSession(r.data.session); })
        .catch(function (err) { console.warn(err); if (window.App) App.toast(t('loginFailed')); });
    } else if (window.App) App.toast(t('loginFailed'));
  });

  var Cloud = {
    enabled: false,
    init: function () {
      if (window.IN_DISCORD) {
        dbg('v' + (window.CHKOBBA_VER || '?') + ' libs: peer=' + (typeof Peer !== 'undefined') + ' supabase=' + !!window.supabase + ' sdk=' + !!window.DiscordSDK);
        (window.__libErr || []).forEach(function (u) { if (!/^https:/.test(u)) dbg('load failed: ' + u); }); // CDN links are expected to fail here
      }
      if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || !window.supabase.createClient) return;
      Cloud.enabled = true;
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'chkobba.auth' }
      });
      // never call Supabase directly inside this callback: supabase-js can lock up (the call waits for the auth lock
      // the callback is holding). Running it on the next tick avoids that.
      sb.auth.onAuthStateChange(function (_ev, session) { setTimeout(function () { onSession(session); }, 0); });
      sb.auth.getSession().then(function (r) {
        var s = r.data && r.data.session;
        onSession(s);
        // Inside Discord there is no Google popup: sign in with the player's Discord account automatically.
        if (window.IN_DISCORD) discordLogin(!!s);
      });
      // tidy the URL after a full-page redirect login
      if (/access_token=/.test(location.hash)) setTimeout(function () { history.replaceState(null, '', location.pathname + location.search); }, 1500);
    },
    signIn: signIn,
    signOut: function () {
      // Android app: also forget the Google account chosen in the native window, so the next sign-in asks again
      if (nativeGoogle()) { try { window.Capacitor.Plugins.GoogleAuth.signOut(); } catch (e) { /* ignore */ } }
      return sb ? sb.auth.signOut().then(function () { onSession(null); }) : Promise.resolve();
    },
    client: function () { return sb; },
    user: function () { return user; },
    uid: function () { return user ? user.id : null; },
    onChange: function (fn) { listeners.push(fn); },
    refresh: loadPlayer,
    spend: function (reason, to) { return rpc('chk_spend', { p_reason: reason, p_to: to || null }).then(apply); },
    buy: function (item) { return rpc('chk_buy', { p_item: item }).then(apply); },
    equip: function (table, back) { return rpc('chk_equip', { p_table: table, p_back: back }).then(apply); },
    earn: function (reason) { return rpc('chk_earn', { p_reason: reason }); },
    match: function (won, chk) { return rpc('chk_match', { p_won: !!won, p_chk: chk || 0 }).then(apply); },
    discordSignIn: function () { return discordLogin(false, true); },
    // open a web link: inside Discord it must go through Discord (it asks the player to confirm); elsewhere a new tab
    openExternal: function (url) {
      if (window.IN_DISCORD && window.DiscordSDK) {
        try { discordSdk = discordSdk || new window.DiscordSDK(cfg.discordClientId); } catch (e) { /* ignore */ }
        if (discordSdk && discordSdk.commands && discordSdk.commands.openExternalLink) {
          return discordSdk.commands.openExternalLink({ url: url }).catch(function () { window.open(url, '_blank', 'noopener'); });
        }
      }
      window.open(url, '_blank', 'noopener');
    },
    // Shop catalogue from the server: prices of every item + the items added from the dashboard (works signed out too).
    catalog: function () {
      if (!sb) return Promise.resolve([]);
      return sb.from('chkobba_items').select('*').then(function (r) { if (r.error) throw r.error; return r.data || []; });
    },
    // Messages from the dashboard: the ones for everybody + (signed in) the ones for this player, newest first.
    notices: function () {
      if (!sb) return Promise.resolve([]);
      return sb.from('chkobba_notices').select('id,created_at,title,body').order('id', { ascending: false }).limit(10)
        .then(function (r) { if (r.error) throw r.error; return r.data || []; });
    },
    debugLog: function () { return dlog.slice(); },
    call: function (name, args) { return rpc(name, args); }, // friends / block / report (js/online.js)
    // Edge Function with the player's session (notify-room: phones get "live games" when the first public room opens)
    fn: function (name, body) {
      if (!sb || !user) return Promise.resolve(null);
      return sb.functions.invoke(name, { body: body || {} }).then(function (r) { if (r.error) throw r.error; return r.data; });
    },
    // starts a sleeping Edge Function without doing anything (GET)
    warm: function (name) { if (sb && user) sb.functions.invoke(name, { method: 'GET' }).catch(function () {}); },
    img: img,
    top: function () { return rpc('chk_top').then(function (rows) { (rows || []).forEach(function (r) { r.avatar = img(r.avatar); }); return rows; }); }
  };
  window.Cloud = Cloud;
})();
