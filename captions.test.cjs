const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function setup({ pressed = 'false', ready = 4, ad = false, path = '/watch' } = {}) {
  const listeners = {}, timers = [];
  let resource, clicks = 0, text = false;
  const video = { readyState: ready };
  const button = { pressed, getAttribute() { return this.pressed; }, click() { clicks++; this.pressed = this.pressed === 'true' ? 'false' : 'true'; } };
  const document = { querySelector(s) { return ({ '.ytp-subtitles-button': button, '#movie_player video.html5-main-video': video, '#movie_player.ad-showing': ad ? {} : null, '.ytp-caption-segment': text ? {} : null })[s] || null; }, addEventListener(type, cb) { listeners[type] = cb; } };
  const location = { pathname: path, search: '?v=abc', origin: 'https://www.youtube.com' };
  const context = { document, location, URL, URLSearchParams, performance: { now: () => 100 }, PerformanceObserver: class { constructor(cb) { resource = cb; } observe() {} }, setTimeout(cb, delay) { timers.push({ cb, delay }); } };
  vm.runInNewContext(fs.readFileSync('extension/captions-retry.js', 'utf8'), context);
  const run = delay => { const pending = timers.filter(t => t.delay === delay); for (const t of pending) timers.splice(timers.indexOf(t), 1); pending.forEach(t => t.cb()); };
  const user = (trusted = true) => { listeners.click({ isTrusted: trusted, target: { closest: s => s === '.ytp-subtitles-button' } }); button.click(); };
  const key = (target = { closest: () => null }) => listeners.keydown({ isTrusted: true, key: 'C', target });
  return { button, video, location, run, user, key, get clicks() { return clicks; }, resource: entries => resource({ getEntries: () => entries }), text: value => { text = value; }, navigate: () => listeners['yt-navigate-finish'](), playing: () => listeners.playing({ target: video }) };
}
const empty = { name: 'https://www.youtube.com/api/timedtext?v=abc&lang=fr', responseStatus: 200, decodedBodySize: 0, startTime: 101 };

test('does nothing without a trusted CC click that enables captions', () => {
  const none = setup(); none.resource([empty]);
  const synthetic = setup(); synthetic.user(false); synthetic.resource([empty]);
  const ad = setup({ ad: true }); ad.user(); ad.resource([empty]);
  const home = setup({ path: '/' }); home.user(); home.resource([empty]);
  assert.deepEqual([none, synthetic, ad, home].map(s => s.clicks), [0, 1, 1, 1]);
});

test('toggles CC off and on once after an empty timedtext response', () => {
  const s = setup(); s.user();
  s.resource([empty]); assert.equal(s.clicks, 2);
  s.run(300); assert.equal(s.clicks, 3);
  s.resource([empty]); s.run(300); assert.equal(s.clicks, 3);
});

test('skips the second click when the video changed or CC is already on', () => {
  const changed = setup(); changed.user(); changed.resource([empty]); changed.location.search = '?v=next'; changed.run(300);
  const on = setup(); on.user(); on.resource([empty]); on.button.pressed = 'true'; on.run(300);
  assert.deepEqual([changed.clicks, on.clicks], [2, 2]);
});

test('ignores other video, nonempty, old, failed responses and visible text', () => {
  const s = setup(); s.user();
  for (const entry of [{ ...empty, name: empty.name.replace('v=abc', 'v=other') }, { ...empty, name: 'https://example.com/api/timedtext?v=abc' }, { ...empty, name: 'https://www.youtube.com/api/other?v=abc' }, { ...empty, decodedBodySize: 12 }, { ...empty, startTime: 99 }, { ...empty, responseStatus: 404 }]) s.resource([entry]);
  s.text(true); s.resource([empty]);
  assert.equal(s.clicks, 1);
});

test('clicks once after playing + 2s when CC was reset during buffering', () => {
  const s = setup({ ready: 0 }); s.user(); s.button.pressed = 'false';
  s.playing(); s.run(2000); assert.equal(s.clicks, 2);
  s.playing(); s.run(2000); assert.equal(s.clicks, 2);
});

test('does not click after a reset when the click happened during playback', () => {
  const s = setup(); s.user(); s.button.pressed = 'false'; s.playing(); s.run(2000);
  assert.equal(s.clicks, 1);
});

test('does not click after buffering when CC is still on', () => {
  const s = setup({ ready: 0 }); s.user(); s.playing(); s.run(2000);
  assert.equal(s.clicks, 1);
});

test('manual disable, key c, navigation, video change and expiry cancel the wait', () => {
  const cancels = {
    disable: s => s.user(),
    key: s => s.key(),
    navigate: s => s.navigate(),
    video: s => { s.location.search = '?v=next'; },
    expiry: s => s.run(15000),
  };
  for (const [name, cancel] of Object.entries(cancels)) {
    const s = setup(); s.user(); cancel(s); s.button.pressed = 'true'; s.resource([empty]);
    assert.equal(s.clicks, name === 'disable' ? 2 : 1, name);
  }
  const buffering = setup({ ready: 0 }); buffering.user(); buffering.key(); buffering.button.pressed = 'false'; buffering.playing(); buffering.run(2000);
  assert.equal(buffering.clicks, 1);
});

test('key c inside an input does not cancel the wait', () => {
  const s = setup(); s.user(); s.key({ closest: () => ({}) }); s.resource([empty]);
  assert.equal(s.clicks, 2);
});
