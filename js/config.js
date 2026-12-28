/* Online services. Leave the Supabase values empty to play fully offline (coins saved on this device only).
   Values from: Supabase Dashboard → Project Settings → API Keys (Project URL + publishable key). */
window.CHKOBBA_CONFIG = {
  supabaseUrl: 'https://sikinyfpvcvmnbuwkpsz.supabase.co',
  supabaseAnonKey: 'sb_publishable_iB5e5AGXkcG30xbDC9ZKHg_s0DD25yR', // public key (safe in the game); never put the secret / service_role key here
  contactEmail: 'nakazakidha@gmail.com', // support email shown on privacy.html / terms.html
  discordClientId: '1579584403158601781', // Discord Activity app (public id)
  // Google OAuth WEB client (public id, project motion-factory-517015): the Android app asks Google for tokens for this client
  googleWebClientId: '1031939076852-68qkaevas4vomi3grnm5r4qghjcnr8dd.apps.googleusercontent.com',
  // AdMob rewarded ads (Android app only). For now GOOGLE'S TEST unit: test ads earn nothing. Replace with Chkobba's own
  // rewarded ad unit from AdMob (and the AdMob app id in AndroidManifest.xml) before the public release.
  admob: { rewarded: 'ca-app-pub-3940256099942544/5224354917' },
  // links of the 'Free coins' rewards (50 coins each, once per account)
  social: {
    fbPage: 'https://www.facebook.com/MotionFactory.TN',
    fbGroup: 'https://www.facebook.com/groups/794923976867720',
    discord: 'https://discord.gg/WxdVM9mt6w'
  }
};

/* Discord Activity: the game runs on <app_id>.discordsays.com and may only talk to the outside through
   Discord's proxy (/.proxy/<prefix>), using the URL Mappings set in the Discord Developer Portal:
     /supabase → sikinyfpvcvmnbuwkpsz.supabase.co   (accounts, shop, AND realtime multiplayer rooms)
     /discordcdn → cdn.discordapp.com   /googleusercontent → lh3.googleusercontent.com  (profile pictures)
     (Optional fallback if Supabase is disabled: /peerjs → 0.peerjs.com) */
window.IN_DISCORD = /\.discordsays\.com$/.test(location.hostname) || /[?&]frame_id=/.test(location.search);
if (window.IN_DISCORD) {
  window.CHKOBBA_CONFIG.supabaseUrl = location.origin + '/.proxy/supabase';
}
// Rooms only open between equal numbers. Add 1 ONLY when a game's rules or the room messages change (not for looks or texts):
// until everybody has the new version, old and new players cannot play together.
window.CHKOBBA_NET = 1;
window.CHKOBBA_VER = 103; // shown in the Discord login log, to know which version Discord really runs
// scripts that fail to load are noted for that log (Discord: blocked by its policy, or a URL mapping missing)
window.__libErr = [];
window.addEventListener('error', function (e) {
  var el = e.target;
  if (el && el.tagName === 'SCRIPT' && el.src) window.__libErr.push(el.src.replace(location.origin, '').split('?')[0].slice(0, 60));
}, true);
