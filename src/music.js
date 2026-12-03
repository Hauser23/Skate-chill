export function randomTrackIndex(count, current = -1, random = Math.random) {
  if (count < 1) return -1;
  if (count === 1) return 0;
  if (current < 0 || current >= count) return Math.floor(random() * count);
  const index = Math.floor(random() * (count - 1));
  return index >= current ? index + 1 : index;
}

export function trackName(filename) {
  const name = filename.replace(/\.[^.]+$/, '');
  const separator = name.indexOf(' - ');
  return separator > 0 && separator < name.length - 3
    ? { title: name.slice(separator + 3), artist: name.slice(0, separator) }
    : { title: name, artist: 'Audio local' };
}

export function createMusicPlayer() {
  const input = document.querySelector('#music-files');
  const audio = document.querySelector('#music-audio');
  const title = document.querySelector('#music-title');
  const artist = document.querySelector('#music-artist');
  const status = document.querySelector('#music-status');
  const play = document.querySelector('#music-play');
  const next = document.querySelector('#music-next');
  const add = document.querySelector('#music-add');
  let tracks = [];
  let current = -1;
  let playRequest = 0;

  function showPlaybackState() {
    const playing = !audio.paused && !audio.ended;
    play.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir');
    play.firstElementChild.textContent = playing ? 'Ⅱ' : '▶';
  }

  function playAudio() {
    const request = ++playRequest;
    audio.play().catch(() => {
      if (request === playRequest) {
        status.textContent = 'No se pudo reproducir este archivo.';
        showPlaybackState();
      }
    });
  }

  function selectTrack(index) {
    current = index;
    const track = tracks[index];
    const name = trackName(track.file.name);
    title.textContent = name.title;
    title.title = title.textContent;
    artist.textContent = `${name.artist} · aleatorio`;
    status.textContent = '';
    audio.src = track.url;
    playAudio();
  }

  function selectRandomTrack() {
    const index = randomTrackIndex(tracks.length, current);
    if (index >= 0) selectTrack(index);
  }

  add.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const files = Array.from(input.files);
    if (!files.length) return;
    ++playRequest;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    for (const track of tracks) URL.revokeObjectURL(track.url);
    tracks = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    current = -1;
    play.disabled = next.disabled = false;
    input.value = '';
    selectRandomTrack();
  });
  play.addEventListener('click', () => {
    if (audio.paused) {
      status.textContent = '';
      playAudio();
    } else {
      ++playRequest;
      audio.pause();
    }
  });
  next.addEventListener('click', selectRandomTrack);
  audio.addEventListener('play', showPlaybackState);
  audio.addEventListener('pause', showPlaybackState);
  audio.addEventListener('ended', selectRandomTrack);
  audio.addEventListener('error', () => {
    if (audio.currentSrc) status.textContent = 'No se pudo reproducir este archivo.';
  });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) for (const track of tracks) URL.revokeObjectURL(track.url);
  });
}
