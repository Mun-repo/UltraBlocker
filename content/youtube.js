// Le retrait des pubs est fait par les règles des listes (scriptlets). Ici : seulement le filet de sécurité.
// Aucune fonction de la page n'est modifiée, pour rester discret.
(() => {
  const style = document.createElement('style');
  style.textContent = 'ytd-enforcement-message-view-model, tp-yt-paper-dialog:has(ytd-enforcement-message-view-model) { display: none !important }';
  const start = () => {
    document.documentElement.append(style);
    setInterval(() => {
      // Une pub passée entre les mailles : on saute directement à sa fin.
      const ad = document.querySelector('.html5-video-player.ad-showing video');
      if (ad && isFinite(ad.duration) && ad.currentTime < ad.duration - 0.1) ad.currentTime = ad.duration;
      document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click();
      const warning = document.querySelector('ytd-enforcement-message-view-model');
      if (!warning) return;
      (warning.closest('tp-yt-paper-dialog') || warning).remove();
      document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach(e => e.remove());
      document.documentElement.style.overflow = document.body.style.overflow = '';
      document.querySelector('video.html5-main-video')?.play().catch(() => {});
    }, 400);
  };
  document.documentElement ? start() : addEventListener('DOMContentLoaded', start);
})();
