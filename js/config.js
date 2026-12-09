/* Online services. Leave the Supabase values empty to play fully offline (coins saved on this device only).
   Values from: Supabase Dashboard → Project Settings → API Keys (Project URL + publishable key). */
window.CHKOBBA_CONFIG = {
  supabaseUrl: 'https://sikinyfpvcvmnbuwkpsz.supabase.co',
  supabaseAnonKey: 'sb_publishable_iB5e5AGXkcG30xbDC9ZKHg_s0DD25yR', // public key (safe in the game); never put the secret / service_role key here
  contactEmail: 'nakazakidha@gmail.com', // support email shown on privacy.html / terms.html
  discordClientId: '1579584403158601781'  // Discord Activity app (public id)
};

/* Discord Activity: the game runs on <app_id>.discordsays.com and may only talk to the outside through
   Discord's proxy (/.proxy/<prefix>), using the URL Mappings set in the Discord Developer Portal:
     /supabase → sikinyfpvcvmnbuwkpsz.supabase.co   /peerjs → 0.peerjs.com
     /unpkg → unpkg.com   /jsdelivr → cdn.jsdelivr.net
     /discordcdn → cdn.discordapp.com   /googleusercontent → lh3.googleusercontent.com  (profile pictures) */
window.IN_DISCORD = /\.discordsays\.com$/.test(location.hostname) || /[?&]frame_id=/.test(location.search);
if (window.IN_DISCORD) {
  window.CHKOBBA_CONFIG.supabaseUrl = location.origin + '/.proxy/supabase';
  // Discord's security policy blocks inline <script> blocks and direct CDN links, so the libraries are added from
  // this (allowed) file, through Discord's proxy. They load in order, before the game scripts below.
  document.write('<script src="/.proxy/unpkg/peerjs@1.5.4/dist/peerjs.min.js"><\/script>' +
    '<script src="/.proxy/jsdelivr/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"><\/script>' +
    '<script src="js/vendor/discord-sdk.js?v=30"><\/script>'); // Discord Embedded App SDK (login inside the Activity)
}
