/* Rewarded ads (Android app only, AdMob through the Capacitor plugin @capacitor-community/admob).
   The player watches 5 rewarded ads; then the "Free coins" card in the shop lets them take 50 coins.
   The count is kept on the device ("chkobba.ads"); the 50 coins go through the server like every other reward
   (reason "ads5", limited per day by the server). On the web and in Discord there are no ads: available() is false. */
(function () {
  'use strict';
  var KEY = 'chkobba.ads', GOAL = 5;
  var cfg = (window.CHKOBBA_CONFIG && window.CHKOBBA_CONFIG.admob) || {};
  var C = window.Capacitor;
  var native = !!(C && C.isNativePlatform && C.isNativePlatform());
  var AdMob = null;
  if (native) { try { AdMob = (C.Plugins && C.Plugins.AdMob) || (C.registerPlugin && C.registerPlugin('AdMob')); } catch (e) { AdMob = null; } }

  var st = { ready: false, loading: false, showing: false, earned: false, started: false };
  var listeners = [];
  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } }); }
  function count() { try { return Math.min(GOAL, parseInt(localStorage.getItem(KEY) || '0', 10) || 0); } catch (e) { return 0; } }
  function setCount(n) { try { localStorage.setItem(KEY, String(n)); } catch (e) { /* ignore */ } emit(); }

  function prepare() {
    if (!AdMob || st.loading || st.ready || !cfg.rewarded) return;
    st.loading = true; emit();
    AdMob.prepareRewardVideoAd({ adId: cfg.rewarded }).catch(function () { st.loading = false; emit(); setTimeout(prepare, 30000); });
  }

  function init() {
    if (!AdMob || st.started) return;
    st.started = true;
    Promise.resolve(AdMob.initialize({ initializeForTesting: false })).then(function () {
      // EU / UK players: Google's consent form must be answered before personalised ads
      return Promise.resolve(AdMob.requestConsentInfo()).then(function (ci) {
        if (ci && ci.isConsentFormAvailable && ci.status === 'REQUIRED') return AdMob.showConsentForm();
      }).catch(function () {});
    }).then(function () {
      AdMob.addListener('onRewardedVideoAdLoaded', function () { st.ready = true; st.loading = false; emit(); });
      AdMob.addListener('onRewardedVideoAdFailedToLoad', function () { st.ready = false; st.loading = false; emit(); setTimeout(prepare, 30000); });
      AdMob.addListener('onRewardedVideoAdReward', function () { st.earned = true; }); // the only place a watched ad counts
      AdMob.addListener('onRewardedVideoAdFailedToShow', function () { st.showing = false; emit(); setTimeout(prepare, 3000); });
      AdMob.addListener('onRewardedVideoAdDismissed', function () {
        st.showing = false; st.ready = false;
        if (st.earned) { st.earned = false; setCount(Math.min(GOAL, count() + 1)); if (window.Sfx) Sfx.coin(); }
        emit(); setTimeout(prepare, 1500);
      });
      prepare();
    }).catch(function () { st.started = false; });
  }

  window.Ads = {
    GOAL: GOAL,
    available: function () { return !!AdMob && !!cfg.rewarded; },
    ready: function () { return st.ready && !st.showing; },
    loading: function () { return st.loading || st.showing; },
    count: count,
    onChange: function (fn) { listeners.push(fn); },
    init: init,
    // show one rewarded ad (the count goes up only if Google says it was watched to the end)
    watch: function () {
      if (!AdMob || !st.ready || st.showing) return false;
      st.showing = true; st.earned = false; emit();
      AdMob.showRewardVideoAd().catch(function () { st.showing = false; st.ready = false; emit(); setTimeout(prepare, 3000); });
      return true;
    },
    // 5 watched ads → 50 coins (the count starts again)
    claim: function () {
      if (count() < GOAL || !window.Social) return false;
      setCount(0);
      Social.Wallet.add(50, 'ads5');
      return true;
    }
  };
  if (native) { if (document.readyState === 'complete') setTimeout(init, 1500); else window.addEventListener('load', function () { setTimeout(init, 1500); }); }
})();
