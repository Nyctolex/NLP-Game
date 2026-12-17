# Codenames vs The Machine: design direction ("High Stakes")

## World

**Setting.** A casino heist after midnight. The board is a high-stakes table. The two
teams are rival crews, each with a fixer (the team's representative, on their phone)
who feeds the Machine its clue. The Machine is the safecracker everyone needs: a sly AI
eye in a top hat and monocle. It "cracks" the cards it thinks match and sets off the
alarm when it guesses wrong. Everyone else in the room watches the table (the TV).

**Materials.**
- The room: midnight navy with a faint gold art-deco fan wallpaper. Two soft
  searchlights sway across the top of the TV.
- The table: emerald felt with a little grain, set in a dark wood rim with a gold edge.
- Word cards: ivory card stock with a thin gold-foil inner border and a sheen. The words
  are set in Bebas Neue.
- Gold: buttons, rims, the room code plate, "PICK n" tags. Neon pink is used only for
  the Machine (its glow, its tagline) and the focus ring.
- Poker chips: every number that matters (words left, games won on phones, the clue's
  number, the rules' step numbers) is a chip with white edge spots.

**Signature moment: the Machine cases the table.** Two searchlight beams sweep the felt
while the eye narrows ("Casing the table…"). For each pick, one beam locks onto a card:
the card lifts and rings white, the rest of the table irises down to dark, the eye opens
wide. Then the card flips over with a foil glint and gets a "PICK n" tag. The eye winks on
a hit ("Cracked") and widens with a red alarm flash on a miss ("Alarm").

All art is original: the eye, the chips, the card frames, the patterns. No casino brand,
no playing-card court art, nothing from the commercial board game (art, frames, agent
portraits, logo, box style or typefaces).

## Type (self-hosted with @fontsource, exact versions in package.json)

| Role | Face | Setting |
| --- | --- | --- |
| Title, the Machine's name, modal titles, the "Jackpot" plate | Limelight (`@fontsource/limelight`) | gold gradient fill with a drop shadow; never for body text |
| Card words, panel headings, big numbers, room code, phone buttons | Bebas Neue (`@fontsource/bebas-neue`) | uppercase, letter-spacing 0.02–0.05em |
| Body, labels, buttons, the Machine's lines | Outfit (`@fontsource-variable/outfit`) | 500–800, no thin weights |

**Card words** on the TV are 4.6vh (50px at 1080p) and never below 3.2vh. A word that
doesn't fit first gets a horizontal squeeze (`scaleX`, down to 0.8); only then does it get
smaller (to the 3.2vh floor), then squeezes further. `lib/fit.jsx` (`FitText`) measures
each word against its card; the floor is the registered custom property `--wmin`. Phones
use the same rule with a 10px floor. Status text on the TV is at least 2.1vh.

## Palette tokens (`client/src/styles.css`, `:root`)

| Token | Hex | Use |
| --- | --- | --- |
| `--night` / `--midnight` / `--navy` | `#070b22` / `#0f1a45` / `#18265e` | the room, panels |
| `--violet` | `#1b1450` | the Machine's panel, the watch card |
| `--felt` / `--felt-hi` / `--felt-lo` | `#0e6b4f` / `#18925f` / `#073d2d` | the table |
| `--wood` | `#3a2410` | table rim (with a 3px `--gold` edge) |
| `--gold` (`-hi`, `-mid`, `-lo`) | `#f2c14e` | buttons, rims, tags, room code |
| `--neon` / `--neon-soft` | `#ff4fd8` / `#ffd0f3` | the Machine only, focus ring, "Alarm" tags |
| `--ivory` / `--ink` | `#fbf4e2` / `#141026` | cards, envelopes / text on them |
| `--red` (`-hi`, `-lo`) | `#e3263a` | Red team |
| `--blue` (`-hi`, `-lo`), `--blue-panel` | `#2e7bff`, `#1f5fd6` | Blue team (panels use the darker `--blue-panel` → `--blue-deep` for white text) |
| `--beige` / `--beige-ink` | `#e8d3a2` / `#5a4214` | neutral |
| `--alarm` | `#ff3346` | assassin, misses, lasers |

Contrast (WCAG AA), checked with a script: ink on ivory 16.9:1; white on `--red` 4.56:1;
white on `--blue-panel` 5.7:1 and on `--blue-deep` 13.2:1; `--beige-ink` on beige 6.4:1;
gold on night 11.6:1; `--muted` on midnight 9.7:1; ink on gold 11.1:1; result tags 7.9:1
(Cracked), 9.8:1 (Alarm), 5.1:1 (Busted). White on `--blue` (3.9:1) and on chip gold
(3.7:1) is used only for large display type (score plate names, chip numbers, card words).

Red is red and blue is blue everywhere: cards, badges, score plates, turn panels, bands,
the representative's phone. In greyscale the types still separate by shape and pattern:

| Type | Badge (gold rim) | Revealed face |
| --- | --- | --- |
| Red | ◆ white diamond on a red **square** | red, stripes at 135° |
| Blue | ● white dot on a blue **circle** | blue, stripes at 45° |
| Neutral | ○ brown ring on beige | beige with ruled lines |
| Assassin | ✕ white cross on black | black with red hazard border |

The **badge** sits in the top-left corner of every card, revealed or not, on the TV, the
mirrors and the phones: every human sees the key, only the Machine guesses blind. On the TV
it is 3.7vh (40px at 1080p). The sidebar ends with a two-by-two legend.

## Layout

```
TV 1920x1080                                        rep phone 390x844 (and 360x740)
+-------------------------------------------------+   +-----------------------+
| <- All games  Codenames   (6)Red left  (9)Blue   |   | <- All games  Room ABC |
|               vs The Machine     YOUR MOVE  Room |   | (team plate + chips)  |
+--------------------------------+----------------+   | status panel: team    |
|  wood rim, gold edge           | BLUE PROPOSES  |   |  colour, envelope with|
|  +--------------------------+  | [NO   bet (1)] |   |  the clue + gold chip |
|  | felt: 5x5 ivory cards,   |  | waiting for Red|   | felt mini-board with  |
|  | a badge on every card    |  | Approve|Reject |   |  badges (the key)     |
|  |                          |  |----------------|   | last heist            |
|  |                          |  | eye THE MACHINE|   |-----------------------|
|  |                          |  | last heist +   |   | dock: clue + Send or  |
|  +--------------------------+  | picks (Cracked)|   | APPROVE "NO" / Reject |
|                                |----------------|   +-----------------------+
|                                | legend         |
+--------------------------------+----------------+
```

The turn panel is in the colour of the team on the clock (or of the proposing team). The
proposal sits on an ivory "envelope" with its number as a gold chip ("bet on 2 words").

## The Machine's voice

Short, smug, heist slang, in Outfit on the Machine's panel. Examples: "Deal me a clue,
darlings. I hardly ever miss." / "“NO” for one? Darling, I already have a hunch." /
"Casing the table…" / "This one. I'm sure of it." / "Cracked “WAVE”. Too easy." /
"Alarm! “PIANO” wasn't yours." / "The assassin! Abort, abort!". Result tags: Cracked
(own word), Alarm (neutral or the other team's), Busted (assassin).

## Motion rules

- One orchestrated sequence per clue: searchlights sweep and the eye narrows (1.1s); then
  for each pick a beam locks on, the table irises in and the card lifts (0.7s), then a 3D
  flip with lift (0.52s, perspective 900px, translateZ at the midpoint) with a foil glint
  and the "PICK n" tag slapping on, 1.25s apart (0.9s above 4 picks). Scores, picks and
  the turn wait for the flips, so the room sees the result card by card.
- The eye: narrows while thinking, opens wide on lock-on, winks on a hit, widens with a
  red iris, a shake and a red flash of its panel on a miss. It blinks now and then at rest.
- Score plates: the words-left chip counts down; a chip slides off the plate for each
  word found and a gold chip drops onto the "won" pill when a game is won.
- Turn change: a dealer sweep. A skewed band in the team colour with gold edges slides
  across while an ivory card with the team glyph is dealt in, spinning (1.5s).
- Rejected clue: a gold band with hazard edges, "Rejected by Blue: “word”" (1.8s).
- Assassin: red laser lines cross the screen, a red/black strobe, the table shakes and an
  "Alarm / ASSASSIN" plate stamps in (1.9s), then game over.
- Win: jackpot. Gold rays turn behind a team-coloured plate; a gold marquee plate drops
  in ("Heist complete" when a team finds all its words, "Jackpot" when the other team hit
  the assassin) with flashing bulbs; chips and team glyphs fall as confetti. Click
  anywhere to skip; it closes by itself after 9s.
- Buttons press to scale 0.97. The rep's phone vibrates on Send, Approve and Reject, and
  when it becomes their turn or a clue needs their approval.
- Everything sits behind `prefers-reduced-motion: no-preference`; with reduced motion the
  reveal sequence is skipped, nothing moves and every state change is instant.

## Clue approval (game rule, shown in the UI)

A representative's clue first shows as "Red proposes NO (bet on 1 word): waiting for Blue
to approve". Blue's representative gets Approve and Reject on their phone: reject a clue
that is too close to a word on the board (same root, or part of the word). A rejection
keeps the turn and tells Red's representative to send a different word. The host can
approve or reject from their controls. If the host typed the clue (fallback) and the other
team has no connected representative, it plays at once: the host is the only judge in the
room then. In every other case the clue waits until the other representative or the host
decides.
