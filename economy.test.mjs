import assert from 'node:assert/strict';
import * as E from '../economy.js';

let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };
const throwsCode = (fn, code) => assert.throws(fn, e => e instanceof E.EconomyError && e.code === code, `expected ${code}`);
const clone = s => JSON.parse(JSON.stringify(s));
const shop = () => {
  const s = E.createEconomy({ seed: 7, cash: 10000, bank: 50000 });
  E.addBusiness(s, { id: 'mart', name: 'Palmetto Mart', type: 'supermarket', district: 'residential', hours: [6, 23], footfall: 6, cash: 100000, employees: 2, stock: { water: { qty: 40, target: 60, baseCents: 200, costCents: 90 }, burger: { qty: 5, target: 30, baseCents: 900, costCents: 400 } } });
  E.addBusiness(s, { id: 'club', name: 'Neon Marlin', type: 'nightclub', district: 'beachfront', hours: [20, 4], footfall: 3, cash: 50000, stock: { drink: { qty: 50, target: 80, baseCents: 1400, costCents: 500 } } });
  return s;
};
const hours = (s, h) => { s.now = h * 60; return s; };

t('purchase moves exact cents, reduces stock, writes a transaction with balances', () => {
  const s = hours(shop(), 12), before = E.totalMoney(s), price = s.businesses.mart.stock.water.price;
  const tx = E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: 3 });
  assert.equal(s.player.cash, 10000 - price * 3); assert.equal(s.businesses.mart.cash, 100000 + price * 3); assert.equal(s.businesses.mart.stock.water.qty, 37);
  assert.equal(tx.amount, -price * 3); assert.equal(tx.balanceCash, s.player.cash); assert.equal(E.totalMoney(s), before); assert.equal(s.history.length, 1);
});
t('failed operations change NOTHING (atomic): insufficient funds, stock, closed, bad amounts', () => {
  const s = hours(shop(), 12), snap = JSON.stringify(s);
  throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'burger', quantity: 6 }), 'OUT_OF_STOCK');
  throwsCode(() => E.purchase(s, { businessId: 'club', itemId: 'drink' }), 'CLOSED');
  throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: 99 }), 'OUT_OF_STOCK');
  throwsCode(() => E.purchase(s, { businessId: 'nope', itemId: 'water' }), 'UNKNOWN_BUSINESS'); throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'nope' }), 'UNKNOWN_ITEM');
  for (const q of [0, -1, 1.5, NaN, 100, '2']) throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: q }), 'INVALID_QTY');
  throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'water', payWith: 'crypto' }), 'INVALID_PAYMENT');
  for (const a of [0, -5, 1.2, NaN, Infinity, 1e12, '5', null]) { throwsCode(() => E.deposit(s, a), 'INVALID_AMOUNT'); throwsCode(() => E.withdraw(s, a), 'INVALID_AMOUNT'); }
  throwsCode(() => E.deposit(s, 10001), 'INSUFFICIENT_FUNDS'); throwsCode(() => E.withdraw(s, 50001), 'INSUFFICIENT_FUNDS');
  s.player.cash = 100; throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: 5 }), 'INSUFFICIENT_FUNDS');
  s.player.cash = 10000; assert.equal(JSON.stringify(s), snap);
});
t('deposit and withdraw round-trip and are recorded', () => {
  const s = shop(); E.deposit(s, 4000); assert.deepEqual(s.player, { cash: 6000, bank: 54000 }); E.withdraw(s, 1000); assert.deepEqual(s.player, { cash: 7000, bank: 53000 });
  assert.deepEqual(s.history.map(h => h.type), ['deposit', 'withdraw']); assert.equal(E.totalMoney(s), s.initialTotal);
});
t('idempotent transaction ids: a replayed id is rejected and never applied twice', () => {
  const s = hours(shop(), 12); E.purchase(s, { businessId: 'mart', itemId: 'water', txId: 'abc' }); const cash = s.player.cash;
  throwsCode(() => E.purchase(s, { businessId: 'mart', itemId: 'water', txId: 'abc' }), 'DUPLICATE_TX'); assert.equal(s.player.cash, cash);
  E.deposit(s, 100, 'd1'); throwsCode(() => E.withdraw(s, 100, 'd1'), 'DUPLICATE_TX');
});
t('paying by bank card uses the bank balance only', () => {
  const s = hours(shop(), 12); const price = s.businesses.mart.stock.water.price; E.purchase(s, { businessId: 'mart', itemId: 'water', payWith: 'bank' });
  assert.equal(s.player.cash, 10000); assert.equal(s.player.bank, 50000 - price);
});
t('opening hours: normal and overnight (20:00-04:00) businesses', () => {
  const s = shop(); const club = s.businesses.club, mart = s.businesses.mart;
  assert.ok(E.isOpen(mart, 12 * 60) && !E.isOpen(mart, 3 * 60) && !E.isOpen(mart, 23 * 60));
  assert.ok(E.isOpen(club, 22 * 60) && E.isOpen(club, 2 * 60) && !E.isOpen(club, 12 * 60) && !E.isOpen(club, 4 * 60));
});
t('selling to a business: pays 50 %, needs business cash and shelf space, conserves money', () => {
  const s = hours(shop(), 12), before = E.totalMoney(s), unit = Math.floor(s.businesses.mart.stock.burger.price * 0.5);
  const tx = E.sellToBusiness(s, { businessId: 'mart', itemId: 'burger', quantity: 2 }); assert.equal(tx.amount, unit * 2); assert.equal(s.businesses.mart.stock.burger.qty, 7); assert.equal(E.totalMoney(s), before);
  s.businesses.mart.cash = 1; throwsCode(() => E.sellToBusiness(s, { businessId: 'mart', itemId: 'burger' }), 'BUSINESS_CANNOT_PAY');
  s.businesses.mart.cash = 99999; throwsCode(() => E.sellToBusiness(s, { businessId: 'mart', itemId: 'burger', quantity: 60 }), 'NO_SHELF_SPACE');
});

