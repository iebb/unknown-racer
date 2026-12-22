// Settings modelled on real circuits: what kind of land they stand on, what grows there, how high it rolls and what the light is like.
// A place picks a layout and a terrain and names a nature; scene.js, world.js and the plants read the nature. Plain data, no drawing.

/** What the ground looks like and what grows on it. Anything left out is as in the meadow.
 *  relief: how much of the usual height; bumps: [height, wavelength] of dunes and hummocks away from the road; ground: how the soil is textured;
 *  many, thin, near: how many trees, how open the woods are (higher is sparser), metres kept free beside the road; trees: [kind, share, colours];
 *  fields: how much farmland; crops: [colour, furrow]; rows: a plantation instead of a crop; bush, rock: colours; stones: share of rocks among bushes. */
export const NATURE = {
  meadow: {},
  desert: { relief: .32, bumps: [5.5, 120], ground: 'sand', pal: { grass: 0xdcc391, verge: 0xd3b885, high: 0xe6d0a0, low: 0xcfb27c, rock: 0xb59a72, sand: 0xe9d8ab }, turf: 0xd2b782, mown: 0xd9c08d, trap: 0xc9a868, way: ['#c9ad7c', '#d6bd8d', '#c2a573'], many: .16, thin: 1.25, near: 34, trees: [['palm', .8, [0x7d9a55, 0x8aa45e]], ['acacia', .2, [0x9aa062, 0x8a9258]]], fields: 0, bush: [0xa7a06b, 0x9a9460, 0xb5ab78], bushes: .3, rock_: [0xc0a57c, 0xb0946b, 0xcfb58b], stones: .4, sky: ['haze', 'gold', 'noon'] },
  dunes: { relief: .6, bumps: [7.5, 74], ground: 'dry', pal: { grass: 0xb4b684, verge: 0xc3bd8c, high: 0xd8cba0, low: 0x9fab74, rock: 0xcbbd95, sand: 0xe9dcb4 }, turf: 0x9fae70, mown: 0xb0b97c, many: .14, thin: 1.1, trees: [['pine', .5, [0x5f7d58, 0x6e8a5e]], ['birch', .5, [0x9fae62, 0xa9b46a]]], fields: 0, bush: [0xa9b07a, 0xbcbb85, 0x93a06a, 0xc9c391], bushes: 1.3, stones: 0, sky: ['noon', 'haze'] },
  forest: { relief: 1.35, pal: { grass: 0x7f9c62, verge: 0x8faa6c, high: 0x93a86e, low: 0x6d8a5c }, turf: 0x7ba157, mown: 0x89ad62, many: 2.7, thin: -1.05, near: 22, trees: [['pine', .74, [0x3f6b50, 0x4d7a5c, 0x36604a, 0x587f58]], ['oak', .16, [0x6a9155, 0x5f8a4e]], ['birch', .1, [0x93b45c, 0xa3b957]]], fields: .2, sky: ['haze', 'noon', 'haze'] },
  park: { relief: .3, pal: { grass: 0x92b56c, verge: 0x9fc076, high: 0xa2c07a, low: 0x86ac66 }, turf: 0x7fae58, mown: 0x92bf68, many: 1.7, thin: -.35, near: 24, trees: [['oak', .72, [0x64904c, 0x76a04e, 0x5b8747, 0x86a955]], ['birch', .16, [0x9cae52, 0x93b45c]], ['pine', .12, [0x4d7a5c, 0x3f6b55]]], fields: 0, sky: ['noon', 'gold'] },
  golden: { relief: 1.5, ground: 'dry', pal: { grass: 0xd6bd7c, verge: 0xcdb576, high: 0xe0c98a, low: 0xc0ae70, rock: 0xb8a57d }, turf: 0xb9b06c, mown: 0xc8bb77, many: .42, thin: .62, near: 28, trees: [['oak', 1, [0x5f7a44, 0x6a8449, 0x546f3f]]], fields: 0, bush: [0x8f9a5c, 0xa3a566, 0x7f8c52], bushes: .5, stones: .2, sky: ['noon', 'gold', 'noon'] },
  savannah: { relief: .75, ground: 'dry', pal: { grass: 0xc4b26a, verge: 0xbcae68, high: 0xcfbd78, low: 0xaaa35c, rock: 0xa9825c, sand: 0xc98f5e }, turf: 0xa3ab5c, mown: 0xb4b868, way: ['#b27a50', '#c08a5d', '#a56f48'], many: .5, thin: .35, near: 28, trees: [['acacia', .8, [0x7f9350, 0x8d9d58, 0x74884a]], ['oak', .2, [0x7a8f4c, 0x6a8449]]], fields: .15, bush: [0x9aa05a, 0xb0ab68, 0x87914f], bushes: .7, rock_: [0xb18560, 0xa0764f, 0xc09a72], stones: .3, sky: ['noon', 'gold'] },
  tropics: { relief: .8, pal: { grass: 0x78ad52, verge: 0x86b85c, high: 0x8fb963, low: 0x5f9a48, rock: 0xb07a55, sand: 0xc4865a }, turf: 0x6aa84a, mown: 0x7cb858, way: ['#b2704a', '#c07f57', '#a56441'], many: 1.9, thin: -.5, near: 24, trees: [['oilpalm', .62, [0x5c9a45, 0x6aa84c, 0x4f8c3e]], ['oak', .38, [0x4d8c44, 0x5f9c48, 0x3f7d3f]]], fields: .9, crops: [['#8fa858', '#a56a45'], ['#86a052', '#9c6440']], rows: 'oilpalm', bush: [0x5c9a48, 0x6cab52, 0x4a8840], bushes: 1.2, stones: 0, sky: ['haze', 'noon', 'haze'] },
  tuscan: { relief: 1.3, pal: { grass: 0xb0b86e, verge: 0xaab86e, high: 0xc9be7c, low: 0x93a862 }, turf: 0x8fae5c, mown: 0xa0ba68, many: .8, thin: .3, trees: [['cypress', .5, [0x3f6146, 0x4a6b4a, 0x36573f]], ['oak', .5, [0x8a9c5c, 0x9aa868, 0x75904e]]], fields: 1.6, crops: [['#b9b06a', '#6f8c48'], ['#c4b377', '#7b9450'], ['#d2bd7c', '#bfa96a'], ['#a9b46a', '#5f8244']], sky: ['gold', 'noon', 'gold'] },
  autumn: { relief: 1.2, pal: { grass: 0xa9b06c, verge: 0xb0b874, high: 0xc0b278, low: 0x8fa061 }, turf: 0x93ab5e, mown: 0xa2b86a, many: 2.2, thin: -.8, near: 23, trees: [['oak', .66, [0xd07a35, 0xc2562f, 0xe0a540, 0xb8452f, 0xd9923a, 0x9aa24c]], ['birch', .16, [0xe3bd4a, 0xeac85c]], ['pine', .18, [0x4d7a5c, 0x3f6b55]]], fields: .5, bush: [0xb06a3a, 0xc88a42, 0x9a9a50], sky: ['gold', 'noon', 'gold'] },
};

