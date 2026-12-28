# Combat practice

Run `npm run dev`, choose Play Solo, stay on foot outside other activities and press F2. Choose Practice target or Easy, Normal, Hard. The camera follows two practice avatars on the temporary mat at playground coordinates (−70, 22). Your exploration character stays behind. X exits. F2 releases pointer lock. Use the wheel for distance.

WASD moves relative to facing. L toggles tracking. Left and right arrows turn when unlocked. U, I and O perform a jab, cross and kick. Hold B to guard, tap P to parry or press K with a direction to evade. Start by moving closer. Try U, U, I after each recovery and cooldown. F2 shows reach, distance, stamina, state and the active animation source.

## Animation inputs

Download from [Mixamo](https://www.mixamo.com/) using one consistent character such as X Bot. Use FBX Binary, Without Skin, 30 FPS, no keyframe reduction and In Place where offered. The importer takes the source rest pose from each FBX, so a separate T-pose file is unnecessary. Keep source attribution and acquisition records. [Adobe's FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) describes game use.

Save directly under `combat-source/`. The names below are exact local filenames. The descriptions are motion selection criteria, not verified catalog titles. Choose individual actions with no preceding combinations.

| File | Motion |
| --- | --- |
| stance.fbx | Looping boxing guard |
| forward.fbx | Guarded shuffle forward |
| backward.fbx | Guarded shuffle back |
| strafe_left.fbx | Guarded shuffle left |
| strafe_right.fbx | Guarded shuffle right |
| light.fbx | Single left jab |
| heavy.fbx | Single right cross |
| kick.fbx | Single roundhouse kick (currently imported) |
| block.fbx | Sustained high guard loop |
| parry.fbx | Short outward hand deflection |
| dodge_forward.fbx | Quick forward slip |
| dodge_backward.fbx | Back step |
| dodge_left.fbx | Sidestep left |
| dodge_right.fbx | Sidestep right |
| hit.fbx | Short standing recoil |
| stagger.fbx | Strong standing recoil |
| knockout.fbx | Fall backward to lying face up |
| getup.fbx | Rise from lying face up |
| victory.fbx | Standing celebration |
| defeat.fbx | Standing disappointment |

Start with light.fbx. Run `npm run combat:import` from the project root and restart Vite. The importer reads the first take, computes rotations relative to each FBX rest pose, transfers them to the audited joint hierarchy, removes horizontal root motion and scales hip height. It writes a local preview under src/dev, excluded from Git. Each run replaces the preview from all available sources. Keep all files together. Missing actions use the procedural prototype. The original GLB stays intact.

Check the jab from both sides, wrist rotation, foot contact, shoulder alignment and impact timing. Attack playback scales to simulation duration. Approximate contact should occur at 37%, 47% and 43% of the jab, cross and kick respectively. Trim lead-in or follow-through if needed. Check all four evades and camera collision. Repeat entry and exit while observing renderer counts and dedicated GPU memory. Record results before enabling competitive play.

## Scope

The shared simulation runs at 60 Hz. Rapier capsule sweeps and strike rays use the existing world. AI uses delayed observations and the same action costs as players. The preview uses shared mesh assets and one mixer-free sampled pose per actor. Real FBX compatibility, visual quality, GPU cost and responsiveness remain unverified. Getup, victory and defeat are reserved for later match transitions. Practice currently resets after knockout. No combat rewards or competitive modes are active. Existing room movement reports lack authoritative environmental collision. Multiplayer must validate arena movement and contact independently before release.

## Current acceptance record

The user confirmed that F2 **Test combat sound** is audible. This verifies that test playback works on their machine; it does not yet verify attack-event audio, opponent spatial attenuation, footsteps, voice ducking or outcome sounds during a match. No browser was controlled for this verification.

The preview now buffers one attack, parry or dodge intention for at most nine simulation ticks (150 ms). It waits for a legal stance and cooldown and discards expired or interrupted intentions. Turning follows the shortest arc at a maximum of 4.8 radians per second, once per simulation tick; repeated input packets cannot accelerate turning, and attacks retain their facing. Focusing a text field clears held controls and the input buffer. These changes still require a responsiveness playtest.

Audio lifecycle fixes bound pending context-resume requests and prevent callbacks from a disposed context changing the current context's active voice count. Four vehicle rendering paths now call their graphics-setting hook unconditionally, preventing hook-order changes when quality presets change. The original model and animation source files remain intact.

### Animation status

Eight local takes are mapped: Fight Idle → stance, Body Block → block, Dodging → dodge_backward, Reaction → hit, Knocked Out → knockout, Taunt → victory, Defeated → defeat and Roundhouse Kick → kick. Mapping names and importing tracks do not establish motion quality. In particular, the direction of Dodging and alignment of visible kick contact still need visual inspection. Victory and defeat are not connected to a complete match lifecycle.

Missing dedicated takes: single left jab (`light.fbx`), single right cross (`heavy.fbx`), four guarded locomotion directions (`forward.fbx`, `backward.fbx`, `strafe_left.fbx`, `strafe_right.fbx`), parry (`parry.fbx`), forward/left/right dodge, stagger (`stagger.fbx`) and a getup matching the knockout end pose (`getup.fbx`). The existing backward dodge mapping also needs acceptance. Compound or weapon-related downloads are not assumed to be suitable punches. Procedural substitutes are prototypes, not motion-capture equivalents. Per-file acquisition/licensing provenance has not been independently verified.

### Engineering checkpoint

| Area | Current result / limitation |
| --- | --- |
| Combat rules | Fixed-step phases, stamina, guard/parry/dodge, combos, one hit per attack, simultaneous strike resolution, explicit KO recovery; deterministic tests pass. |
| Physics | Existing Rapier world, bounded strike rays and capsule movement, flat designated arena. Actual contact and wall-edge behaviour require playtesting. |
| Camera | Closer two-fighter framing, smooth tracking, optional lock, wheel distance, existing collision avoidance; latest framing not visually accepted. |
| AI | Seeded Easy/Normal/Hard with delayed observations and common costs; tactical boundary avoidance and deliberate combinations remain incomplete. |
| Access | Development-only F2 practice. No ordinary-player trainer interaction, complete NPC match lifecycle or production combat release yet. |
| Multiplayer | Existing rooms and communications preserved; combat challenge/coordinator, prediction/reconciliation and consent lifecycle are not implemented. Client-reported movement is insufficient authority for competitive collision. |
| Championship/rewards | Not implemented; gated behind verified 1v1. Team combat remains deferred. |
| Performance | No added combat Canvas; shared avatar asset and sampled clips. No measured RTX 2050 VRAM, FPS or dual-client improvement. WebGL loss remains unresolved; see WEBGL_MEMORY_INVESTIGATION.md. |
| Validation | All 23 automated test files passed after the input/turning changes. Frontend and backend TypeScript checks and production builds passed; existing large Rapier chunk warning remains. |
| Native runtime | User reports prior attack/dodge/KO movement and now audible test sound. Animation quality, gameplay sounds, camera framing, GPU stability and multiplayer feel are not accepted. |

Changed implementation areas: shared/combat configuration, simulation, AI and input buffer; src/combat animation and physics adapters; src/dev lab, HUD, store, playback and diagnostics; AvatarGltfView; CameraController; audioManager; GameEngine; the four vehicle rendering paths; EnvironmentLighting; animation audit/import and bounded test scripts; package scripts and combat tests. See the working-tree diff for exact edits; pre-existing uncommitted changes are retained.

For the next manual pass, run `npm run dev`, enter Play Solo on foot, press F2 and select Practice target. Move into range; test U/I/O individually, B/P/K defenses, L tracking and wheel distance. Check audible misses versus contacts, both fighters' framing, feet and wrists, and visible contact against the hit-volume display. Switch to Easy, then test a KO, X exit, menu return and re-entry. Check walking and riding afterwards. Record single-client and dual-client memory separately before accepting GPU stability. Later modes must remain disabled until the relevant acceptance gates pass.

### Campus access checkpoint

The user accepted the solo preview gameplay. In Play Solo, open the full map with M and follow the FIELD / Sports Playground marker. From the default spawn (0, 68), travel toward (−70, 22). A dark square practice mat with a pale circular boundary, practice target and fictional trainer avatar is now visible at the field. At approximately (−70, 27), the **Sparring Trainer** prompt offers **[E] Training**. The menu opens Practice target or Easy, Normal and Hard NPC practice using the existing simulation and original avatar. X exits. F2 remains a development diagnostics tool. The ordinary-player path and visible placement have not had a new manual runtime pass after integration.

Easy, Normal and Hard run a three-second countdown, 90-second rounds, knockout or timeout decisions, best-of-three scoring, results and rematch. Practice target remains open-ended. The user has accepted the solo NPC match playtest. A knockout pose is retained through the result display, while next-round actors are rebuilt at their starting positions. Championship and rewards remain gated until multiplayer playtesting. Do not infer GPU stability from a successful build.

### M6.4 two-player checkpoint

The four-player private room server now accepts same-room challenges and explicit acceptance. A 60 Hz server combat simulation runs three fixed steps per 20 Hz server broadcast. The marked practice rectangle is the assigned arena. Server movement is confined by the shared combat engine and analytic checks for the trainer and target. Clients send sequenced intentions; only the server computes health, stamina, contact, knockouts, rounds, timer, results and mutual rematch. Invalid participants and duplicate/stale actions fail closed. Room members outside the fight receive snapshots and can watch. Cancellation, room leave and disconnection clear the fight. Existing chat and voice event paths were left in place.

The client has a room challenge panel, invitation accept/decline, compact match status, WASD movement and U/I/O/B/P/K actions. It renders both fighters with the original GLB and imported skeletal clips in the existing Canvas. Local attacks play an immediate predicted animation and sound; server snapshots reconcile gameplay outcomes and visual state. Remote positions and animation samples interpolate between 20 Hz snapshots. The existing Rapier camera collision path frames both fighters. Combat scene code and clips load only when a fight begins.

Run `npm run dev:mp` for the local frontend/server pair. Open two browser windows in separate tabs or profiles, create a private room in the first and join via its invite code in the second. In the Arena panel, challenge the other participant; accept in the second window. Confirm the three-second countdown, movement, attack animations, health reduction only at legal range, guard/dodge, knockout or timeout, three rounds, result and both-player rematch. Press X to cancel and check free-roam movement, text chat and group/proximity voice. A third connected room member can spectate from the playground; a client in another room must not see the match. Disconnect one fighter and reconnect to verify safe cancellation and room recovery. Repeat with host and guest roles reversed.

This is an automated engineering checkpoint, not a visual or native GPU acceptance. Manual checks must verify combatant positions, sound, hit contact, camera, voice and cancellation in two live browsers. Current reconnect policy cancels the active match and restores the room; it does not resume the interrupted round. Movement authority is confined to the combat simulation while a participant fights, but the campus's broader client-reported movement architecture remains separate. Competitive results are session-local and unranked. The trainer/target obstruction approximation must be checked against rendered geometry. No target GPU memory measurement is available; WebGL context-loss root cause remains unresolved.

Verification for the M6.4 code checkpoint: `npm test` passed all 25 test files, including a live Socket.IO combat invitation/consent/isolation/cancellation test and server simulation movement, damage, draw and rematch tests. `npm run build` and `npm run build:server` passed TypeScript and production bundling. The frontend still reports the pre-existing large Rapier chunk warning. No browser was controlled and no GPU measurement was taken. The 1.9 MB combat playback chunk loads lazily on entering a fight; its peak decode/upload cost is not measured.

### M6.5 championship checkpoint

The user reported the two-player fight working. Solo trainer menu now offers Campus Championship: three fictional opponents, Nila (Easy opening bout), Rohan (Normal semifinal), and Vale (Hard final). Each uses the same best-of-three simulation and normal stamina/damage rules. Winning a stage reveals the next opponent; a loss restarts the bracket from the opening bout. Progression grants duplicate-safe first training (three target hits then exit), first victory, first defense, first completed multiplayer match, and championship victory XP through the existing local save. No accounts or global leaderboard were added.

Manual check: Play Solo, go to the FIELD arena, press E at the trainer, choose Campus Championship. Win two rounds against Nila, select Next opponent, then repeat for Rohan and Vale. Confirm bracket labels advance, the final result says Campus Champion, X returns to exploration, and replaying the championship does not award the same milestone XP twice. Check a defeat restarts at the opening bout. This new tournament flow has automated logic coverage but has not yet received a user visual playtest. Championship opponents share the original avatar model and available animations; distinct mocap for their individual fighting styles is not provided.

The user subsequently confirmed the championship playtest. M6.6 source inspection found that the trainer's skinned avatar previously mounted during campus load even at the default spawn, far from the field. It now mounts only within 42 m or while a fight is active; the mat and target remain visible. This avoids one unnecessary distant skeleton and its draw work during ordinary exploration. The main Canvas is still reused; no combat renderer was added. The F2 panel now exposes renderer active/created/peak counts, context loss/restoration counts, and geometry/texture object counts for repeat-entry checks. These are object counts, not VRAM bytes. Neither single-client nor dual-client RTX 2050 memory and frame rates have been measured, and the WebGL context-loss cause is not confirmed resolved. Use the F2 diagnostics and OS dedicated GPU-memory counter to compare matched single and dual-client routes, arena entry/exit, menu re-entry, and context restoration. The original model, vehicles, materials and physics remain intact.

The M6.6 regression pass completed: 26/26 automated test files passed, including combat state, physics, solo rounds, championship rewards, Socket.IO fighting, and existing walking, vehicle, racing, communication and progression suites. Frontend and backend TypeScript checks and production builds passed. The production build retains the large Rapier chunk warning. These checks do not measure native VRAM or prove that repeated context restoration is leak-free.
