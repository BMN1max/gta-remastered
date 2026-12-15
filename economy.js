/* GTA Remastered — economy core (pure JS, no DOM; deterministic; unit-tested).

   Rules that make it trustworthy:
   - money is INTEGER CENTS everywhere (no float drift); every amount is validated;
   - every operation is atomic: it validates first, then mutates, so a failed call changes nothing;
   - a balance can never go negative; transaction ids are idempotent (a replayed id is rejected, not applied twice);
   - money is conserved: player + businesses + sinks == initial + sources (checked in tests after thousands of random operations);
   - the market advances in deterministic hourly steps from a seed (never per frame, never Math.random);
   - state serialises with a checksum and refuses corrupt, tampered or future-version data.
   NOT wired to the game UI yet: there are no shops/locations in the world to transact with. */

export class EconomyError extends Error { constructor(code, message) { super(message || code); this.code = code; } }
const fail = (code, msg) => { throw new EconomyError(code, msg); };

export const VERSION = 1, MAX_CENTS = 1e11, MAX_QTY = 99, HISTORY_LIMIT = 500, SEEN_LIMIT = 300;
const DAY = 24 * 60;

/* ---------- helpers ---------- */
export function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cents = (v, what = 'amount') => { if (!Number.isInteger(v) || v <= 0 || v > MAX_CENTS) fail('INVALID_AMOUNT', `${what} must be a positive integer number of cents (got ${v})`); return v; };
const qty = v => { if (!Number.isInteger(v) || v < 1 || v > MAX_QTY) fail('INVALID_QTY', `quantity must be 1-${MAX_QTY}`); return v; };
export const hourOf = now => Math.floor(now / 60) % 24;
export const fnv = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };

/* ---------- state ---------- */
export function createEconomy({ seed = 1, cash = 50000, bank = 200000 } = {}) {
  return {
    version: VERSION, seed, now: 8 * 60, tickIndex: 0, nextTx: 1, seen: [], history: [],
    player: { cash, bank }, businesses: {}, jobs: { active: null, done: [] },
    sinks: { suppliers: 0, wages: 0, rent: 0 }, sources: { employers: 0, customers: 0 }, initialTotal: cash + bank
  };
}
export const totalMoney = s => s.player.cash + s.player.bank + Object.values(s.businesses).reduce((a, b) => a + b.cash, 0) + s.sinks.suppliers + s.sinks.wages + s.sinks.rent;
export const expectedTotal = s => s.initialTotal + s.sources.employers + s.sources.customers;

function record(s, tx) {
  const entry = { id: s.nextTx++, t: s.now, balanceCash: s.player.cash, balanceBank: s.player.bank, ...tx };
  s.history.push(entry); if (s.history.length > HISTORY_LIMIT) s.history.shift();
  return entry;
}
function claim(s, txId) {                         // idempotency: the same id can never apply twice
  if (txId === undefined) return;
  if (s.seen.includes(txId)) fail('DUPLICATE_TX', `transaction ${txId} was already applied`);
  s.seen.push(txId); if (s.seen.length > SEEN_LIMIT) s.seen.shift();
}

/* ---------- bank ---------- */
export function deposit(s, amount, txId) {
  cents(amount); if (s.player.cash < amount) fail('INSUFFICIENT_FUNDS', 'not enough cash to deposit');
  claim(s, txId); s.player.cash -= amount; s.player.bank += amount;
  return record(s, { type: 'deposit', amount, memo: 'cash to bank' });
}
export function withdraw(s, amount, txId) {
  cents(amount); if (s.player.bank < amount) fail('INSUFFICIENT_FUNDS', 'not enough in the bank');
  claim(s, txId); s.player.bank -= amount; s.player.cash += amount;
  return record(s, { type: 'withdraw', amount, memo: 'bank to cash' });
}

/* ---------- businesses ---------- */
/* def: { id, name, type, district, hours:[open,close], footfall, cash, employees, wagePerHourCents, rentPerDayCents,
          stock: { itemId: { qty, target, baseCents, costCents } } } */
