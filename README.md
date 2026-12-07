# Hamilton Airport interactive map

Google Sheet → `npm run build:data` → `public/data.json` → two pages, each an iframe on Rocketspark:
- `index.html`: the map (`embed/rocketspark-snippet.html`)
- `carousel.html`: featured trips, placed above the map (`embed/rocketspark-carousel-snippet.html`). "View on map" scrolls to the map block and opens that trip, or that stop.
Set `SHEET_ID` (the long ID in the sheet address) in a local `.env` file, and as a repository secret on GitHub.
The project plan and `sheet-import/` files are kept locally, not in this repository.

## Commands

Run `npm install` once.

| Command | Does |
|---|---|
| `npm test` | Tests the sheet validation |
| `npm run build:data` | Builds `public/data.json` from the live sheet |
| `npm run dev` | Map at http://localhost:4173, carousel at /carousel.html, both in a stand-in host page at /host.html |
| `npm run build` | Type-checks and builds the site into `dist/` |
| `npm run preview` | Serves `dist/` at http://localhost:4174 |

## How the map is built

- Vite, TypeScript and MapLibre GL, no UI framework. Code is in `src/`.
- Map tiles come from OpenFreeMap (free, no key), styled to the green design in `src/map.ts`.
- Icons in `src/icons/` are exported from the Figma file.
- Fonts: Barlow Condensed and Barlow stand in for SF Pro, which can't be embedded on a website.

## Sheet structure

- **Master directory:** one row per place. The columns from ID to Description (on the right) are read by the map; the others are internal.
- **Trips:** one row per trip. `Audience` is optional (e.g. "Families; couples"); blank means the trip suits everyone.
- **Stops:** one row per stop, linked by Trip ID and Place ID (the ID column in Master directory).

The old route and navigation tabs are no longer read.

## Sheet rules

- `Publish` = Yes shows a row. A place whose Status says "closed" is always hidden.
- A place needs `Latitude` and `Longitude` to appear. `Pin check` says which to verify.
- `Description` is public. `Description / notes` is internal and not published.
- `Image URL` and `Booking URL` must start with `https://`; the image link must point at the image file.
- The "Travelling as" filter reads the `Audience` column: text containing "famil", "couple" or "both" matches; blank matches everyone.
- The carousel shows trips with `Featured` = Yes (Trips tab), in sheet order. If none are featured, it shows every trip.
- Carousel images: the trip's `Image URL` first, then each stop's place image.
- Map interest chips are made from the categories in use, so a new category appears as a chip automatically.
- Keep each column to one kind of value. Google's CSV export can blank odd-one-out cells (e.g. text in a number column).

## Before launch

- Replace the public OSRM demo server used for routes.
- Check pins. Coordinates come from OpenStreetMap (attribution required: "© OpenStreetMap contributors").
- Set the sheet to view only by link.
- GitHub Pages: set the source to "GitHub Actions". The sheet must stay readable by link.
- Decide whether OpenFreeMap is acceptable for launch or a paid tile provider is wanted.
