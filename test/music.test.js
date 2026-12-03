import test from 'node:test';
import assert from 'node:assert/strict';
import { createMusicPlayer, randomTrackIndex, trackName } from '../src/music.js';

test('shuffle chooses a valid track and avoids immediately repeating it', () => {
  assert.equal(randomTrackIndex(0), -1);
  assert.equal(randomTrackIndex(1, 0), 0);
  assert.equal(randomTrackIndex(4, -1, () => 0.99), 3);
  for (let current = 0; current < 4; current++) {
    const choices = new Set([0, 0.4, 0.99].map((random) => randomTrackIndex(4, current, () => random)));
    assert.equal(choices.size, 3);
    assert.ok(!choices.has(current));
    assert.ok([...choices].every((index) => index >= 0 && index < 4));
  }
});

test('local filenames show an artist when they use the artist - title format', () => {
  assert.deepEqual(trackName('Windows 96 - Caligula.mp3'), { title: 'Caligula', artist: 'Windows 96' });
  assert.deepEqual(trackName('Una canción.wav'), { title: 'Una canción', artist: 'Audio local' });
});

test('local playlist retries blocked autoplay on interaction and respects pause', async (t) => {
  class Element extends EventTarget {
    constructor() {
      super();
      this.dataset = {};
      this.attributes = {};
      this.textContent = '';
    }
    setAttribute(name, value) { this.attributes[name] = value; }
    closest() { return null; }
  }
  class Audio extends Element {
    paused = true;
    ended = false;
    attempts = 0;
    play() {
      this.attempts++;
      if (this.attempts <= 2) return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
      this.paused = false;
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
      this.dispatchEvent(new Event('pause'));
    }
  }
  const nodes = {
    '#music-audio': new Audio(),
    '#music-title': new Element(),
    '#music-artist': new Element(),
    '#music-status': new Element(),
    '#music-play': new Element(),
    '#music-next': new Element(),
  };
  const fakeDocument = new EventTarget();
  fakeDocument.baseURI = 'https://example.test/game/';
  fakeDocument.querySelector = (selector) => nodes[selector];
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  globalThis.document = fakeDocument;
  globalThis.Element = Element;
  t.after(() => {
    globalThis.document = previousDocument;
    globalThis.Element = previousElement;
  });

  createMusicPlayer();
  await new Promise(setImmediate);
  assert.match(nodes['#music-audio'].src, /^https:\/\/example\.test\/game\/music\/.+\.mp3$/);
  assert.match(nodes['#music-status'].textContent, /Toca la pantalla/);
  fakeDocument.dispatchEvent(new Event('pointerdown'));
  await new Promise(setImmediate);
  assert.equal(nodes['#music-audio'].paused, true);
  fakeDocument.dispatchEvent(new Event('touchend'));
  await new Promise(setImmediate);
  assert.equal(nodes['#music-audio'].paused, false);
  nodes['#music-play'].dispatchEvent(new Event('click'));
  fakeDocument.dispatchEvent(new Event('pointerdown'));
  fakeDocument.dispatchEvent(new Event('touchend'));
  fakeDocument.dispatchEvent(new Event('click'));
  assert.equal(nodes['#music-audio'].paused, true);
  const previousTrack = nodes['#music-audio'].src;
  nodes['#music-next'].dispatchEvent(new Event('click'));
  assert.notEqual(nodes['#music-audio'].src, previousTrack);
  assert.equal(nodes['#music-audio'].paused, false);
});
