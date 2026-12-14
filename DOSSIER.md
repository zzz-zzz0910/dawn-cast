# Dawn Cast — dossier notes

**One line:** a dawn-to-dusk lake day — charge the cast, read the bobber,
play the tension, weigh the catch, sell the haul at dusk and upgrade the
tackle for tomorrow.

## What the screenshots show

1. **1-cover.jpg** — first light, line cast deep, a Golden Koi leaping beside
   the bobber, HUD counting the morning's catch and coins.
2. **2-hook.jpg** — mid-fight with a Violet Pike on the line: rod bowed,
   fish thrashing at the surface, reel-progress and line-tension meters.
3. **3-catch.jpg** — the catch card: species, rarity, weight, value, and
   "Catch #5 today" — every catch is counted into the basket.
4. **4-shop.jpg** — dusk tally beside the tackle shop: the day's fish
   itemised with weights and coin values, rod/bait/lantern upgrades to buy
   before tomorrow.

## The loop

- **Cast:** hold to charge (power meter + landing marker), release to throw.
  Cast distance is a real choice: shallow water is safe and small, deep
  water holds pike, moon eels, golden koi and The Old King.
- **Bite:** nibbles ripple the bobber as false alarms; the true bite plunges
  it with a flashing **!** and a 0.95 s hook window.
- **Reel:** hold to gain line, release while the fish surges. Tension is
  shown on the meter and in the line's colour; max it out and the line
  snaps. Stronger, heavier fish surge longer and pull harder.
- **Catch:** weighed, priced by species and kilos, entered in the catch log
  (8 species, counts, personal bests, hints for the undiscovered).
- **Day:** 06:00–19:00 in 150 seconds; the whole scene travels dawn → noon
  → golden hour → starlight, and dusk species only bite late. The dusk
  tally itemises the day; sell, then buy rod (reel speed + line strength),
  bait (faster bites, rarer visitors) or lantern (a longer evening).
- **Goal:** earn 600 coins across days to become a Lake Legend; days keep
  coming, each a fresh roll of weather-light and fish.

## Craft notes

- All art is painted in code on one canvas: five-stop day palette, layered
  hills and pines with haze between them, soft gradient clouds, the
  treeline mirrored in the surface, a sun-reflection column, twinkling
  glints, lily pads, reed clumps near and far, fireflies, a ribbed paper
  lantern that lights the dock at dusk, and a scarfed angler whose rod
  bows — and shudders — with real line tension.
- The interface wears the same paint: a sun-arc dial tracks the day, the
  reel panel names the fish on the line, catch cards glow with their
  rarity's colour, and the dusk tally shows the road to Lake Legend
  filling up.
- All sound is WebAudio synthesis: lapping water, cast whoosh, plop,
  bite chirp, reel ticks, snap, and a pentatonic catch fanfare that climbs
  with rarity. `M` mutes.
- Keyboard + mouse (Space mirrors the mouse), `L` log, `S` shop, `P`
  pause. Fully offline static files; `?shot=cover|hook|catch|shop&seed=N`
  stages the deterministic scenes the screenshots were taken from.
