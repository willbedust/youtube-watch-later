const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function setup({ audio = 'en-US.4', activeAudio = null, currentTrack = null, formats = null, pressed = 'false', ready = 4, tracks = [{ languageCode: 'en', kind: 'asr' }, { languageCode: 'en' }] } = {}) {
  let mutation, resource, clickListener, keyListener, navigate;
  const timers = [];
  const selected = [];
  let clicks = 0;
  const video = { readyState: ready, paused: ready < 2, currentTime: ready < 2 ? 0 : 1 };
  const button = { pressed, getAttribute() { return this.pressed; }, click() { clicks++; this.pressed = this.pressed === 'true' ? 'false' : 'true'; } };
  const player = { classList: { contains: () => false }, getPlayerResponse: () => ({ streamingData: { adaptiveFormats: formats || [{ audioTrack: { id: audio, audioIsDefault: true } }] }, captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } } }),
    getAudioTrack: () => activeAudio && (typeof activeAudio === 'string' ? { id: activeAudio } : activeAudio), getOption: () => selected.at(-1) || currentTrack, setOption(_module, _name, value) { selected.push(value); }, loadModule() {} };
  const document = { querySelector(selector) { if (selector === '#movie_player') return player; if (selector === '#movie_player video.html5-main-video') return video; if (selector === '.ytp-subtitles-button') return button; return null; }, addEventListener(type, callback) { if (type === 'click') clickListener = callback; if (type === 'keydown') keyListener = callback; if (type === 'yt-navigate-finish') navigate = callback; } };
  const context = { document, location: { pathname: '/watch', search: '?v=abc', origin: 'https://www.youtube.com' }, URL, URLSearchParams,
    MutationObserver: class { constructor(cb) { mutation = cb; } observe() {} disconnect() {} },
    PerformanceObserver: class { constructor(cb) { resource = cb; } observe() {} disconnect() {} },
    setTimeout(cb) { timers.push(cb); return timers.length; }, clearTimeout() {} };
  vm.runInNewContext(fs.readFileSync('extension/english-captions.js', 'utf8'), context);
  return { player, button, video, selected, get clicks() { return clicks; }, mutation: () => mutation(), resource: entries => resource({ getEntries: () => entries }), user: () => clickListener({ isTrusted: true, target: { closest: () => true } }), menu: () => clickListener({ isTrusted: true, target: { closest: selector => selector === '.ytp-settings-menu .ytp-menuitem' } }), key: () => keyListener({ isTrusted: true, key: 'c', target: { closest: () => false } }), navigate: () => navigate(), timers, context };
}

test('enables original English captions with manual track preferred', () => {
  const s = setup(); s.mutation();
  assert.equal(s.clicks, 1); assert.equal(s.selected.at(-1).kind, undefined);
});

test('does not enable translated captions for foreign audio', () => {
  const s = setup({ audio: 'ru-RU.1' }); s.mutation(); assert.equal(s.clicks, 0); assert.equal(s.selected.length, 0);
});

test('respects a manual change on the same video', () => {
  const s = setup(); s.mutation(); s.user(); s.button.pressed = 'false'; s.mutation(); assert.equal(s.clicks, 1);
});

test('retries once only on same-origin empty successful English timedtext', () => {
  const s = setup(); s.mutation();
  const entry = { name: 'https://www.youtube.com/api/timedtext?lang=en&v=abc', responseStatus: 200, decodedBodySize: 0 };
  s.resource([{ ...entry, name: 'https://example.com/api/timedtext?lang=en', responseStatus: 0 }]); assert.equal(s.clicks, 1);
  s.resource([entry]); assert.equal(s.clicks, 2); s.timers.at(-1)(); assert.equal(s.clicks, 3);
  s.resource([entry]); assert.equal(s.clicks, 3);
});


