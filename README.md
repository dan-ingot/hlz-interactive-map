# Hamilton Airport interactive map

Google Sheet → `npm run build:data` → `public/data.json` → map page → iframe on Rocketspark.
Set `SHEET_ID` (the long ID in the sheet address) in a local `.env` file, and as a repository secret on GitHub.
The project plan and `sheet-import/` files are kept locally, not in this repository.

## Commands

| Command | Does |
|---|---|
| `npm test` | Tests the sheet validation |
| `npm run build:data` | Builds `data.json` from the live sheet |
| `npm run build:data:local` | Builds it from the files in `sheet-import/` |
| `npm run serve` | Preview at http://localhost:4173/host |

No packages to install.

## Setting up the sheet (once)

1. Import `sheet-import/Master directory.csv`: File > Import > Upload, "Replace current sheet" with that tab open.
2. Import `Trips.csv` and `Stops.csv` with "Insert new sheet(s)". Tab names must be `Trips` and `Stops`.
3. Delete the old route and navigation tabs.

`npm run prepare:sheet` created these files. Do not re-run it once people are editing the sheet.

## Sheet rules

- `Publish` = Yes shows a row. A place whose Status says "closed" is always hidden.
- A place needs `Latitude` and `Longitude` to appear. `Pin check` says which to verify.
- `Description` is public. `Description / notes` is internal and not published.
- `Image URL` and `Booking URL` must start with `https://`; the image link must point at the image file.
- Keep each column to one kind of value. Google's CSV export can blank odd-one-out cells (e.g. text in a number column).

## Before launch

- Replace the public OSRM demo server used for routes.
- Check pins. Coordinates come from OpenStreetMap (attribution required: "© OpenStreetMap contributors").
- Set the sheet to view only by link.
- GitHub Pages: set the source to "GitHub Actions". The sheet must stay readable by link.
