/* Spectators (Discord rooms): the eye with the number of spectators, shown top-left to everybody in the room, and the
   bar of a person who is watching (who they follow, switch player, send a gift). Shared by the three game screens. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var count = 0;

  function eye() {
    var e = $('specEye');
    if (!e) {
      e = document.createElement('div'); e.id = 'specEye'; e.className = 'spec-eye';
      e.innerHTML = '<span class="se-ic">👁</span><b></b>';
      $('game').appendChild(e);
    }
    return e;
  }
  var Spect = {
    // number of spectators (0 hides the eye)
    setCount: function (n) {
      count = n | 0;
      var e = eye();
      e.querySelector('b').textContent = count;
      e.classList.toggle('show', count > 0);
      e.title = t('specCount', { n: count });
    },
    reset: function () { Spect.setCount(0); },
    // a spectator's gift starts from the eye, which lights up
    eyeRect: function () {
      var e = eye(); e.classList.add('show');
      e.classList.remove('glow'); void e.offsetWidth; e.classList.add('glow');
      setTimeout(function () { e.classList.remove('glow'); if (!count) e.classList.remove('show'); }, 1600);
      var r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    // the bar of the person watching
    start: function (name, onSwitch, onGift) {
      window.SPECTATING = true;
      document.body.classList.add('spectating');
      var b = $('specBar');
      if (!b) { b = document.createElement('div'); b.id = 'specBar'; b.className = 'spec-bar'; document.body.appendChild(b); }
      b.innerHTML = '<span class="sb-eye">👁</span><span class="sb-who">' + t('specWatching', { name: '<b>' + esc(name) + '</b>' }) + '</span>' +
        '<button class="btn small" type="button" id="specSwitch">' + t('specSwitch') + '</button>' +
        '<button class="btn small lime" type="button" id="specGift">🎁 ' + t('specGift') + '</button>';
      b.querySelector('#specSwitch').onclick = function () { Sfx.click(); onSwitch(); };
      b.querySelector('#specGift').onclick = function () { Sfx.click(); onGift(); };
    },
    stop: function () {
      window.SPECTATING = false;
      document.body.classList.remove('spectating');
      var b = $('specBar'); if (b) b.remove();
    },
    // picker: the players' account photos (or coloured letters); cb(seat)
    pick: function (title, players, cb) {
      var COLS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17']];
      var list = players.filter(function (p) { return p.human; });
      if (!list.length) list = players;
      Modal.open('<h2>👁 ' + title + '</h2><div class="spec-pick">' + list.map(function (p) {
        var col = COLS[p.seat % 4];
        var face = p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av) ? '<img alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">' : esc((p.name || '?').trim().charAt(0).toUpperCase());
        return '<button type="button" class="sp-player" data-seat="' + p.seat + '"><span class="sp-face" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + face + '</span><b>' + esc(p.name) + '</b></button>';
      }).join('') + '</div>', {
        onMount: function (sh) {
          sh.querySelectorAll('[data-seat]').forEach(function (b) { b.onclick = function () { Sfx.click(); Modal.close(); cb(+b.dataset.seat); }; });
        }
      });
    }
  };
  window.Spect = Spect;
})();
