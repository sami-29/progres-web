---
name: Progres
description: The Algerian student's MESRS record, set in a campus reading room where every time stands beside its room.
colors:
  room-ground: "#f3f5fb"
  sheet-white: "#ffffff"
  indigo-ink: "#1c2745"
  slate-secondary: "#4e5b76"
  shelf-rule: "#d7ddeb"
  control-edge: "#808da5"
  indigo-enamel: "#394894"
  indigo-enamel-deep: "#293778"
  on-enamel: "#ffffff"
  selection-wash: "#e2e7fa"
  disabled-fill: "#e9edf6"
  locator-blue: "#e7ebfa"
  locator-ink: "#334382"
  exam-amber: "#f6efde"
  exam-amber-ink: "#66451a"
  exam-amber-chip: "#eee2c6"
  refusal-rose: "#fbecef"
  refusal-ink: "#8b2e43"
  refusal-rule: "#d69aa7"
  focus-indigo: "#5266c5"
  partition-frame: "#263253"
  glass-pale: "#8193b6"
  glass-deep: "#3d527a"
  pass-green: "#1f7a3d"
  fail-red: "#ce2c41"
  module-teal: "#157971"
  module-ocean: "#16749c"
  module-blue: "#2b65da"
  module-iris: "#6959cf"
  module-violet: "#9547c2"
  module-orchid: "#ae4298"
  print-white: "#ffffff"
  card-print-ink: "#1c1917"
typography:
  display:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "clamp(38px, 4.2vw, 56px)"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "42px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  title:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "25px"
    fontWeight: 800
    lineHeight: 1.2
  subhead:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    lineHeight: 1.25
  body:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tabular-nums"
  body-strong:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 800
    lineHeight: 1.5
    fontFeature: "tabular-nums"
  label:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.5
  score:
    fontFamily: "'Cairo', system-ui, sans-serif"
    fontSize: "clamp(3rem, 12vw, 5.5rem)"
    fontWeight: 800
    lineHeight: 0.95
    fontFeature: "tabular-nums"
rounded:
  bar: "2px"
  qr: "4px"
  chip: "5px"
  control: "8px"
  surface: "12px"
  panel: "14px"
  card: "17.6px"
  pill: "999px"
  round: "50%"
spacing:
  3xs: "4px"
  xs: "8px"
  sm: "12px"
  row-block: "14px"
  md: "16px"
  row-inline: "18px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
  frame-top: "34px"
  frame-bottom: "52px"
  gutter: "clamp(20px, 4.3vw, 56px)"
components:
  button-primary:
    backgroundColor: "{colors.indigo-enamel}"
    textColor: "{colors.on-enamel}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.indigo-enamel-deep}"
    textColor: "{colors.on-enamel}"
  button-primary-disabled:
    backgroundColor: "{colors.disabled-fill}"
    textColor: "{colors.slate-secondary}"
  button-running:
    backgroundColor: "{colors.locator-blue}"
    textColor: "{colors.locator-ink}"
    rounded: "{rounded.control}"
    height: "52px"
  segment:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.locator-ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  segment-pressed:
    backgroundColor: "{colors.indigo-enamel}"
    textColor: "{colors.on-enamel}"
  input-field:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.indigo-ink}"
    rounded: "{rounded.control}"
    padding: "8px 14px"
    height: "52px"
  ruled-surface:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.indigo-ink}"
    rounded: "{rounded.surface}"
    padding: "14px 18px"
  locator-band:
    backgroundColor: "{colors.locator-blue}"
    textColor: "{colors.locator-ink}"
    typography: "{typography.body-strong}"
    padding: "0 14px"
  room-chip:
    backgroundColor: "{colors.locator-blue}"
    textColor: "{colors.locator-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.chip}"
    padding: "5px 10px"
  exam-panel:
    backgroundColor: "{colors.exam-amber}"
    textColor: "{colors.exam-amber-ink}"
    rounded: "{rounded.surface}"
    padding: "17px 20px"
  notice-error:
    backgroundColor: "{colors.refusal-rose}"
    textColor: "{colors.refusal-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "11px 13px"
  nav-link-current:
    backgroundColor: "transparent"
    textColor: "{colors.locator-ink}"
    padding: "0 20px"
    height: "44px"
  identity-panel:
    backgroundColor: "{colors.locator-blue}"
    textColor: "{colors.indigo-ink}"
    rounded: "{rounded.panel}"
    padding: "22px 24px"
  segmented-control:
    backgroundColor: "{colors.sheet-white}"
    rounded: "{rounded.surface}"
    padding: "3px"
  button-secondary:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.locator-ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  demo-pill:
    backgroundColor: "{colors.locator-blue}"
    textColor: "{colors.locator-ink}"
    rounded: "{rounded.pill}"
    padding: "0 3px 0 16px"
    height: "44px"
  student-card:
    textColor: "{colors.card-print-ink}"
    rounded: "{rounded.card}"
    width: "100%"
---

# Design System: Progres

