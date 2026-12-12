/* GTA Remastered loading artwork carousel.
   Artwork is served from Rockstar Games' official GTA VI media gallery. */
(() => {
  const root = document.getElementById('loading');
  const image = document.getElementById('loading-art-image');
  const character = document.getElementById('loading-character');
  const kicker = document.getElementById('loading-kicker');
  if (!root || !image) return;

  const slides = [
    { name: 'JASON & LUCIA', line: 'TWO PROTAGONISTS. ONE LEONIDA.', src: 'https://www.rockstargames.com/VI/_next/static/media/Jason_and_Lucia_01_landscape.12x2gvspcm_3m.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: 'CAL HAMPTON', line: 'THE KEYS HAVE THEIR SECRETS.', src: 'https://www.rockstargames.com/VI/_next/static/media/Cal_Hampton_landscape.17k7bnt3myg.2.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: 'BOOBIE IKE', line: 'VICE CITY NEVER SLEEPS.', src: 'https://www.rockstargames.com/VI/_next/static/media/Boobie_Ike_landscape.0ldnbn87k-8mq.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: "DRE'QUAN PRIEST", line: 'CHASE THE NEXT BIG THING.', src: 'https://www.rockstargames.com/VI/_next/static/media/DreQuan_Priest_landscape.0_b7hszyze6cy.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: 'REAL DIMEZ', line: 'MAKE SOME NOISE IN LEONIDA.', src: 'https://www.rockstargames.com/VI/_next/static/media/Real_Dimez_landscape.0637akp_a5a_q.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: 'RAUL BAUTISTA', line: 'EVERY SCORE HAS A PRICE.', src: 'https://www.rockstargames.com/VI/_next/static/media/Raul_Bautista_landscape.11_3hd0fr69~j.jpg?akim=1&imdensity=1&imwidth=3840' },
    { name: 'BRIAN HEDER', line: 'OLD HANDS. NEW TROUBLE.', src: 'https://www.rockstargames.com/VI/_next/static/media/Brian_Heder_landscape.0a-egj5b8yo1q.jpg?akim=1&imdensity=1&imwidth=3840' }
  ];

  let index = 0;
  let timer = null;
  let stopped = false;
  const cache = slides.map((slide) => {
    const preload = new Image();
    preload.decoding = 'async';
    preload.src = slide.src;
    return preload;
  });

  function show(next) {
    if (stopped || next === index) return;
    const target = (next + slides.length) % slides.length;
    const slide = slides[target];
    const preload = cache[target];
    const apply = () => {
      if (stopped) return;
      image.classList.remove('is-active');
      window.setTimeout(() => {
        if (stopped) return;
        image.src = slide.src;
        image.alt = 'Grand Theft Auto VI official character artwork: ' + slide.name;
        if (character) character.textContent = slide.name;
        if (kicker) kicker.textContent = slide.line;
        image.onload = () => image.classList.add('is-active');
        if (image.complete && image.naturalWidth) image.classList.add('is-active');
        index = target;
      }, 180);
    };
    if (preload.complete && preload.naturalWidth) apply();
    else { preload.onload = apply; preload.onerror = () => { index = target; }; }
  }

  image.src = slides[0].src;
  image.alt = 'Grand Theft Auto VI official artwork featuring Jason and Lucia';
  image.onload = () => image.classList.add('is-active');
  image.onerror = () => { image.classList.remove('is-active'); image.removeAttribute('src'); };
  if (image.complete && image.naturalWidth) image.classList.add('is-active');
  if (character) character.textContent = slides[0].name;
  if (kicker) kicker.textContent = slides[0].line;

  // The two protagonists always lead. Additional character artworks follow
  // while the world is being prepared; the game’s real progress remains untouched.
  timer = window.setInterval(() => show(index + 1), 2600);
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