export function addBusiness(s, def) {
  if (s.businesses[def.id]) fail('DUPLICATE_BUSINESS', def.id);
  const b = { cash: 0, employees: 1, wagePerHourCents: 1500, rentPerDayCents: 8000, footfall: 4, hours: [8, 22], district: 'default', insolvent: false, revenueToday: 0, expensesToday: 0, ...def, stock: {} };
  for (const [id, it] of Object.entries(def.stock || {})) { cents(it.baseCents, 'baseCents'); cents(it.costCents, 'costCents'); b.stock[id] = { demand: 1, sold: 0, price: it.baseCents, ...it }; }
  if (!Number.isSafeInteger(b.cash) || b.cash < 0) fail('INVALID_AMOUNT', 'starting cash must be a non-negative integer');
  s.businesses[def.id] = b; s.initialTotal += b.cash;          // starting capital is part of the world's money supply, not created later
  return b;
}
export const isOpen = (b, now) => { const h = hourOf(now), [o, c] = b.hours; return !b.insolvent && (o <= c ? h >= o && h < c : h >= o || h < c); };

const DISTRICT_PRICE = { downtown: 1.18, beachfront: 1.25, industrial: 0.92, residential: 1.0, default: 1.0 };
/* Deterministic price from stock, demand and district; never below cost + 10 % so businesses cannot sell at a loss by design. */
export function computePrice(b, it, ctx = {}) {
  const stockRatio = it.target > 0 ? clamp(it.qty / it.target, 0, 2) : 1;
  const scarcity = clamp(1 + (0.5 - stockRatio) * 0.6, 0.85, 1.4), demand = clamp(1 + (it.demand - 1) * 0.5, 0.8, 1.3);
  const p = it.baseCents * (DISTRICT_PRICE[b.district] ?? 1) * scarcity * demand * (ctx.event ?? 1);
  return Math.max(Math.ceil(it.costCents * 1.1), Math.round(p));
}

/* Player buys from a business. payWith: 'cash' | 'bank'. Atomic. */
export function purchase(s, { businessId, itemId, quantity = 1, payWith = 'cash', txId }) {
  const b = s.businesses[businessId]; if (!b) fail('UNKNOWN_BUSINESS', businessId);
  const it = b.stock[itemId]; if (!it) fail('UNKNOWN_ITEM', itemId);
  qty(quantity); if (!isOpen(b, s.now)) fail('CLOSED', `${b.name} is closed`);
  if (it.qty < quantity) fail('OUT_OF_STOCK', `only ${it.qty} left`);
  if (payWith !== 'cash' && payWith !== 'bank') fail('INVALID_PAYMENT', payWith);
  const total = it.price * quantity; if (!Number.isSafeInteger(total) || total > MAX_CENTS) fail('INVALID_AMOUNT', 'total too large');
  if (s.player[payWith] < total) fail('INSUFFICIENT_FUNDS', `need ${total} cents, have ${s.player[payWith]}`);
  claim(s, txId);
  s.player[payWith] -= total; b.cash += total; b.revenueToday += total; it.qty -= quantity; it.sold += quantity;
  return record(s, { type: 'purchase', amount: -total, businessId, itemId, quantity, unit: it.price, payWith, memo: `${quantity} x ${itemId} at ${b.name}` });
}

/* Player sells an item to a business at 50 % of its shelf price; the business must be open, have the cash and the shelf space. */
export function sellToBusiness(s, { businessId, itemId, quantity = 1, txId }) {
  const b = s.businesses[businessId]; if (!b) fail('UNKNOWN_BUSINESS', businessId);
  const it = b.stock[itemId]; if (!it) fail('UNKNOWN_ITEM', itemId);
  qty(quantity); if (!isOpen(b, s.now)) fail('CLOSED', `${b.name} is closed`);
  if (it.qty + quantity > it.target * 2) fail('NO_SHELF_SPACE', 'the business cannot hold that much');
  const total = Math.floor(it.price * 0.5) * quantity; if (total < 1) fail('INVALID_AMOUNT', 'worthless');
  if (b.cash < total) fail('BUSINESS_CANNOT_PAY', `${b.name} has only ${b.cash} cents`);
  claim(s, txId); b.cash -= total; s.player.cash += total; it.qty += quantity;
  return record(s, { type: 'sale', amount: total, businessId, itemId, quantity, memo: `sold ${quantity} x ${itemId} to ${b.name}` });
}

