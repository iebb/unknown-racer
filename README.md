# Unknown Racer

Random closed-loop race circuits, stitched together from famous real corners and straights, plus a few legends from racing games. Look at them in 3D, then drive them.

**Play: https://unknown.ieb.app**

- Nearly 2,000 corners and straights to draw from, always joined into a lap that closes, with 2 corners (two hairpins, like AVUS) to 50
- Street, semi-street and countryside circuits; rivers with tributaries, forks and deltas, coasts, bays, islands, lakes and mountains
- Pick the kind of circuit and the terrain separately. Seventeen landscapes and cities modelled on real circuits, each with its own land, plants, light, houses and place names: desert, seaside dunes, deep forest, royal park, golden hills, high plateau, tropics, cypress hills, autumn woods, a river island and high mountains; a city park with a lake, a harbour on a hillside, a walled old town, a neon strip, a marina at night and a lagoon
- Road width as on the real thing: 8 to 15 m from street to street, 14 to 21 m on a modern purpose-built circuit, 11 to 14 m on an older one, and the full 45 m of concrete down an airfield's runway
- Old airfields: runways, perimeter road and hangars come first, the lap is laid out on them, as at Silverstone
- Cities with one connected street network, traffic, freeways, ferries, a business district and a waterfront; railways that fork and join, and tram and monorail lines with a stop every few hundred metres
- Out in the country: small towns joined by roads to stations, airports and the circuit gates, a karting track beside some circuits, and at others an amusement park that spreads around the whole lap
- Landmarks of all kinds in town and in the country, from an opera house and a pagoda to an aqueduct and a ski jump
- Races against up to 19 computer drivers at four levels, with starting lights, slipstream and a result table
- Pit stops with a crew of 18 that changes all four wheels, and the nose when it is bent, filmed by a pit camera; a race can ask for one, two or three stops
- Time penalties are served at the next pit stop before anybody touches the car, or added at the finish
- Breakdowns and crashes bring out yellow flags, a virtual safety car or the real one, and passing behind it costs 5 seconds
- Time trial against the ghost of your own best lap
- A tyre display that shows wear, warmth and damage part by part, with damage from none to severe, where a big crash ends the race
- Tyre grip, warmth and wear, gears, engine sound, smoke, skid marks and sparks, by day or by night
- Racing line that uses the kerbs, braking assist in three strengths, auto-drive and automatic pit stops
- A turning minimap with water, streets and hills, and a sign for the next turn
- Every circuit has a link: the same seed and settings build the same one, in any browser and in every later version
- Save circuits in your browser or to a file, start from presets, or drive the circuit of the day, the same for everybody
- Export to Assetto Corsa, rFactor, F1 Challenge, TORCS, Speed Dreams or glTF

## Driving

| | WASD / arrows | AZERTY / other |
|---|---|---|
| Throttle, brake | `W` `S` or `↑` `↓` | `A` `Z` |
| Steer | `A` `D` or `←` `→` | `,` `.` or `←` `→` |

`P` toggles auto-drive, `B` calls a pit stop and `C` changes the camera. Key layout, assists and the ghost are behind the cog.

## Running it

It is a static site with no build step.

```bash
npm start     # http://localhost:4173, needs Python 3
npm test      # generates circuits and has robots drive them, needs Node
```

`tools/` holds the scripts that build `public/corners.json`.

## Seeds and versions

A lap follows from the seed, the number of corners, the kind of circuit, the terrain and the version of the generator, and from nothing else. A link without a version, like `?seed=monza&corners=16&world=street`, belongs to version 1. A link without a seed makes a new circuit with its settings every time.

`public/gen/` keeps a copy of the generator and its corner database for every version, and the page builds old links with those. What stays the same is the lap: its corners, shape, heights, length and name. The width of the road and the scenery may still get better.

To change what the generator makes:

1. Raise `VERSION` in `public/generator.js` and make the change.
2. Run `node tools/freeze.mjs` once the new laps are final.
3. Run `npm test`. It fails when the laps change without a new version.

## Exporting

The Export button saves the circuit on screen as a track. The ZIP holds a README with the steps for that game. rFactor and F1 Challenge need one pass through 3DSimED to turn the model into the game's own format. None of the exports has been tried in the games yet; reports are welcome as issues.

## Data

Circuit geometry comes from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL) and [f1-circuits](https://github.com/bacinger/f1-circuits). Rendering uses [three.js](https://threejs.org) (MIT). Circuit and corner names belong to their owners; this project is not affiliated with any of them.

## Hosting

Cloudflare Pages is connected to this repository and publishes `public/` on every push to `main`.
