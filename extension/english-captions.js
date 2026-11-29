(() => {
  let videoId, done, changed, retried, startupRetried, chosen, timeout;
  const id = () => location.pathname === '/watch' && new URLSearchParams(location.search).get('v');
  const player = () => document.querySelector('#movie_player');
  const button = () => document.querySelector('.ytp-subtitles-button');
  const ad = p => p?.classList.contains('ad-showing');
  const english = code => /^en(?:[-.]|$)/i.test(code || '');

  function sync() {
    if (!videoId || videoId !== id() || done || changed) return;
    const p = player();
    const b = button();
    const video = document.querySelector('#movie_player video.html5-main-video');
    if (!video || video.readyState < 2 || video.paused || video.currentTime <= 0) return;
    if (!p || !b || ad(p) || typeof p.getPlayerResponse !== 'function' || typeof p.setOption !== 'function') return;
    const response = p.getPlayerResponse();
    const tracks = response?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    const formats = response?.streamingData?.adaptiveFormats;
    const defaultLanguage = response?.videoDetails?.defaultAudioLanguage || response?.microformat?.playerMicroformatRenderer?.defaultAudioLanguage;
    if (!tracks || (!formats && !defaultLanguage) || (response?.videoDetails?.videoId && response.videoDetails.videoId !== videoId)) return;
    const audio = [...new Map((formats || []).filter(f => f.audioTrack).map(f => [f.audioTrack.id, f.audioTrack])).values()];
    const original = audio.find(t => t.audioIsDefault) || (audio.length === 1 ? audio[0] : null);
    const activeAudio = p.getAudioTrack?.();
    const activeLanguage = activeAudio?.getLanguageInfo?.()?.id;
    const explicitLanguage = code => /^[a-z]{2,3}(?:[-.]|$)/i.test(code || '') && !/^und(?:\.|$)/i.test(code);
    const language = (explicitLanguage(activeLanguage) && activeLanguage) || original?.id || activeLanguage || activeAudio?.id || defaultLanguage;
    const englishTracks = tracks.filter(t => english(t.languageCode) && !t.translationLanguage);
    const unknownLanguage = !language || /^und(?:\.|$)/i.test(language);
    const onlyEnglishAsr = audio.length <= 1 && englishTracks.filter(t => t.kind === 'asr').length === 1 && tracks.filter(t => t.kind === 'asr').length === 1;
    const isEnglish = english(language) || (unknownLanguage && (english(defaultLanguage) || (!defaultLanguage && onlyEnglishAsr)));
    if (!isEnglish || !englishTracks.length) { done = true; waiting.disconnect(); return; }
    chosen = englishTracks.find(t => t.kind !== 'asr') || englishTracks[0];
    const current = p.getOption?.('captions', 'track');
    if (b.getAttribute('aria-pressed') !== 'true' || current?.languageCode !== chosen.languageCode || (current?.kind || '') !== (chosen.kind || '')) {
      if (b.getAttribute('aria-pressed') !== 'true') b.click();
      p.loadModule?.('captions');
      p.setOption('captions', 'track', chosen);
    }
    done = true;
    waiting.disconnect();
    const expectedId = videoId;
    setTimeout(() => {
      if (startupRetried || changed || id() !== expectedId || player() !== p || button() !== b || ad(p) || b.getAttribute('aria-pressed') !== 'false') return;
      startupRetried = true;
      b.click();
      p.setOption('captions', 'track', chosen);
    }, 2000);
  }

  const waiting = new MutationObserver(sync);
  function navigate() {
    const next = id();
    if (next === videoId) return;
    videoId = next; done = changed = retried = startupRetried = false; chosen = null;
    clearTimeout(timeout);
    waiting.disconnect();
    if (!videoId) return;
    waiting.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    for (const delay of [500, 1500, 4000]) setTimeout(sync, delay);
    timeout = setTimeout(() => { if (!ad(player())) waiting.disconnect(); }, 15000);
    sync();
  }
  document.addEventListener('yt-navigate-finish', navigate);
  document.addEventListener('playing', sync, true);
  document.addEventListener('timeupdate', sync, true);
  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    if (event.target.closest?.('.ytp-subtitles-button')) changed = true;
    else if (event.target.closest?.('.ytp-settings-menu .ytp-menuitem')) {
      const p = player(), b = button(), before = p?.getOption?.('captions', 'track');
      const beforePressed = b?.getAttribute('aria-pressed'), expectedId = videoId;
      setTimeout(() => {
        const after = p?.getOption?.('captions', 'track');
        if (id() === expectedId && (b?.getAttribute('aria-pressed') !== beforePressed || after?.languageCode !== before?.languageCode || after?.kind !== before?.kind)) changed = true;
      }, 0);
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.isTrusted && event.key.toLowerCase() === 'c' && !event.target.closest?.('input, textarea, [contenteditable=true]')) changed = true;
  }, true);
  new PerformanceObserver(list => {
    if (!done || !chosen || changed || retried || videoId !== id()) return;
    const p = player(), b = button();
    const current = p?.getOption?.('captions', 'track');
    if (!p || !b || ad(p) || b.getAttribute('aria-pressed') !== 'true' || current?.languageCode !== chosen.languageCode || (current?.kind || '') !== (chosen.kind || '')) return;
    for (const entry of list.getEntries()) {
      let url;
      try { url = new URL(entry.name); } catch { continue; }
      if (url.origin !== location.origin || url.pathname !== '/api/timedtext' || entry.responseStatus !== 200 || entry.decodedBodySize !== 0 || url.searchParams.get('lang') !== chosen.languageCode || url.searchParams.get('v') !== videoId || (url.searchParams.get('kind') || '') !== (chosen.kind || '') || document.querySelector('.ytp-caption-segment')) continue;
      retried = true;
      b.click();
      const expectedId = videoId;
      setTimeout(() => {
        if (!changed && id() === expectedId && player() === p && !ad(p) && button() === b && b.getAttribute('aria-pressed') === 'false') b.click();
      }, 300);
      break;
    }
  }).observe({ type: 'resource', buffered: false });
  navigate();
})();