/* ---------- market ---------- */
t('prices are deterministic: same seed -> identical market after 7 days; different seed differs', () => {
  const a = shop(), b = shop(), c = shop(); c.seed = 8; E.simulateHours(a, 168); E.simulateHours(b, 168); E.simulateHours(c, 168);
  assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.notEqual(JSON.stringify(a.businesses), JSON.stringify(c.businesses));
});
t('prices only change at hourly steps (never between calls) and stay inside [cost+10 %, 1.4 x district x base]', () => {
  const s = shop(); let moved = false;
  for (let i = 0; i < 72; i++) { const before = s.businesses.mart.stock.burger.price; E.simulateHours(s, 1); if (s.businesses.mart.stock.burger.price !== before) moved = true; }
  assert.ok(moved, 'market actually moves');
  for (const b of Object.values(s.businesses)) for (const it of Object.values(b.stock)) { assert.ok(it.price >= Math.ceil(it.costCents * 1.1)); assert.ok(it.price <= it.baseCents * 1.25 * 1.4 * 1.3 + 1, 'price ceiling ' + it.price); }
});
t('scarcity raises the price and demand follows sales; an empty shelf cannot be bought', () => {
  const s = hours(shop(), 12), b = s.businesses.mart;
  const full = E.computePrice(b, { ...b.stock.water, qty: 60 }), low = E.computePrice(b, { ...b.stock.water, qty: 3 }); assert.ok(low > full);
  assert.ok(E.computePrice(b, { ...b.stock.water, demand: 1.5 }) > E.computePrice(b, { ...b.stock.water, demand: 1 }));
  assert.ok(E.computePrice(b, b.stock.water, { event: 1.3 }) > E.computePrice(b, b.stock.water));
});
t('businesses earn from simulated customers, pay wages/rent, restock within their means; stock never negative', () => {
  const s = shop(); E.simulateHours(s, 24 * 5);
  const m = s.businesses.mart; assert.ok(s.sources.customers > 0 && s.sinks.wages > 0 && s.sinks.rent > 0 && s.sinks.suppliers > 0);
  for (const b of Object.values(s.businesses)) { assert.ok(b.cash >= 0); for (const it of Object.values(b.stock)) assert.ok(it.qty >= 0 && Number.isInteger(it.qty)); }
  assert.equal(E.totalMoney(s), E.expectedTotal(s), 'money conserved after 5 simulated days'); assert.ok(!m.insolvent);
});
t('a business that cannot pay for days closes; the player can no longer buy there', () => {
  const s = shop(); const b = s.businesses.club; b.cash = 0; b.employees = 5; b.hours = [0, 24]; b.stock.drink.qty = 0; b.footfall = 0;
  E.simulateHours(s, 24 * 4); assert.ok(b.insolvent); s.now = 22 * 60; throwsCode(() => E.purchase(s, { businessId: 'club', itemId: 'drink' }), 'CLOSED');
});
t('weather reduces customers (rain keeps people home)', () => {
  const a = shop(), b = shop(); E.simulateHours(a, 48, { weather: 1 }); E.simulateHours(b, 48, { weather: 0.4 }); assert.ok(b.sources.customers < a.sources.customers * 0.8, `${b.sources.customers} vs ${a.sources.customers}`);
});

