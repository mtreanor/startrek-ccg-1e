# Star Trek CCG 1E Collection

A site for tracking a collection of Decipher's Star Trek Customizable Card Game, First
Edition. It lists every official printing, 1994 to 2006, and nothing fan-made. What each
person owns is kept in their own Google Sheet, which the site reads and changes through a
small Apps Script.

- `https://mtreanor.com/startrek-ccg-1e/tom` opens Tom's collection
- `https://mtreanor.com/startrek-ccg-1e/` lists everyone

## Connect a spreadsheet

1. Make a new Google Sheet. **File → Import → Upload** `data/sheet-import.csv`, choose
   **Replace spreadsheet**, and untick **Convert text to numbers, dates, and formulas**.
2. **Extensions → Apps Script**. Replace what's there with `apps-script/Code.gs` and save.
   Pick `setUpSheet` in the toolbar and press **Run**, authorizing it when asked. This
   makes the **Owned** checkboxes. (A sheet from before the checkbox gets the column added.)
3. **Project Settings (gear) → Script properties → Add script property**: `TOKEN`, with a
   password you choose. It's what unlocks editing on the site.
4. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**.
5. Copy the web app URL (it ends in `/exec`) into the person's `appsScriptUrl` in
   `src/people.js`.

Anyone can read the collection through that URL; changing it needs the password. After
editing the script later: **Deploy → Manage deployments → Edit → New version**.

You can use the sheet or the site, whichever is handier. **Owned** says whether you have a
card and **Copies** how many:

- Check Owned, and an empty count becomes 1. Uncheck it, and the count stays, so an
  accidental uncheck loses nothing. The card shows as not owned.
- Type a count, and Owned is checked or unchecked to match.
- If a card is checked without a count anyway (after an import, say), the site shows 1 and
  writes it into the sheet the next time it's open and unlocked.
- Marking a card not owned on the site sets its count to 0; it asks first if you have
  more than one.

The sheet can be sorted and given extra columns. Keep the `Owned`, `Copies`, `Decks`, `Notes` and
`ID` headers in row 1, and don't change the IDs: the site finds cards by them. `Decks`
holds the decks a card is in, with copies in braces: `Borg {2}, Klingon`.

To add a person, repeat these steps and add an entry to `src/people.js`. Their page is
made by the build.

## Work on it

```bash
npm install
npm run dev                    # the site
node scripts/mock-sheet.mjs    # a stand-in sheet, in memory; password "test"
```

Open `http://localhost:5173/startrek-ccg-1e/tom?test` to use the stand-in sheet. `npm test` runs the tests.

## The card list

`data/official-cards.csv` decides which cards exist. It was matched against Decipher's own
"Complete Card List" (July 2002) and, for later and foil sets, a second fan catalog; its
`Verified By` column says which for each card. `npm run build` stops if any set's count
differs from `data/expected-sets.json`, or if a card isn't on the list.

To rebuild from the [CardGuide wiki](https://cardguide.fandom.com/wiki/Star_Trek_CCG_1st_Edition):

```bash
node scripts/fetch-wiki.mjs     # card pages, into .cache/
node scripts/fetch-images.mjs   # pictures, into public/cards/
node scripts/build-cards.mjs    # public/data/*.json and data/sheet-import.csv
```

Card text comes from the CardGuide wiki, whose text is shared under CC BY-SA. Card images
and Star Trek are the property of their owners. This is an unofficial fan site.

The Enterprise-D picture (`public/enterprise-d.png`) is colored from Andrew Probert's
drawing in [U.S. design patent D307,923](https://commons.wikimedia.org/wiki/File:USD307923_art_(Andrew_Probert,_toy_starship,_Enterprise).png),
marked public domain on Wikimedia Commons.