/* ---------- market simulation: deterministic hourly steps ---------- */
export function simulateHours(s, hours, ctx = {}) {
  for (let h = 0; h < hours; h++) {
    s.now += 60; s.tickIndex++;
    const hour = hourOf(s.now), weather = ctx.weather ?? 1;               // weather < 1 keeps people at home
    let bi = 0;
    for (const b of Object.values(s.businesses)) {
      const rng = mulberry32((s.seed * 2654435761 + s.tickIndex * 40503 + bi++ * 9973) >>> 0);
      if (isOpen(b, s.now)) {
        const lunch = hour >= 11 && hour <= 14 ? 1.5 : hour >= 17 && hour <= 21 ? 1.7 : 1, expected = b.footfall * lunch * weather * (DISTRICT_PRICE[b.district] ?? 1);
        const customers = Math.floor(expected + rng()), ids = Object.keys(b.stock);
        for (let c = 0; c < customers && ids.length; c++) {
          const it = b.stock[ids[Math.floor(rng() * ids.length)]], want = 1 + Math.floor(rng() * 3);
          if (it.price > it.baseCents * 1.5 && rng() < 0.6) continue;     // too expensive: customer walks away
          const n = Math.min(want, it.qty); if (n < 1) continue;
          const total = it.price * n; it.qty -= n; it.sold += n; b.cash += total; b.revenueToday += total; s.sources.customers += total;
        }
        if (b.employees > 0) payExpense(s, b, 'wages', b.employees * b.wagePerHourCents);
      }
      // restock when below 40 % of target, limited by the business's cash (never overdrafts)
      for (const [id, it] of Object.entries(b.stock)) {
        if (it.qty < it.target * 0.4) {
          const need = it.target - it.qty, afford = Math.min(need, Math.floor(b.cash / it.costCents)); 
          if (afford > 0) { const cost = afford * it.costCents; b.cash -= cost; s.sinks.suppliers += cost; it.qty += afford; b.expensesToday += cost; }
        }
        it.demand = clamp(it.demand * 0.97 + 0.03 * (1 + Math.min(it.sold, 12) / 6), 0.7, 1.6);    // moving average of recent sales
        it.sold = Math.floor(it.sold * 0.5);
        it.price = computePrice(b, it, ctx);
      }
      if (hour === 0) { payExpense(s, b, 'rent', b.rentPerDayCents); b.revenueToday = 0; b.expensesToday = 0; }
    }
  }
  return s;
}
function payExpense(s, b, sink, amount) {
  const paid = Math.min(amount, b.cash); b.cash -= paid; s.sinks[sink] += paid; b.expensesToday += paid;
  if (paid < amount) { b.shortfalls = (b.shortfalls || 0) + 1; if (b.shortfalls >= 72) b.insolvent = true; }   // unable to pay for 72 expense events (~3 days): closes
  else b.shortfalls = Math.max(0, (b.shortfalls || 0) - 1);
}

/* ---------- jobs: pay rules with anti-exploit validation ---------- */
export const JOBS = {
  taxi: { baseCents: 400, perKmCents: 160, minKm: 0.3, kind: 'trip' },
  delivery: { baseCents: 600, perKmCents: 110, minKm: 0.3, kind: 'trip', lateGraceFactor: 1.5 },
  courier: { baseCents: 900, perKmCents: 90, minKm: 1.0, kind: 'trip' },
  construction: { hourlyCents: 2200, minShiftMin: 30, maxShiftMin: 480, kind: 'shift' }
};
const MAX_AVG_SPEED = 70;   // m/s: anything faster is a teleport/exploit, not a delivery

