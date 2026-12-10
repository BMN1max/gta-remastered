# Vesper Bay — First Playable Web Prototype

A first browser-based 3D blockout for the original Vesper Bay mobile open-world game. It is designed for static hosting and iPhone Home Screen installation.

## Included
- Three.js 3D scene loaded from jsDelivr
- Procedurally-built first coastal city district: road grid, buildings, skyline, beach, promenade, marina, park and trees
- Simple third-person placeholder character
- Touch joystick, jump and reset controls
- Follow camera and basic building collision
- PWA manifest and service worker shell

## Not included yet
No driving, vehicle entry, pedestrians, police, missions, enterable interiors, save system, full-map streaming, multiplayer or photorealistic asset pipeline. This is a genuine early prototype/blockout, not a finished GTA-scale game.

## Deploy using iPhone + GitHub + Vercel
1. Download and unzip this project using the iPhone Files app.
2. In Safari, create a **new GitHub repository** named `vesper-bay-game`. Keep it separate from the BMN website repository.
3. Upload the *contents* of this folder to the repository root. `index.html`, `game.js`, `style.css`, `manifest.webmanifest`, `sw.js`, `vercel.json` and `README.md` must be at the root, not nested in another folder.
4. In Vercel choose **Add New → Project**, import `vesper-bay-game`, and deploy. Choose Framework Preset **Other**, leave the build command empty, and use `.` as the output directory if Vercel asks for one.
5. Open the HTTPS deployment in Safari and rotate to landscape.
6. Tap Share → Add to Home Screen.

## Controls
- Left joystick: move
- JUMP: jump
- RESET: return to start

## Notes
The Three.js library is loaded from jsDelivr, so the first launch requires internet. The service worker caches the local shell but this is not fully offline. Test on the actual iPhone; reduce other open tabs if Safari runs out of memory. If the game fails to start, check Safari WebGL support and the browser console where available.

All locations and characters are original concepts. Do not use Rockstar names, characters, map layouts, logos, dialogue, music or extracted assets.
