import test from 'node:test';
import assert from 'node:assert/strict';
import { randomTrackIndex, trackName } from '../src/music.js';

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
