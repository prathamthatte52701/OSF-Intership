# UI redesign state

## Phase 0 (done)
- Prettier added (dev dependency), `.prettierrc`; client `workspace/ student/ admin/ company/ landing/` formatted.
  A few lines stay over 120 characters (long strings and class lists).
- Root PNGs were NOT committed (untracked originals of the AI photos). Left on disk, ignored with `/*.png`.
- Baseline: public + admin build pass. `MONGODB_URI= node --test`: 67 tests, 21 pass, 46 skipped, 0 fail
  (same before and after formatting).

## Next
- Phase 1: 1A buttons, 1B width, 1C gaps, 1D layouts, 1E effects, 1F images/copy, 1G browser checks.
- Phase 2: portals.

## Phase 1 (done)
- Shared buttons: `client/src/ui/Buttons.jsx` + `buttons.css` (override `--ui-*` to recolour).
- Width 1440px + fluid gutter; sections use top padding only (bands and sections above a band also close).
  Measured 80px / 80px at 1440 for both gaps the boss pointed at.
- Layouts alternated; cursor ring, magnetic buttons, doodles, confetti (dependency removed) gone.
  Typed text only in hero, tilt only on 3 hackathon cards, one marquee (hero ticker), parallax on hackathon photo.
- Only 6 photos existed (not 7): kept hero, community, workshop (companies), hackathon; removed 2.
  No public statistics endpoint, so non-numeric trust cards were used. Hackathon counters count items
  listed on the page (4 tracks, 4 verbs, 3 ways to take part).
- Judgement calls: gap rule adds bottom padding above bands (top-only would glue buttons to the band);
  nav stays solid white; one commit for buttons, one for the redesign (changes share the same files).
- Browser check (Edge via Playwright) 360/768/1024/1440/1920: no horizontal scroll, menu opens and closes
  on Esc, only console error is the 401 session check. Screenshots: `artifacts/ui/landing-<width>.png`.
- Tests: build public + admin pass; `MONGODB_URI= node --test` 21 pass, 46 skipped, 0 fail.

## Next
- Phase 2: portals.
