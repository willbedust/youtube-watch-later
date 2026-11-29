const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function setup({ pressed = 'false', ready = 4 } = {}) {
  const listeners = {}, timers = [];
  let resource, clicks = 0, selected = { languageCode: 'fr', kind: 'asr' }, text = false;
  const video = { readyState: ready, paused: false, currentTime: ready < 2 ? 0 : 1 };
  const button = { pressed, getAttribute() { return this.pressed; }, click() { clicks++; this.pressed = this.pressed === 'true' ? 'false' : 'true'; } };
  const player = { classList: { contains: () => false }, getOption: () => selected, setOption() { throw Error('track must not be selected'); } };
  const document = { querySelector(s) { return ({ '#movie_player': player, '#movie_player video.html5-main-video': video, '.ytp-subtitles-button': button, '.ytp-caption-segment': text ? {} : null })[s] || null; }, addEventListener(type, cb) { listeners[type] = cb; } };
  const location = { pathname: '/watch', search: '?v=abc', origin: 'https://www.youtube.com' };
  const context = { document, location, URL, URLSearchParams, performance: { now: () => 100 }, MutationObserver: class { observe() {} disconnect() {} }, PerformanceObserver: class { constructor(cb) { resource = cb; } observe() {} }, setTimeout(cb, delay) { timers.push({ cb, delay }); return timers.length; }, clearTimeout() {} };
  vm.runInNewContext(fs.readFileSync('extension/captions-retry.js', 'utf8'), context);
  const run = delay => { const pending = timers.filter(t => t.delay === delay); for (const t of pending) timers.splice(timers.indexOf(t), 1); pending.forEach(t => t.cb()); };
  return { button, video, location, get clicks() { return clicks; }, run, resource: entries => resource({ getEntries: () => entries }), text: value => { text = value; }, track: value => { selected = value; }, navigate: () => listeners['yt-navigate-finish'](), playing: () => listeners.playing?.({ target: video }), user(trusted = true, activate = true) { listeners.click({ isTrusted: trusted, target: { closest: s => s === '.ytp-subtitles-button' } }); if (activate) button.click(); }, menu() { listeners.click({ isTrusted: true, target: { closest: s => s === '.ytp-settings-menu .ytp-menuitem' } }); } };
}
const empty = { name: 'https://www.youtube.com/api/timedtext?lang=fr&kind=asr&v=abc', responseStatus: 200, decodedBodySize: 0, startTime: 101 };

test('does nothing without a trusted manual CC activation', () => {
  const s = setup(); s.resource([empty]); s.run(2000);
  assert.equal(s.clicks, 0);
  const synthetic = setup(); synthetic.user(false); synthetic.run(0); synthetic.resource([empty]);
  assert.equal(synthetic.clicks, 1);
});

test('retries an empty response for the chosen track only once', () => {
  const s = setup(); s.user(); s.run(0);
  s.resource([empty]); assert.equal(s.clicks, 2); s.run(300); assert.equal(s.clicks, 3);
  s.resource([empty]); assert.equal(s.clicks, 3);
});

test('ignores unrelated, nonempty, old or visible responses', () => {
  const s = setup(); s.user(); s.run(0);
  for (const entry of [{ ...empty, name: empty.name.replace('v=abc', 'v=other') }, { ...empty, name: empty.name.replace('lang=fr', 'lang=en') }, { ...empty, responseStatus: 404 }, { ...empty, decodedBodySize: 12 }, { ...empty, startTime: 99 }, { ...empty, startTime: undefined }]) s.resource([entry]);
  s.text(true); s.resource([empty]); assert.equal(s.clicks, 1);
});

test('retries a buffering activation reset after playback starts once', () => {
  const s = setup({ ready: 0 }); s.user(); s.run(0); s.button.pressed = 'false';
  s.video.readyState = 4; s.video.currentTime = 1; s.playing(); s.run(2000);
  assert.equal(s.clicks, 2); s.playing(); s.run(2000); assert.equal(s.clicks, 2);
});

test('does not retry a reset after an activation during playback', () => {
  const s = setup(); s.user(); s.run(0); s.button.pressed = 'false'; s.playing(); s.run(2000);
  assert.equal(s.clicks, 1);
});

test('manual disable, track change and navigation cancel a pending retry', () => {
  for (const cancel of [s => s.user(), s => { s.menu(); s.track({ languageCode: 'en' }); s.run(0); }, s => { s.location.search = '?v=next'; s.navigate(); }]) {
    const s = setup(); s.user(); s.run(0); s.resource([empty]); assert.equal(s.clicks, 2);
    cancel(s); const before = s.clicks; s.run(300); assert.equal(s.clicks, before);
  }
});


test('changing the selected track cancels a buffering retry', () => {
  const s = setup({ ready: 0 }); s.user(); s.run(0); s.button.pressed = 'false';
  s.track({ languageCode: 'en' }); s.video.readyState = 4; s.playing(); s.run(2000);
  assert.equal(s.clicks, 1);
});

test('a quality menu selection does not cancel a pending retry', () => {
  const s = setup(); s.user(); s.run(0); s.menu(); s.run(0); s.resource([empty]); s.run(300);
  assert.equal(s.clicks, 3);
});


test('keeps manual intent while the player enables captions asynchronously', () => {
  const s = setup(); s.track(null); s.user(true, false); s.run(0);
  s.button.pressed = 'true'; s.track({ languageCode: 'fr', kind: 'asr' });
  s.resource([empty]); s.run(300); assert.equal(s.clicks, 2);
});

test('a manual click during synthetic off cancels recovery without starting another attempt', () => {
  const s = setup(); s.user(); s.run(0); s.resource([empty]);
  s.user(); s.run(0); s.run(300); s.resource([empty]); s.run(300);
  assert.equal(s.clicks, 3);
});

test('uses a track that appears after the button becomes pressed', () => {
  const s = setup(); s.track(null); s.user(); s.run(0);
  s.track({ languageCode: 'fr', kind: 'asr' }); s.resource([empty]); s.run(300);
  assert.equal(s.clicks, 3);
});

test('expires manual intent and ignores a changed native track', () => {
  const expired = setup(); expired.user(); expired.run(0); expired.run(15000); expired.resource([empty]);
  assert.equal(expired.clicks, 1);
  const changed = setup(); changed.user(); changed.run(0); changed.track({ languageCode: 'en' }); changed.resource([empty]);
  assert.equal(changed.clicks, 1);
});