const at = (label, like, group, o) => ({ label, like, group, nature: 'meadow', ...o });
/** The landscapes on offer in the Terrain menu, for any kind of circuit: which real circuits they take after, the shape of the land and what is special about them. `world` is the kind of circuit found there. */
export const PLACES = {
  desert: at('Desert', 'Sakhir and Lusail', 'land', { world: 'country', land: 'flat', layout: 'tilke', nature: 'desert', night: .6, tongues: ['ar'] }),
  dunes: at('Seaside dunes', 'Zandvoort', 'land', { world: 'country', land: 'coast', layout: 'classic', nature: 'dunes', tongues: ['nl'] }),
  forest: at('Deep forest', 'Spa and the old Hockenheimring', 'land', { world: 'country', land: 'river', layout: 'classic', nature: 'forest', tongues: ['fr', 'de'] }),
  park: at('Royal park', 'Monza', 'land', { world: 'country', land: 'flat', layout: 'classic', nature: 'park', tongues: ['it', 'fr', 'en'] }),
  golden: at('Golden hills', 'Laguna Seca', 'land', { world: 'country', land: 'flat', layout: 'classic', nature: 'golden', tongues: ['es', 'en'] }),
  savannah: at('High plateau', 'Kyalami', 'land', { world: 'country', land: 'flat', layout: 'classic', nature: 'savannah', tongues: ['en', 'es'] }),
  tropics: at('Tropics', 'Sepang', 'land', { world: 'country', land: 'river', layout: 'tilke', nature: 'tropics', tongues: ['my'] }),
  tuscan: at('Cypress hills', 'Mugello and Imola', 'land', { world: 'country', land: 'river', layout: 'classic', nature: 'tuscan', tongues: ['it'] }),
  autumn: at('Autumn woods', 'Watkins Glen', 'land', { world: 'country', land: 'river', layout: 'classic', nature: 'autumn', tongues: ['en', 'de'] }),
  alpine: at('Mountains', 'the Red Bull Ring and Bathurst', 'land', { world: 'country', land: 'alpine', nature: null, relief: 1.4, tongues: ['de', 'en', 'it'] }),
  isle: at('River island', 'Montréal', 'land', { world: 'country', land: 'isle', layout: 'any', nature: 'park', tongues: ['fr'] }),
  lake: at('City park with a lake', 'Albert Park', 'town', { world: 'semi', land: 'lake', layout: 'tilke', nature: 'park', tongues: ['en', 'fr'] }),
  harbour: at('Harbour on a hillside', 'Monaco', 'town', { world: 'street', land: 'coast', relief: 2.3, night: 0, style: 'hillside', tongues: ['fr', 'it'] }),
  oldtown: at('Walled old town', 'Baku', 'town', { world: 'street', land: 'coast', relief: 1.2, old: true, narrow: true, style: 'sandstone', tongues: ['it', 'es', 'ar'] }),
  strip: at('Neon strip', 'Las Vegas', 'town', { world: 'street', land: 'flat', nature: 'desert', wide: true, night: 1, style: 'motel', tongues: ['es', 'en'] }),
  marina: at('Marina at night', 'Singapore', 'town', { world: 'street', land: 'bay', nature: 'tropics', night: 1, style: 'glass', tongues: ['my', 'en'] }),
  corniche: at('Lagoon', 'Jeddah', 'town', { world: 'street', land: 'islands', nature: 'desert', wide: true, night: 1, style: 'whitewash', tongues: ['ar'] }),
};

