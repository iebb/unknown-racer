# Unknown Racer

Random closed-loop race circuits, stitched together from famous real corners and straights, plus a few legends from racing games. Look at them in 3D, then drive them.

**Play: https://unknown.ieb.app**

- Nearly 2,000 corners and straights to draw from, always joined into a lap that closes, with 2 corners (two hairpins, like AVUS) to 50
- Street, semi-street and countryside circuits; rivers with tributaries, forks and deltas, coasts, bays, islands, lakes and mountains
- Pick the kind of circuit and the terrain separately. Seventeen landscapes and cities modelled on real circuits, each with its own land, plants, light, houses and place names: desert, seaside dunes, deep forest, royal park, golden hills, high plateau, tropics, cypress hills, autumn woods, a river island and high mountains; a city park with a lake, a harbour on a hillside, a walled old town, a neon strip, a marina at night and a lagoon
- Room for four cars side by side everywhere: 15 to 20 m from street to street, 16 to 19 m on an older circuit, 18 to 25 m on a modern one, and the full 45 m of concrete down an airfield's runway
- Old airfields: runways, perimeter road and hangars come first, the lap is laid out on them, as at Silverstone
- Cities with one connected street network, traffic, freeways, ferries, a business district and a waterfront; railways that fork and join, and tram and monorail lines with a stop every few hundred metres
- The land never stops at the edge of the map: streets, houses, fields, rivers and mountains carry on in every direction and at every zoom, built while you look, and so do the trains, trams and cars on them
- Out in the country: small towns joined by roads to stations, airports and the circuit gates, a karting track beside some circuits, and at others an amusement park that spreads around the whole lap
- Landmarks of all kinds in town and in the country, from an opera house and a pagoda to an aqueduct and a ski jump
- Races against up to 19 computer drivers at four levels, with starting lights, slipstream and a result table
- Pit stops with a crew of 18 that changes all four wheels, and the nose when it is bent, filmed by a pit camera; a race can ask for one, two or three stops
- Time penalties are served at the next pit stop before anybody touches the car, or added at the finish
- Breakdowns and crashes bring out yellow flags, a virtual safety car or the real one, and passing behind it costs 5 seconds
- Time trial against the ghost of your own best lap
- Race films: watch your own race again through television cameras, or a race among robots, and save it as a video
- A tyre display that shows wear, warmth and damage part by part, with damage from none to severe, where a big crash ends the race
- Tyre grip, warmth and wear, gears, engine sound, smoke, skid marks and sparks, by day or by night
- Racing line that uses the kerbs, braking assist in three strengths, auto-drive and automatic pit stops
- A turning minimap with water, streets and hills in four sizes, and a sign for the next turn
- Edit the route on the map: drag any corner, pull its ring for a wider or tighter curve, or drag a plus off the road to add a corner. The road follows, the rest of the place stays, and the link remembers it
- A chase view that follows the racing line round the lap; zoom, turn and move it like the map, double-click to go back behind the car
- Every circuit has a link of its own, like [/street/12/monza](https://unknown.ieb.app/street/12/monza): the same seed and settings build the same one, in any browser and in every later version
- Save circuits in your browser or to a file, start from presets, or drive the circuit of the day, the same for everybody
- Export to Assetto Corsa, rFactor, F1 Challenge, TORCS, Speed Dreams or glTF

## Driving

| | WASD | AZ | Arrow keys |
|---|---|---|---|
| Throttle, brake | `W` `S` | `A` `Z` | `↑` `↓` |
| Steer | `A` `D` | `,` `.` or `←` `→` | `←` `→` |

`P` requests a pit stop, `T` toggles auto-drive, `C` changes the camera, `M` the size of the map and `Esc` pauses. The wheel sets how far behind the car the camera is and a drag looks round. The page asks for the key layout before the first drive; it is behind the cog afterwards, with the assists and the ghost. A gamepad works too.

## Running it

It is a static site with no build step.

```bash
npm start               # http://localhost:4173, needs Node
npm test                # generates circuits and has robots drive them
node test/outland.mjs   # the country beyond the edge of the map
node test/outflow.mjs   # the traffic out there
node test/page.mjs      # tries the page itself, needs Chrome

# a film of three laps with twelve cars, also with Chrome
WHAT=whole node tools/film.mjs "seed=monza&corners=12&world=street" race.mp4

# the showcase of the whole site in 104 seconds, with music, needs Chrome and ffmpeg
node tools/showcase.mjs showcase.mp4
```

`tools/` also holds the scripts that build `public/corners.json`.

## Seeds and versions

A lap follows from the seed, the number of corners, the kind of circuit, the terrain and the version of the generator, and from nothing else. An address reads `/kind/corners/seed`, then what is not left to the generator: the terrain, `day` or `night`, corners that have been moved and by how many metres, and the version unless it is 2. `/country/14/monza/river/3.60.40` has its third corner 60 m east and 40 m north of where the generator put it. Older links with a question mark, like `?seed=monza&corners=16&world=street`, still work; without a version they belong to version 1. A link without a seed makes a new circuit with its settings every time.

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
