(() => {
  if (window.enhancerSpeedSync) return;
  window.enhancerSpeedSync = true;

  const properties = ['playbackRate', 'defaultPlaybackRate'];
  const descriptors = Object.fromEntries(properties.map(name =>
    [name, Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, name)]
  ));
  let previous;
  let videoId;
  let previousPlayer;

  function sync() {
    const id = location.pathname === '/watch' && new URLSearchParams(location.search).get('v');
    const player = id && document.querySelector('#movie_player.html5-video-player');
    if (!player || !id) {
      previous = previousPlayer = videoId = null;
      return;
    }
    if (videoId !== id || previousPlayer !== player) previous = null;
    videoId = id;
    previousPlayer = player;
    if (player.classList.contains('ad-showing')) return;

    const video = player.querySelector('video.html5-main-video');
    if (!video || video === previous) return;
    if (previous) {
      for (const name of properties) {
        descriptors[name].set.call(video, descriptors[name].get.call(previous));
      }
    }
    function currentVideo(oldVideo) {
      if (oldVideo.isConnected || !player.isConnected || location.pathname !== '/watch' ||
          new URLSearchParams(location.search).get('v') !== id ||
          player.classList.contains('ad-showing')) return oldVideo;
      sync();
      return player.querySelector('video.html5-main-video') || oldVideo;
    }
    for (const name of properties) {
      const descriptor = descriptors[name];
      Object.defineProperty(video, name, {
        configurable: true,
        get() {
          return descriptor.get.call(currentVideo(this));
        },
        set(value) {
          descriptor.set.call(currentVideo(this), value);
        }
      });
    }
    previous = video;
  }

  new MutationObserver(sync).observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class']
  });
  sync();
})();
