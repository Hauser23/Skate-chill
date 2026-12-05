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
  const audio = document.querySelector('#music-audio');
  const title = document.querySelector('#music-title');
  const artist = document.querySelector('#music-artist');
  const status = document.querySelector('#music-status');
  const play = document.querySelector('#music-play');
  const next = document.querySelector('#music-next');
  const tracks = ['Caligula.mp3', 'Nome da musica.mp3'];
  let current = -1;
  let playRequest = 0;
  let shouldResume = true;

  function showPlaybackState() {
    const playing = !audio.paused && !audio.ended;
    play.setAttribute('aria-label', playing ? 'Pausar' : 'Reproducir');
    play.dataset.playing = String(playing);
  }

  function playAudio() {
    const request = ++playRequest;
    audio.play().then(() => {
      if (request === playRequest) status.textContent = '';
    }).catch((cause) => {
      if (request === playRequest) {
        if (cause.name === 'NotAllowedError') {
          status.textContent = 'Toca la pantalla para activar la música.';
        } else {
          shouldResume = false;
          console.error('No se pudo reproducir la canción:', cause);
          status.textContent = 'No se pudo reproducir este archivo.';
        }
        showPlaybackState();
      }
    });
  }

  function selectTrack(index) {
    current = index;
    const track = tracks[index];
    const name = trackName(track);
    title.textContent = name.title;
    title.title = title.textContent;
    artist.textContent = `${name.artist} · aleatorio`;
    status.textContent = '';
    audio.src = new URL(`music/${encodeURIComponent(track)}`, document.baseURI).href;
    shouldResume = true;
    playAudio();
  }

  function selectRandomTrack() {
    const index = randomTrackIndex(tracks.length, current);
    if (index >= 0) selectTrack(index);
  }

  play.addEventListener('click', () => {
    if (audio.paused) {
      status.textContent = '';
      shouldResume = true;
      playAudio();
    } else {
      ++playRequest;
      shouldResume = false;
      audio.pause();
    }
  });
  next.addEventListener('click', selectRandomTrack);
  audio.addEventListener('play', showPlaybackState);
  audio.addEventListener('pause', showPlaybackState);
  audio.addEventListener('ended', selectRandomTrack);
  audio.addEventListener('error', () => {
    if (audio.currentSrc) {
      shouldResume = false;
      status.textContent = 'No se pudo reproducir este archivo.';
    }
  });
  function resumeOnInteraction(event) {
    const musicControl = event.target instanceof Element && event.target.closest('.music-controls');
    if (shouldResume && audio.paused && !musicControl) playAudio();
  }
  document.addEventListener('pointerdown', resumeOnInteraction);
  document.addEventListener('touchend', resumeOnInteraction);
  document.addEventListener('click', resumeOnInteraction);
  document.addEventListener('keydown', resumeOnInteraction);
  selectRandomTrack();


  const volumeSlider = document.querySelector('#volume-slider');

  if (volumeSlider) {
    function updateVolume() {
      const value = Number(volumeSlider.value);

      audio.volume = value / 100;
      volumeSlider.style.setProperty('--volume-progress', `${value}%`);
    }

    volumeSlider.addEventListener('input', updateVolume);
    updateVolume();
  }

}

