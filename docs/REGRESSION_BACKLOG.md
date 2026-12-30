# GEC-ODYSSEY — Physical Gameplay & Performance Regression Backlog

Automated unit, architecture, and build verification passes (`31/31` suites in `tests/` including `tests/performance_architecture.test.ts` and `tests/vehicle_contact_rig.test.ts`). Items requiring interactive end-to-end player completion or extended 60-minute endurance soak runs remain tracked below.

| ID | Category | Test Scenario | Status | Notes |
| --- | --- | --- | --- | --- |
| TD-01 | Story Mission | Complete *The First Day* (all 7 sequential objectives end-to-end) | `NOT TESTED` | Unit-tested in `tests/progression.test.ts` & `tests/story_campaign.test.ts`; live playthrough pending |
| TD-02 | Racing | Complete *Ring Road Time Trial* & *Ring Road GP* (2 laps vs 3 AI motorcycles) | `NOT TESTED` | Unit-tested in `tests/racing.test.ts`, `tests/open_world_racing.test.ts`; live race completion pending |
| TD-03 | Sports | Complete 11-point *GEC Badminton Championship* match | `NOT TESTED` | Unit-tested in `tests/badminton.test.ts`; live rally verification pending |
| TD-04 | Interiors | Physical staircase descent (1F → GF in Admin Block) & doors | `NOT TESTED` | Requires live player-controlled walk |
| TD-05 | Interiors | Physical entry into Library, Canteen, and Hostel Room G-101 | `NOT TESTED` | Requires live doorway & interior navigation |
| TD-06 | Character & Vehicle Rigging | Interactive multi-avatar verification across motorcycles, bicycles, and cars | `VERIFIED (MATH + VISUAL)` | Verified in `tests/vehicle_contact_rig.test.ts`; calibrated via `vehicleContactRig.ts` |
| TD-07 | Performance Architecture | Zero-alloc `PerfMonitor`, `EntityPool`, `SpatialHashGrid`, `SimulationTier`, `VehicleTemplateCache`, `PerformanceBudget` | `PASS` | Verified in `tests/performance_architecture.test.ts` & `tests/performance.test.ts` (`31/31` suites) |
| TD-08 | Hardware Soak (RTX 2050 4 GB) | 60-minute continuous endurance soak + remaining live shader verification with `checkShaderErrors = false` | `PARTIAL / PENDING` | Headless Chrome RTX 2050 verified `85 FPS / 48 FPS 1% low / 0 long tasks` in sustained traffic; 60-min soak & post-final-edit CDP capture interrupted at user request |
