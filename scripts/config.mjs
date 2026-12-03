// Kept out of the code: set it in .env locally, and as a repository secret on GitHub.
export const SHEET_ID = process.env.SHEET_ID;
export const TABS = ['Master directory', 'Trips', 'Stops'];
export const sheetUrl = (id, tab) =>
  `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`;
