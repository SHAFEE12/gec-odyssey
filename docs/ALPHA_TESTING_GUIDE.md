# GEC-ODYSSEY — Alpha Manual Testing & Benchmark Guide

## 1. Automated Verification
Automated unit tests cover progression, badminton rules, character customization/animation, graphics/weather preferences, GLB asset parsing/fallback, and benchmark statistics.

## 2. Local Benchmark Procedure (Dev Mode)
1. Start the dev server: `npm run dev`
2. Open the app in Chrome/Edge and click **ENTER CAMPUS**.
3. Press **F2** to open the **DEV DEBUG** panel.
4. Under **Benchmark (Dev Only)**:
   - Select one of the 10 scenarios (e.g. `Main Gate`, `Pond & Vegetation`, `Night Environment`, `Rain Weather`).
   - Click **SETUP** to warp safely and apply the scenario's time-of-day and weather.
   - Click **RUN 30s** (or **RUN 60s**) and keep the camera steady.
   - Click **EXPORT JSON** when complete to save `gec-odyssey-benchmark-<scenario>-<quality>.json`.
5. Repeat across `LOW`, `MEDIUM`, `HIGH`, and `ULTRA` via **Esc → Graphics Quality** to compare Avg FPS, Median FPS, 1% Low FPS, `p95`/`p99` frame times, and Draw Calls.

## 3. Physical Gameplay Checklist
Refer to [REGRESSION_BACKLOG.md](file:///d:/projects/gec-odyssey/docs/REGRESSION_BACKLOG.md) for the full list of outstanding physical walkthrough checks (`TD-01` through `TD-07`), including:
- *The First Day* 7/7 story mission walkthrough
- *Ring Road Time Trial* 6/6 motorcycle race
- *GEC Badminton Championship* 11-point match
- Admin Block 1F → GF staircase descent
- Library, Canteen, and Boys Hostel Room G-101 physical entry
- Character Customizer live 3D preview + all 12 animation states
## 4. Production Smoke Test Checklist (`npm run preview` / Vercel)
Run `npm run build` followed by `npm run preview` and verify:
1. **Start Screen & Lazy Loading**: Only entry JS (`~20 kB`) and `vendor-react` load on the Start Screen; `F2` does **not** open any debug panel in production.
2. **Enter Campus**: Click **ENTER CAMPUS** and verify all 5 loading stages complete cleanly.
3. **Character Customizer**: Open from Start Screen or Pause Menu, change appearance, and confirm persistence after reload.
4. **Movement & Vehicles**: Walk, sprint, jump, enter/drive/exit the Motorcycle, Bicycle, and Car.
5. **Save Persistence & Return to Menu**: Pause (`Esc`), return to Main Menu, re-enter Campus, and confirm settings/progression persist.
6. **Feedback Workflow**: Open **ALPHA INFO & FEEDBACK** on the Start Screen and test **COPY FEEDBACK TEMPLATE**.
