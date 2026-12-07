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
    user = { id: u.id, name: md.full_name || md.name || (u.email || '').split('@')[0], avatar: md.avatar_url || md.picture || '', email: u.email };
    if (window.Social) Social.setCloud(Cloud);
    emit();
    loadPlayer().then(function () { emit(); rpc('chk_ping').catch(function () {}); });
  }

  // Popup login (works on itch.io too, where Google refuses to load inside the game iframe).
  function signIn() {
    if (!sb) return Promise.reject(new Error('offline'));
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
      if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || !window.supabase.createClient) return;
      // Discord Activities can't open the Google popup: play there without an account (Discord login comes later).
      if (window.IN_DISCORD) return;
      Cloud.enabled = true;
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'chkobba.auth' }
      });
      sb.auth.getSession().then(function (r) { onSession(r.data && r.data.session); });
      sb.auth.onAuthStateChange(function (_ev, session) { onSession(session); });
      // tidy the URL after a full-page redirect login
      if (/access_token=/.test(location.hash)) setTimeout(function () { history.replaceState(null, '', location.pathname + location.search); }, 1500);
    },
    signIn: signIn,
    signOut: function () { return sb ? sb.auth.signOut().then(function () { onSession(null); }) : Promise.resolve(); },
    user: function () { return user; },
    uid: function () { return user ? user.id : null; },
    onChange: function (fn) { listeners.push(fn); },
    refresh: loadPlayer,
    spend: function (reason, to) { return rpc('chk_spend', { p_reason: reason, p_to: to || null }).then(apply); },
    buy: function (item) { return rpc('chk_buy', { p_item: item }).then(apply); },
    equip: function (table, back) { return rpc('chk_equip', { p_table: table, p_back: back }).then(apply); },
    earn: function (reason) { return rpc('chk_earn', { p_reason: reason }); },
    match: function (won, chk) { return rpc('chk_match', { p_won: !!won, p_chk: chk || 0 }).then(apply); },
    top: function () { return rpc('chk_top'); }
  };
  window.Cloud = Cloud;
})();
