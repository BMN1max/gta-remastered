/* Landscape-first startup for browsers and installed BMN DRIVE web apps.
   iOS Safari may refuse both fullscreen and orientation locking; the installed
   Home Screen app is the closest supported full-screen experience on iPhone. */
let landscapeLocked = false;
let fullscreenRequested = false;

export async function requestLandscapeMode() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  // On browsers that support the Fullscreen API, request it only during a
  // user gesture. Installed iOS web apps launch in their own app window.
  if (!standalone && !fullscreenRequested && document.fullscreenEnabled &&
      !document.fullscreenElement && document.documentElement.requestFullscreen) {
    fullscreenRequested = true;
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Fullscreen is browser-controlled and may be unavailable.
    }
  }

  // Retry on later user gestures if the first attempt was rejected.
  if (!landscapeLocked && screen.orientation?.lock) {
    try {
      await screen.orientation.lock('landscape');
      landscapeLocked = true;
      document.documentElement.classList.add('bmn-landscape-locked');
      return { locked: true, standalone };
    } catch {
      return { locked: false, reason: 'browser-blocked-orientation-lock', standalone };
    }
  }

  return {
    locked: landscapeLocked,
    reason: landscapeLocked ? 'already-locked' : 'orientation-lock-unsupported',
    standalone
  };
}
