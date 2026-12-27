# GEC-ODYSSEY — Physical Gameplay & Performance Regression Backlog

The items below require **live browser / native hardware** verification and have **not** been marked as verified by automated unit tests alone.

| ID | Category | Test Scenario | Status | Notes |
| --- | --- | --- | --- | --- |
| TD-01 | Story Mission | Complete *The First Day* (all 7 sequential objectives end-to-end) | `NOT TESTED` | Unit-tested in `tests/progression.test.ts`; live walk-through pending |
| TD-02 | Racing | Complete *Ring Road Time Trial* (6 checkpoints) & *Ring Road GP* (2 laps vs 3 AI motorcycles) | `NOT TESTED` | Unit-tested in `tests/progression.test.ts`, `tests/race_timer.test.ts`, `tests/vehicles.test.ts`, `tests/racing.test.ts` (48/48 checks); live driving pending |
| TD-03 | Sports | Complete 11-point *GEC Badminton Championship* match | `NOT TESTED` | Unit-tested in `tests/badminton.test.ts`; live rally/smash pending |
| TD-04 | Interiors | Physical staircase descent (1F → GF in Admin Block) | `NOT TESTED` | Requires live player-controlled walk |
| TD-05 | Interiors | Physical entry into Library, Canteen, and Hostel Room G-101 | `NOT TESTED` | Requires live doorway & interior navigation |
| TD-06 | Character | Visual verification of all 12 character animation states | `NOT TESTED` | Pose math unit-tested in `tests/character.test.ts` |
| TD-07 | Performance | Native hardware benchmark (RTX 2050 4GB, 12GB RAM) across `LOW`/`MEDIUM`/`HIGH`/`ULTRA` & weather modes | `NOT TESTED` | Measure Avg FPS, 1% Low, Draw Calls, Triangles, Texture Memory (F2 scenarios categorized & progression-isolated) |
