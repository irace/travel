# Travel log

Run `npm ci` and `npm run dev`. The site uses Leaflet for the flat map, D3 for the globe, and local boundaries and fonts. No API key or server database is needed.

## Maintain the map

The site is read-only. Edit [public/travel.json](public/travel.json) and rebuild to publish changes. This version ignores any edits saved by older versions in browser storage and leaves the stored data untouched.

Drag or scroll with two fingers to pan the map or rotate the globe. Pinch, double-click, double-tap or use the zoom buttons to zoom. Visited regions and numbered pins show all matching visits in one view. Search covers recorded places, countries and US states. The legend toggles each layer.

## Data format

The file contains a JSON array. Each record has one or more visits.

```json
[
  {
    "name": "Paris",
    "country": "FRA",
    "coordinates": [2.352222, 48.856614],
    "visits": [
      { "date": "May 2008", "with": ["Eddie"], "description": "Traveling with Eddie" },
      { "date": "June 2014", "with": ["Tracy"], "description": "Vacation with Tracy" }
    ]
  },
  { "country": "USA", "state": "WA", "visits": [{ "with": [] }] },
  { "country": "JPN", "visits": [{}] }
]
```

- Pins need a name and coordinates in longitude, latitude order. Region-only records omit both. Set country and state codes to include a pin in region shading and totals.
- Country codes are generally ISO alpha-3. State codes use US postal abbreviations. DC is displayed separately from the 50 states and excluded from the state count.
- Dates are free text to allow partial dates and ranges. Descriptions are plain text.
- Omit `with` for unknown company. An empty array records a solo visit. **Me** shows all visits. **Me + Tracy** shows visits explicitly tagged with Tracy, including group trips.
- The starting records come from the [previous travel data](https://github.com/irace/travel/blob/gh-pages/data/travel.json). Dates and companions were inferred from notes. Review the tags before relying on them. Visits without clear companions, including honeymoon entries, were left unspecified.

Set `category` to `"park"` and `poster` to a local image path to show a circular park marker. The optional `markerOffset` pair gives horizontal and vertical offsets in marker radii, with positive values pointing right and down.

The original four national park visits came from the [parks checklist](https://github.com/irace/parks/blob/gh-pages/_data/parks.yml). [Park coordinates](https://github.com/fran-nguyen/National-Park-Database/blob/main/national_parks.csv) represent each park as a whole. The checklist supplies no dates or companions.

## Test and publish

With Google Chrome installed, run `npx playwright install webkit`. Start `npm run dev -- --host 127.0.0.1` and run `npm test` in another terminal. The smoke tests expect the initial dataset. Set `TEST_URL` to test a different local server.

Use `node pan-check.mjs` to compare panning at the initial and widest zoom. Use `node bench.mjs` against the development server to compare simulated globe rotation with idle frame intervals.

The public site is [travel.irace.dev](https://travel.irace.dev/). Keep `public/CNAME` in each build. GitHub Pages serves the root of the [travel-site branch](https://github.com/irace/travel/tree/travel-site). The original site remains on `gh-pages`. Run `npm run build` and publish the contents of `dist/` to `travel-site`, preserving the branch’s `CNAME` file if present. Relative asset paths support a repository subdirectory such as `/travel/`. Anyone with access to the published site can read the entire bundled JSON, including notes and names, regardless of the selected filter.

Boundary files are derived from [World Atlas](https://github.com/topojson/world-atlas) (Natural Earth, 1:50m) and [US Atlas](https://github.com/topojson/us-atlas) (US Census Bureau, 1:10m). The coordinates and travel notes are independent of the basemap.

## Parks gallery

Open `#parks` for the poster grid with visit dates on the artwork. The [catalog](parks.json) covers the [National Park Service’s 63 national parks](https://www.nps.gov/aboutus/national-park-system.htm). A travel record with `category: "park"` and a matching `poster` path marks that park visited. Use one record per park and add repeat visits to its visits array. The gallery follows the traveler filter independently of map layer visibility.

Poster artwork by [Anderson Design Group](https://www.andersondesigngroupstore.com/). The [original collection](https://irace.github.io/parks/) supplied 61 images. The remaining previews came from the artist’s [White Sands](https://www.andersondesigngroupstore.com/products/whitesandsnationalpark-art-print) and [New River Gorge](https://www.andersondesigngroupstore.com/products/new-river-gorge-national-park-preserve-art-print) pages.