/** Left to chance, about half of all circuits are laid in one of these landscapes, one that suits their kind; the others get a river, a coast or a plain with whatever grows there. */
const LANDSCAPES = ['desert', 'dunes', 'forest', 'park', 'golden', 'savannah', 'tropics', 'tuscan', 'autumn', 'alpine', 'isle'], TOWNS = ['lake', 'harbour', 'oldtown', 'strip', 'marina', 'corniche'];
const SUITS = { country: LANDSCAPES, street: TOWNS, semi: [...TOWNS, 'tropics', 'tuscan', 'park', 'desert', 'forest'], mixed: [...LANDSCAPES, 'lake', 'harbour'], airport: ['desert', 'golden', 'savannah', 'park', 'autumn', 'dunes'] };
export const anyPlace = (r, world) => (r() < .5 ? SUITS[world][Math.floor(r() * SUITS[world].length)] : null);

/** How a town builds. walls: six colours; roofs: tiles of the low houses; flat: share of low houses with a flat roof instead, deck: its colour;
 *  low: height of an ordinary house and how many storeys it may have on top; hub: towers near the centre; core: height of the business district, 0 for none;
 *  hotels: the lap is lined with them; wall: an old town wall along the narrowest stretch; berths: yachts moored along the quays. */
export const STYLES = {
  plain: { walls: [0xf0e8d6, 0xdccfb8, 0xe8d0b4, 0xcfd6d4, 0xdeb795, 0xbfcacb], roofs: [0xb85c3a, 0xc26a45, 0xa9502f], flat: 0, deck: 0xe4e4dc, low: [10, 4], hub: 1, core: 1, hotels: false, wall: false, berths: false },
  riviera: { walls: [0xf6e8cf, 0xf0cfa8, 0xf3dcc6, 0xe9b793, 0xf7f1e4, 0xf1d9a7] },
  hillside: { walls: [0xf3d3b0, 0xf2c3a0, 0xf6e6c4, 0xeab38f, 0xf3dfa8, 0xf7efe0], flat: .5, deck: 0xe9dcc6, low: [13, 6], hub: .55, core: .36, berths: true },
  sandstone: { walls: [0xd9bf92, 0xcdb083, 0xe2cba0, 0xc4a577, 0xd6c29c, 0xe6d5b0], roofs: [0xb07a50, 0x9c7350, 0xa88a64], flat: .6, deck: 0xcdb58c, low: [7.6, 3], hub: 0, core: 0, wall: true },
  motel: { walls: [0xe6d3b4, 0xd9b48c, 0xefe2cb, 0xcf9f7c, 0xe2c7a4, 0xd8cdb8], roofs: [0xb9825a, 0xa56f4c, 0xc79a72], flat: .5, deck: 0xe5d8bf, low: [5.4, 2], hub: .2, core: .45, hotels: true },
  glass: { walls: [0xdfe6e4, 0xcdd8d6, 0xf0ece0, 0xc3d2d0, 0xe9d9c2, 0xb8c9c8], roofs: [0x8e4f3c, 0x7d5a4a, 0xa0604a], flat: .7, deck: 0xd3dad2, low: [13, 5], hub: 1.2, core: 1.25, berths: true },
  whitewash: { walls: [0xf4ead6, 0xefdfc2, 0xf8f2e4, 0xe8d3b0, 0xf2e6d2, 0xe0cba6], flat: 1, deck: 0xf3e7cf, low: [8, 3], hub: .8, core: .9, berths: true },
  brick: { walls: [0xb9745a, 0xa86650, 0xc58a6a, 0xd9c7ae, 0x9e6350, 0xcdb79a], roofs: [0x5f6a72, 0x6d757b, 0x555f69], flat: .35, deck: 0xc9cac4 },
  timber: { walls: [0xb24a36, 0xd9a441, 0xeae4d6, 0x5c7f8e, 0xc9793f, 0x8aa08a], roofs: [0x4b5458, 0x5b5f60, 0x6b5148], flat: .12, low: [8, 3], core: .6 },
  gabled: { walls: [0xf0e4c8, 0xe6cfa0, 0xdcc3a0, 0xe9dccb, 0xcfd6c8, 0xe0b58f], roofs: [0x9c4a35, 0x8a4030, 0x7a4a3c], flat: .18 },
  tiled: { walls: [0xe6e0d4, 0xd5cfc4, 0xc9c2b2, 0xefeae0, 0xbfc3c2, 0xd8cbb4], roofs: [0x4c5c70, 0x5a6672, 0x48525c], flat: .5, low: [8, 5], hub: 1.2 },
  shophouses: { walls: [0xf2d98f, 0xa9d0c0, 0xf0b9a4, 0xbcd3e6, 0xf4ecd8, 0xe4a890], roofs: [0xa5543c, 0x91503c, 0xb56a4c], flat: .4, low: [8, 4], hub: 1.1, core: 1.15 },
};
const HOME = { en: 'brick', nl: 'brick', it: 'riviera', fr: 'riviera', es: 'riviera', de: 'gabled', no: 'timber', jp: 'tiled', my: 'shophouses', ar: 'whitewash' };
/** A place builds in its own way; any other town builds the way people do where its name comes from. */
export const styleOf = c => ({ ...STYLES.plain, ...STYLES[PLACES[c.setting]?.style || HOME[c.tongue]] });

