# Unknown Racer

Random closed-loop race circuits, stitched together from famous real corners and straights, plus a few legends from racing games. Look at them in 3D, then drive them.

**Play: https://unknown.ieb.app**

- Nearly 2,000 corners and straights to draw from, always joined into a lap that closes, with 2 corners (two hairpins, like AVUS) to 50
- Street, semi-street and countryside circuits; rivers with tributaries, forks and deltas, coasts, bays, islands, lakes and mountains
- Pick the kind of circuit and the terrain separately. Seventeen landscapes and cities modelled on real circuits, each with its own land, plants, light, houses and place names: desert, seaside dunes, deep forest, royal park, golden hills, high plateau, tropics, cypress hills, autumn woods, a river island and high mountains; a city park with a lake, a harbour on a hillside, a walled old town, a neon strip, a marina at night and a lagoon
- Road width as on the real thing: 8 to 15 m from street to street, 14 to 21 m on a modern purpose-built circuit, 11 to 14 m on an older one, and the full 45 m of concrete down an airfield's runway
- Old airfields: runways, perimeter road and hangars come first, the lap is laid out on them, as at Silverstone
- Cities with one connected street network, traffic, freeways, trains, ferries, a business district and a waterfront
- Races against up to 19 computer drivers at four levels, with starting lights, slipstream and a result table
- Pit stops with a crew of 17 that changes all four wheels; a race can ask for one, two or three of them
- Breakdowns and crashes bring out yellow flags, a virtual safety car or the real one, and passing behind it costs 5 seconds
- Time trial against the ghost of your own best lap
- A tyre display that shows wear, warmth and damage part by part, with damage from none to severe, where a big crash ends the race
- Tyre grip, warmth and wear, gears, engine sound, smoke, skid marks and sparks, by day or by night
- Racing line that uses the kerbs, braking assist in three strengths, auto-drive and automatic pit stops
- A turning minimap with water, streets and hills, and a sign for the next turn
- Every circuit has a link: the seed in the address rebuilds the same one, in any browser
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

## Exporting

The Export button saves the circuit on screen as a track. The ZIP holds a README with the steps for that game. rFactor and F1 Challenge need one pass through 3DSimED to turn the model into the game's own format. None of the exports has been tried in the games yet; reports are welcome as issues.

## Data

Circuit geometry comes from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL) and [f1-circuits](https://github.com/bacinger/f1-circuits). Rendering uses [three.js](https://threejs.org) (MIT). Circuit and corner names belong to their owners; this project is not affiliated with any of them.

## Hosting

Cloudflare Pages is connected to this repository and publishes `public/` on every push to `main`.
