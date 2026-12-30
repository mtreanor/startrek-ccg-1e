// Whose collections the site shows. Each person has their own spreadsheet,
// with apps-script/Code.gs deployed as a web app.
//   slug          The address: "tom" is /startrek-ccg-1e/tom
//   name          Shown in the title
//   appsScriptUrl The web app URL ending in /exec. Empty: the card list shows, read-only.
export const PEOPLE = [
  { slug: 'tom', name: 'Tom', appsScriptUrl: 'https://script.google.com/macros/s/AKfycbwNZ-3IUJQ01HdCLRZzfLSsz8o36RFNcL2p-RAiAjbumodCanL0Px5tTcGTmpUEQecl/exec' },
];

export const findPerson = (slug) => PEOPLE.find((p) => p.slug === slug) || null;

// With `npm run dev`, ?test uses the local stand-in sheet (scripts/mock-sheet.mjs).
export function sheetUrl(person) {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('test')) return 'http://localhost:5199';
  return person.appsScriptUrl;
}
