/* GTA Remastered — character rendering: GLB loading, skeletal animation blending, animation LOD.
   Needs THREE and GLTFLoader (injected, like the world module). Not unit-testable without a GPU;
   the maths it uses (weights, stride scale) lives in movement.js and is tested. */
import { locomotionWeights, remapWeights, strideScale } from './movement.js';
import { STAND_IN_MODEL } from './roster.js';
import { fitScale } from './character-scale.js';

const CLIP_PATTERNS = {
  idle: /idle|stand/i, walk: /walk/i, run: /(^|[^a-z])(run|jog)/i, sprint: /sprint|fast.?run/i,
  jump: /jump/i, fall: /fall|air/i, turn: /turn/i
};

/* library (optional): animation library from anim-library.js. It only FILLS slots the model's own GLB does not
   provide (e.g. a character exported with a single clip), and silently falls back to the previous behaviour if
   the skeleton does not match or the library cannot load. */
/* REST pose of every bone, captured synchronously at load, before any animation can move the skeleton. */
export function snapshotRest(root) {
  const rest = new Map();
  root.traverse(o => { if (o.isBone) rest.set(o.name, { p: [o.position.x, o.position.y, o.position.z], q: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w], parent: o.parent?.name }); });
  return rest;
}

const LIB_SLOTS = { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', jump: 'Jump_Start', fall: 'Jump_Loop' };

export function createCharacterView(THREE, GLTFLoader, def, library = null) {
  const view = { id: def.id, clipSpeeds: { ...def.clipSpeeds }, libraryClips: [], prevState: 'idle', root: new THREE.Group(), source: 'loading', mixer: null, actions: {}, avail: {}, limbs: [], lodClock: 0 };
  view.root.name = def.id;

  const load = url => new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));

  function attach(gltf, url) {
    const avatar = gltf.scene;
    avatar.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; n.frustumCulled = true; } });
    // One unit = one metre. Fit to the roster height, but REPORT (never hide) a scale that suggests wrong model units.
    const box = new THREE.Box3().setFromObject(avatar), h = box.max.y - box.min.y;
    const fit = fitScale(h, def.height);
    avatar.scale.setScalar(fit.scale);
    avatar.updateMatrixWorld(true);
    const grounded = new THREE.Box3().setFromObject(avatar);
    avatar.position.y -= grounded.min.y;                              // soles exactly on the ground
    view.scaleReport = { modelHeight: +h.toFixed(3), targetHeight: def.height, scale: +fit.scale.toFixed(3), ok: fit.ok, groundOffset: +(-grounded.min.y).toFixed(3) };
    if (fit.warning) console.warn(`[characters] ${def.id}: ${fit.warning}`);
    const rest = library ? snapshotRest(avatar) : null;
    view.root.add(avatar);
    view.mixer = new THREE.AnimationMixer(avatar);
    for (const [name, rx] of Object.entries(CLIP_PATTERNS)) {
      const clip = gltf.animations.find(a => rx.test(a.name));
      if (!clip) continue;
      const action = view.mixer.clipAction(clip);
      action.enabled = true; action.setEffectiveWeight(0); action.play();
      view.actions[name] = action; view.avail[name] = true;
    }
    view.source = url === def.model ? 'authored' : 'stand-in';
    if (library) {
      // A rig with no idle clip would stand in its bind (T) pose; keep it hidden until the library supplies one.
      const needsIdle = !view.actions.idle;
      if (needsIdle) { avatar.visible = false; view.revealTimer = setTimeout(() => { avatar.visible = true; console.warn(`[characters] ${def.id}: no idle animation after 8 s; showing bind pose`); }, 8000); }
      fillFromLibrary(avatar, rest).then(() => { clearTimeout(view.revealTimer); avatar.visible = true; })
        .catch(e => { clearTimeout(view.revealTimer); avatar.visible = true; console.warn(`[characters] ${def.id}: animation library not used (${e.message})`); });
    }
    console.info(`[characters] ${def.id}: ${view.source} model (${Object.keys(view.actions).join(', ') || 'no clips'})`);
  }

  async function fillFromLibrary(avatar, rest) {
    if (!(await library.ready)) throw new Error('library unavailable');
    const reg = library.registerCharacter(def.id, avatar, rest);    // uses the load-time REST snapshot, never the live (possibly animated) pose
    if (!reg.ok) throw new Error(reg.reason);
    await library.ensurePack('core');
    for (const [slot, clipName] of Object.entries(LIB_SLOTS)) {
      if (view.actions[slot]) continue;                              // the model's own authored clip wins
      const clip = library.getClip(def.id, clipName); if (!clip) continue;
      const action = view.mixer.clipAction(clip);
      action.enabled = true; action.setEffectiveWeight(0);
      if (slot === 'jump') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      action.play();
      view.actions[slot] = action; view.avail[slot] = true; view.libraryClips.push(clipName);
      const sp = library.speedOf(clipName); if (sp) view.clipSpeeds[slot] = sp;
    }
    console.info(`[characters] ${def.id}: filled from animation library: ${view.libraryClips.join(', ')}`);
  }

  function placeholder() {
    // Last resort so the game stays playable. This is NOT a finished character; see ASSETS.md.
    const g = new THREE.Group(), m = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const part = (geo, c, x, y, z) => { const mesh = new THREE.Mesh(geo, m(c)); mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh; };
    part(new THREE.BoxGeometry(0.5, 0.7, 0.28), 0x4a5560, 0, 1.25, 0);
    part(new THREE.SphereGeometry(0.15, 12, 10), 0xb98d72, 0, 1.78, 0);
    for (const s of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(s * 0.12, 0.9, 0); g.add(leg);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.85, 8), m(0x2c3036)); l.position.y = -0.42; leg.add(l); view.limbs.push({ node: leg, phase: s * Math.PI });
    }
    g.scale.setScalar(def.height / 1.9);
    view.root.add(g); view.source = 'placeholder';
    console.warn(`[characters] ${def.id}: no model found (${def.model}). Using a PLACEHOLDER mannequin — add the GLB per ASSETS.md.`);
  }

  (async () => {
    for (const url of [def.model, STAND_IN_MODEL]) {
      try { attach(await load(url), url); return; } catch (e) { /* try next source */ }
    }
    placeholder();
  })();

  /* motor: movement.js state; distance: metres from the camera (animation LOD). */
  view.update = (dt, motor, distance = 0) => {
    view.root.position.set(motor.x, motor.y, motor.z);
    view.root.rotation.y = motor.yaw;
    if (distance > 120) return;                                      // too far to matter
    view.lodClock += dt;
    if (distance > 40 && view.lodClock < 1 / 15) return;             // 15 Hz animation beyond 40 m
    const step = view.lodClock; view.lodClock = 0;
    if (view.mixer) {
      let w = remapWeights(locomotionWeights(motor.speed), view.avail);
      const air = !motor.grounded && (view.actions.jump || view.actions.fall);
      for (const k of ['idle', 'walk', 'run', 'sprint']) {
        const a = view.actions[k]; if (!a) continue;
        const target = air ? 0 : w[k];
        a.setEffectiveWeight(a.getEffectiveWeight() + (target - a.getEffectiveWeight()) * Math.min(1, step * 12));
        const ref = view.avail[k] ? k : (k === 'sprint' || k === 'run') && view.avail.walk ? 'walk' : k;
        a.setEffectiveTimeScale(strideScale(k, motor.speed, { ...view.clipSpeeds, [k]: view.clipSpeeds?.[view.avail[k] ? k : ref] }));
      }
      for (const k of ['jump', 'fall', 'turn']) { const a = view.actions[k]; if (!a) continue; const on = (k === 'turn' ? motor.state === 'turn' : air && (k === 'jump') === (motor.vy > 0)); a.setEffectiveWeight(a.getEffectiveWeight() + ((on ? 1 : 0) - a.getEffectiveWeight()) * Math.min(1, step * 14)); }
      if (motor.state === 'jump' && view.prevState !== 'jump' && view.actions.jump) view.actions.jump.reset().play();   // restart the one-shot take-off
      view.prevState = motor.state;
      view.mixer.update(step);
    } else if (view.limbs.length) {
      const swing = Math.min(1, motor.speed / 4.4) * 0.6;
      view.limbs.forEach(l => { l.node.rotation.x = Math.sin(performance.now() * 0.009 * (0.5 + motor.speed / 4) + l.phase) * swing; });
    }
  };
  return view;
}
