# Codenames vs The Machine: design direction

## World

**Setting.** The night shift in a 1960s machine room. The Machine is a room-sized card
reader. Each word sits on a punch card in its input tray. A team's clue goes in on the
teletype, the reading head sweeps the tray, and the Machine flips the cards it thinks
match. Everyone else in the room watches the tray (the TV). Each team's representative
holds the operator's console (their phone).

**Materials.**
- Painted steel: the machine cabinet. Deep blue-green enamel with faint panel seams and
  a little grain. It is the page background on every screen.
- Card stock: cool ivory punch cards with a clipped corner, a row of punched slots
  (a different pattern for each word) and a darker bottom edge for thickness.
- Ink stamps: a revealed card turns over to a stamped face in its type colour, with a
  pattern and a corner badge.
- Lamp glass: one yellow indicator lamp is the Machine's voice. It is the only accent.
- Dot-matrix print: anything the Machine says (the clue readout, its picks, the room
  code) is printed in a dot-matrix face.

**Signature element: the reading head.** Before each pick, a yellow scan beam crosses
the card and the card lifts. Then it flips over to its stamp. The lamp pulses while the
Machine is "reading the board". Nothing else in the Den looks like this.

Not used: the commercial board game's art, card frames, agent portraits, logo, box style
or typefaces. The cards here are punch cards, not dossiers.

## Type

| Role | Face | Setting |
| --- | --- | --- |
| UI, body, headings, card words | Archivo Variable (self-hosted, `@fontsource-variable/archivo`, wdth 62–125) | body wdth 100, wght 450; headings wdth 118, wght 850; card words wdth 72–84, wght 800, uppercase, no extra tracking |
| The Machine's voice | Doto Variable (self-hosted, `@fontsource-variable/doto`) | wght 800–900; clue readout, picks, room code, score digits |

Card words on the TV are fitted to the card: 3.8vh (41px at 1080p) for most words, at least
3.2vh up to 12 letters; only the rare 13–14 letter words drop to about 2.7vh. Status text is at least 2.3vh. No thin weights and no tracked-out all-caps labels.

## Palette tokens (`client/src/styles.css`, `:root`)

| Token | Hex | Use |
| --- | --- | --- |
| `--steel-800` | `#173139` | page (cabinet enamel) |
| `--steel-950` | `#0c1d23` | the card tray (recessed) |
| `--steel-700` / `--steel-600` | `#1f3e47` / `#2b5360` | panels / seams and rules |
| `--ink` / `--muted` | `#eef3ef` / `#a9c2c6` | text on steel (muted is 7.3:1) |
| `--stock` | `#e6e9e2` | unrevealed card (cool ivory, not beige) |
| `--lamp` | `#f6cf3c` | the Machine: lamp, scan beam, focus ring, primary buttons |
| `--red` | `#d9362c` | Red team (white text 4.65:1) |
| `--blue` | `#2147b0` | Blue team (white text 8.1:1) |
| `--beige` | `#cdbf9a` | neutral (ink text 8:1) |
| `--bomb` | `#121518` | assassin (with lamp-yellow hazard stripes) |

Red is red and blue is blue everywhere: TV cards, badges, score plates, banners, the
representative's phone theme. In greyscale the types still separate by shape and pattern
(and partly by lightness):

| Type | Badge glyph | Face pattern |
| --- | --- | --- |
| Red | ◆ diamond | diagonal hatch |
| Blue | ● circle | dot grid |
| Neutral | ○ ring | ruled lines |
| Assassin | ✕ cross | hazard stripes |

The **badge** sits in the top-left corner of every card, revealed or not, on the TV, the
mirrors and the phones: every human in the room sees the key, only the Machine guesses
blind. On the TV it is about 2.6vh (28px at 1080p) so it reads from the sofa. A revealed card
also flips to its stamped face. There is no separate key map; the sidebar ends with a
one-line legend (◆ Red, ● Blue, ○ Neutral, ✕ Assassin).

## Layout

```
TV 1920x1080                                    rep phone 390x844
+--------------------------------------------+   +----------------------+
| <- All games  title  RED 8 left  BLUE 9 left |   | <- All games    Host |
+------------------------------+-------------+   | [team plate + score] |
|                              | TURN        |   | status: Your turn    |
|   tray: 5x5 punch cards,     | (team       |   | board with badges    |
|   a badge on every card      |  colour)    |   | (the key)            |
|                              |-------------|   | last clue            |
|                              | MACHINE     |   |----------------------|
|                              | lamp        |   | dock: clue + Send    |
|                              | readout     |   | or Approve / Reject  |
|                              | picks       |   +----------------------+
|                              |-------------|
|                              | legend      |
+------------------------------+-------------+
```

Left-aligned text everywhere except the big moments (banners, game over), which centre.

## Motion rules

- One orchestrated sequence per clue: lamp pulse (1.1s) then, for each pick, the reading
  head scan (0.7s) and a 3D flip with lift (0.52s, perspective 900px, translateZ at the
  midpoint), 1.25s apart (0.9s apart above 4 picks). Scores, the picks list and the turn
  all wait for the flips, so the room sees the result card by card.
- Turn change: a full-width band in the team colour sweeps across (1.4s).
- Rejected clue: a short striped band, "Rejected by Blue" (1.6s).
- Assassin: screen flash, hazard band and a shake (1.8s), then game over.
- Win: the result plate stamps in, with confetti in the winner's colour and badge shape
  (under 2s). Click anywhere to skip.
- Counters (wins, words left) count to their new value and pop.
- Buttons press to scale 0.96 for 90ms. The rep's phone vibrates on Send, on Approve and
  Reject, and when it becomes their turn or a clue needs their approval.
- Only `transform`, `opacity` and `filter` animate. Everything sits behind
  `prefers-reduced-motion: no-preference`; with reduced motion the sequence is skipped and
  every state change is instant.

## Clue approval (game rule, shown in the UI)

A representative's clue first shows as "Red proposes NO (2): waiting for Blue to approve".
Blue's representative gets Approve and Reject on their phone: reject a clue that is too
close to a word on the board (same root, or part of the word). A rejection keeps the turn
and tells Red's representative to send a different word. The host can approve or reject
from their controls. If the host typed the clue (fallback) and the other team has no
connected representative, it plays at once: the host is the only judge in the room then.
In every other case the clue waits until the other representative or the host decides.
