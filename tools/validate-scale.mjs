/* Reproducible scale audit: one world unit equals one metre. */
import { HUMAN, WORLD, inRange, fitScale } from '../character-scale.js';
import { ROSTER } from '../roster.js';
import { sedanBounds, WHEEL } from '../vehicle-spec.js';

export function validateScale() {
  const out = [];
  const add = (name, value, range, ok) => out.push({ name, value, range: Array.isArray(range) ? range.join('–') : String(range), ok: !!ok });
  const pair = (name, range, predicate = v => v > 0) => {
    add(name + ' minimum', range[0], range, predicate(range[0]));
    add(name + ' maximum', range[1], range, predicate(range[1]));
  };
  pair('adult height', HUMAN.heightAdult, v => v >= 1.5 && v <= 2.1);
  pair('playable height', HUMAN.heightTypical, v => inRange(v, HUMAN.heightAdult));
  pair('hip fraction', HUMAN.hipFraction, v => v > 0.4 && v < 0.7);
  add('eye fraction', HUMAN.eyeFraction, [0.9, 1], HUMAN.eyeFraction >= 0.9 && HUMAN.eyeFraction <= 1);
  add('human collision radius', HUMAN.radius, [0.2, 0.8], HUMAN.radius >= 0.2 && HUMAN.radius <= 0.8);
  pair('lane width', WORLD.laneWidth, v => v >= 2.5 && v <= 4.5);
  add('sidewalk minimum', WORLD.sidewalkMin, [1, 3], WORLD.sidewalkMin >= 1 && WORLD.sidewalkMin <= 3);
  pair('floor height', WORLD.floorHeight, v => v >= 2.4 && v <= 5);
  pair('industrial bay height', WORLD.industrialBayHeight, v => v >= 3.5 && v <= 10);
  pair('door height', WORLD.doorHeight, v => v >= 1.9 && v <= 2.6);
  pair('door width', WORLD.doorWidth, v => v >= 0.7 && v <= 2.5);
  pair('car length', WORLD.car.length, v => v >= 3.8 && v <= 5.5);
  pair('car width', WORLD.car.width, v => v >= 1.6 && v <= 2.3);
  pair('car height', WORLD.car.height, v => v >= 1.2 && v <= 1.8);
  pair('wheel radius', WORLD.car.wheelRadius, v => v >= 0.25 && v <= 0.45);
  pair('street-light height', WORLD.streetLight, v => v >= 5 && v <= 13);
  pair('palm height', WORLD.palm, v => v >= 4.5 && v <= 19);
  const car = sedanBounds();
  add('generated sedan length', car.length, WORLD.car.length, inRange(car.length, WORLD.car.length));
  add('generated sedan width', car.width, WORLD.car.width, inRange(car.width, WORLD.car.width));
  add('generated sedan height', car.height, WORLD.car.height, inRange(car.height, WORLD.car.height));
  add('generated wheel radius', WHEEL.radius, WORLD.car.wheelRadius, inRange(WHEEL.radius, WORLD.car.wheelRadius));
  for (const person of ROSTER) {
    const fit = fitScale(person.height, person.height);
    add(person.id + ' playable height', person.height, HUMAN.heightTypical, inRange(person.height, HUMAN.heightTypical) && fit.ok);
  }
  return out;
}
