# Vehicle rider contact audit

## Confirmed causes

- The bicycle animation in `characterAnimator.ts` assumes a 0.9-scale avatar and fixed 37.4/38.8 cm leg segments. Rider render scale had subsequently been raised to 1.16. The pose math therefore aimed the feet at the old dimensions.
- GLB vehicle views placed riders with fixed render offsets (`[0, 0.05, -0.22]` for motorcycle and `[0, -0.035, -0.27]` for bicycle). Those offsets do not reference the actual pelvis or seat and do not adapt to avatar proportions.
- Arms and feet used pose angles plus small steering adjustments; they did not solve against handlebar, pedal or footpeg locations. The rider was parented to the vehicle visual group, so gross motion stayed synchronized, but contact could drift.
- The bicycle GLB contains seat, grip and pedal meshes. Its import is in centimeter-like units, rotated 180 degrees and scaled by 0.0095 in the view. Bounds were read from the actual GLB: seat spans y=75.4–86.6 and z=15.9–42.5 source units; grips span y=102.6–108.1. The resulting contact points are configured in vehicle-local meters in `vehicleContactRig.ts`.
- The Ducati and sports motorcycle GLBs have no named seat, grip or footpeg nodes. Their contact profiles are per-model estimates and need side/front/rear visual calibration. They are not established as exact contact measurements.
- The default avatar and models 1–3 contain `Hips`, arm/forearm/hand and upper-leg/leg/foot chains. The original and model 1 hips rest at y=0.967; model 3 hips rest at y=0.956. Differences in rest pose and limb lengths mean pose angles alone cannot guarantee contact.
- The Avaturn skeleton's **left** arm, hand and leg are on **positive X** when facing +Z. Initial contact profiles labeled negative-X grips and pedals as left, making hands and legs cross the body. All vehicle profiles now use the skeleton's actual side convention; automated checks assert the mapping.
- Endpoint-only leg IK could still bend knees into the frame or tank while feet reached the pedal or peg. Bicycle and motorcycle legs now use an outward knee pole for each side. Ankle targets sit above the pedal/peg center so the visible sole is less likely to sink into the vehicle.

## Current implementation

The rider now aligns its actual `Hips` bone with the vehicle seat anchor on each animation update, then applies bounded joint rotation toward model-specific hand and foot contacts. Limbs are never scaled. Pedal targets use the crank angle and opposing phase. These visual corrections do not change Rapier vehicle bodies, tire dynamics, seat ownership or network telemetry. The driver and traffic rider visuals share the GLB view; shared multiplayer passenger avatars still use the previous pose path.

The CarConcept and Camaro GLBs contain named seat and steering meshes. Their driver's visual avatar now uses separate cockpit contact profiles and is hidden for cockpit/bumper cameras. Seat cushion and pedal positions remain provisional, and the Jeep has no usable named cockpit meshes, so it has not been given a driver avatar yet.

The F2 **VEHICLE CONTACTS** toggle shows seat, hand and foot targets for rendered bicycle/motorcycle GLBs. The existing collider toggle can be used alongside it. Markers are absent in production builds.

The standard third-person camera now uses closer, speed-sensitive framing for bicycles and motorcycles. Existing Rapier camera obstruction handling is unchanged. The rider mesh scale was returned to 0.98 to avoid making a roughly 1.8 m person disproportionate to the imported bicycles and motorcycles; the contact solver handles seat placement instead of visual enlargement.

## Remaining verification and work

- Calibrate Ducati and sports bike contacts from visual front, rear and side checks. The current numerical profiles are preliminary.
- Calibrate car seat cushions and pedals visually; add a Jeep profile, mount/dismount animation, shared passenger IK, leg joint limits, hand orientation and stationary foot-down pose.
- Verify rider clipping, pedal phase, steering grip and avatar fit for male and female GLBs in gameplay. No screenshot was attached in the current request, and browser visual testing was not performed.
- Measure native GPU memory, FPS and context stability on the target RTX 2050 before accepting performance or completion.
