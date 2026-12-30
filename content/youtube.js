// Retire les pubs des réponses du lecteur YouTube, et saute celles qui passent quand même.
(() => {
  const KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  const prune = o => {
    if (o && typeof o === 'object') for (const t of [o, o.playerResponse]) if (t) for (const k of KEYS) delete t[k];
    return o;
  };
  const parse = JSON.parse;
  JSON.parse = function (...a) { return prune(parse.apply(this, a)); };
  const json = Response.prototype.json;
  Response.prototype.json = function () { return json.call(this).then(prune); };
  let initial;
  Object.defineProperty(window, 'ytInitialPlayerResponse', { configurable: true, get: () => initial, set: v => { initial = prune(v); } });

  setInterval(() => {
    const player = document.querySelector('.html5-video-player.ad-showing');
    if (!player) return;
    const v = player.querySelector('video');
    if (v && isFinite(v.duration)) v.currentTime = v.duration;
    document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click();
  }, 300);
})();
