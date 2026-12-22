// Invented places. A circuit is named after where it is, never after its corners; the city round a street circuit, the towns on its road signs
// and the circuit itself all speak the same language. Names are put together from two halves, so there are a few thousand of them.
const pick = (r, a) => a[Math.floor(r() * a.length)];

// halves: [beginnings, endings]; port: words for a town on the water; ring: ways to name a circuit after a place
const TONGUES = {
  en: { halves: [['Quill', 'Cinder', 'Ember', 'Skerry', 'Harrow', 'Wether', 'Thistle', 'Tarn', 'Fallow', 'Hollin', 'Penlow', 'Osmer', 'Larkin', 'Dunmer', 'Winter', 'Corrin'], ['mere', 'combe', 'wick', 'stead', 'holt', 'haven', 'minster', 'thorpe', 'ness', 'gate', 'bourne', 'fold']], port: n => `Port ${n}`, ring: ['* Park', '* Raceway', '* Circuit', '* Motor Speedway'] },
  it: { halves: [['Valt', 'Mont', 'Castell', 'Torr', 'Selv', 'Lun', 'Rocc', 'Serr', 'Cald', 'Vign', 'Font', 'Oliv'], ['esca', 'orno', 'alba', 'ezza', 'andra', 'osco', 'ivetta', 'armina', 'olino', 'erosa']], port: n => `Porto ${n}`, ring: ['Autodromo di *', 'Circuito di *', 'Autodromo di *'] },
  fr: { halves: [['Montr', 'Vauc', 'Beaur', 'Clairv', 'Roch', 'Chant', 'Merv', 'Sauv', 'Fontar', 'Bri', 'Corb', 'Lav'], ['eval', 'enne', 'euil', 'illon', 'emont', 'oise', 'ange', 'erac', 'eray', 'ombe']], port: n => `Port-${n}`, ring: ['Circuit de *', 'Autodrome de *', 'Circuit de *'] },
  es: { halves: [['Peñ', 'Ald', 'Carr', 'Olv', 'Sol', 'Cald', 'Zar', 'Mont', 'Tol', 'Val', 'Ben', 'Lor'], ['aluz', 'andero', 'orido', 'averde', 'isol', 'uela', 'amora', 'erilla', 'aviento', 'edrosa']], port: n => `Puerto ${n}`, ring: ['Circuito de *', 'Autódromo de *', 'Circuito de *'] },
  de: { halves: [['Nebel', 'Eulen', 'Funken', 'Hagel', 'Krähen', 'Luchs', 'Distel', 'Donner', 'Mond', 'Schiefer', 'Kupfer', 'Tannen'], ['brück', 'grund', 'hain', 'horst', 'tal', 'moor', 'furt', 'kamp', 'born', 'winkel']], port: n => `${n}hafen`, ring: ['*ring', 'Motodrom *', '*ring'] },
  no: { halves: [['Ulv', 'Frost', 'Skarn', 'Tind', 'Eld', 'Glimt', 'Torn', 'Vinter', 'Måne', 'Ramn', 'Storm', 'Hegre'], ['vik', 'havn', 'fjell', 'dal', 'nes', 'sund', 'holm', 'strand', 'vang', 'berg']], port: n => n, ring: ['* Ring', '* Motorbane', '*ringen'] },
  jp: { halves: [['Hoshi', 'Tsuki', 'Mizu', 'Yuki', 'Haru', 'Kaze', 'Kumo', 'Sora', 'Tori', 'Asa'], ['nohara', 'gahama', 'nosaki', 'gamine', 'nomori', 'gasawa', 'noura', 'gazaka', 'nodai']], port: n => n, ring: ['* Circuit', '* International Circuit', '* Speedway'] },
  my: { halves: [['Tanjung ', 'Bukit ', 'Teluk ', 'Kuala ', 'Sungai '], ['Purnama', 'Kemuning', 'Cahaya', 'Permata', 'Angkasa', 'Selinda', 'Serunai', 'Mentari', 'Gerhana', 'Pelangi']], port: n => n, ring: ['* International Circuit', 'Litar *', '* Circuit'] },
  nl: { halves: [['Duin', 'Helm', 'Zilver', 'Wester', 'Meeuwen', 'Zout', 'Schelp', 'Noorder'], ['wijk', 'hout', 'dijk', 'oord', 'burg', 'zicht', 'haven', 'veen']], port: n => n, ring: ['Circuit *', 'Circuit van *', '* Park'] },
  ar: { halves: [['Al ', 'Ras ', 'Umm ', 'Wadi ', 'Dar '], ['Samra', 'Zafir', 'Qamar', 'Nakhil', 'Safwan', 'Suhail', 'Dhahab', 'Rimal', 'Najma', 'Yasmin']], port: n => n, ring: ['* International Circuit', '* Circuit', '* International Circuit'] },
};
// and some circuits are called after nothing on a map
const WILD = [['Copper', 'Salt', 'Paper', 'Iron', 'Velvet', 'Amber', 'Hollow', 'Quiet', 'Northern', 'Broken', 'Golden', 'Midnight', 'Crooked', 'Silver', 'Burning', 'Seven'], ['Heron', 'Lantern', 'Orchard', 'Compass', 'Harvest', 'Magpie', 'Anvil', 'Meadow', 'Comet', 'Fox', 'Sparrow', 'Mill', 'Beacon', 'Juniper', 'Falcon', 'Thunder'], ['Raceway', 'Park', 'Ring', 'Speedway', 'Circuit']];
const STREET = ['Marlow', 'Tessaro', 'Halden', 'Orsino', 'Kestrel', 'Lumière', 'Varga', 'Ondine', 'Belmar', 'Rocarno', 'Solene', 'Tamsin', 'Ostra', 'Quillon', 'Avela', 'Corvane', 'Ferro', 'Lindqvist', 'Amparo', 'Sorrel', 'Bastion', 'Mercer', 'Oriel', 'Juniper', 'Calder', 'Foundry', 'Lantern', 'Weaver', 'Saffron', 'Meridian'];

const COMMON = Object.keys(TONGUES).slice(0, 8);
export const tongueOf = r => pick(r, COMMON);
/** An invented town name, in the language given or any. */
export function townName(r, tongue = tongueOf(r), sea = false) { const t = TONGUES[tongue] || TONGUES.en, n = pick(r, t.halves[0]) + pick(r, t.halves[1]); return r() < (sea ? .3 : .06) ? t.port(n) : n; }
export const streetName = r => pick(r, STREET);

/** { name, town, tongue } for a circuit: the city it runs through where it is a street circuit, a place or a fancy of its own elsewhere. */
export function christen(r, { world, sea, tongues }) {
  const tongue = tongues ? pick(r, tongues) : tongueOf(r), town = townName(r, tongue, sea), like = f => f.replace('*', town).replace(/^(Circuit|Autodrome) de (?=[AEIOUÉ])/, "$1 d'"), at = { tongue, town };
  if (world === 'airport') return { ...at, name: `${town} Airfield` };
  if (world === 'street') return { ...at, name: like(pick(r, ['Streets of *', '* Street Circuit', '* City Circuit', '* Grand Prix', sea ? '* Bay Circuit' : 'Streets of *'])) };
  if (world === 'semi') return { ...at, name: like(pick(r, ['* Park Circuit', '* Street Circuit', '* Grand Prix', sea ? '* Bay Circuit' : '* Park Circuit'])) };
  return { ...at, name: r() < .3 ? `${pick(r, WILD[0])} ${pick(r, WILD[1])} ${pick(r, WILD[2])}` : like(pick(r, TONGUES[tongue].ring)) };
}
