(() => {
  let attempt;
  const id = () => location.pathname === '/watch' && new URLSearchParams(location.search).get('v');
  const player = () => document.querySelector('#movie_player');
  const button = () => document.querySelector('.ytp-subtitles-button');
  const track = p => p?.getOption?.('captions', 'track');
  const sameTrack = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
  const valid = a => attempt === a && id() === a.id && player() === a.player && button() === a.button && !a.player.classList.contains('ad-showing');

  document.addEventListener('yt-navigate-finish', () => { attempt = null; });
  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    const b = button(), p = player();
    if (event.target.closest?.('.ytp-subtitles-button')) {
      const recovering = attempt?.recovering;
      attempt = null;
      if (recovering || !id() || !p || !b || b.getAttribute('aria-pressed') !== 'false') return;
      const video = document.querySelector('#movie_player video.html5-main-video');
      const a = attempt = { id: id(), player: p, button: b, start: performance.now(), buffering: !!video && video.readyState < 3, retried: false };
      setTimeout(() => {
        if (!valid(a)) return;
        if (b.getAttribute('aria-pressed') === 'true') a.track = track(p);
      }, 0);
      setTimeout(() => { if (attempt === a && !a.recovering) attempt = null; }, 15000);
    } else if (attempt && event.target.closest?.('.ytp-settings-menu .ytp-menuitem')) {
      const a = attempt, before = track(p), pressed = b?.getAttribute('aria-pressed');
      setTimeout(() => {
        if (attempt === a && (!sameTrack(before, track(p)) || pressed !== b?.getAttribute('aria-pressed'))) attempt = null;
      }, 0);
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.isTrusted && event.key.toLowerCase() === 'c' && !event.target.closest?.('input, textarea, [contenteditable=true]')) attempt = null;
  }, true);
  document.addEventListener('playing', event => {
    const a = attempt;
    if (!a || !a.buffering || a.retried || event.target !== document.querySelector('#movie_player video.html5-main-video')) return;
    a.buffering = false;
    setTimeout(() => {
      if (!valid(a) || a.retried || a.button.getAttribute('aria-pressed') !== 'false') return;
      const current = track(a.player);
      if (current?.languageCode && a.track?.languageCode && !sameTrack(a.track, current)) return;
      a.retried = true;
      a.button.click();
    }, 2000);
  }, true);
  new PerformanceObserver(list => {
    const a = attempt;
    if (!a || !valid(a) || a.retried || a.button.getAttribute('aria-pressed') !== 'true') return;
    const current = track(a.player);
    if (!current?.languageCode || (a.track?.languageCode && !sameTrack(a.track, current))) return;
    a.track = current;
    for (const entry of list.getEntries()) {
      let url;
      try { url = new URL(entry.name); } catch { continue; }
      if (url.origin !== location.origin || url.pathname !== '/api/timedtext' || entry.responseStatus !== 200 || entry.decodedBodySize !== 0 || !(entry.startTime >= a.start) || url.searchParams.get('v') !== a.id || url.searchParams.get('lang') !== a.track.languageCode || (url.searchParams.get('kind') || '') !== (a.track.kind || '') || (url.searchParams.get('tlang') || '') !== (a.track.translationLanguage?.languageCode || '') || document.querySelector('.ytp-caption-segment')) continue;
      a.retried = true;
      a.recovering = true;
      a.button.click();
      setTimeout(() => {
        const current = track(a.player);
        if (valid(a) && a.button.getAttribute('aria-pressed') === 'false' && (!current?.languageCode || sameTrack(a.track, current))) a.button.click();
        if (attempt === a) attempt = null;
      }, 300);
      break;
    }
  }).observe({ type: 'resource', buffered: false });
})();
