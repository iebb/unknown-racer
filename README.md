# Unknown Racer

Random closed-loop race circuits, stitched together from famous real corners and straights, plus a few legends from racing games. Look at them in 3D, then drive them.

**Play: https://unknown.ieb.app**

- Nearly 2,000 corners and straights to draw from, always joined into a lap that closes
- Street, semi-street, countryside and old-airfield circuits; rivers, coasts, bays, islands and mountains
- Cities with one connected street network, traffic, freeways, trains, ferries, a business district and a waterfront
- Day and night races
- Racing line, braking assist, auto-drive and automatic pit stops
- Every circuit has a link: the seed in the address rebuilds the same one

## Driving

| | WASD / arrows | AZERTY / other |
|---|---|---|
| Throttle, brake | `W` `S` or `↑` `↓` | `A` `Z` |
| Steer | `A` `D` or `←` `→` | `,` `.` or `←` `→` |

`P` toggles auto-drive and `B` calls a pit stop. Key layout and assists are behind the cog.

## Running it

It is a static site with no build step.

```bash
npm start     # http://localhost:4173, needs Python 3
npm test      # generates circuits and has robots drive them, needs Node
```

`tools/` holds the scripts that build `public/corners.json`.

## Data

Circuit geometry comes from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL) and [f1-circuits](https://github.com/bacinger/f1-circuits). Rendering uses [three.js](https://threejs.org) (MIT). Circuit and corner names belong to their owners; this project is not affiliated with any of them.

## Hosting

Cloudflare Pages is connected to this repository and publishes `public/` on every push to `main`.
