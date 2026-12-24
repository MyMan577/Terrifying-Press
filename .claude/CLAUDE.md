# Notes for Claude

## Merging (owner's standing instruction)

The repo owner works from a phone and wants finished changes to reach the app without tapping Merge.
When a change is done and checked, Claude opens a pull request into `main` and merges it right away.
Merging into `main` runs `.github/workflows/build-apk.yml`, which builds the APK and publishes a GitHub Release.
After merging, check that the build went green and fix it if it did not.

Only merge Claude's own pull requests, and only after running the checks below on what changed.

## Target

Press Play is an Android app first. The browser copy (see below) gets non-AI changes, but don't build browser-only features here.
Test web-side changes against the Android app's behavior (a faked Capacitor bridge in Playwright is fine for that).
The owner tests on a Galaxy S24 Ultra (120 Hz, strong GPU).

## Browser copy: Press-Play-Media

`MyMan577/Press-Play-Media` is the browser version of this app (a PWA on GitHub Pages). Its app files are a copy of this repo's built `www/`.
Every change that is not about the AI features also goes there. AI features means stems, tagging, Whisper, lyrics transcription, translation, smart playlists, Bloopy and the models behind them (mostly `src/vocal-separator/`).
A change that is only about AI does not need porting.

After the change is merged here:
1. `python3 tools/assemble.py`, and copy `android-overrides/native-bridge.js` over `www/native-bridge.js`.
2. In a clone of Press-Play-Media the readable code is in `src/`, and the same names in its root are minified copies built from it. Copy `index.html`, `alarm.html`, `native-bridge.js`, `pp-build.js` and the `pp-*.js` scripts (not `pp-sr-models.js`) from `www/` into its `src/`, and everything else in `www/` over its root. `src/vocal-separator.js` has web-only parts (listed in its `README.md`): carry changes over without losing them. Keep its own `manifest.json`, icons, `sw.js`, `src/update-option.js` and `README.md`.
3. Put the web-only lines back into the copied `src/index.html`:
   - after `<meta name="theme-color" ...>`: the `manifest.json`, `icon-32.png` and `apple-touch-icon` (`icon-180.png`) links;
   - just before `</body>`: `<script src="./update-option.js" defer></script>` and the script that registers `./sw.js`.
   Copy these from the current `src/index.html` in Press-Play-Media before overwriting it.
4. Run `npm ci && npm run build` there. Never edit the minified files in the root.
5. Bump `CACHE_NAME` in `sw.js`, and add any new script or font the app loads at start to `CORE_ASSETS`.
6. Load it in Playwright from a local static server with no Capacitor: it must open with no console errors and play a file. Then open a PR there and merge it, as for this repo.

Android-only features (ExoPlayer, VLC, the NPU, notifications, alarms) switch themselves off in a browser, so a change to them alone does not need porting either.

## Spelling

American spelling only, in everything people read and in comments: color, gray, center, favorite, license, canceled, organize. The few British words left in the code are names it depends on (ids, saved values), words Bloopy listens for, and other people's license texts.

## Project layout

- `www/index.html` (almost the whole app), `www/vocal-separator.js` (stems, tagging, Whisper, Bloopy) and `www/alarm.html` (the alarm page) are **built files, not stored in git** (`.gitignore` keeps them out). Edit their parts in `src/`, then run `python3 tools/assemble.py` to build them into `www/`.
  - `src/index.html` is the page shell. Each `@@include path@@` line is replaced by that file (`src/index/css`, `src/index/html`, `src/index/js`).
  - `src/vocal-separator/*.js` are joined in name order.
  - The parts are plain cuts of one long file, so most are not complete scripts by themselves. Search across `src/` to find code, and check the built files, not the parts.
  - A new part under `src/index/` must be added to `src/index.html`; `assemble.py` fails on a part nothing includes.
