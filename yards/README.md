# Yards

Find playgrounds, rate them, add a photo, and mark the ones you have visited. Working title.

Locations come from OpenStreetMap. You can also drop your own pin.

Random choice has two modes:

- **All in radius** — every playground within the distance you set, measured from your location when the browser has it, otherwise from the centre of the map.
- **Unlimited** — any playground loaded on the map, with no distance cap.

That is a first reading of “unlimited or all”. Say if you meant something else.

```bash
npm install
npm run dev
```

Open http://localhost:5175. `npm start` builds and serves on port 8792.

A backup includes your notes, ratings, visits, and photos. Restore replaces what is stored in this browser.
