/* Phone notifications "live games" — Android app only (does nothing on the web, Discord or itch.io).
   - Asks once, with our own window first ("tell me when someone opens a room?"), then Android's permission.
   - The phone's Firebase token is saved in Supabase (chk_push_register); the Edge Function "notify-room" sends.
   - Settings: a switch to turn it off (the token is removed from the server).
   - Tapping the notification opens the "live games" window. */
(function () {
  'use strict';
  var KEY = 'chkobba.push', st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }
  function P() {
    var C = window.Capacitor;
    return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.PushNotifications || null;
  }
  function lang() { return window.I18n && I18n.lang === 'en' ? 'en' : 'ar'; }
  function menuFree() { var m = document.getElementById('menu'); return m && m.classList.contains('active') && !(window.Modal && Modal.isOpen()); }

  var wired = false, pendingOpen = false;
  function wire(pn) {
    if (wired) return; wired = true;
    pn.addListener('registration', function (t) {
      st.token = t && t.value; save();
      if (st.token && window.Cloud && Cloud.call) Cloud.call('chk_push_register', { p_token: st.token, p_lang: lang() }).catch(function () { /* next start */ });
    });
    pn.addListener('pushNotificationActionPerformed', function () { pendingOpen = true; openRooms(0); });
  }
  function openRooms(tries) {
    if (!pendingOpen) return;
    if (menuFree() && window.Online) { pendingOpen = false; Online.open('rooms'); return; }
    if (tries < 20) setTimeout(function () { openRooms(tries + 1); }, 1000);
  }
  function register(pn) {
    try { pn.createChannel({ id: 'live', name: lang() === 'en' ? 'Live games' : 'مباريات مباشرة', importance: 4, visibility: 1, vibration: true }).catch(function () {}); } catch (e) { /* ignore */ }
    return pn.register();
  }
  function enable(cb) {
    var pn = P(); if (!pn) { if (cb) cb(false); return; }
    wire(pn);
    pn.requestPermissions().then(function (r) {
      var ok = r && r.receive === 'granted';
      st.on = ok; save();
      if (ok) register(pn);
      if (cb) cb(ok);
    }).catch(function () { if (cb) cb(false); });
  }
  function disable() {
    var pn = P(); st.on = false; save();
    if (st.token && window.Cloud && Cloud.call) Cloud.call('chk_push_unregister', { p_token: st.token }).catch(function () {});
    if (pn) { try { pn.unregister(); } catch (e) { /* ignore */ } }
  }

  // our own question, once, on the menu (Android's permission comes only after "yes")
  function ask(tries) {
    if (st.asked) return;
    if (!menuFree()) { if ((tries || 0) < 30) setTimeout(function () { ask((tries || 0) + 1); }, 4000); return; }
    st.asked = true; save();
    Modal.open('<div class="ol-live-ask"><div class="push-bell">🔔</div><h2>' + t('pushQ') + '</h2><p class="sheet-note">' + t('pushSub') + '</p>' +
      '<div class="sheet-actions"><button class="btn green big" id="pushYes">' + t('pushYes') + '</button><button class="btn ghost" id="pushNo">' + t('olLiveNo') + '</button></div></div>', {
      cls: 'online-sheet',
      onMount: function (sh) {
        sh.querySelector('#pushYes').onclick = function () { Sfx.click(); Modal.close(); enable(function (ok) { if (ok) toast(t('pushOn')); }); };
        sh.querySelector('#pushNo').onclick = function () { Sfx.click(); st.on = false; save(); Modal.close(); };
      }
    });
  }

  window.Push = {
    available: function () { return !!P(); },
    isOn: function () { return !!st.on; },
    set: function (on, cb) { if (on) enable(cb); else { disable(); if (cb) cb(false); } },
    init: function () {
      var pn = P(); if (!pn) return;
      wire(pn);
      pn.checkPermissions().then(function (r) {
        if (st.on && r && r.receive === 'granted') register(pn);          // refresh the token every start
        else if (st.on) { st.on = false; save(); }                         // permission removed in Android settings
        if (!st.asked && !(r && r.receive === 'denied')) setTimeout(function () { ask(0); }, 20000);
      }).catch(function () { /* ignore */ });
      // a signed-in player: link the phone to the account (so the host's own phone is skipped)
      if (window.Cloud && Cloud.onChange) Cloud.onChange(function () { if (st.on && st.token) Cloud.call('chk_push_register', { p_token: st.token, p_lang: lang() }).catch(function () {}); });
    }
  };
})();
