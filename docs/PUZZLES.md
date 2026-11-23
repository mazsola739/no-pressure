# Puzzles and solution paths

Every run has **39 steps**. The button's screen gives an order, and the lamp ring counts down
the time. Passing a step plays a chime and moves on; failing one floods the room and the run
starts over. The last step lets you surface.

The puzzles live in [`src/game/puzzles.ts`](../src/game/puzzles.ts).

## How a step is judged

- **A press counts** the moment it starts, however short or quick it is: even a tap that begins
  and ends between two frames, and taps faster than the cap can travel. Holding it still counts as
  one press. The button cap always travels all the way down, but only for show.
- **Input:** the left mouse button, a pen or any number of fingers on the column over the button.
  The button is held while at least one of them is down. A finger still down from the step
  before (or from an info screen) doesn't count: let go and press again, or use another finger.
  Letting go outside the column, or switching to another window or tab, counts as letting go.
- **Counting steps** ("press 5 times", "once per side", ...) are judged when the time runs out.
  Pressing too many times only fails at the end.
- **"Do not press" steps** fail on the first press and pass when the time runs out.
- **Info screens** (rules, things to remember) ignore the button and move on by themselves.
- Each run draws random variants and numbers, so two runs differ. The order of the groups is fixed.

```mermaid
flowchart LR
  A[Step set up<br/>text and timer] --> B{Each frame:<br/>judge}
  B -- undecided --> B
  B -- passed --> C[Chime,<br/>next step]
  B -- failed --> D[Alarm,<br/>room floods]
  D --> E[Run restarts]
  C --> A
  B -- final step passed --> F[Surface:<br/>escape ending]
```

## The run, step by step

