// Tyres wheel by wheel and damage part by part. The physics uses the averages (car.wear, car.heat, car.damage); the four wheels and
// the five parts say where it happened, for the display. Wheels: front left, front right, rear left, rear right.
// Parts (car.bent): front wing left and right, side left and right, rear wing. No DOM.
/** How much a knock counts: car.harm. */
export const HARM = { off: 0, low: .4, medium: 1, high: 2, severe: 3 };
/** New tyres. */
export const fresh = () => ({ heat: .84, wear: 0, tyres: [0, 0, 0, 0], temps: [.84, .84, .84, .84] });
/** New wings, all wheels on, running. torn: the wheel that came off, in the order of the car model (front right, front left, rear right, rear left), or -1.
 * out: why the car goes no further, 'crash' or 'engine', or null. */
export const mended = () => ({ damage: 0, bent: [0, 0, 0, 0, 0], torn: -1, out: null });
/** Is the front wing gone? From the high level on it comes off when it is badly bent. */
export const wingless = car => (car.harm || 0) >= 2 && !!car.bent && Math.max(car.bent[0], car.bent[1]) > .7;

/** Shares out what the four tyres have lost in one step. lean: -1..1, turning left is positive and leans on the right-hand wheels. */
export function rub(car, loss, lean, dt) {
  const side = lean * .5, front = .92 + .14 * Math.abs(lean) + .25 * car.brake + .8 * car.lock, rear = 1.08 + .12 * car.gas + .9 * car.spin, k = 2 / (front + rear), lag = Math.min(1, dt * .6);
  for (let i = 0; i < 4; i++) { const s = (i < 2 ? front : rear) * k * (i % 2 ? 1 + side : 1 - side); car.tyres[i] = Math.min(1, car.tyres[i] + loss * s); car.temps[i] += (car.heat + (s - 1) * .3 - car.temps[i]) * lag; }
}

/** A knock that would cost `amount` at the medium level, from the direction (ahead, left) as the driver sees it. */
export function dent(car, amount, ahead, left) {
  const a = amount * (car.harm ?? 1), b = car.bent; if (!(a > 0)) return; car.damage = Math.min(1, (car.damage || 0) + a); if (!b) return;
  const add = (i, w) => { b[i] = Math.min(1, b[i] + a * w); }, s = left > 0 ? 0 : 1, l = Math.hypot(ahead, left) || 1, f = ahead / l, w = Math.abs(left) / l;
  if (f > -.35) { add(s, 1.5); add(1 - s, 1.2 * Math.max(0, f) * (1 - w)); } if (w > .45) add(2 + s, w); if (f < -.2) add(4, -f * 1.6);
  // at the severe level a big crash is the end of the race, and usually of a wheel
  if (car.harm >= 3 && !car.out && (amount > .28 || car.damage >= 1)) { car.out = 'crash'; if (amount > .2) car.torn = (f > -.3 ? 0 : 2) + (left > 0 ? 1 : 0); }
}
/** Seconds the crew needs on top for a new nose. */
export const repair = car => (car.damage > .2 ? 1.4 + 2 * car.damage : 0);
/** Does the crew swap the nose, or is the damage somewhere else? */
export const newNose = car => repair(car) > 0 && (wingless(car) || !!car.bent && Math.max(car.bent[0], car.bent[1]) > .1);
