# Jim's Golf
Strokes-gained golf tracker for one golfer on one Android phone, home course Chestnut Hills (White tees).
Static files: no server, no account, works with no signal. Rounds stay on the phone. Backups are a file he shares to his own Google Drive.

## Working on it
- Run: `python3 -m http.server`, open localhost:8000.
- Before every commit: `node tools/stamp.mjs`. It runs the math tests, then bumps the cache version in `sw.js` so the phone updates.
- Public repo: never add contact details, last names or backup files. `js/start.js` holds Jim's 20 posted club scores, shipped on purpose.
- Don't add taps to hole entry. A normal par 4 is 6, including Next hole. Every button must fit at 375x667 without scrolling.

## Layout
- `js/sg.js`: strokes gained math, sources named at the top. A hole's total always equals expected strokes from the tee minus score.
- `js/store.js`: saves every tap to localStorage; backup and restore (re-checks every field, since it comes from a file).
- `js/app.js`: screens in `V`, taps in `ACT`, hash routes so Android's back button works.
- A hole is `{y?, s:[{l, d, e?, p?}], pt?, so?}`. Each `s` entry is where a shot finished: `l` F/R/B/T/G/H (or `tee` after OB), `d` yards left (feet on the green), `e` the app's guess, `p` penalty. `pt` is putts, `so` is score only. `pen` is a penalty being entered (2 = unplayable). `x` on a shot and `px` on the putts mean he hadn't committed before swinging; a round's `cm` is 1 if he tracked that.
- Commitment comes from "Every Shot Must Have a Purpose" (Nilsson and Marriott). He marks it after the result, so show it as a habit and never as the cause of lost strokes.
- GPS is off by default: Jim carries a rangefinder and a GPS watch (neither can feed this app). Switched on, it fills in yards when he logs a shot at his ball, only over the app's own guess (`e`), and marks it `g`.
- Chestnut Hills greens are built in (`G` in `store.js`, from OpenStreetMap, ODbL; keep the credit in Settings). A spot he saves himself overrides one.
- "Around the green" is 50 yards or less to the middle of the green, about 30 from its edge.

## Left out of version 1
Club tracking, weather, partners, notes, automatic cloud sync, a "5 handicap" baseline.
