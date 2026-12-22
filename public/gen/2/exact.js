// Browsers round sin, cos, atan2, hypot and pow differently in the last digit, and a circuit search magnifies that into a
// different circuit. These versions use only operations every browser must round the same way, so a link always builds the
// same circuit and everyone in an online race drives the same road. Import as `Math` to replace the built-in in a module.
const M = globalThis.Math, HI = 1.57079632673412561417, LO = 6.07710050650619224932e-11, INV = .636619772367581343076, { sqrt, abs, floor, PI } = M;
const kSin = x => { const z = x * x; return x + x * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10))))); };
const kCos = x => { const z = x * x; return 1 - (.5 * z - z * z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))))); };
const wave = (x, q) => { const k = floor(x * INV + .5), r = x - k * HI - k * LO, m = ((k + q) % 4 + 4) % 4; return m === 0 ? kSin(r) : m === 1 ? kCos(r) : m === 2 ? -kSin(r) : -kCos(r); };
const A = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
const small = x => { const z = x * x; let s = 0; for (let i = 10; i >= 0; i--) s = s * z + A[i]; return x - x * z * s; };       // |x| below 0.44
const atan01 = x => (x < .4375 ? small(x) : x < .6875 ? .46364760900080609352 + small((2 * x - 1) / (2 + x)) : .78539816339744827900 + small((x - 1) / (x + 1)));      // 0..1
const atan2 = (y, x) => { const a = abs(x), b = abs(y); if (!a && !b) return x < 0 || 1 / x < 0 ? (1 / y < 0 ? -PI : PI) : y; let t = b <= a ? atan01(b / a) : PI / 2 - atan01(a / b); if (x < 0) t = PI - t; return y < 0 ? -t : t; };
const exp = x => { let v = 1 + x / 1048576; if (v <= 0) return 0; for (let i = 0; i < 20; i++) v *= v; return v; };       // good to six digits, which is all a coin toss needs
export const sq = x => x * x;
export const Exact = Object.freeze({ abs, sqrt, floor, PI, atan2, exp, sin: x => wave(x, 0), cos: x => wave(x, 1), tan: x => wave(x, 0) / wave(x, 1), hypot: (a, b, c = 0) => sqrt(a * a + b * b + c * c), max: M.max, min: M.min, ceil: M.ceil, round: M.round, sign: M.sign, imul: M.imul, SQRT2: M.SQRT2, SQRT1_2: M.SQRT1_2 });
