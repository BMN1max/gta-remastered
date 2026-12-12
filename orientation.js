/* Progressive landscape-first experience.
   Locking is attempted only from a real user gesture; iOS Safari may reject it. */
let requested = false;
export async function requestLandscapeMode() {
  if (requested) return { locked: false, reason: 'already-requested' };
  requested = true;
  try {
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      const target = document.documentElement;
      if (target.requestFullscreen) await target.requestFullscreen();
    }
  } catch (error) {
    // Fullscreen is optional; continue with the browser's normal orientation behavior.
  }
  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
      return { locked: true };
    }
    return { locked: false, reason: 'unsupported' };
  } catch (error) {
    return { locked: false, reason: 'blocked' };
  }
}