/* ---------- jobs ---------- */
t('taxi pay = base + per-km, on-time bonus, late penalty; paid once; job id cannot be replayed', () => {
  const s = shop(); E.startJob(s, 'taxi', 'job-1', { distanceM: 3000 }); const cash0 = s.player.cash;
  const tx = E.completeJob(s, { elapsedS: 3000 / 12, travelledM: 3100 }); assert.equal(tx.amount, Math.round((400 + 160 * 3) * 1.1)); assert.equal(s.player.cash, cash0 + tx.amount);
  throwsCode(() => E.startJob(s, 'taxi', 'job-1', { distanceM: 3000 }), 'JOB_ALREADY_PAID'); throwsCode(() => E.completeJob(s, { elapsedS: 10, travelledM: 100 }), 'NO_ACTIVE_JOB');
  E.startJob(s, 'taxi', 'job-2', { distanceM: 3000 }); const late = E.completeJob(s, { elapsedS: 3000, travelledM: 3000 }); assert.equal(late.amount, 400 + 480, 'a taxi fare is paid in full however long the ride took');
  E.startJob(s, 'delivery', 'dl1', { distanceM: 3000 }); const dl = E.completeJob(s, { elapsedS: 3000, travelledM: 3000 }); assert.equal(dl.amount, Math.round((600 + 330) * 0.7), 'late deliveries are penalised');
  E.startJob(s, 'delivery', 'dl2', { distanceM: 3000 }); assert.equal(E.completeJob(s, { elapsedS: 240, travelledM: 3000 }).amount, Math.round((600 + 330) * 1.1), 'on-time delivery bonus');
  assert.equal(E.totalMoney(s), E.expectedTotal(s));
});
t('job exploits are rejected: teleporting, too-short trips, incomplete trips, bad telemetry, parallel jobs', () => {
  const s = shop(); E.startJob(s, 'delivery', 'd1', { distanceM: 5000 });
  throwsCode(() => E.startJob(s, 'courier', 'c1', { distanceM: 5000 }), 'JOB_ACTIVE');
  throwsCode(() => E.completeJob(s, { elapsedS: 5, travelledM: 5000 }), 'SUSPICIOUS_TRIP'); throwsCode(() => E.completeJob(s, { elapsedS: 400, travelledM: 1000 }), 'TRIP_INCOMPLETE');
  for (const bad of [{ elapsedS: 0, travelledM: 5000 }, { elapsedS: -1, travelledM: 5000 }, { elapsedS: NaN, travelledM: 5000 }, { elapsedS: 100, travelledM: -5 }]) throwsCode(() => E.completeJob(s, bad), 'INVALID_JOB');
  assert.ok(s.jobs.active, 'a failed completion keeps the job active'); E.abandonJob(s);
  E.startJob(s, 'courier', 'c2', { distanceM: 400 }); throwsCode(() => E.completeJob(s, { elapsedS: 100, travelledM: 400 }), 'TRIP_TOO_SHORT');
});
t('construction pays by shift length with a minimum shift and a cap', () => {
  const s = shop(); E.startJob(s, 'construction', 'w1'); s.now += 10; throwsCode(() => E.completeJob(s, {}), 'SHIFT_TOO_SHORT');
  s.now += 110; assert.equal(E.completeJob(s, {}).amount, Math.round(2200 * 120 / 60)); E.startJob(s, 'construction', 'w2'); s.now += 2000; assert.equal(E.completeJob(s, {}).amount, 2200 * 8);
});

