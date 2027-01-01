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
   makes the **Owned** checkboxes and the symbol pictures. (A sheet from before the checkbox
   gets the column added.)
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

### Card details in the sheet

The columns after `ID` (stats, class, quadrant, symbols and so on) describe the cards. The
site has its own copy, so they're only for reading, sorting and filtering in the sheet. To
add them to a sheet that lacks them, or to refresh them:

1. Put the current `apps-script/Code.gs` in **Extensions → Apps Script** and save.
2. **File → Import → Upload** `data/card-details.csv`, and choose **Insert new sheet(s)**.
3. In Apps Script, pick `addCardDetails` and press **Run**. It matches cards by ID and
   leaves your own columns alone. The imported tab can then be deleted.

Universe and Quadrant show pictures from the site's `icons` folder, so the site has to be
published first. Pictures can't be filtered; filter **Icons**, which has every symbol in
words. Missions with no quadrant symbol are in the Alpha Quadrant.

To add a person, repeat these steps and add an entry to `src/people.js`. Their page is
made by the build.

## Play online

The `play` folder is a second site: a shared table for two people to play the game on, with
decks made there, the three starter decks, or ones copied from a collection. It has the
Premiere, Alternate Universe and Q-Continuum cards.

It does the bookkeeping (seeding order, draws, span and RANGE, staffing, scores, battles)
and refuses moves that break the rules, saying why. Cards change rules in this game, and the
table can be wrong, so a refusal has a **Do it anyway** button, and the log tells both players
it was used. (Seeding a card where it doesn't belong is a fair bluff, so that stays secret.)
Only moves the table couldn't show or carry out have no button, like putting a person on the
spaceline as if they were a mission.

It also works through what each card says. Facing a dilemma or playing a card opens a panel
that shows what was checked, asks whoever the card says should choose, and lists what will
happen. Nothing changes until that player presses **Do it**. They can untick any line, or
choose **I'll do it by hand** and move the cards themselves.

Cards that are stunned, disabled, in stasis, held, counting down and so on have a badge.
Point at or click a card to see everything affecting it, where it comes from and how long it
lasts. Either player can add, change or remove a status, or tell the game to ignore a card's
effect, and the log says so. Totals count equipment, events and statuses.

Interrupts are played in the middle of the table. One that's aimed at something can also be
dropped straight onto it, and only what its text allows lights up. A few cards still need the
players: ones about things outside the game (Terraforming Station, Trust Me), and ones only
you can settle, where the panel asks how it came out (Blackjack, Parallax Arguers).

While a card is being dragged, the places it can go are outlined in green. Double-click
plays a card, and right-click (or press and hold) lists everything else.

Pointing at any card shows it large until the mouse leaves it. Ships and outposts show who
is aboard as small portraits, which can be dragged, with docked ships alongside. Until play
begins, a seeded card can be taken back: right-click it, or click the markers by a mission.

Creating a game takes a password. It makes two links, one for each player, and a link is all
anyone needs to play: it works on any device until the game is deleted. Whoever opens a link
plays as that player. To copy them again, use **More** during a game (whoever created the
game can copy both). Games save after every move. **Load game** lists the ones opened in this
browser, or every game once the password has been entered.

There are three themes, one for each show: The Next Generation, Deep Space Nine and
Voyager. Pick one at the top of the Games and Decks pages, or under **More** during a game.
Each player picks their own. They're in `play/src/themes.css`; `test/themes.test.mjs`
checks that the text stays readable.

### Put it on Render

It needs a server, so GitHub Pages can't run it. Both services below have free plans.

1. **MongoDB Atlas**: make a free cluster. Under **Database Access**, add a user with a
   password. Under **Network Access**, allow `0.0.0.0/0`, because Render's free servers have
   no fixed address. Then **Connect → Drivers**, and copy the connection string with the
   user's password filled in.
2. **Render**: **New → Blueprint**, connect GitHub, and pick this repository. It reads
   `render.yaml` and asks for two values:
   - `MONGODB_URI`: the connection string.
   - `GAME_PASSWORD`: the password for creating games. If it's blank, anyone who finds the
     address can create games, and open and delete everyone else's.
3. Open the address Render gives you. Each push to `main` updates it.

A free Render server goes to sleep after about 15 minutes without visitors, and the next
visit takes up to a minute to wake it. Saved games are not affected, but moves made before a
restart can't be undone.

### Work on the game

```bash
npm run build:play && npm start    # http://localhost:5280
```

Settings are read from `.env`; copy `.env.example` to start one. It isn't committed.
Without `MONGODB_URI`, games and decks are kept as files in `.data`. For live reloading, run
`npm run dev:server` and `npm run dev:play` together. The rules follow the
[community rule book](https://stccg1e.fandom.com/wiki/Rule_Book). `test/rules.test.mjs`
checks them one by one, `test/full-game.test.mjs` plays whole games, and
`test/sample-game.test.mjs` replays one Decipher published.

What each card does is in `play/shared/cards/`, by name. `test/cards.test.mjs` works through
all of them with random answers (`CARD_SEEDS=20 npm test` for longer), and
`test/effects.test.mjs` checks particular ones against their text. A card with no entry
there is played by hand.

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
node scripts/fetch-icons.mjs    # symbols, into public/icons/
node scripts/build-cards.mjs    # public/data/*.json, data/sheet-import.csv and data/card-details.csv
```

Where the wiki lacks something or has it wrong, `data/card-fixes.json` has what the card
itself says. `data/icons.json` names the symbols.

Card text comes from the CardGuide wiki, whose text is shared under CC BY-SA. Card images
and Star Trek are the property of their owners. This is an unofficial fan site.

The Enterprise-D picture (`public/enterprise-d.png`) is colored from Andrew Probert's
drawing in [U.S. design patent D307,923](https://commons.wikimedia.org/wiki/File:USD307923_art_(Andrew_Probert,_toy_starship,_Enterprise).png),
marked public domain on Wikimedia Commons.