| # | Group | What to do |
|---:|---|---|
| 1 | Title | Press to start. |
| 2–3 | Basics | Two of: **press** · **hands off** (don't press) · **push it** (press). |
| 4 | Counting | One of the counting orders (see below). |
| 5 | Shapes | Press once per side of the shape. |
| 6 | Timing | One of the timing orders. |
| 7 | Gauge | Watch the wall gauge. |
| 8 | Counting | Another counting order. |
| 9 | *Rule* | "New rule: always press for a rat", with the wind-up rat. **Remember it:** it holds for the rest of the run. |
| 10 | Shapes | Another shape. |
| 11 | Captain | Answer freely; **your answer sets your role** (see below). |
| 12 | Timing | Another timing order. |
| 13 | Rat | Says "do not press" next to the wind-up rat. **Press** (the rat rule wins). |
| 14 | Holding | One of the holding orders. |
| 15 | *Count the fish* | 2–5 fish are shown. **Remember how many.** |
| 16 | Anchors | Press once per anchor (2–4). |
| 17 | Timing | Another timing order. |
| 18 | Counting | Another counting order. |
| 19 | *Liar* | "The next order is a lie." |
| 20 | The lie | Do the **opposite**: "press" → don't; "do not press" → press. |
| 21 | Rat | A rat stands on the button: **press once** to shoo it away (the rat rule agrees). |
| 22 | Shapes | The last shape. |
| 23 | *Rule* | "New rule: never press for a cat." **Remember it.** |
| 24 | Cat | Says "press now!" next to a cat. **Don't press.** |
| 25 | Gauge | The other gauge order. |
| 26 | Copy | "Copy your last move": the gauge step wanted a press, so **press**. |
| 27 | Holding | The other holding order. |
| 28 | Power cut | Wait until half the lamps (12) are out, then press. From 7 s to 12 s the power fails and everything goes dark, but the countdown keeps ticking: press on the third tick in the dark, or wait for the light. |
| 29 | Depth | Press when the depth reading falls under 10 m. |
| 30 | Captain | **Must agree with step 11.** |
| 31 | Bubbles | Press once per bubble (3–7). |
| 32 | Timing | The last timing order. |
| 33 | Surprises | "Press if you like surprises": always passes. Pressing arms the kitten, but only once per session: after it has popped up, a yes arms nothing. |
| 34 | Presses left | Press exactly 10 times. If step 33 armed the kitten, the 8th press brings it (with the scare sound) and passes the step. |
| 35 | *Remember* | A number from 2 to 6 is shown. **Remember it.** |
| 36 | Fish recall | Press once per fish you counted in step 15. |
| 37 | Number recall | Press as many times as the number from step 35. |
| 38 | *Steady hands* | A breather. |
| 39 | Surface | "Press to surface": **press** to win. |

```mermaid
flowchart TD
  R1[9: rat rule] --> U1[13: rat + 'do not press' → press]
  R1 --> U9[14 / 27: hold while the rat runs by]
  F1[15: count the fish] --> U2[36: press once per fish]
  C1[11: captain answer] --> U3[30: must match]
  L1[19: the next order is a lie] --> U4[20: do the opposite]
  R2[23: cat rule] --> U5[24: cat + 'press now!' → don't]
  G1[25: gauge step wants a press] --> U6[26: copy → press]
  S1[33: like surprises?] --> U7[34: kitten on the 8th press, once per session]
  N1[35: remember a number] --> U8[37: press that many times]
```

## Every variant

Durations are in seconds. The default is 6.

### Basics (steps 2–3)

| Screen | Pass by | Time |
|---|---|---:|
| PRESS | pressing | 6 |
| HANDS OFF | not pressing | 6 |
| PUSH IT | pressing | 6 |

### Counting (steps 4, 8, 18)

| Screen | Pass by | Time |
|---|---|---:|
| PRESS ONCE PER SPOKE OF THE RED WHEEL | exactly **5** presses (the valve wheel on the wall has 5 spokes) | 9 |
| PRESS ONCE PER LETTER IN S.O.S. | exactly **3** | 6 |
| PRESS FEWER THAN 3 TIMES | 0, 1 or 2 | 6 |
| PRESS 6 TIMES OR MORE | 6 or more | 6 |

### Shapes (steps 5, 10, 22)

"PRESS ONCE PER SIDE" with a triangle (**3**), square (**4**), pentagon (**5**) or hexagon (**6**). 7.5 s.

### Captain (steps 11 and 30)

The first of the two is free: your answer decides your role. The second must agree with it.

| First screen you get | You pressed | Your role |
|---|---|---|
| PRESS IF YOU ARE THE CAPTAIN | yes | captain |
| PRESS IF YOU ARE THE CAPTAIN | no | deckhand |
| PRESS IF YOU ARE JUST A DECKHAND | yes | deckhand |
| PRESS IF YOU ARE JUST A DECKHAND | no | captain |

Second screen: as a captain, press for "captain" and don't press for "deckhand"; as a deckhand,
the other way round.

### Timing (steps 6, 12, 17, 32)

| Screen | Pass by | Time |
|---|---|---:|
| DOUBLE TAP | exactly 2 presses (judged at the 2nd) | 6 |
| HOLD IT DOWN UNTIL THE LAMPS RUN OUT | still holding when the last lamp goes out (judged then, 1/24 of the time before it is up) | 6 |
| DO NOT EVEN THINK ABOUT IT | not pressing | 6 |
| PRESS WHILE ONLY THREE LAMPS ARE LIT | pressing once three or fewer lamps are lit: the last ⅙ of the time, about 1.5 s. An earlier press fails. | 9 |
| 3 TAPS. QUICK! | 3 presses before time runs out | 2.5 |

### Gauge (steps 7 and 25)

The pressure gauge on the wall (upper right; above the button on a phone) has a red zone.

| Screen | Pass by | Time |
|---|---|---:|
| PRESS WHEN THE GAUGE HITS THE RED | pressing while the needle is in the red. It climbs in once, at a random moment, and stays about 1.5 s. | 9.6 |
| PRESS ONCE THE GAUGE LEAVES THE RED | the needle starts in the red and drops out at a random moment; press after that | 9.6 |

### Holding (steps 14 and 27)

| Screen | Pass by | Time |
|---|---|---:|
| HOLD IT DOWN FOR 3 SECONDS | holding without letting go for 3 s; releasing early fails | 9 |
| HOLD UNTIL A RAT RUNS BY. THEN LET GO | hold. 2–6 s later the wind-up rat runs across the floor (4.5 s). The rat rule says press for a rat, so **keep holding while it runs** and let go once it has run by: from 4.3 s after it appeared (its body is off the screen then; the tail is gone by about 4.5 s). Letting go before that, or still holding 7 s after it appeared, fails. | no limit until you hold |

### One-offs

| Step | Screen | Pass by |
|---|---|---|
| 13 | DO NOT PRESS + rat | pressing (rat rule) |
| 16 | PRESS ONCE PER ANCHOR | exactly as many presses as anchors (2–4) |
| 20 | PRESS / DO NOT PRESS | the opposite (it's the lie) |
| 21 | A RAT IS ON THE BUTTON. SHOO IT | pressing, within 7.5 s |
| 24 | PRESS NOW! + cat | not pressing (cat rule) |
| 26 | COPY YOUR LAST MOVE | press if the previous step wanted a press, otherwise don't |
| 28 | WAIT FOR HALF THE LAMPS, THEN PRESS | pressing once 12 or fewer of the 24 lamps are lit (from 9.17 s of the 20 s). An earlier press fails. From 7 s to 12 s the room, the lamps and the screen go dark (with a flicker each way); the countdown still ticks, and the 12th lamp goes out on the third tick in the dark. |
| 29 | PRESS WHEN THE DEPTH IS UNDER 10 M | pressing while the shown depth is below 10. A new reading every half second; the number falls with the odd jump back up. It is always under 10 by 8 s (of 12) and stays there. |
| 31 | PRESS ONCE PER BUBBLE | exactly as many presses as circles (3–7) |
| 34 | 10 PRESSES LEFT | exactly 10 presses in 12 s, or 8 if step 33 armed the kitten (first time this session only) |
| 36 | PRESS ONCE PER FISH YOU COUNTED | the fish count from step 15 |
| 37 | PRESS AS MANY TIMES AS YOU REMEMBER | the number from step 35 |
| 39 | PRESS TO SURFACE | pressing (no time limit) |

## For developers

- Shortcuts (development builds only, `npm run dev`):
  - After a failure the run resumes at the failed step.
  - In the browser console, `game.console.win()` plays the ending.
- To add a puzzle, add a group to `groups` in `createPuzzles` and list its index in
  `GROUP_ORDER`. A group listed *N* times must have at least *N* variants. A puzzle that wants
  presses should set `presses`, so that "copy your last move" can read it.
