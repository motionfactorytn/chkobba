/* Coins wallet (local for now, Supabase later), gifts between players, and the shared YouTube jukebox. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var COIN = '<i class="coin"></i>';

  /* ---------------- Wallet ----------------
     Offline: coins live on this device. Signed in (Cloud): the server is the source of truth —
     the game updates the number right away, then the server's answer replaces it (or undoes it on error). */
  var cloud = null;
  function key(k) { return cloud ? k + '.cloud' : k; } // keep the offline wallet separate from the account cache
  var KEY = 'chkobba.coins', START = 100, coins = START;
  try { var raw = localStorage.getItem(KEY); if (raw !== null && !isNaN(+raw)) coins = Math.floor(+raw); } catch (e) { /* ignore */ }
  function saveCoins() {
    try { localStorage.setItem(key(KEY), String(coins)); } catch (e) { /* ignore */ }
    document.querySelectorAll('.coin-count').forEach(function (el) {
      el.textContent = coins;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    });
  }
  function serverFailed() { if (cloud) cloud.refresh(); if (window.App) App.toast(t('serverError')); }
  var Wallet = {
    get: function () { return coins; },
    set: function (c) { coins = c | 0; saveCoins(); }, // can be negative (table-breaker fines)
    // a fine is always taken, even below zero; the wallet then shows a negative amount
    fine: function (n, reason) {
      if (window.SPECTATING) return; // watching somebody else's match: their fines are not mine
      coins -= n; saveCoins();
      if (cloud && reason) cloud.spend(reason).then(function (r) { if (r && typeof r.coins === 'number') Wallet.set(r.coins); }, serverFailed);
    },
    // reason = what the server checks ('chkobba', 'win', 'daily', 'mission:x', 'refund_music')
    add: function (n, reason) {
      if (window.SPECTATING) return; // watching somebody else's match: their rewards are not mine
      coins += n; saveCoins();
      if (cloud && reason) cloud.earn(reason).then(function (r) { Wallet.set(r.coins); }, serverFailed);
    },
    // reason = 'music' | 'gift:<id>'; to = receiver's account id (gift box)
    spend: function (n, reason, to) {
      if (coins < n) return false;
      coins -= n; saveCoins();
      if (cloud && reason) cloud.spend(reason, to).catch(function () { coins += n; saveCoins(); serverFailed(); });
      return true;
    },
    refresh: saveCoins
  };

  /* ---------------- Stars, lifetime stats, daily gift, daily missions ---------------- */
  function loadJSON(k, def) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : def; } catch (e) { return def; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  var stats = loadJSON('chkobba.stats', { stars: 0, wins: 0, matches: 0, chk: 0 });
  function saveStats() {
    saveJSON(key('chkobba.stats'), stats);
    document.querySelectorAll('.star-count').forEach(function (el) { el.textContent = stats.stars; });
  }
  var Stats = {
    get: function () { return stats; },
    add: function (k, n) { if (window.SPECTATING) return; stats[k] = (stats[k] || 0) + (n || 1); saveStats(); },
    refresh: saveStats
  };

  var DAILY_KEY = 'chkobba.daily';
  var Daily = {
    available: function () { try { return localStorage.getItem(DAILY_KEY) !== today(); } catch (e) { return false; } },
    refresh: function () { var b = $('btnDaily'); if (b) b.classList.toggle('ready', Daily.available()); }
  };
  function openDaily() {
    var ready = Daily.available();
    Modal.open('<h2>' + t('dailyGift') + '</h2>' +
      '<div class="daily-box' + (ready ? ' ready' : '') + '" id="dailyBox"><img src="assets/ui/gift.png" alt=""></div>' +
      '<p class="sheet-note" id="dailyNote">' + (ready ? t('dailyReady') : t('dailyDone')) + '</p>' +
      '<div class="sheet-actions">' + (ready ? '<button class="btn lime" id="btnOpenGift">' + t('openGift') + '</button>' : '<button class="btn" data-close>' + t('close') + '</button>') + '</div>', {
      onMount: function (sh) {
        var b = sh.querySelector('#btnOpenGift');
        if (!b) return;
        b.onclick = function () {
          if (!Daily.available()) return;
          Sfx.unlock();
          try { localStorage.setItem(DAILY_KEY, today()); } catch (e) { /* ignore */ }
          var box = sh.querySelector('#dailyBox');
          box.classList.add('open');
          Sfx.gift('crown');
          var r = box.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2, ['🪙', '✨', '⭐'], 14, 110);
          b.outerHTML = '<button class="btn" data-close>' + t('close') + '</button>'; // closed by the panel itself
          Daily.refresh();
          function show(n) {
            var note = sh.querySelector('#dailyNote'); if (!note) return;
            note.innerHTML = n > 0 ? '<b class="big-reward">+' + n + ' ' + COIN + '</b>' : t('dailyDone');
            if (n > 0) Sfx.reward();
          }
          if (cloud) {
            // the server picks the amount and makes sure it's only once a day per account
            cloud.earn('daily').then(function (res) { Wallet.set(res.coins); show(res.amount); }, function () { show(0); serverFailed(); });
          } else {
            var n = 5 + Math.floor(Math.random() * 6); // daily gift: 5 to 10 coins (never more than 10)
            setTimeout(function () { Wallet.add(n); show(n); }, 400);
          }
        };
      }
    });
  }

  // daily tasks across the five games (asked by the game owner): 2 coins each
  var MISSIONS = [
    { id: 'rounds', goal: 3, reward: 2 },  // Chkobba: play 3 rounds
    { id: 'm50', goal: 2, reward: 2 },     // Chkobba -50: play 2 rounds
    { id: 'liar', goal: 1, reward: 2 },    // Cheat: catch a liar
    { id: 'behim', goal: 1, reward: 2 },   // Behim: finish a match
    { id: 'rami', goal: 1, reward: 2 },    // Rami: play a round to the end
    { id: 'win', goal: 1, reward: 2 }      // win a match in any of the games
  ];
  var ms = loadJSON('chkobba.missions', null);
  function freshMissions() { if (!ms || ms.date !== today()) ms = { date: today(), prog: {}, claimed: {} }; }
  freshMissions();
  var Missions = {
    track: function (id, n) {
      if (window.SPECTATING) return; // spectators don't progress daily tasks with somebody else's match
      freshMissions();
      var m = MISSIONS.filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      ms.prog[id] = Math.min(m.goal, (ms.prog[id] || 0) + (n || 1));
      saveJSON('chkobba.missions', ms);
      Missions.refresh();
    },
    claimable: function () {
      freshMissions();
      return MISSIONS.filter(function (m) { return (ms.prog[m.id] || 0) >= m.goal && !ms.claimed[m.id]; }).length;
    },
    refresh: function () { var b = $('missionBadge'); if (b) { var n = Missions.claimable(); b.textContent = n || ''; b.classList.toggle('show', n > 0); } }
  };
  function openMissions() {
    freshMissions();
    function render(sh) {
      sh.querySelector('#missionList').innerHTML = MISSIONS.map(function (m) {
        var p = ms.prog[m.id] || 0, done = p >= m.goal, got = !!ms.claimed[m.id];
        var act = got ? '<span class="m-done">✓</span>' : done ? '<button class="btn small lime" data-claim="' + m.id + '">' + t('claim') + '</button>'
          : '<span class="m-reward">' + COIN + m.reward + '</span>';
        return '<div class="mission' + (got ? ' got' : '') + '"><div class="m-text"><b>' + t('m_' + m.id, { n: m.goal }) + '</b>' +
          '<div class="m-bar"><i style="width:' + (100 * p / m.goal) + '%"></i><span>' + p + ' / ' + m.goal + '</span></div></div>' + act + '</div>';
      }).join('');
      sh.querySelectorAll('[data-claim]').forEach(function (b) {
        b.onclick = function () {
          var m = MISSIONS.filter(function (x) { return x.id === b.dataset.claim; })[0];
          if (!m || ms.claimed[m.id] || (ms.prog[m.id] || 0) < m.goal) return;
          ms.claimed[m.id] = 1; saveJSON('chkobba.missions', ms);
          Wallet.add(m.reward, 'mission:' + m.id); Sfx.reward();
          var r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, ['🪙', '✨'], 8, 60);
          Missions.refresh(); render(sh);
        };
      });
    }
    Modal.open('<h2>' + t('missions') + '</h2><p class="sheet-note">' + t('missionsNote') + '</p><div class="mission-list" id="missionList"></div>' +
      '<div class="sheet-actions"><button class="btn" data-close>' + t('close') + '</button></div>', { wide: true, onMount: render });
  }

  /* ---------------- Shop (tables) ---------------- */
  function T_(id, price, file, ar, en, group) { return { id: id, price: price, img: 'assets/tables/' + file, name: { ar: ar, en: en }, group: group || 'design' }; }
  var TABLES = [
    T_('green', 0, 'green.webp', 'الطاولة الخضراء', 'Green table'),
    T_('red', 200, 'red.webp', 'الطاولة الحمراء', 'Red table'),
    T_('classic', 100, 'classic.webp', 'الكلاسيكية', 'Classic'),
    T_('oval', 100, 'oval.webp', 'البيضاوية الذهبية', 'Golden oval'),
    T_('goldrim', 100, 'goldrim.webp', 'الإطار الذهبي', 'Gold rim'),
    T_('corners', 100, 'corners.webp', 'الزوايا الذهبية', 'Gold corners'),
    T_('mint', 120, 'mint.webp', 'الجلد الأخضر', 'Mint leather'),
    T_('field', 120, 'field.webp', 'الملعب', 'Football field'),
    T_('cream', 120, 'cream.webp', 'الكريمية', 'Cream'),
    T_('tricolor', 120, 'tricolor.webp', 'الألوان الثلاثة', 'Tricolor'),
    T_('aces', 130, 'aces.webp', 'الآسات', 'Four aces'),
    T_('chkobba', 130, 'chkobba.webp', 'شعار شكبة', 'Chkobba logo'),
    // club tables
    T_('est', 150, 'est.webp', 'الترجي الرياضي', 'Espérance', 'club'),
    T_('ca', 150, 'ca.webp', 'النادي الإفريقي', 'Club Africain', 'club'),
    T_('ess', 150, 'ess.webp', 'النجم الساحلي', 'Étoile du Sahel', 'club'),
    T_('css', 150, 'css.webp', 'النادي الصفاقسي', 'CS Sfaxien', 'club'),
    T_('st', 150, 'st.webp', 'الملعب التونسي', 'Stade Tunisien', 'club'),
    T_('usm', 150, 'usm.webp', 'الاتحاد المنستيري', 'US Monastir', 'club'),
    T_('cab', 150, 'cab.webp', 'النادي البنزرتي', 'CA Bizertin', 'club'),
    T_('real', 150, 'real.webp', 'ريال مدريد', 'Real Madrid', 'club'),
    T_('barca', 150, 'barca.jpg', 'برشلونة', 'Barcelona', 'club'),
    T_('lfc', 150, 'lfc.jpg', 'ليفربول', 'Liverpool', 'club')
  ];
  function tableName(x) { return x.name[I18n.lang] || x.name.ar; }
  // Card backs: every skin has a normal back and a chkobba-pile version (assets/cards/back[-skin][-chkobba].png).
  var BACKS = [
    { id: 'classic', price: 0 },
    { id: 'yellow', price: 20 },
    { id: 'red', price: 20 },
    { id: 'navy', price: 20 },
    { id: 'mosaic', price: 30, name: { ar: 'الفسيفساء', en: 'Mosaic' } },
    { id: 'suits', price: 30, name: { ar: 'الأشكال', en: 'Suits' } },
    { id: 'pixel', price: 30, name: { ar: 'البكسل', en: 'Pixel suits' } },
    { id: 'pink', price: 30, name: { ar: 'الوردي', en: 'Pink' } },
    { id: 'goldstar', price: 30, name: { ar: 'النجمة الذهبية', en: 'Gold star' } },
    { id: 'navystar', price: 30, name: { ar: 'النجمة الكحلية', en: 'Navy star' } },
    { id: 'shards', price: 40, name: { ar: 'الشظايا', en: 'Shards' } }
  ];
  // Animated emotes (sprite strips in assets/emotes, 23 frames each). Owned id = 'e-' + emote.
  // frames = sprite frames, dur = seconds for one play, loops = plays per send, sound = has assets/emotes/<id>.mp3
  var ANIM = [
    { id: 'haah', price: 40, frames: 23, dur: 0.96, loops: 2, name: 'HAAH' },
    { id: 'haha', price: 40, frames: 23, dur: 0.96, loops: 2, name: 'HAHA' },
    { id: 'hmm', price: 40, frames: 23, dur: 0.96, loops: 2, name: 'HMMM' },
    { id: 'puff', price: 40, frames: 23, dur: 0.96, loops: 2, name: 'PUFF' },
    { id: 'wa33', price: 40, frames: 23, dur: 0.96, loops: 2, name: 'WA33' },
    // animated stickers with their own sound (10 fps, length matches the sound)
    { id: 'g61', price: 60, frames: 50, dur: 5.17, loops: 1, sound: true, name: 'GE61' },
    { id: 'g62', price: 60, frames: 41, dur: 4.21, loops: 1, sound: true, name: 'GE62' },
    { id: 'g63', price: 60, frames: 39, dur: 4.08, loops: 1, sound: true, name: 'GE63' },
    { id: 'g64', price: 60, frames: 52, dur: 5.36, loops: 1, sound: true, name: 'GE64' },
    { id: 'g65', price: 60, frames: 29, dur: 3.06, loops: 1, sound: true, name: 'GE65' },
    { id: 'g66', price: 60, frames: 25, dur: 2.66, loops: 1, sound: true, name: 'GE66' },
    { id: 'g67', price: 60, frames: 46, dur: 4.75, loops: 1, sound: true, name: 'GE67' },
    { id: 'g610', price: 60, frames: 53, dur: 5.46, loops: 1, sound: true, name: 'GE610' },
    { id: 'g611', price: 60, frames: 22, dur: 2.38, loops: 1, sound: true, name: 'GE611' }
  ];
  function animById(id) { return ANIM.filter(function (a) { return a.id === id; })[0]; }
  // Built-in emotes are sprite strips; emotes added from the dashboard are animated GIF/WebP images (a.url).
  function spriteStyle(a, loops) {
    if (a.url) return 'background-image:url(' + a.url + ');background-size:contain;background-position:center;background-repeat:no-repeat;animation:none';
    return 'background-image:url(assets/emotes/' + a.id + '.png);animation:emoteSprite ' + a.dur + 's steps(' + a.frames + ', jump-none) ' + (loops || 'infinite');
  }
  function emoteThumb(a) { return a.url || 'assets/emotes/' + a.id + '-thumb.png'; }
  function emoteSound(a) { return a.snd || 'assets/emotes/' + a.id + '.mp3'; }
  function emoteName(a) { return a.label ? (a.label[I18n.lang] || a.label.ar) : a.name; }
  setTimeout(function () { ANIM.forEach(function (a) { if (!a.url) { var im = new Image(); im.src = 'assets/emotes/' + a.id + '.png'; } }); }, 2500);
  var CUSTOM_BACKS = {}; // card backs added from the dashboard: id -> { img, img2 }
  function backImg(id, chk) {
    var c = CUSTOM_BACKS[id]; if (c) return chk ? c.img2 : c.img;
    return 'assets/cards/back' + (id === 'classic' ? '' : '-' + id) + (chk ? '-chkobba' : '') + '.png';
  }

  /* ---------- catalogue from the server (dashboard) ---------- */
  // Only files from the game's own Supabase storage bucket are accepted; inside Discord they go through the proxy.
  function shopUrl(u) {
    if (typeof u !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/chkobba-shop\/[^"'<>\s()\\]+$/.test(u)) return '';
    var cfg = window.CHKOBBA_CONFIG || {};
    return window.IN_DISCORD && cfg.supabaseUrl ? u.replace(/^https:\/\/[a-z0-9-]+\.supabase\.co/, cfg.supabaseUrl) : u;
  }
  function addCatalog(rows) {
    (rows || []).forEach(function (r) {
      if (!r || typeof r.id !== 'string') return;
      var price = r.price | 0;
      if (!r.custom) { // built-in item: just take the server price (the dashboard can change it)
        var bid = r.id.replace(/^[be]-/, '');
        var list = r.kind === 'table' ? TABLES : r.kind === 'back' ? BACKS : r.kind === 'emote' ? ANIM : [];
        list.forEach(function (x) { if (x.id === (r.kind === 'table' ? r.id : bid)) x.price = price; });
        return;
      }
      var img = shopUrl(r.img); if (!img) return;
      var nm = { ar: String(r.name_ar || '').slice(0, 40), en: String(r.name_en || r.name_ar || '').slice(0, 40) };
      var hidden = r.active === false;
      if (r.kind === 'table' && /^c[a-z0-9]{5}$/.test(r.id)) {
        if (!TABLES.some(function (x) { return x.id === r.id; })) TABLES.push({ id: r.id, price: price, img: img, name: nm, group: 'design', custom: true, hidden: hidden });
      } else if (r.kind === 'back' && /^b-c[a-z0-9]{5}$/.test(r.id)) {
        var id = r.id.slice(2);
        CUSTOM_BACKS[id] = { img: img, img2: shopUrl(r.img2) || img };
        if (window.Cards) { Cards.customBacks = Cards.customBacks || {}; Cards.customBacks[id] = CUSTOM_BACKS[id]; }
        if (!BACKS.some(function (x) { return x.id === id; })) BACKS.push({ id: id, price: price, name: nm, custom: true, hidden: hidden });
      } else if (r.kind === 'emote' && /^e-c[a-z0-9]{5}$/.test(r.id)) {
        var eid = r.id.slice(2), snd = shopUrl(r.sound);
        if (!animById(eid)) ANIM.push({ id: eid, price: price, frames: 1, dur: 3, loops: 1, url: img, snd: snd, sound: !!snd, name: nm.ar, label: nm, custom: true, hidden: hidden });
      }
    });
    applyTable();
    if (shopView) renderShop();
  }

  var SHOP_KEY = 'chkobba.shop', shop = { owned: ['green', 'b-classic'], table: 'green', back: 'classic' };
  try { var rs = JSON.parse(localStorage.getItem(SHOP_KEY) || 'null'); if (rs && Array.isArray(rs.owned)) shop = rs; } catch (e) { /* ignore */ }
  ['green', 'b-classic'].forEach(function (id) { if (shop.owned.indexOf(id) < 0) shop.owned.push(id); });
  if (shop.owned.indexOf(shop.table) < 0) shop.table = 'green';
  if (!shop.back || shop.owned.indexOf('b-' + shop.back) < 0) shop.back = 'classic';
  // noSync = don't send the chosen table/back to the server (e.g. when the data just came from it)
  function saveShop(noSync) {
    try { localStorage.setItem(key(SHOP_KEY), JSON.stringify(shop)); } catch (e) { /* ignore */ }
    applyTable();
    if (cloud && !noSync) cloud.equip(shop.table, shop.back).catch(function () { /* keep local choice */ });
  }

  // Signed in: take coins, stats and purchases from the server row.
  function applyServer(row) {
    coins = row.coins; saveCoins();
    stats.stars = row.stars; stats.wins = row.wins; stats.matches = row.matches; stats.chk = row.chk; saveStats();
    shop.owned = (row.owned || []).slice();
    ['green', 'b-classic'].forEach(function (id) { if (shop.owned.indexOf(id) < 0) shop.owned.push(id); });
    shop.table = row.table_id || 'green'; shop.back = row.back_id || 'classic';
    saveShop(true);
    if (shopView) renderShop();
  }
  function setCloud(c) { cloud = c; }
  function tableById(id) { return TABLES.filter(function (x) { return x.id === id; })[0] || TABLES[0]; }
  // In an online room everyone plays on the host's table with the host's card back (roomSkin);
  // it is only shown, never saved, and is cleared when the player leaves the room.
  var roomSkin = null, tablePics = {};
  function applyTable() {
    var g = $('game'); if (!g) return;
    var tid = roomSkin ? roomSkin.table : shop.table, bid = roomSkin ? roomSkin.back : shop.back;
    var cur = tableById(tid);
    // load the picture now: the game screen is hidden until a match starts, so the browser would only fetch it then,
    // and the plain green colour behind it showed for a moment before the real table appeared
    if (!tablePics[cur.img]) { tablePics[cur.img] = new Image(); tablePics[cur.img].src = cur.img; }
    TABLES.forEach(function (x) { g.classList.remove('table-' + x.id); });
    g.style.background = 'url(' + cur.img + ') center / cover no-repeat, #0f5a33';
    if (window.Cards && Cards.setBack) Cards.setBack(bid);
  }
  function mySkin() { return { table: shop.table, back: shop.back }; }
  function setRoomSkin(s) {
    var next = null;
    if (s && typeof s === 'object') {
      var okT = TABLES.some(function (x) { return x.id === s.table; });
      var okB = BACKS.some(function (x) { return x.id === s.back; });
      next = { table: okT ? s.table : 'green', back: okB ? s.back : 'classic' };
    }
    if (JSON.stringify(next) === JSON.stringify(roomSkin)) return;
    roomSkin = next;
    applyTable();
  }
  // only the chosen table is preloaded; shop previews load on demand

  /* ---------- Shop: full-screen store with category tabs, product cards and a preview sheet ---------- */
  var SHOP_TABS = ['free', 'table', 'club', 'back', 'emote']; // 'free' = Free coins (ads, follow / join rewards)
  var shopTab = 'table', shopView = null;

  function cardFan(ids) {
    return '<div class="sp-fan">' + ids.map(function (src, i) { return '<img alt="" src="' + src + '" style="--i:' + (i - (ids.length - 1) / 2) + '">'; }).join('') + '</div>';
  }

  // Items of one category, with everything the card and the preview need.
  function shopItems(kind) {
    if (kind === 'table' || kind === 'club') {
      return TABLES.filter(function (x) { return (x.group === 'club') === (kind === 'club') && (!x.hidden || shop.owned.indexOf(x.id) >= 0); }).map(function (x) {
        return { kind: 'table', key: x.id, price: x.price, name: tableName(x), selectable: true, on: shop.table === x.id,
          preview: function (big) {
            // small cards show the table alone; the big preview adds a little hand at the bottom
            return '<div class="sp-art table" style="background-image:url(' + x.img + ')">' +
              (big ? cardFan([Cards.url('h10'), Cards.url('d7'), Cards.url('s1')]) : '') + '</div>';
          },
          use: function () { shop.table = x.id; } };
      });
    }
    if (kind === 'emote') {
      return ANIM.filter(function (x) { return !x.hidden || shop.owned.indexOf('e-' + x.id) >= 0; }).map(function (x) {
        return { kind: kind, key: 'e-' + x.id, price: x.price, name: emoteName(x), sound: !!x.sound, anim: x,
          preview: function (big) {
            return '<div class="sp-art emote"><span class="emote-sprite" style="' + spriteStyle(x, big ? 1 : null) + (big ? ' forwards' : '') + '"></span></div>';
          },
          use: function () {} };
      });
    }
    return BACKS.filter(function (x) { return !x.hidden || shop.owned.indexOf('b-' + x.id) >= 0; }).map(function (x) {
      return { kind: 'back', key: 'b-' + x.id, price: x.price, name: x.name ? (x.name[I18n.lang] || x.name.ar) : t('back_' + x.id), selectable: true, on: shop.back === x.id,
        preview: function (big) {
          return '<div class="sp-art backs">' + cardFan(big ? [backImg(x.id), backImg(x.id), backImg(x.id, true)] : [backImg(x.id), backImg(x.id)]) + '</div>';
        },
        use: function () { shop.back = x.id; } };
    });
  }
  function findItem(key) { return shopItems('table').concat(shopItems('club'), shopItems('back'), shopItems('emote')).filter(function (it) { return it.key === key; })[0]; }
  function isOwned(it) { return it.price === 0 || shop.owned.indexOf(it.key) >= 0; }

  function stateHtml(it) {
    if (it.on) return '<span class="sp-state on">✓ ' + t('inUse') + '</span>';
    if (isOwned(it)) return it.selectable ? '<button type="button" class="sp-btn use" data-use="' + it.key + '">' + t('use') + '</button>'
      : '<span class="sp-state owned">✓ ' + t('owned') + '</span>';
    return '<button type="button" class="sp-btn price" data-buy="' + it.key + '">' + COIN + '<b>' + it.price + '</b></button>';
  }

  function renderShop() {
    if (!shopView) return;
    var items = shopItems(shopTab);
    shopView.querySelectorAll('.sp-tab').forEach(function (b) {
      if (b.dataset.tab === 'free') { b.classList.toggle('on', shopTab === 'free'); b.querySelector('small').textContent = '+' + freeLeft() * 50; return; }
      var k = b.dataset.tab, all = shopItems(k), own = all.filter(isOwned).length;
      b.classList.toggle('on', k === shopTab);
      b.querySelector('small').textContent = own + '/' + all.length;
    });
    shopView.querySelector('.sp-grid').className = 'sp-grid ' + shopTab;
    if (shopTab === 'free') { renderFree(); return; }
    shopView.querySelector('.sp-grid').innerHTML = items.map(function (it) {
      var owned = isOwned(it), star = it.kind === 'emote' && owned, fav = star && isFavEmote(it.anim.id);
      return '<div class="sp-card' + (it.on ? ' on' : '') + (owned ? ' owned' : '') + (star ? ' has-star' : '') + '" data-key="' + it.key + '">' +
        (star ? '<button type="button" class="sp-star' + (fav ? ' on' : '') + '" data-fav="' + it.anim.id + '" aria-label="' + t('favAdd') + '" aria-pressed="' + fav + '">★</button>' : '') +
        (it.sound ? '<span class="sp-tag">🔊</span>' : '') + (it.price === 0 ? '<span class="sp-tag free">' + t('free') + '</span>' : '') +
        '<div class="sp-preview">' + it.preview(false) + '</div>' +
        '<div class="sp-info"><b>' + it.name + '</b>' + stateHtml(it) + '</div></div>';
    }).join('');
    shopView.querySelectorAll('.sp-card').forEach(function (c) {
      c.onclick = function (e) {
        var use = e.target.closest('[data-use]'), fv = e.target.closest('[data-fav]');
        Sfx.unlock();
        if (fv) { // the star: in / out of the ★ list
          var isOn = toggleFav(fv.dataset.fav);
          fv.classList.toggle('on', isOn); fv.setAttribute('aria-pressed', isOn);
          if (isOn) Sfx.equip(); else Sfx.click();
          App.toast(t(isOn ? 'favAdded' : 'favRemoved')); return;
        }
        if (use) { Sfx.equip(); findItem(use.dataset.use).use(); saveShop(); renderShop(); App.toast(t('equipped')); return; }
        openShopItem(c.dataset.key);
      };
    });
  }

  // Preview sheet: big preview, then buy / use. Buying happens only here (a second, deliberate tap).
  function openShopItem(key) {
    var it = findItem(key);
    if (!it) return;
    var owned = isOwned(it);
    var cat = { table: t('tables'), back: t('cardBacks'), emote: t('animEmotes') }[it.kind];
    var action = it.on ? '<div class="sp-big-state">✓ ' + t('inUse') + '</div>'
      : owned ? (it.selectable ? '<button class="btn lime big" id="spUse">' + t('use') + '</button>' : '<div class="sp-big-state">✓ ' + t('owned') + '</div>')
      : '<button class="btn big sp-buy" id="spBuy">' + t('buy') + ' · ' + COIN + it.price + '</button>';
    Modal.open('<div class="sp-detail">' +
      '<div class="sp-cat">' + cat + '</div><h2>' + it.name + (it.sound ? ' 🔊' : '') + '</h2>' +
      '<div class="sp-stage ' + it.kind + '">' + it.preview(true) + '</div>' +
      (it.kind === 'emote' ? '<button class="sp-replay" id="spReplay" type="button">▶ ' + t('preview') + '</button>' : '') +
      '<p class="sp-desc">' + t('desc_' + it.kind) + '</p>' +
      '<div class="wallet-line">' + COIN + '<b class="coin-count">' + coins + '</b></div>' +
      '<div class="sheet-actions">' + action + '</div><div class="err" id="spErr"></div></div>', {
      wide: true, cls: 'shop-sheet',
      onMount: function (sh) {
        function play() {
          if (it.kind !== 'emote') return;
          var stage = sh.querySelector('.sp-stage'); stage.innerHTML = it.preview(true);
          if (it.sound) Sfx.playUrl(emoteSound(it.anim));
        }
        play();
        var rp = sh.querySelector('#spReplay'); if (rp) rp.onclick = function () { Sfx.unlock(); play(); };
        var u = sh.querySelector('#spUse');
        if (u) u.onclick = function () { Sfx.equip(); it.use(); saveShop(); Modal.close(); renderShop(); App.toast(t('equipped')); };
        var b = sh.querySelector('#spBuy');
        if (b) b.onclick = function () {
          Sfx.unlock();
          if (!Wallet.spend(it.price)) {
            sh.querySelector('#spErr').innerHTML = t('notEnough') + '<br><small>' + t('earnHint') + '</small>';
            b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return;
          }
          Sfx.bought();
          shop.owned.push(it.key); if (it.selectable) it.use();
          if (cloud) {
            // the server checks the price and the balance; its answer becomes the truth
            saveShop(true);
            cloud.buy(it.key).then(function () { if (it.selectable) { it.use(); saveShop(); } }, serverFailed);
          } else saveShop();
          var r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top, ['✨', '🪙', '⭐'], 12, 90);
          Modal.close(); renderShop();
          App.toast(t('bought', { item: it.name }));
        };
      }
    });
  }

  /* ---------- Free coins: 5 rewarded ads = 50 coins (Android app), and 50 coins once for following / joining each of
     Motion Factory's pages (Facebook page, Facebook group, Discord server). Following can't be checked automatically:
     the player opens the link, comes back, and takes the coins. The server pays each follow reward only once per account. */
  var FREE_KEY = 'chkobba.free';
  var free = loadJSON(FREE_KEY, {}); // { fbpage: 'done' | <time the link was opened> }
  var FB_SVG = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M14 8.5V6.8c0-.8.5-1 1-1h2.3V2.1L14.2 2C10.8 2 10 4.5 10 6.2v2.3H7.6v3.9H10V22h4v-9.6h3l.4-3.9H14z"/></svg>';
  var GROUP_SVG = '<svg viewBox="0 0 24 24" fill="#fff"><circle cx="8" cy="8" r="3.2"/><circle cx="16.5" cy="8.5" r="2.6"/><path d="M1.5 19c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6v1h-13zM15 20v-1c0-2-.7-3.6-1.9-4.8.9-.5 2-.7 3.4-.7 3 0 5.5 2 5.5 5v1.5z"/></svg>';
  var DISCORD_SVG = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.5 0L8.7 3a19.6 19.6 0 0 0-4.9 1.5C.7 9.1-.2 13.6.3 18.1a19.8 19.8 0 0 0 6 3l1.3-2.1a12.7 12.7 0 0 1-2-1l.5-.4a14.1 14.1 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.6-5.2-.9-9.7-3.6-13.7zM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z"/></svg>';
  function freeLinks() { return (window.CHKOBBA_CONFIG && window.CHKOBBA_CONFIG.social) || {}; }
  function freeSocial() {
    var L = freeLinks();
    return [
      { id: 'fbpage', cls: 'fb', icon: FB_SVG, url: L.fbPage, name: t('freeFbPage'), act: t('freeFollow') },
      { id: 'fbgroup', cls: 'fb', icon: GROUP_SVG, url: L.fbGroup, name: t('freeFbGroup'), act: t('freeJoin') },
      { id: 'discord', cls: 'dc', icon: DISCORD_SVG, url: L.discord, name: t('freeDiscord'), act: t('freeJoin') }
    ].filter(function (x) { return x.url; });
  }
  // done on this device, or already paid to this account (the server keeps a 'social:<id>' mark in owned)
  function freeDone(id) { return free[id] === 'done' || shop.owned.indexOf('social:' + id) >= 0; }
  function freeLeft() { return freeSocial().filter(function (x) { return !freeDone(x.id); }).length; }
  // the link was opened at least 5 s ago (the time to follow / join): the coins can be taken
  function freeOpened(id) { var v = free[id]; return typeof v === 'number' && Date.now() - v > 5000; }
  function openLink(url) {
    var C = window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform()) { location.href = url; return; } // the app hands it to Facebook / the browser
    if (window.Cloud && Cloud.openExternal) Cloud.openExternal(url); else window.open(url, '_blank', 'noopener');
  }
  function renderFree() {
    var A = window.Ads, n = A ? A.count() : 0, goal = A ? A.GOAL : 5, adBtn;
    if (!A || !A.available()) adBtn = '<span class="sp-state">' + t('freeAppOnly') + '</span>';
    else if (n >= goal) adBtn = '<button type="button" class="sp-btn claim" data-free="ads-claim">' + COIN + '<b>' + t('freeTake') + '</b></button>';
    else if (A.ready()) adBtn = '<button type="button" class="sp-btn watch" data-free="ads-watch">▶ ' + t('freeWatch') + '</button>';
    else adBtn = '<span class="sp-state">' + t('freeAdLoading') + '</span>';
    var pips = ''; for (var i = 0; i < goal; i++) pips += '<i class="' + (i < n ? 'on' : '') + '"></i>';
    var html = '<div class="sp-card free-card"><span class="sp-tag coin">+50 ' + COIN + '</span>' +
      '<div class="sp-preview"><div class="sp-art free-art ads"><span class="fa-ic">📺</span><span class="fa-pips">' + pips + '</span><b class="fa-count">' + n + ' / ' + goal + '</b></div></div>' +
      '<div class="sp-info"><b>' + t('freeAds') + '</b>' + adBtn + '</div></div>';
    html += freeSocial().map(function (x) {
      var done = freeDone(x.id);
      var btn = done ? '<span class="sp-state on">✓ ' + t('freeDone') + '</span>'
        : freeOpened(x.id) ? '<button type="button" class="sp-btn claim" data-free="claim" data-id="' + x.id + '">' + COIN + '<b>' + t('freeTake') + '</b></button>'
        : '<button type="button" class="sp-btn open ' + x.cls + '" data-free="open" data-id="' + x.id + '">' + x.act + '</button>';
      return '<div class="sp-card free-card' + (done ? ' owned' : '') + '">' + (done ? '' : '<span class="sp-tag coin">+50 ' + COIN + '</span>') +
        '<div class="sp-preview"><div class="sp-art free-art ' + x.cls + '"><span class="fa-logo">' + x.icon + '</span></div></div>' +
        '<div class="sp-info"><b>' + x.name + '</b>' + btn + '</div></div>';
    }).join('');
    var grid = shopView.querySelector('.sp-grid');
    grid.innerHTML = html + '<p class="free-note">' + t('freeNote') + '</p>';
    grid.onclick = function (e) {
      var b = e.target.closest('[data-free]'); if (!b) return;
      Sfx.unlock();
      var what = b.dataset.free, id = b.dataset.id;
      if (what === 'ads-watch') { Sfx.click(); if (!window.Ads.watch()) App.toast(t('freeAdLoading')); renderFree(); return; }
      if (what === 'ads-claim') { if (window.Ads.claim()) { Sfx.reward(); var r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top, ['🪙', '✨'], 12, 80); App.toast('+50 ' + COIN); } renderFree(); return; }
      var item = freeSocial().filter(function (x) { return x.id === id; })[0]; if (!item) return;
      if (what === 'open') { Sfx.click(); free[id] = Date.now(); saveJSON(FREE_KEY, free); openLink(item.url); setTimeout(function () { if (shopView && shopTab === 'free') renderShop(); }, 5200); return; }
      if (what === 'claim' && !freeDone(id)) {
        free[id] = 'done'; saveJSON(FREE_KEY, free);
        Wallet.add(50, 'social:' + id); // the server pays it once per account
        Sfx.reward(); var r2 = b.getBoundingClientRect(); burst(r2.left + r2.width / 2, r2.top, ['🪙', '✨', '⭐'], 14, 90);
        App.toast('+50 ' + COIN); renderShop();
      }
    };
  }
  // back from Facebook / Discord, or an ad finished: refresh the Free coins cards
  document.addEventListener('visibilitychange', function () { if (!document.hidden && shopView && shopTab === 'free') renderShop(); });
  if (window.Ads) Ads.onChange(function () { if (shopView && shopTab === 'free') renderShop(); });

  function closeShop() {
    if (!shopView) return;
    var v = shopView; shopView = null;
    v.classList.add('leaving');
    setTimeout(function () { v.remove(); }, 220);
  }

  function openShop(tab) {
    if (tab) shopTab = tab;
    if (shopView) { renderShop(); return; }
    var v = shopView = document.createElement('div');
    v.className = 'shop-view';
    v.innerHTML = '<div class="menu-bg"></div>' +
      '<header class="mbar top sp-top">' +
        '<button class="exit-icon bar" id="spClose" type="button" aria-label="back"></button>' +
        '<div class="title-pill small">' + t('shop') + '</div>' +
        '<div class="sp-wallet">' + COIN + '<b class="coin-count">' + coins + '</b></div>' +
      '</header>' +
      '<nav class="sp-tabs">' + SHOP_TABS.map(function (k) {
        var icon = { free: '🎁', table: '🟩', club: '⚽', back: '🂠', emote: '😂' }[k];
        var label = { free: t('freeCoins'), table: t('tables'), club: t('clubTables'), back: t('cardBacks'), emote: t('animEmotes') }[k];
        return '<button type="button" class="sp-tab' + (k === 'free' ? ' free' : '') + '" data-tab="' + k + '"><span class="ic">' + icon + '</span><b>' + label + '</b><small></small></button>';
      }).join('') + '</nav>' +
      '<div class="sp-body"><div class="sp-grid"></div></div>';
    document.getElementById('app').appendChild(v);
    var bg = document.querySelector('#menu .menu-bg'); if (bg) v.querySelector('.menu-bg').innerHTML = bg.innerHTML;
    v.querySelector('#spClose').innerHTML = '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M8 10l22-5v56L8 56z"/><path d="M34 8h10a4 4 0 014 4v10h-5v-9h-9zM34 51h9v-9h5v10a4 4 0 01-4 4H34z"/><path d="M40 29h14v-7l10 10-10 10v-7H40z"/></svg>';
    v.querySelector('#spClose').onclick = function () { Sfx.click(); closeShop(); };
    v.querySelectorAll('.sp-tab').forEach(function (b) {
      b.onclick = function () { Sfx.swap(); shopTab = b.dataset.tab; renderShop(); v.querySelector('.sp-body').scrollTop = 0; };
    });
    renderShop();
  }
  function ownsEmote(id) { return shop.owned.indexOf('e-' + id) >= 0; }
  // favourites: the ★ list of the emote window in a match (kept on this device)
  var FAV_KEY = 'chkobba.favEmotes', favs = loadJSON(FAV_KEY, []); if (!Array.isArray(favs)) favs = [];
  function isFavEmote(id) { return favs.indexOf(id) >= 0 && ownsEmote(id); }
  function toggleFav(id) {
    if (!ownsEmote(id)) return false;
    var i = favs.indexOf(id); if (i >= 0) favs.splice(i, 1); else favs.push(id);
    saveJSON(FAV_KEY, favs); return i < 0;
  }

  /* ---------------- Gifts ---------------- */
  var GIFTS = {
    kiss: { e: '💋', price: 5 },
    coffee: { e: '☕', price: 10 },
    drink: { e: '🥤', price: 15 },
    tomato: { e: '🍅', price: 5 },
    crown: { e: '👑', price: 50 },
    juice: { e: '🧃', price: 8 },
    rose: { e: '🌹', price: 10 },
    choco: { e: '🍫', price: 12 },
    ring: { e: '💍', price: 30 },
    box: { e: '🎁', price: 100, gives: 80 } // the receiver gets 80 coins in their own wallet
  };
  var GIFT_ORDER = ['kiss', 'rose', 'coffee', 'juice', 'drink', 'choco', 'tomato', 'ring', 'crown', 'box'];
  var giftLock = false;

  function openGiftPicker(name, onPick, toUid) {
    var html = '<h2>' + t('giftTo', { name: escHtml(name) }) + '</h2>' +
      '<div class="wallet-line">' + COIN + '<b class="coin-count">' + coins + '</b></div>' +
      '<div class="gift-grid">' + GIFT_ORDER.map(function (id) {
        var g = GIFTS[id];
        return '<button type="button" class="gift-btn' + (g.gives ? ' special' : '') + '" data-g="' + id + '"' + (coins < g.price ? ' data-poor="1"' : '') + '>' +
          (g.gives ? '<span class="gives">+' + g.gives + ' ' + t('forThem') + '</span>' : '') +
          '<span class="ge">' + g.e + '</span><b>' + t('g_' + id) + '</b><small>' + COIN + g.price + '</small></button>';
      }).join('') + '</div><div class="err" id="giftErr"></div>' +
      (window.Online && toUid ? Online.playerActionsHtml(toUid) : ''); // add friend / block / report (players with an account)
    Modal.open(html, {
      onMount: function (sh) {
        if (window.Online && toUid) Online.wirePlayerActions(sh, toUid, name);
        sh.querySelectorAll('.gift-btn').forEach(function (b) {
          b.onclick = function () {
            Sfx.unlock();
            if (giftLock) return;
            var g = GIFTS[b.dataset.g];
            if (!Wallet.spend(g.price, 'gift:' + b.dataset.g, toUid)) {
              sh.querySelector('#giftErr').textContent = t('notEnough');
              b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
              return;
            }
            giftLock = true; setTimeout(function () { giftLock = false; }, 1200);
            Modal.close();
            onPick(b.dataset.g);
          };
        });
      }
    });
  }

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  function fxEl(cls, html, x, y) {
    var el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    $('fx').appendChild(el);
    return el;
  }

  function burst(x, y, chars, n, spread) {
    for (var i = 0; i < n; i++) {
      var a = (Math.PI * 2 * i) / n + Math.random() * .5, d = (spread || 60) * (.6 + Math.random() * .6);
      var p = fxEl('gift-particle', chars[i % chars.length], x, y);
      var anim = p.animate([
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 },
        { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px), calc(-50% + ' + (Math.sin(a) * d - 20) + 'px)) scale(1)', opacity: 1, offset: .6 },
        { transform: 'translate(calc(-50% + ' + Math.cos(a) * d * 1.2 + 'px), calc(-50% + ' + (Math.sin(a) * d + 10) + 'px)) scale(.8)', opacity: 0 }
      ], { duration: 1100 + Math.random() * 400, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
      (function (el) { anim.finished.then(function () { el.remove(); }, function () { el.remove(); }); setTimeout(function () { el.remove(); }, 2000); })(p);
    }
  }

  function linger(el, ms) {
    setTimeout(function () {
      var a = el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }], { duration: 400, fill: 'forwards' });
      a.finished.then(function () { el.remove(); }, function () { el.remove(); });
      setTimeout(function () { el.remove(); }, 600);
    }, ms);
  }

  function impact(id, p, toRect) {
    Sfx.gift(id);
    var g = GIFTS[id];
    if (id === 'kiss') {
      var k = fxEl('gift-stay kiss', g.e, p.x, p.y);
      burst(p.x, p.y, ['❤️', '💕', '💖'], 9, 70);
      linger(k, 1800);
    } else if (id === 'coffee' || id === 'drink') {
      var c = fxEl('gift-stay ' + id, g.e + '<i></i><i></i><i></i>', p.x, p.y - 6);
      linger(c, 2600);
    } else if (id === 'tomato') {
      var s = fxEl('splat', '<svg viewBox="0 0 120 120"><path fill="#d8261a" d="M60 18c8 0 9 14 17 12s12-13 18-7-4 14 2 20 17 3 17 12-13 8-14 15 11 13 5 19-16-1-21 5 0 17-9 18-9-12-16-10-10 13-17 9 1-14-5-19-17 2-19-7 11-11 9-17-14-9-10-16 15 0 18-6-2-17 5-21 14 7 20 2 2-18 9-18z"/><circle fill="#ff6a4d" cx="50" cy="50" r="10" opacity=".7"/><circle fill="#ffe08a" cx="72" cy="62" r="3"/><circle fill="#ffe08a" cx="56" cy="74" r="3"/><circle fill="#ffe08a" cx="44" cy="62" r="2.5"/><circle fill="#ffe08a" cx="70" cy="44" r="2.5"/></svg>', p.x, p.y);
      s.style.width = s.style.height = Math.max(90, toRect.height * 2.4) + 'px';
      burst(p.x, p.y, ['•'], 10, 60);
      linger(s, 2400);
    } else if (id === 'crown') {
      var cr = fxEl('gift-stay crown', g.e, p.x, toRect.top - 4);
      burst(p.x, toRect.top, ['✨', '⭐', '✨'], 10, 80);
      linger(cr, 3600);
    } else if (id === 'juice') {
      var j = fxEl('gift-stay drink', g.e + '<i></i><i></i><i></i>', p.x, p.y - 6);
      burst(p.x, p.y, ['🍊', '💧'], 6, 50);
      linger(j, 2400);
    } else if (id === 'rose') {
      var ro = fxEl('gift-stay rose', g.e, p.x, p.y);
      burst(p.x, p.y, ['🌸', '❤️', '🌸'], 10, 75);
      linger(ro, 2200);
    } else if (id === 'choco') {
      var ch = fxEl('gift-stay', g.e, p.x, p.y);
      burst(p.x, p.y, ['🍫', '✨'], 7, 55);
      linger(ch, 2200);
    } else if (id === 'ring') {
      var ri = fxEl('gift-stay ring', g.e, p.x, p.y);
      burst(p.x, p.y, ['💎', '✨', '💖'], 12, 85);
      linger(ri, 3000);
    } else if (id === 'box') {
      var bx = fxEl('gift-stay box', g.e, p.x, p.y);
      setTimeout(function () {
        bx.classList.add('open');
        burst(p.x, p.y, ['🪙', '🪙', '✨'], 16, 110);
        var lbl = fxEl('box-amount', '+' + g.gives + ' ' + COIN, p.x, p.y - 40);
        setTimeout(function () { lbl.remove(); }, 1800);
        Sfx.coin();
      }, 700);
      linger(bx, 1400);
    }
  }

  // Animate a gift flying from one rect to another (rects in viewport coords).
  // Expensive gifts get a show: the crown rises slowly from the sender, travels to the middle of the screen,
  // shines there, then dives onto the receiver. The gift box flies to the middle, shakes, then goes to the receiver.
  function showFly(id, a, b, toRect, onLanded) {
    var g = GIFTS[id], crown = id === 'crown';
    var c = { x: innerWidth / 2, y: innerHeight * .44 };
    var T = crown ? { appear: 1000, toMid: 1100, shine: 1300, dive: 650 } : { appear: 500, toMid: 800, shine: 1200, dive: 600 };
    var total = T.appear + T.toMid + T.shine + T.dive;
    var o1 = T.appear / total, o2 = (T.appear + T.toMid) / total, o3 = (T.appear + T.toMid + T.shine) / total;
    var big = crown ? 4 : 3.2;
    function at(p, s, r) { return 'translate(' + p.x + 'px,' + p.y + 'px) translate(-50%,-50%) scale(' + s + ') rotate(' + (r || 0) + 'deg)'; }
    var el = fxEl('gift-fly show-' + id, g.e, 0, 0);
    var frames = crown ? [
      { transform: at(a, 0, -20), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
      { transform: at({ x: a.x, y: a.y - 30 }, 1.3, 0), opacity: 1, offset: o1, easing: 'cubic-bezier(.45,0,.3,1)' },
      { transform: at(c, big, 0), opacity: 1, offset: o2 },
      { transform: at(c, big * 1.08, 0), opacity: 1, offset: (o2 + o3) / 2 },
      { transform: at(c, big, 0), opacity: 1, offset: o3, easing: 'cubic-bezier(.6,0,.8,.4)' },
      { transform: at(b, 1, 0), opacity: 1 }
    ] : [
      { transform: at(a, 0, 0), opacity: 0, easing: 'cubic-bezier(.2,1.6,.4,1)' },
      { transform: at(a, 1.4, 0), opacity: 1, offset: o1, easing: 'cubic-bezier(.45,0,.3,1)' },
      { transform: at(c, big, 360), opacity: 1, offset: o2 },
      { transform: at(c, big, 348), opacity: 1, offset: o2 + (o3 - o2) * .15 },
      { transform: at(c, big, 372), opacity: 1, offset: o2 + (o3 - o2) * .3 },
      { transform: at(c, big, 350), opacity: 1, offset: o2 + (o3 - o2) * .45 },
      { transform: at(c, big * 1.15, 360), opacity: 1, offset: o2 + (o3 - o2) * .7 },
      { transform: at(c, big, 360), opacity: 1, offset: o3, easing: 'cubic-bezier(.6,0,.8,.4)' },
      { transform: at(b, 1, 720), opacity: 1 }
    ];
    Sfx.whoosh();
    var anim = el.animate(frames, { duration: total, fill: 'forwards' });
    // the moment in the middle of the screen: dim the table a bit, light rays, sparkles
    setTimeout(function () {
      var dim = fxEl('gift-dim', '', 0, 0);
      var rays = fxEl('gift-rays' + (crown ? ' gold' : ''), '', c.x, c.y);
      var glow = fxEl('gift-glow' + (crown ? ' gold' : ''), '', c.x, c.y);
      Sfx.gift(crown ? 'crown' : 'box');
      burst(c.x, c.y, crown ? ['✨', '⭐', '💫', '✨'] : ['🎉', '✨', '🪙', '🎊'], crown ? 18 : 16, crown ? 170 : 140);
      if (crown) setTimeout(function () { burst(c.x, c.y, ['✨', '⭐'], 12, 220); }, 500);
      setTimeout(function () { [dim, rays, glow].forEach(function (n) { n.classList.add('out'); setTimeout(function () { n.remove(); }, 400); }); }, T.shine - 150);
    }, T.appear + T.toMid);
    var done = false, last = null, trailFrom = T.appear + T.toMid + T.shine, t0 = performance.now();
    (function trail() {
      if (done) return;
      var now = performance.now() - t0;
      var r = el.getBoundingClientRect();
      if (r.width && (now < T.appear + T.toMid || now > trailFrom)) {
        var p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        var from = last || p, dist = Math.hypot(p.x - from.x, p.y - from.y), steps = Math.max(1, Math.ceil(dist / 9));
        for (var i = 1; i <= steps; i++) {
          var k = i / steps;
          var tr = fxEl('gift-trail' + (crown ? ' gold' : ''), '', from.x + (p.x - from.x) * k, from.y + (p.y - from.y) * k);
          (function (node) { setTimeout(function () { node.remove(); }, 650); })(tr);
        }
        last = p;
      } else last = null;
      requestAnimationFrame(trail);
    })();
    function land() {
      if (done) return; done = true; el.remove();
      var fl = fxEl('gift-flash', '', b.x, b.y); setTimeout(function () { fl.remove(); }, 700);
      impact(id, b, toRect);
      if (onLanded) setTimeout(onLanded, crown ? 3600 : 1800);
    }
    anim.finished.then(land, land);
    setTimeout(land, total + 150);
  }

  function fly(id, fromRect, toRect, onLanded) {
    var g = GIFTS[id];
    if (!g || !fromRect || !toRect) return;
    var a = center(fromRect), b = center(toRect);
    if (id === 'crown' || id === 'box') { showFly(id, a, b, toRect, onLanded); return; }
    var lift = Math.max(90, Math.abs(a.x - b.x) * .25);
    var mid = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - lift };
    var el = fxEl('gift-fly', g.e, 0, 0);
    Sfx.whoosh();
    var anim = el.animate([
      { transform: 'translate(' + a.x + 'px,' + a.y + 'px) translate(-50%,-50%) scale(.4) rotate(0deg)' },
      { transform: 'translate(' + mid.x + 'px,' + mid.y + 'px) translate(-50%,-50%) scale(1.5) rotate(200deg)', offset: .5 },
      { transform: 'translate(' + b.x + 'px,' + b.y + 'px) translate(-50%,-50%) scale(1) rotate(360deg)' }
    ], { duration: 850, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'forwards' });
    var done = false;
    // Glow tail: drop fading light blobs along the path every frame while the gift flies.
    var last = null;
    (function trail() {
      if (done) return;
      var r = el.getBoundingClientRect();
      if (r.width) {
        var p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        var from = last || p, dist = Math.hypot(p.x - from.x, p.y - from.y), steps = Math.max(1, Math.ceil(dist / 9));
        for (var i = 1; i <= steps; i++) {
          var k = i / steps;
          var tr = fxEl('gift-trail', '', from.x + (p.x - from.x) * k, from.y + (p.y - from.y) * k);
          (function (node) { setTimeout(function () { node.remove(); }, 650); })(tr);
        }
        last = p;
      }
      requestAnimationFrame(trail);
    })();
    function land() {
      if (done) return; done = true; el.remove();
      var fl = fxEl('gift-flash', '', b.x, b.y); setTimeout(function () { fl.remove(); }, 700);
      impact(id, b, toRect);
      if (onLanded) setTimeout(onLanded, id === 'crown' ? 3600 : 1800);
    }
    anim.finished.then(land, land);
    setTimeout(land, 950);
  }

  /* ---------------- Jukebox (YouTube, shared by everyone in the room) ---------------- */
  var MAX_MS = 5 * 60 * 1000, MUSIC_PRICE = 5;
  var yt = { api: null, player: null, id: '', by: '', mine: false, endAt: 0, timer: 0, tapTimer: 0, muted: false, volume: 0.7 };

  function parseId(s) {
    s = String(s || '').trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    var m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(s);
    return m ? m[1] : '';
  }

  function loadApi() {
    if (yt.api) return yt.api;
    yt.api = new Promise(function (resolve, reject) {
      if (window.YT && window.YT.Player) { resolve(); return; }
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (prev) prev(); resolve(); };
      var s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = function () { yt.api = null; reject(); };
      document.head.appendChild(s);
      setTimeout(function () { if (!(window.YT && window.YT.Player)) { yt.api = null; reject(); } }, 15000);
    });
    return yt.api;
  }

  function fmt(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  function tickJukebox() {
    if (!yt.id) return;
    var left = yt.endAt - Date.now();
    var p = yt.player;
    if (p && p.getDuration && p.getCurrentTime) {
      var d = p.getDuration() * 1000, c = p.getCurrentTime() * 1000;
      if (d > 0) left = Math.min(left, d - c);
    }
    $('jbTime').textContent = fmt(left);
    if (Date.now() >= yt.endAt) Jukebox.stop();
  }

  function failed() {
    var mine = yt.mine;
    Jukebox.stop();
    if (mine) { Wallet.add(MUSIC_PRICE, 'refund_music'); App.toast(t('ytErrorRefund')); }
    else App.toast(t('ytError'));
  }

  var Jukebox = {
    MAX_MS: MAX_MS, PRICE: MUSIC_PRICE,
    parseId: parseId,
    // the Android app (Google Play) has no YouTube music: the button is hidden and songs from other players are not played
    off: function () { var C = window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); },
    current: function () { return yt.id ? { id: yt.id, by: yt.by } : null; },
    play: function (id, byName, mine) {
      if (!parseId(id) || Jukebox.off()) return;
      Jukebox.stop(true);
      yt.id = id; yt.by = byName; yt.mine = !!mine; yt.endAt = Date.now() + MAX_MS;
      Music.quiet(true);
      var box = $('jukebox');
      box.classList.add('show');
      box.classList.remove('needs-tap');
      $('jbBy').textContent = byName;
      $('jbTime').textContent = fmt(MAX_MS);
      App.toast(t('musicBy', { name: byName }));
      clearInterval(yt.timer); yt.timer = setInterval(tickJukebox, 500);
      loadApi().then(function () {
        if (yt.id !== id) return;
        var slot = $('jbVideo');
        slot.innerHTML = '<div id="ytSlot"></div>';
        yt.player = new YT.Player('ytSlot', {
          width: 160, height: 90, videoId: id,
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, iv_load_policy: 3 },
          events: {
            onReady: function (e) {
              if (yt.id !== id) return;
              e.target.setVolume(Math.round(yt.volume * 100));
              if (yt.muted) e.target.mute(); else e.target.unMute();
              e.target.playVideo();
              clearTimeout(yt.tapTimer);
              yt.tapTimer = setTimeout(function () {
                // Autoplay with sound can be blocked until this viewer taps the page.
                var st = yt.player && yt.player.getPlayerState ? yt.player.getPlayerState() : -1;
                if (yt.id === id && st !== 1 && st !== 3) $('jukebox').classList.add('needs-tap');
              }, 3000);
            },
            onStateChange: function (e) {
              if (yt.id !== id) return;
              if (e.data === 1) $('jukebox').classList.remove('needs-tap');
              if (e.data === 0) Jukebox.stop();
            },
            onError: function () { if (yt.id === id) failed(); }
          }
        });
      }, function () { if (yt.id === id) failed(); });
    },
    stop: function (silent) {
      clearInterval(yt.timer); clearTimeout(yt.tapTimer);
      if (yt.player) { try { yt.player.destroy(); } catch (e) { /* ignore */ } }
      yt.player = null; yt.id = ''; yt.by = ''; yt.mine = false;
      var v = $('jbVideo'); if (v) v.innerHTML = '';
      var box = $('jukebox'); if (box) box.classList.remove('show', 'needs-tap');
      if (!silent) Music.quiet(false);
    },
    setVolume: function (v) {
      yt.volume = v;
      if (yt.player && yt.player.setVolume) { try { yt.player.setVolume(Math.round(v * 100)); } catch (e) { /* ignore */ } }
    },
    setMuted: function (m) {
      yt.muted = !!m;
      if (yt.player && yt.player.mute) { try { if (m) yt.player.mute(); else yt.player.unMute(); } catch (e) { /* ignore */ } }
    },
    tap: function () {
      if (yt.player && yt.player.playVideo) { try { yt.player.unMute(); yt.player.playVideo(); } catch (e) { /* ignore */ } }
      $('jukebox').classList.remove('needs-tap');
    }
  };

  function openMusicSheet(onConfirm) {
    var now = Jukebox.current();
    var html = '<div class="mu">' +
      '<div class="mu-head"><span class="mu-disc"><i></i></span><h2>' + t('chooseMusic') + '</h2></div>' +
      '<div class="mu-chips"><span>🎧 ' + t('muEveryone') + '</span><span>⏱ ' + t('muMax') + '</span><span>' + COIN + ' ' + MUSIC_PRICE + '</span></div>' +
      (now ? '<div class="mu-now">♪ ' + t('musicReplace', { name: escHtml(now.by) }) + '</div>' : '') +
      '<div class="mu-input"><span class="mu-yt">▶</span>' +
        '<input id="ytUrl" dir="ltr" autocomplete="off" spellcheck="false" placeholder="' + t('muPaste') + '">' +
        '<button type="button" class="mu-paste" id="ytPaste">' + t('paste') + '</button></div>' +
      '<div class="mu-card" id="ytCard">' +
        '<div class="mu-thumb" id="ytThumb"><span class="mu-empty">🎵</span></div>' +
        '<div class="mu-status" id="ytStatus">' + t('muWaiting') + '</div>' +
      '</div>' +
      '<button class="btn lime big mu-go" id="ytGo" disabled><span>' + t('muPlay') + '</span><span class="mu-price">' + COIN + MUSIC_PRICE + '</span></button>' +
      '<div class="mu-wallet">' + t('muBalance') + ' ' + COIN + '<b class="coin-count">' + coins + '</b></div>' +
      '<div class="err" id="ytErr"></div></div>';
    Modal.open(html, {
      cls: 'music-sheet',
      onMount: function (sh) {
        var inp = sh.querySelector('#ytUrl'), go = sh.querySelector('#ytGo'), thumb = sh.querySelector('#ytThumb'),
          status = sh.querySelector('#ytStatus'), card = sh.querySelector('#ytCard'), err = sh.querySelector('#ytErr');
        var id = '', checkSeq = 0;
        function setState(s, text) { card.className = 'mu-card ' + s; status.textContent = text; go.disabled = s !== 'ok'; }
        // verify: the link must contain a YouTube id AND its thumbnail must exist (unknown videos have none)
        function check() {
          id = parseId(inp.value); err.textContent = '';
          var seq = ++checkSeq;
          if (!inp.value.trim()) { thumb.innerHTML = '<span class="mu-empty">🎵</span>'; setState('', t('muWaiting')); return; }
          if (!id) { thumb.innerHTML = '<span class="mu-empty">✕</span>'; setState('bad', t('badLink')); return; }
          setState('checking', t('muChecking'));
          thumb.innerHTML = '<div class="spinner"></div>';
          var im = new Image();
          im.onload = function () {
            if (seq !== checkSeq) return;
            if (im.naturalWidth <= 120) { thumb.innerHTML = '<span class="mu-empty">✕</span>'; setState('bad', t('muNotFound')); return; }
            thumb.innerHTML = ''; thumb.appendChild(im); thumb.insertAdjacentHTML('beforeend', '<span class="mu-play">▶</span>');
            setState('ok', '✓ ' + t('muOk'));
          };
          im.onerror = function () { if (seq === checkSeq) { thumb.innerHTML = '<span class="mu-empty">✕</span>'; setState('bad', t('muNotFound')); } };
          im.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
        }
        inp.oninput = check;
        sh.querySelector('#ytPaste').onclick = function () {
          Sfx.click();
          if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then(function (txt) { inp.value = (txt || '').trim(); check(); }, function () { inp.focus(); });
          } else inp.focus();
        };
        go.onclick = function () {
          Sfx.unlock();
          if (!id || go.disabled) return;
          if (!Wallet.spend(MUSIC_PRICE, 'music')) { err.textContent = t('notEnough'); go.classList.remove('shake'); void go.offsetWidth; go.classList.add('shake'); return; }
          Sfx.coin();
          Modal.close();
          onConfirm(id);
        };
        setTimeout(function () { inp.focus(); }, 50);
      }
    });
  }

  function escHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  window.Social = {
    Wallet: Wallet, GIFTS: GIFTS, Jukebox: Jukebox, COIN: COIN,
    openShop: openShop, applyTable: applyTable, mySkin: mySkin, setRoomSkin: setRoomSkin,
    ANIM: ANIM, animById: animById, spriteStyle: spriteStyle, emoteThumb: emoteThumb, emoteSound: emoteSound, addCatalog: addCatalog, ownsEmote: ownsEmote, isFavEmote: isFavEmote,
    openEmoteShop: function () { openShop('emote'); }, closeShop: closeShop,
    Stats: Stats, Daily: Daily, Missions: Missions, openDaily: openDaily, openMissions: openMissions,
    openGiftPicker: openGiftPicker, openMusicSheet: openMusicSheet, fly: fly,
    applyServer: applyServer, setCloud: setCloud, isCloud: function () { return !!cloud; }
  };
})();
