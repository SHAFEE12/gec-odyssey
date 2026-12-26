<<<<<<< HEAD
# GEC-ODYSSEY (`v0.1.0-alpha`)

An **independent student-created** browser-based 3D open-world campus exploration game inspired by **Government Engineering College Sheikhpura, Bihar, India**, built with React, TypeScript, Three.js, React Three Fiber, Rapier Physics, and Zustand.

> **Disclaimers**:
> - **Independent Project**: This is an independent student-created project; no official institutional affiliation or endorsement is claimed.
> - **Provisional Campus Accuracy**: Exterior campus layout and primary facade colors are guided by aerial and ground photographs of GEC Sheikhpura. Building geometry, interiors (Administrative Block, Classrooms, Computer Labs, Library, Canteen, Hostel), and props are **provisional approximations** and are not a fully accurate architectural reconstruction.

---

## Features (`v0.1.0-alpha`)
- **Open-World Campus & Enterable Interiors**: Main Entrance Gate, Administrative Block (GF + 1F, Reception, Classrooms 101/201, Computer Labs G-02/202, staircases), Library, Canteen, Boys Hostel Room G-101, Pond, Playground, and Badminton Courtyard.
- **Vehicles**: Drivable Motorcycle (*GEC-Rider 150*), Bicycle (*GEC-Cycle*), and Compact Car (*GEC-Hatch*) with chase/hood cameras and safe dismount validation.
- **Living Campus**: Autonomous NPCs (students, professors, security guards, librarian, canteen staff) with A* waypoint navigation, simulation clock, and day/night lighting.
- **Missions, Progression & Sports**: *The First Day* story mission, *Campus Explorer* landmark discovery, *Ring Road Time Trial* motorcycle race, and *GEC Badminton Championship* (11-point match vs. AI).
- **Character Customization**: Gender silhouette, hairstyles, outfits, shoes, backpacks, color swatches, and 12 procedural animation states.
- **Graphics & Weather**: `LOW`, `MEDIUM`, `HIGH`, `ULTRA` presets; `CLEAR`, `CLOUDY`, `FOGGY`, `RAIN` weather modes; animated pond water; persistent preferences in `localStorage`.

## Controls
- **On Foot**: `W A S D` Move • `Shift` Sprint • `Space` Jump • `Mouse` Look • `E` Interact / Enter Vehicle / Sit • `M` Full Map • `J` Mission Journal • `Esc` Pause
- **Driving**: `W` Accelerate • `S` Brake/Reverse • `A / D` Steer • `Space` Handbrake • `C` Camera • `H` Horn • `R` Reset Vehicle • `E` Exit
- **Badminton**: `W A S D` Move • `Space` Serve • `Left Click` Normal Shot • `Right Click` Smash • `Esc` Pause
- **Developer Mode (`npm run dev` only)**: `F2` Debug & Benchmark Panel (excluded from production builds)

## Supported Devices & Known Issues
- **Supported**: Desktop browsers (Chrome, Edge, Firefox) with **WebGL 2.0**, keyboard, and mouse. Recommended: 12 GB+ RAM and a mid-range discrete GPU (e.g. RTX 2050 4 GB) for `MEDIUM`–`HIGH`; use `LOW` on integrated graphics.
- **Known Issues / Limitations**:
  - Mobile touch controls, multiplayer, and cloud saves are not implemented.
  - All progress and settings are stored locally in browser `localStorage`.
  - Live hardware FPS/benchmark sweeps and several physical walkthrough checks remain open in [REGRESSION_BACKLOG.md](file:///d:/projects/gec-odyssey/docs/REGRESSION_BACKLOG.md).

## Installation & Vercel Deployment
```bash
npm install
npm run dev      # Start development server (includes F2 debug & benchmark tools)
npm run build    # TypeScript check + production bundle -> dist/
npm run preview  # Preview production build locally
```

**Deploying to Vercel**:
1. Ensure `d:\projects\gec-odyssey` is initialized as its own Git repository (currently `.git` sits in the parent `d:\projects\` folder) or deploy directly from this folder via `vercel`.
2. Framework Preset: **Vite** | Build Command: `npm run build` | Output Directory: `dist`.
3. [vercel.json](file:///d:/projects/gec-odyssey/vercel.json) configures `model/gltf-binary` MIME type for `.glb` assets and immutable caching for hashed `/assets/*.js|css` chunks.
4. Optional: Set `VITE_FEEDBACK_URL` in Vercel Environment Variables to link an external feedback form from the Start Screen's **ALPHA INFO & FEEDBACK** modal.

## Feedback & Documentation
- Feedback Template: [docs/ALPHA_FEEDBACK_TEMPLATE.md](file:///d:/projects/gec-odyssey/docs/ALPHA_FEEDBACK_TEMPLATE.md)
- [CHANGELOG.md](file:///d:/projects/gec-odyssey/CHANGELOG.md)
- [docs/ALPHA_TESTING_GUIDE.md](file:///d:/projects/gec-odyssey/docs/ALPHA_TESTING_GUIDE.md)
- [docs/PERFORMANCE_REPORT.md](file:///d:/projects/gec-odyssey/docs/PERFORMANCE_REPORT.md)
- [docs/REGRESSION_BACKLOG.md](file:///d:/projects/gec-odyssey/docs/REGRESSION_BACKLOG.md)
- [public/assets/LICENSES.md](file:///d:/projects/gec-odyssey/public/assets/LICENSES.md)
=======
# gec-odyssey
>>>>>>> 3f79458eb08c4970ed473bbd91df3f61b2c91b80