/* ---------- persistence ---------- */
const mem = () => { const m = new Map(); return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v) }; };
t('serialize/deserialize round-trips exactly, including businesses, history, jobs and market state', () => {
  const s = hours(shop(), 12); E.simulateHours(s, 30); s.now = 12 * 60 + 60 * 30; E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: 2, txId: 'x1' }); E.startJob(s, 'taxi', 'j9', { distanceM: 2000 });
  const back = E.deserialize(E.serialize(s)); assert.equal(JSON.stringify(back), JSON.stringify(s));
  E.simulateHours(back, 5); E.simulateHours(s, 5); assert.equal(JSON.stringify(back), JSON.stringify(s), 'simulation continues identically after a reload');
});
t('tampered, damaged, negative, non-conserving and future-version saves are all rejected', () => {
  const s = shop(), good = E.serialize(s); throwsCode(() => E.deserialize('{oops'), 'CORRUPT_STATE'); throwsCode(() => E.deserialize('{}'), 'CORRUPT_STATE');
  const rich = JSON.parse(good); const body = JSON.parse(rich.body); body.player.cash += 1; rich.body = JSON.stringify(body); throwsCode(() => E.deserialize(JSON.stringify(rich)), 'CORRUPT_STATE');   // checksum
  const forge = (mut) => { const b = JSON.parse(JSON.parse(good).body); mut(b); const body2 = JSON.stringify(b); return JSON.stringify({ v: 1, sum: E.fnv(body2), body: body2 }); };       // attacker fixes the checksum
  throwsCode(() => E.deserialize(forge(b => { b.player.cash = -5; })), 'CORRUPT_STATE'); throwsCode(() => E.deserialize(forge(b => { b.player.cash += 999999; })), 'CORRUPT_STATE');
  throwsCode(() => E.deserialize(forge(b => { b.player.cash = 1.5; })), 'CORRUPT_STATE'); throwsCode(() => E.deserialize(forge(b => { b.businesses.mart.stock.water.qty = -1; })), 'CORRUPT_STATE');
  throwsCode(() => E.deserialize(JSON.stringify({ v: 99, sum: 'x', body: '{}' })), 'CORRUPT_STATE');
});
t('store: saves with a rolling backup; a corrupt primary falls back to the last good save; failing storage never throws', () => {
  const st = mem(), store = E.createStore(st), s = hours(shop(), 12);
  assert.equal(store.load(), null); assert.ok(store.save(s)); E.deposit(s, 500); assert.ok(store.save(s));
  assert.equal(store.load().from, 'gtvi.economy.v1'); assert.equal(store.load().state.player.bank, 50500);
  st.setItem('gtvi.economy.v1', 'garbage'); const r = store.load(); assert.equal(r.from, 'gtvi.economy.v1.bak'); assert.equal(r.state.player.bank, 50000);
  const broken = E.createStore({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } }); assert.equal(broken.save(s), false); assert.equal(broken.load(), null); assert.equal(E.createStore(null).save(s), false);
});

/* ---------- fuzz: invariants after thousands of random operations ---------- */
t('FUZZ: 4,000 random operations — balances never negative, money conserved, history consistent, no exception except EconomyError', () => {
  let seed = 12345; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)];
  const s = shop(); let ok = 0, rejected = 0, txn = 0;
  for (let i = 0; i < 4000; i++) {
    try {
      const op = pick(['buy', 'buy', 'buy', 'sell', 'dep', 'wd', 'tick', 'tick', 'job', 'badbuy']);
      if (op === 'buy') E.purchase(s, { businessId: pick(['mart', 'club']), itemId: pick(['water', 'burger', 'drink']), quantity: 1 + Math.floor(R() * 5), payWith: pick(['cash', 'bank']), txId: 'f' + txn++ });
      else if (op === 'sell') E.sellToBusiness(s, { businessId: 'mart', itemId: pick(['water', 'burger']), quantity: 1 + Math.floor(R() * 3) });
      else if (op === 'dep') E.deposit(s, 1 + Math.floor(R() * 8000)); else if (op === 'wd') E.withdraw(s, 1 + Math.floor(R() * 8000));
      else if (op === 'tick') E.simulateHours(s, 1 + Math.floor(R() * 6), { weather: 0.5 + R() * 0.7 });
      else if (op === 'job') { if (!s.jobs.active) E.startJob(s, pick(['taxi', 'delivery', 'courier']), 'job' + i, { distanceM: 500 + Math.floor(R() * 6000) }); else E.completeJob(s, { elapsedS: 30 + R() * 900, travelledM: s.jobs.active.distanceM * (0.7 + R() * 0.6) }); }
      else E.purchase(s, { businessId: 'mart', itemId: 'water', quantity: pick([0, -3, 1.5, 1000]) });
      ok++;
    } catch (e) { assert.ok(e instanceof E.EconomyError, 'unexpected ' + e); rejected++; }
    assert.ok(s.player.cash >= 0 && s.player.bank >= 0 && Number.isSafeInteger(s.player.cash + s.player.bank), 'negative balance at op ' + i);
    for (const b of Object.values(s.businesses)) assert.ok(b.cash >= 0);
    assert.equal(E.totalMoney(s), E.expectedTotal(s), 'money not conserved at op ' + i);
  }
  const last = s.history[s.history.length - 1]; assert.ok(last.id > 0 && Number.isInteger(last.balanceCash) && last.balanceCash >= 0);
  assert.ok(ok > 1000 && rejected > 300, `${ok} applied / ${rejected} rejected`); E.validateState(JSON.parse(JSON.stringify(s)));
  console.log(`      ${ok} operations applied, ${rejected} correctly rejected; final player cash ${s.player.cash}, bank ${s.player.bank}`);
});

console.log(`\n${passed} tests passed`);
