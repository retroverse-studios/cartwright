// Plays a trailer in the hero's place. From retroverse-studios/trailerwright.
// A link <a data-trailer data-captions="x.vtt" href="x.mp4"><img ...></a> is all a page needs, and
// without scripts it opens the film by itself. data-made changes the line under the film, and an element
// marked data-trailer-stage is the one the film takes the place of.
(() => {
  const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
  let shut = null;
  document.addEventListener('click', (e) => {
    const card = e.target.closest?.('a[data-trailer]');
    if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    shut?.();
    const hero = document.querySelector('[data-trailer-stage]') || card.closest('.hero, .poster') || card;
    const film = make('video', { controls: true, playsInline: true, poster: card.dataset.poster || card.querySelector('img')?.src || '', preload: 'auto' });
    if (new URL(card.href).origin !== location.origin) film.crossOrigin = 'anonymous';
    film.append(make('source', { src: card.href, type: 'video/mp4' }));
    if (card.dataset.captions) film.append(make('track', { kind: 'captions', src: card.dataset.captions, srclang: 'en', label: 'English' }));
    const note = make('p', { className: 'rv-made', textContent: card.dataset.made || 'The gameplay is recorded from the cartridge. The paintings, music and voice were made with generative AI models.' });
    film.querySelector('source').addEventListener('error', () => { note.replaceChildren('The film did not load. ', make('a', { href: card.href, textContent: 'Open the file' }), '.'); });
    const full = make('button', { type: 'button', textContent: 'Full screen' }), close = make('button', { type: 'button', textContent: 'Close' });
    const bar = make('div', { className: 'rv-bar' }, full, close);
    const more = 'https://2600.retroverse.studio/trailers.html';
    if (!location.href.startsWith(more)) bar.append(make('a', { href: more, textContent: 'All the trailers' }));
    if (card.dataset.page) bar.append(make('a', { href: card.dataset.page, textContent: 'Play the game' }));
    const stage = make('section', { className: 'rv-stage' }, film, bar, note);
    stage.setAttribute('aria-label', card.getAttribute('aria-label') || 'Trailer');
    const before = hero.style.display;
    hero.before(stage); hero.style.display = 'none';
    const onKey = (k) => { if (k.key === 'Escape' && !document.fullscreenElement) shut?.(); };
    shut = () => {
      shut = null; film.pause(); document.removeEventListener('keydown', onKey);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      stage.remove(); hero.style.display = before; card.focus({ preventScroll: true });
    };
    full.addEventListener('click', () => { if (film.requestFullscreen) film.requestFullscreen().catch(() => {}); else film.webkitEnterFullscreen?.(); });
    close.addEventListener('click', () => shut?.());
    film.addEventListener('ended', () => shut?.());
    document.addEventListener('keydown', onKey);
    stage.scrollIntoView({ block: 'start' });
    film.focus({ preventScroll: true });
    film.play().catch(() => {});
  });
})();
