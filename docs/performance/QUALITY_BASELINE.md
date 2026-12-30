# GEC Odyssey — Quality-Preservation Baseline

Future optimization phases must verify that **zero features, visuals, or gameplay mechanics** are degraded against this inventory.

## 1. Feature & System Inventory

| Subsystem | Required Quality & Behaviour | Verification Test(s) |
| --- | --- | --- |
| **World & Campus** | All buildings (Main Gate, Admin Block G+1, Library, Canteen, Hostel), Pond, Playground, Badminton Court, instanced grass/trees, day/night/rain/fog lighting & shadows. | `tests/pond.test.ts`, `tests/graphics.test.ts` |
| **Characters & Avatars** | 19 Avaturn models with skeletal poses, facial lip-sync/expressions, seated cloth support, and animation LOD. | `tests/character.test.ts`, `tests/facial_and_avatars.test.ts`, `tests/npc_and_animation.test.ts` |
| **Vehicles & Traffic** | Bicycles, motorcycles (Ducati XDiavel S, Sports Bike), cars (Jeep Wrangler, Camaro Z28) with wheel spin, steering pivots, suspension travel, brake/reverse lights, and AI traffic. | `tests/vehicles.test.ts`, `tests/vehicle_contact_rig.test.ts`, `tests/vehicle_physics_collision_traffic.test.ts` |
| **Story & Companion** | Chapter 1 progression, phone/SMS/Kalyani player, cinematics, interactive conversations, and Sana companion navigation/convoy. | `tests/story_campaign.test.ts`, `tests/story_cinematic_conversation.test.ts`, `tests/companion_sana.test.ts` |
| **Combat System** | 60 Hz deterministic 1v1 combat (`light`/`heavy`/`kick`/`block`/`parry`/`dodge`), Chapter 1 3-bout gauntlet, and Training Lab. | `tests/combat.test.ts`, `tests/combat_physics.test.ts`, `tests/story_combat_reliability.test.ts` |
| **Audio System** | Zone-aware ambience, dynamic combat music crossfades, dialogue ducking, spatial 3D combat SFX, and settings persistence. | `tests/audio.test.ts` |
| **Sports & Racing** | Badminton AI match and campus time-trial/competitive races. | `tests/badminton.test.ts`, `tests/racing.test.ts`, `tests/open_world_racing.test.ts` |
| **Multiplayer** | Socket.io room sync, authoritative combat, NPC sync, co-op story, and voice chat ducking. | `tests/multiplayer.test.ts`, `tests/coop_story.test.ts`, `tests/combat_server.test.ts` |

## 2. Baseline Verification Snapshot (This Session)

- `tests/audio.test.ts`: **PASS**
- `tests/story_combat_reliability.test.ts`: **PASS**
- `tests/performance.test.ts`: **PASS**
- `tests/performance_architecture.test.ts`: **PASS**
- `npm run build` (`tsc -b && vite build`): **PASS** (`6.53s`)
- **Screenshot Limitation**: No live headless Chromium screenshot capture was run in this audit turn; visual regression checks should capture `main_gate`, `campus_plaza`, `pond_vegetation`, and `admin_interior` via `vite preview` before Phase 2 asset edits.