test('unknown single audio allows only unambiguous English ASR', () => {
  const yes = setup({ audio: 'und.1', tracks: [{ languageCode: 'en', kind: 'asr' }] }); yes.mutation(); assert.equal(yes.clicks, 1);
  const no = setup({ audio: 'und.1', tracks: [{ languageCode: 'en', kind: 'asr' }, { languageCode: 'ru', kind: 'asr' }] }); no.mutation(); assert.equal(no.clicks, 0);
});

test('rechecks captions after SPA navigation', () => {
  const s = setup(); s.mutation(); s.user(); s.context.location.search = '?v=next'; s.button.pressed = 'false'; s.navigate(); assert.equal(s.clicks, 2);
});

test('does not retry a response for a different video or track', () => {
  const s = setup(); s.mutation();
  s.resource([{ name: 'https://www.youtube.com/api/timedtext?lang=en&v=other', responseStatus: 200, decodedBodySize: 0 },
    { name: 'https://www.youtube.com/api/timedtext?lang=en&v=abc&kind=asr', responseStatus: 200, decodedBodySize: 0 }]);
  assert.equal(s.clicks, 1);
});


test('uses und from active audio when format audio tracks are absent', () => {
  const s = setup({ formats: [], activeAudio: 'und', tracks: [{ languageCode: 'en', kind: 'asr' }] });
  s.mutation(); assert.equal(s.clicks, 1);
});

test('keeps an already selected English track and respects C key', () => {
  const track = { languageCode: 'en', kind: 'asr' };
  const s = setup({ tracks: [track], currentTrack: track, pressed: 'true' }); s.mutation();
  assert.equal(s.clicks, 0); assert.equal(s.selected.length, 0);
  s.key(); s.button.pressed = 'false'; s.mutation(); assert.equal(s.clicks, 0);
});

test('does not re-enable captions after user intervention during retry', () => {
  const s = setup();
  s.resource([{ name: 'https://www.youtube.com/api/timedtext?lang=en&v=abc', responseStatus: 200, decodedBodySize: 0 }]);
  assert.equal(s.clicks, 2);
  s.key(); s.timers.at(-1)();
  assert.equal(s.clicks, 2);
});

test('does not act on stale player response during SPA transition', () => {
  const s = setup();
  s.player.getPlayerResponse = () => ({ videoDetails: { videoId: 'abc' }, streamingData: { adaptiveFormats: [{ audioTrack: { id: 'en', audioIsDefault: true } }] }, captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ languageCode: 'en' }] } } });
  s.context.location.search = '?v=next'; s.button.pressed = 'false'; s.navigate();
  assert.equal(s.clicks, 1);
});


test('uses selected audio language info before the original format language', () => {
  const s = setup({ audio: 'en-US.4', activeAudio: { id: 'opaque', getLanguageInfo: () => ({ id: 'ru-RU.4' }) } });
  assert.equal(s.clicks, 0);
});

test('recognizes English from selected audio language info', () => {
  const s = setup({ formats: [], activeAudio: { id: 'opaque', getLanguageInfo: () => ({ id: 'en-US.4' }) } });
  assert.equal(s.clicks, 1);
});


test('waits for active ready video before enabling and retries a startup reset once', () => {
  const s = setup({ ready: 0 });
  assert.equal(s.clicks, 0); assert.equal(s.selected.length, 0);
  s.video.readyState = 2; s.video.paused = false; s.video.currentTime = 1; s.mutation();
  assert.equal(s.clicks, 1);
  s.button.pressed = 'false'; s.timers.at(-1)();
  assert.equal(s.clicks, 2);
  s.timers.at(-1)(); assert.equal(s.clicks, 2);
});


test('manual menu disabling cancels startup retry, while quality choice does not', () => {
  const manual = setup(); const startup = manual.timers.at(-1);
  manual.menu(); manual.button.pressed = 'false'; manual.timers.at(-1)(); startup();
  assert.equal(manual.clicks, 1);
  const quality = setup(); const qualityStartup = quality.timers.at(-1);
  quality.menu(); quality.timers.at(-1)(); quality.button.pressed = 'false'; qualityStartup();
  assert.equal(quality.clicks, 2);
});
