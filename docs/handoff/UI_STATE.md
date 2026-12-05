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
