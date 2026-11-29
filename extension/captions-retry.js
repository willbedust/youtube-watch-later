(() => {
  let attempt;
  const id = () => location.pathname === '/watch' && new URLSearchParams(location.search).get('v');
  const button = () => document.querySelector('.ytp-subtitles-button');
  const pressed = () => button()?.getAttribute('aria-pressed');
  const mainVideo = () => document.querySelector('#movie_player video.html5-main-video');
  const empty = (e, a) => {
    const url = new URL(e.name);
    return url.origin === location.origin && url.pathname === '/api/timedtext' && url.searchParams.get('v') === a.id &&
      e.responseStatus === 200 && e.decodedBodySize === 0 && e.startTime >= a.start;
  };

  document.addEventListener('yt-navigate-finish', () => { attempt = null; });
  document.addEventListener('click', event => {
    if (!event.isTrusted || !event.target.closest?.('.ytp-subtitles-button')) return;
    attempt = null;
    if (pressed() !== 'false' || !id() || document.querySelector('#movie_player.ad-showing')) return;
    const a = attempt = { id: id(), start: performance.now(), buffering: mainVideo()?.readyState < 3 };
    setTimeout(() => { if (attempt === a) attempt = null; }, 15000);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.isTrusted && event.key.toLowerCase() === 'c' && !event.target.closest?.('input, textarea, [contenteditable=true]')) attempt = null;
  }, true);
  document.addEventListener('playing', event => {
    const a = attempt;
    if (!a?.buffering || event.target !== mainVideo()) return;
    a.buffering = false;
    setTimeout(() => {
      if (attempt !== a || id() !== a.id || pressed() !== 'false') return;
      attempt = null;
      button().click();
    }, 2000);
  }, true);
  // YouTube sometimes returns an empty 200 for timedtext; toggling CC off and on re-requests the track.
  new PerformanceObserver(list => {
    const a = attempt;
    if (!a || id() !== a.id || pressed() !== 'true' || document.querySelector('.ytp-caption-segment') || !list.getEntries().some(e => empty(e, a))) return;
    attempt = null;
    const b = button();
    b.click();
    setTimeout(() => { if (id() === a.id && b.getAttribute('aria-pressed') === 'false') b.click(); }, 300);
  }).observe({ type: 'resource' });
})();