Name: Progres
Colors: room-ground #f3f5fb, sheet-white #ffffff, indigo-ink #1c2745, slate-secondary #4e5b76, shelf-rule #d7ddeb, control-edge #808da5, indigo-enamel #394894, locator-blue #e7ebfa, locator-ink #334382, exam-amber #f6efde, exam-amber-ink #66451a, refusal-rose #fbecef, refusal-ink #8b2e43, pass-green #1f7a3d, fail-red #ce2c41, module-teal … module-orchid (the module colour key) (+12 more in the frontmatter; light values, each one a `--token` in theme.ts with a dark twin)
Fonts: Cairo (display, headline, title, subhead, body, body-strong, label, score)
Spacing: 3xs 4px, xs 8px, sm 12px, row-block 14px, md 16px, row-inline 18px, lg 20px, xl 24px, 2xl 32px, frame-top 34px, frame-bottom 52px, gutter clamp(20px, 4.3vw, 56px)
Radius: bar 2px, qr 4px, chip 5px, control 8px, surface 12px, panel 14px, card 17.6px, pill 999px, round 50%
North Star: "The Campus Reading Room"
Rules:
- The Pass Rule. A grade or an average of 10 or more out of 20 is set in pass green, below 10 in fail red, and says "Validé" or "Non validé" in words for a screen reader; "Non noté" and "Absent" take no tint. The rule is `passes` in `@progres/hooks`, the number is `formatScore` in `@progres/i18n` ("13,5", Latin digits in every locale), and the `Grade` component applies both.
- The Module Key Rule. Each module keeps one of six cool hues (`--module-1` … `--module-6`) on every screen, picked by `moduleHue` from its normalised subject (`moduleColour.ts`). Warm hues are taken: amber is the next exam, green a pass, red a fail. Every hue reads 4.5:1 as text on the ground and on a sheet in both themes.
- The Locator Rule. A time and its room share one row: the time on a locator band at the reading edge, the room on a locator chip at the far edge. A timetable row writes the time on one line, start bold and end lighter, marks the module with a dot of its hue, and on a phone keeps the room chip at the far edge of the module's line. The class in progress takes the locator tint, an enamel time band and the word; the next one is named.
- The One Amber Rule. The exam tokens paint the next-exam panel on Accueil and its countdown, and nothing else.
- The Ruled Surface Rule. A list is one surface (1px rule, 12px radius, sheet white) with rows divided by the rule; a list inside a row is more rows, never a card in a card.
- The Heading Voice Rule. Every screen title is 42px at 800 and -0.03em (34px below 671px), with tracking 0 in Arabic.
- The One Primary Rule. A screen has at most one filled enamel button. Any other action (print, export, simulate) is a secondary button: sheet white, a 1px control edge, locator ink, 44px. A view toggle is never a row of buttons: it is a segmented control, one framed surface (12px, 3px inside) holding 44px segments, the pressed one filled with enamel.
- The Enamel Rule. Indigo enamel fills one primary action per form, the pressed segment or day tab, the time band of the class in progress, and the two "this is yours, act on it" panels (appeal allowed, accommodation QR).
- The Ruled-Not-Raised Rule. In-page surfaces separate by rule and tone; a shadow means the thing floats or is a physical object.
- The One Family Rule. Cairo at 400/600/700/800 sets both languages.
- The Tabular Rule. `body` sets `tabular-nums`, so every time, room, score and year aligns.
- The Measure Rule. Prose stops at 68ch (`--measure`), a label/value record at 48rem (`--row-measure`).
- The Still Frame Rule. Every screen sits in one centred frame, the record measure plus its gutters (`--frame`), so switching language never moves the page across the screen. The masthead and the sign-in split keep their layout in every language: the crest left, the language switch right, the window left of the form. Only the reading content inside them follows the page's direction.
- The Opaque Placeholder Rule. Skeletons reserve the final layout in `--disabled` and `--rule`, never a tint or a spinner.
- The Still-Card Rule. The student and transport cards are still prints: no tilt, no foil. Their labels are Arabic whatever the site language, and no text on them is below 9px.
- The Pill Rule. Demo mode is a small locator-blue pill at the bottom edge, never a bar across the page: the name of the mode and a 44px round way out. It is the only use of the pill radius.
- The Identity Rule. Accueil opens on an identity panel, not a card: the student's name as its heading, then the programme, then the institution and year, with one link to Cartes. The card art lives on Cartes only.
- The Nothing-On-Record Rule. A screen with no entries says so once, in one line, and lists only the sections that have entries. A status that is the normal case (a cleared quitus) draws no chip; only the exception is named.
- The No-Tile Rule. Services are named groups of rows with an icon, a label and a direction arrow, never tiles.
Don't:
- Don't put amber on a schedule row, a badge or a hover, and never give amber to a module.
- Don't tint a grade by colour alone; it also says pass or fail in words.
- Don't draw a bar down one side of a box (`border-inline` at 2px or more); a group heading takes a block-start rule.
- Don't set an uppercase eyebrow or kicker above a heading.
- Don't track Arabic headings.
- Don't style a time or a room as plain text in a row; it goes on the locator.
- Don't mirror the student card or a QR code; the card is a fixed RTL print at 1.59:1 and keeps its print colours in both themes.
- Don't add a radius outside the scale above, and don't paint a fact as a fault: an appeal that is not open is neutral, only a send that could not be confirmed is rose.
- Don't animate anything on load; motion answers the student (pointer on the card, sign-in running, a row opening).
- Don't hard-code a colour in a screen sheet; read a token so dark mode follows.
Map: apps/web/src/styles/theme.ts