export function startJob(s, jobType, jobId, { from, to, distanceM } = {}) {
  const def = JOBS[jobType]; if (!def) fail('UNKNOWN_JOB', jobType);
  if (s.jobs.active) fail('JOB_ACTIVE', 'finish the current job first');
  if (s.jobs.done.includes(jobId)) fail('JOB_ALREADY_PAID', jobId);
  if (def.kind === 'trip' && !(distanceM > 0)) fail('INVALID_JOB', 'a trip needs a distance');
  s.jobs.active = { type: jobType, id: jobId, startedAt: s.now, distanceM: distanceM || 0, from, to };
  return s.jobs.active;
}
export function completeJob(s, { elapsedS, travelledM }) {
  const j = s.jobs.active; if (!j) fail('NO_ACTIVE_JOB', 'no job in progress');
  const def = JOBS[j.type]; let pay;
  if (def.kind === 'trip') {
    if (!(elapsedS > 0) || !(travelledM >= 0)) fail('INVALID_JOB', 'bad trip telemetry');
    if (travelledM / elapsedS > MAX_AVG_SPEED) fail('SUSPICIOUS_TRIP', 'average speed is impossible');
    const km = j.distanceM / 1000; if (km < def.minKm) fail('TRIP_TOO_SHORT', `minimum ${def.minKm} km`);
    if (travelledM < j.distanceM * 0.8) fail('TRIP_INCOMPLETE', 'did not reach the destination');
    const expectedS = j.distanceM / 12; let p = def.baseCents + Math.round(def.perKmCents * km);                // 12 m/s city average
    if (elapsedS <= expectedS * 1.1) p = Math.round(p * 1.1);                                                    // on-time bonus
    else if (def.lateGraceFactor && elapsedS > expectedS * def.lateGraceFactor + 120) p = Math.round(p * 0.7);   // late penalty
    pay = p;
  } else {
    const minutes = (s.now - j.startedAt); if (minutes < def.minShiftMin) fail('SHIFT_TOO_SHORT', `minimum ${def.minShiftMin} min`);
    pay = Math.round(def.hourlyCents * Math.min(minutes, def.maxShiftMin) / 60);
  }
  pay = clamp(pay, 1, 100000);
  s.player.cash += pay; s.sources.employers += pay; s.jobs.done.push(j.id); if (s.jobs.done.length > 200) s.jobs.done.shift(); s.jobs.active = null;
  return record(s, { type: 'job', amount: pay, jobType: j.type, jobId: j.id, memo: `${j.type} job paid` });
}
export function abandonJob(s) { const j = s.jobs.active; s.jobs.active = null; return j; }

/* ---------- persistence ---------- */
export function serialize(s) {
  const body = JSON.stringify(s);
  return JSON.stringify({ v: VERSION, sum: fnv(body), body });
}
export function validateState(s) {
  const bad = m => { throw new EconomyError('CORRUPT_STATE', m); };
  if (!s || typeof s !== 'object') bad('not an object');
  if (s.version !== VERSION) bad(`unsupported version ${s.version}`);
  for (const k of ['cash', 'bank']) if (!Number.isSafeInteger(s.player?.[k]) || s.player[k] < 0) bad(`player.${k} invalid`);
  for (const [id, b] of Object.entries(s.businesses || {})) {
    if (!Number.isSafeInteger(b.cash) || b.cash < 0) bad(`business ${id} cash invalid`);
    for (const [iid, it] of Object.entries(b.stock || {})) if (!Number.isInteger(it.qty) || it.qty < 0 || !Number.isInteger(it.price) || it.price < 1) bad(`stock ${id}/${iid} invalid`);
  }
  for (const k of Object.keys(s.sinks || {})) if (!Number.isSafeInteger(s.sinks[k]) || s.sinks[k] < 0) bad('sink invalid');
  for (const k of Object.keys(s.sources || {})) if (!Number.isSafeInteger(s.sources[k]) || s.sources[k] < 0) bad('source invalid');
  if (totalMoney(s) !== expectedTotal(s)) bad(`money not conserved: ${totalMoney(s)} vs ${expectedTotal(s)}`);
  const last = s.history[s.history.length - 1];
  if (last && (last.balanceCash > MAX_CENTS * 10 || last.balanceBank > MAX_CENTS * 10)) bad('history invalid');
  return s;
}
export function deserialize(text) {
  let outer; try { outer = JSON.parse(text); } catch { fail('CORRUPT_STATE', 'unreadable save'); }
  if (!outer || typeof outer.body !== 'string') fail('CORRUPT_STATE', 'malformed save');
  if (outer.v !== VERSION) fail('CORRUPT_STATE', `unsupported save version ${outer.v}`);
  if (fnv(outer.body) !== outer.sum) fail('CORRUPT_STATE', 'checksum mismatch (tampered or damaged)');
  return validateState(JSON.parse(outer.body));
}

/* Storage with a rolling backup: a bad primary save falls back to the previous good one. */
export function createStore(storage, key = 'gtvi.economy.v1') {
  return {
    save(s) { try { const cur = storage.getItem(key); const next = serialize(s); if (cur) storage.setItem(key + '.bak', cur); storage.setItem(key, next); return true; } catch { return false; } },
    load() {
      for (const k of [key, key + '.bak']) { try { const raw = storage?.getItem(k); if (raw) return { state: deserialize(raw), from: k }; } catch { /* try the backup */ } }
      return null;
    }
  };
}
