/* BMN Drive cinematic loading gallery — one vehicle per slide. */
(() => {
  const root = document.getElementById('loading');
  const stage = document.getElementById('loading-car-stage');
  const name = document.getElementById('loading-car-name');
  const count = document.getElementById('loading-car-count');
  const tagline = document.getElementById('loading-car-tagline');
  if (!root || !stage) return;

  const cars = [
    { name: 'MERCEDES-BENZ', line: 'ENGINEERED FOR THE OPEN ROAD' },
    { name: 'BMW', line: 'THE JOY IS IN THE DRIVE' },
    { name: 'PORSCHE', line: 'PRECISION IN EVERY CORNER' },
    { name: 'LAMBORGHINI', line: 'BUILT TO COMMAND ATTENTION' },
    { name: 'RANGE ROVER', line: 'LUXURY WITHOUT LIMITS' },
    { name: 'TOYOTA', line: 'READY FOR EVERY JOURNEY' }
  ];
  let index = 0;
  let timer = 0;
  let stopped = false;

  const atlas = new Image();
  atlas.decoding = 'async';
  atlas.src = '/assets/loading-cars.webp';
  atlas.onload = () => stage.classList.add('art-ready');
  atlas.onerror = () => { stage.style.backgroundImage = "url('/assets/loading-fallback.svg')"; };

  function show(next) {
    index = (next + cars.length) % cars.length;
    stage.style.setProperty('--car-position', (index * 20) + '%');
    stage.setAttribute('aria-label', cars[index].name + ' cinematic vehicle artwork');
    if (name) name.textContent = cars[index].name;
    if (count) count.textContent = String(index + 1).padStart(2, '0') + ' / 06';
    if (tagline) tagline.textContent = cars[index].line;
  }
  show(0);

  // Rotate only while the loading screen is visible; never interfere with game startup.
  timer = window.setInterval(() => {
    if (!stopped && !document.hidden && !root.classList.contains('done')) show(index + 1);
  }, 2800);

  const observer = new MutationObserver(() => {
    if (root.classList.contains('done')) {
      stopped = true;
      window.clearInterval(timer);
      observer.disconnect();
    }
  });
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !stopped && !root.classList.contains('done')) show(index);
  });
})();