- `android-overrides/native-bridge.js` is the copy that ships: the workflow overwrites `www/native-bridge.js` with it. Edit that one, and keep `www/native-bridge.js` identical to it.
- `android-overrides/` holds the native Android code. The workflow copies it into the generated Capacitor project.
- Music player layouts: Disc (the disc and visualizer) is the app's own; every other layout is an entry in `src/index/js/pp-layouts.js` (`PPLayouts.add`), with its look in its own CSS file (every rule under `body[data-lsa-mode="<id>"]`) and any run-time code in its own script (Artwork: `pp-layout-art.css` / `pp-layout-art.js`). Layout studio and Settings > Layout read the list, so a new layout needs no changes there. Name its option keys `<id>-...`. Check new layouts upright and sideways, in fullscreen, and with the studio open on them.
  The visualizer in those layouts is `pp-layout-viz.js` / `pp-layout-viz.css`: its own canvas in the room round the cover (Disc's `#viz` stays off there), drawing Bars, Blocks or Pulse; the picker hides the other styles in them.
  Bars, Blocks and Pulse are drawn by the graphics chip through `pp-gl2d.js` (`PPGL2D(canvas)`: a few 2D canvas calls by the same names, one WebGL draw per picture; null where WebGL can't be used, and then a plain canvas draws them). Use only the calls its header lists, and check a new one on both. Frosted panels (`backdrop-filter`) next to a moving visualizer are redone every frame: `glass()` in `pp-layout-art.js` leaves the frosting out where one plain color is behind the player's panel.
- My player (`body[data-lsa-mode="mine"]`) is the layout people build themselves: `pp-widgets-canvas.js` (its designs, drawing, editor and `window.PPCanvas`; it shares `pp-widgets-layout.js`'s scope, so it is included just before it) and `pp-canvas.css`. The app's own controls are never moved or copied: their rows become `display:contents` and `#pc-css` places each one by a generated rule. A new player control needs a `cvPart()` line there to be placeable (a new quick bar tool does not). Designs are in localStorage `ppCanvasV1`; one opened from a file goes through `cvClean`, so a new free-text option must be a `text`/`textarea` field or its odd characters are dropped.
  The quick bar there is the item `p-bar`: it holds every button ticked in the player's menu (`__ppQuickBar.picked()`), placed as single tools by `cvBarItems`; designs from before it are changed over once by `cvBarUpgrade`.
  In the editor (`body.pc-edit`) `#main` is scaled down: `pp-video-layouts.js` works in the player's own pixels there (`own()`), outlines go round what is seen (`cvSeen`), tilt is held still, and a native video is shown as copies (`cvStill`) while native-bridge.js keeps the page solid.
- Customize is one place: `pp-customize.js` (`window.PPCustomize.open(page)`; the player menu's `#customize-btn`, Settings > Customize and the `customize` action all open it). Screens open the editor on the real screen (`PPWidgets.edit`), and Done there comes back (event `ppeditend`). Settings sections it shows are borrowed (`borrow()`) and put back when the page closes: never copy one. A new thing to customize gets a tile or row there, and a line in `finds()` (its search). The old Customize window's elements still exist (theme and background controls) but it is never opened.
  `pp-own.js` / `pp-own.css` are the mini player (`ppMiniV1`, `PPMini`), the tab bar (`ppTabBarV1`, `PPTabBar`) and song rows (`ppRowsV1`, `PPRows`): nothing is on `<body>` until one is used, and once used it wins over the theme's own Tab bar and Mini player choices. A screen that sits above or beside the tab bar uses `--pl-bar`, `--tb-t` and `--tb-l`. Hearts are the playlist whose id is in `ppLikedPl`.
  `pp-surfaces.js` / `pp-surfaces.css` (`ppSurfacesV1`, `PPSurfaces`) are the queue, the player's menu, pop-ups and messages: a new choice there is one line in `DEFS` and its rule under `body[data-sf-<thing>-<choice>]`; its Customize page builds itself.
- Setups and Automatic are `pp-setups.js` / `pp-setups.css` (`PPSetups`), two pages of Customize made with `PPCustomize.add(id, def)`. A setup is a copy of the saved settings listed in `PARTS`: a new setting about the app's look or arrangement gets its key there, never a login, history, library or progress. Using one writes the keys and reloads the page (`window.__ppSkipUnloadSave` keeps the old page from saving over them, `ppCarry` brings the song back). Files from others go through `cleanFile`. Automatic: moments are in `active()`, what they can do in `DO` (with a `key`, `get` and `put` it is put back afterwards; with `run` it is done once). The sound ones use `__ppApi.tune`. What is connected and the battery come from the native `phone` call and event (`PPNative.phone`, window event `ppphone`).
- Your own buttons and widgets: `pp-widgets-mine.js` (in the widgets' scope) keeps them (`ppButtonsV1` / `PPMyButtons`, `ppMakerV1` / `PPMaker`) and draws them; a button is an ordinary entry of `ACTIONS` with an id that starts with `my`, so it works wherever an action does. `pp-buttons.js` (`PPButtons.run`) does the steps (`K`: a new kind of step is one entry) and has its Customize pages; `pp-maker.js` / `pp-maker.css` are the widget maker's. A maker widget is 340 units wide, drawn in `cqw`; new live info is one line in `MK_LIVE`. A setup adds the ones that are missing and never takes one away (`ADDS`).
- Motion is `pp-motion.js` (`ppMotionV1`, `PPMotion`): on a beat, or a jump in the bass or voice, the things on screen get one short Web Animation with `composite`. Never write styles per frame for it. A widget's own is `o.mo` / `mos` / `mob`, written as `data-mo` by `styleOf`.
- Looks are `pp-looks.js` (`ppLooksV1`, `PPLooks`): colors go through the style element `#pp-look-live`, never the saved theme. Layout, visualizer and equalizer are changed and put back (`ppLooksLiveV1` keeps what was there), unless they were changed by hand meanwhile.
- `body.cv-ctl-side` (player-layout.js): sideways, the player's controls are a column beside the cover; widgets in the player are then part of that column.
- Reopening while a song plays: the page asks the player service what it has (`PPNative.adopt`, `NativePlayerPlugin.kt`) before anything else touches it, and takes that song over without loading, pausing or seeking. The queue comes back from `ppQueueNow`.
- Editing a screen (`PPWidgets.edit(zone)`, `body.pw-editing`): nothing on the screen gets buttons of its own. A tap picks a thing (`pick`, `partSel`: a widget, a part of `SCREEN_PARTS`, or a thing inside one, `SUBS`), which gets an outline and four corners (`partLayer`), and `pickedSheet()` slides up its options: `settingsSheet` for a widget, `partOptions` (`pp-widgets-free.js`) for anything else. Holding (or dragging what is picked) moves it. What a part or a row of cards looks like is kept in `L.sizes` and written as CSS by `applySizes`. A new thing on a screen that people should be able to change gets a line in `SCREEN_PARTS` or `SUBS`. ✕ leaves without the changes, so everything an edit changes must be in `L` (or Settings' arrangement).
  A page of your own is in rows or free (`p.free`): each widget's place is `it.f` (x and w as a share of the width, y and h in pixels), and `it.fs` sideways once the page has its own arrangement there (`p.side`).
- Settings sheets: no walls of buttons. A choice is a `seg` field, and `pp-choice.js` shows it as one strip, or folds it to one line when it does not fit; pictures are `swatch`, a scale is `steps`, a color is dots. A new sheet calls `PPChoice.watch(element)`. A widget's settings sheet has tabs (`commonFields` / `cvFields` give `{look, size, text, when}`), and `editSheet` keeps what is being changed in view.
- Features that can be switched off (Settings > Features) are the list `MODS` in `src/index/js/pp-extras.js`: one entry has its name, picture (`PIC`), what it hides (`hide`, `tool:1` for a player button of the same name) and what puts its effect back (`off` / `on`). State is `ppExtra(id)` / `ppExtraSet` (`pp-extras-boot.js`, a name never set is on); while one is off `<html>` has `pp-off-<id>`. Off never deletes anything, and on again must bring back exactly what was set. A new feature people may not want gets an entry there.
- Disc clicker: `pp-clicker-core.js` is the rules (no page code) and `pp-clicker.js` the sheet. After changing the rules run `node tools/test_clicker.js`: it loads old saves and plays whole runs, and prints the pace (a run should take about 10 to 20 minutes). The save `discClickerSaveV1` must stay readable: only add fields. `PPClicker` and `PPXpGrooves` are used by the EXP shop, Playground and Bloopy. The games website has it too: after changing the clicker or the Games screen, `python3 tools/build_games_site.py <empty folder>` must still work.
- Progress (`pp-progress.js`) presses the EXP shop, quiz, rank and Marathon entries, which `pp-progress.css` keeps out of sight: they must stay in the page.
- Covers (`pp-covers.js`, `window.PPCovers`): the sharpened copies (`artSharp...` in `29-*.js`) and the bars found round covers (`pp-thumbs.js`) are saved on the device by the picture's own fingerprint, in the database `ppCoverCache` (not in backups). When the engine or `findBars` changes its result, raise `ART_SHARP_VER` or `BARS`, or the old answers stay.
- Error log (`pp-errlog.js`): every `catch` block reports itself. `assemble.py` adds that line to everything in `src/`; in `www/pp-*.js` and `native-bridge.js` start a new catch block with `globalThis.ppCaught&&ppCaught(e);` by hand. What does no harm is left out by `harmless()` there.
- Obby Builder is `www/games/obby/`: `index.html` is the game. `gadgets.js` has the moving traps and machines (each is one tile whose moving parts are a pure function of `PPG.clock`), the solid blocks that are only a look (`look()`), the multi-cell pieces and the look of the classic blocks; a new one also needs a palette line in `index.html` and, for the party, a line in `ITEMS`. Party mode is `party-rules.js` (stages, items, points, house rules, `CAST`: each rival's character, and how they choose and place), `party-bot.js` (a copy of the game's movement, the search rivals plan with, and `live`: running that plan with a person's timing and mistakes) and `party.js` (the screens). The owner wants plain, flat buttons: no gradients, glows or pulsing. After changing a trap, a stage or how the player moves, run `node tools/test_obby.js 1 easy`, `normal` and `hard` (at the same time); a change to movement in `index.html` must also be made in `party-bot.js`.
- Beat Buddies is `www/games/beats/`: `core.js` (types, moves, fights), `run.js` (the tour) and `places.js` (what the ? stops lead to; `placeart.js` draws it) have no page code, so run `node tools/test_beats.js <part>` after changing them: it plays thousands of fights and whole tours and fails when the balance is off. The eight types (`LOOP`) and eight playstyles (`STYLE`, each with a kit of moves) are in `core.js`; a new move goes in the pool and in the kits it suits.
- Big AI models on the phone are `Mem.Holder`s (`android-overrides/Mem.java`): idle ones are closed after their time, when another model needs room or when the phone runs short, and what is loaded is named in the error log if Android closes the app. A new native model that stays loaded between calls needs a Holder, `begin()` / `end()` round every load and run, and must open again by itself if it was closed while idle.
- `www/CREDITS.txt` is Settings > Credits (shown at the very bottom): every library, model, font, service and tool the app uses, who made it, why it is used, and the license texts. Add an entry whenever something new is used, and the license text in Part 2 if that license is not there yet.
- The signing key is `android-overrides/pp.keystore.enc`, unlocked in CI by the `KEYSTORE_FILE_PASSWORD` secret. Never commit a plain keystore.

- Each release has two APKs: `press-play-arm64-VERSION.N.apk` (64-bit ARM only) and `press-play-VERSION.N.apk` (universal; `press-play-1.0.N.apk` is a copy for old versions). `pp-update.js` picks one from what `StoragePlugin.phone` reports. Keep the names: installed apps look for them.

## Checks before merging

- `python3 tools/assemble.py`, then `node --check www/vocal-separator.js` (and `www/native-bridge.js` if changed) and `node .github/scripts/check-web.js`.
- Java/Kotlin changes cannot be fully compiled here without the Android SDK. Compile changed pure-Java logic on its own with `javac` where possible, and say what was not tested.