/** The nature of a circuit, complete: everything the meadow has unless its own nature says otherwise. */
const MEADOW = { relief: 1, bumps: null, ground: 'meadow', pal: {}, turf: 0x86ab5e, mown: 0x96b86c, trap: 0xd9bf86, way: ['#b3ad8c', '#c0b594', '#a3a677'], many: 1, thin: .3, near: 31, trees: null, fields: 1, crops: null, rows: null, bush: null, bushes: 1, rock_: null, stones: .16, sky: null };
export const natureOf = c => ({ ...MEADOW, ...NATURE[c.nature || 'meadow'] });
/** Without a place of its own a circuit still gets a nature that suits its terrain: usually meadows, now and then something else. */
export function anyNature(r, { world, land }) {
  if (world === 'airport') return r() < .75 ? 'meadow' : ['golden', 'savannah', 'autumn'][Math.floor(r() * 3)]; if (land === 'alpine') return r() < .6 ? 'meadow' : r() < .5 ? 'forest' : 'autumn';
  const pool = { coast: ['dunes', 'tropics', 'golden'], river: ['forest', 'tuscan', 'autumn', 'park', 'tropics'], bay: ['tropics', 'desert'], islands: ['tropics', 'desert'] }[land] || ['forest', 'autumn', 'tuscan', 'park', 'golden', 'savannah', 'tropics']; return r() < .5 ? 'meadow' : pool[Math.floor(r() * pool.length)];
}
