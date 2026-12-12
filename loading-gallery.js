/* GTA Remastered loading artwork carousel.
   Uses Rockstar Games' official GTA VI artwork with resilient preloading. */
(() => {
  const root = document.getElementById('loading');
  const image = document.getElementById('loading-art-image');
  const character = document.getElementById('loading-character');
  const kicker = document.getElementById('loading-kicker');
  if (!root || !image) return;

  const slides = [
    { name: 'JASON & LUCIA', line: 'TWO PROTAGONISTS. ONE LEONIDA.', src: 'https://www.rockstargames.com/VI/_next/static/media/Jason_and_Lucia_01_landscape.12x2gvspcm_3m.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: 'CAL HAMPTON', line: 'THE KEYS HAVE THEIR SECRETS.', src: 'https://www.rockstargames.com/VI/_next/static/media/Cal_Hampton_landscape.17k7bnt3myg.2.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: 'BOOBIE IKE', line: 'VICE CITY NEVER SLEEPS.', src: 'https://www.rockstargames.com/VI/_next/static/media/Boobie_Ike_landscape.0ldnbn87k-8mq.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: "DRE'QUAN PRIEST", line: 'CHASE THE NEXT BIG THING.', src: 'https://www.rockstargames.com/VI/_next/static/media/DreQuan_Priest_landscape.0_b7hszyze6cy.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: 'REAL DIMEZ', line: 'MAKE SOME NOISE IN LEONIDA.', src: 'https://www.rockstargames.com/VI/_next/static/media/Real_Dimez_landscape.0637akp_a5a_q.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: 'RAUL BAUTISTA', line: 'EVERY SCORE HAS A PRICE.', src: 'https://www.rockstargames.com/VI/_next/static/media/Raul_Bautista_landscape.11_3hd0fr69~j.jpg?akim=1&imdensity=1&imwidth=1600' },
    { name: 'BRIAN HEDER', line: 'OLD HANDS. NEW TROUBLE.', src: 'https://www.rockstargames.com/VI/_next/static/media/Brian_Heder_landscape.0a-egj5b8yo1q.jpg?akim=1&imdensity=1&imwidth=1600' }
  ];

  let index = 0;
  let timer = null;
  let stopped = false;
  let changing = false;
  const cache = slides.map((slide) => {
    const preload = new Image();
    preload.decoding = 'async';
    preload.loading = 'eager';
    preload.src = slide.src;
    return preload;
  });

  function setCaption(slide) {
    if (character) character.textContent = slide.name;
    if (kicker) kicker.textContent = slide.line;
  }

  function show(next, attempts = 0) {
    if (stopped || changing || attempts >= slides.length) return;
    const target = (next + slides.length) % slides.length;
    if (target === index) return;
    const slide = slides[target];
    const preload = cache[target];
    if (preload.complete && preload.naturalWidth > 0) {
      changing = true;
      image.classList.remove('is-active');
      window.setTimeout(() => {
        if (stopped) { changing = false; return; }
        image.src = slide.src;
        image.alt = 'Grand Theft Auto VI official character artwork: ' + slide.name;
        setCaption(slide);
        const reveal = () => {
          image.classList.add('is-active');
          index = target;
          changing = false;
        };
        if (image.complete && image.naturalWidth > 0) reveal();
        else {
          image.onload = reveal;
          image.onerror = () => { changing = false; show(target + 1, attempts + 1); };
        }
      }, 180);
      return;
    }
    if (!preload.complete) {
      preload.onload = () => show(target, attempts);
      preload.onerror = () => show(target + 1, attempts + 1);
      return;
    }
    show(target + 1, attempts + 1);
  }

  // Always show bundled artwork immediately; remote Rockstar artwork is an optional upgrade.
  image.src = '/assets/loading-fallback.svg';
  image.alt = 'Cinematic Leonida sunset artwork with two original protagonist silhouettes';
  image.onload = () => image.classList.add('is-active');
  setCaption(slides[0]);

  // Replace the local fallback only after the first remote image has genuinely loaded.
  const firstArtwork = cache[0];
  const useFirstArtwork = () => {
    if (stopped || index !== 0 || !firstArtwork.naturalWidth) return;
    image.onload = () => image.classList.add('is-active');
    image.src = slides[0].src;
    image.alt = 'Grand Theft Auto VI official artwork featuring Jason and Lucia';
  };
  if (firstArtwork.complete && firstArtwork.naturalWidth > 0) useFirstArtwork();
  else firstArtwork.addEventListener('load', useFirstArtwork, { once: true });

  // Keep the protagonists first, then rotate through the revealed cast.
  timer = window.setInterval(() => {
    if (!document.hidden) show(index + 1);
  }, 3200);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer) window.clearInterval(timer);
    root.classList.add('gallery-finished');
  };
  const observer = new MutationObserver(() => {
    if (root.classList.contains('done')) {
      stop();
      observer.disconnect();
    }
  });
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  if (root.classList.contains('done')) { stop(); observer.disconnect(); }
})();
