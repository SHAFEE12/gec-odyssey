import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  computeSteeredGripLocal,
  getCalibratedVehicleRig,
  pedalContact,
  resetVehicleRigCalibrationOverrides,
  setVehicleRigCalibrationOverride,
  solveLegContact,
  solveLimbContact,
  VEHICLE_CONTACT_RIGS,
  VehicleRigKey,
} from '../src/vehicles/vehicleContactRig';
import {
  alignPelvisToSeat,
  getAvatarSkeletonProfile,
  solveFootContactIK,
  solveHandGripIK,
} from '../src/character/ikSolver';
import {
  applyCharacterPoseToBoneRig,
  buildAvatarBoneRig,
  createPoseScratch,
} from '../src/character/avatarPoseSolver';
import { computeCharacterPose, createNeutralPose } from '../src/character/characterAnimator';
import {
  createVehicleMotionSample,
  createVehicleRiderRuntime,
  stepVehicleRiderStateMachine,
} from '../src/vehicles/vehicleAnimationStateMachine';

// 1. Validate contact symmetry & crank kinematics across all 6 calibrated vehicles
const bike = VEHICLE_CONTACT_RIGS.huffy;
for (const [name, rig] of Object.entries(VEHICLE_CONTACT_RIGS)) {
  // Avaturn's LeftHand and LeftFoot rest on +X, RightHand and RightFoot on -X.
  assert.ok(rig.leftGrip[0] > rig.rightGrip[0], `${name}: grip sides reversed`);
  assert.ok(rig.leftFoot[0] > rig.rightFoot[0], `${name}: foot sides reversed`);
  assert.ok(rig.posture, `${name}: missing posture profile`);
  assert.ok(rig.steeringAxis, `${name}: missing steeringAxis profile`);
}
const left = new THREE.Vector3();
const right = new THREE.Vector3();
pedalContact(bike, 'left', 0, left);
pedalContact(bike, 'right', 0, right);
assert.equal(left.y, right.y);
assert.ok(Math.abs(left.z - right.z - 2 * bike.crank!.radius) < 1e-9);

// 2. Legacy synthetic limb/leg IK contract (no bone stretching, outward knee pole)
const root = new THREE.Group();
const upper = new THREE.Bone(); upper.name = 'Upper';
const lower = new THREE.Bone(); lower.name = 'Lower'; lower.position.y = 1;
const hand = new THREE.Bone(); hand.name = 'Hand'; hand.position.y = 1;
root.add(upper); upper.add(lower); lower.add(hand);
root.updateWorldMatrix(true, true);
const target = new THREE.Vector3(0.35, 1.8, 0);
const initialError = hand.getWorldPosition(new THREE.Vector3()).distanceTo(target);
const finalError = solveLimbContact(root, 'Upper', 'Lower', 'Hand', target);
assert.ok(finalError < initialError, `IK failed to improve contact: ${initialError} -> ${finalError}`);
assert.equal(upper.scale.length(), Math.sqrt(3), 'IK must not stretch upper bone');
assert.equal(lower.scale.length(), Math.sqrt(3), 'IK must not stretch lower bone');

const legRoot = new THREE.Group();
const thigh = new THREE.Bone(); thigh.name = 'LeftUpLeg';
const shin = new THREE.Bone(); shin.name = 'LeftLeg'; shin.position.y = -0.45;
const foot = new THREE.Bone(); foot.name = 'LeftFoot'; foot.position.y = -0.45;
legRoot.add(thigh); thigh.add(shin); shin.add(foot);
const footTarget = new THREE.Vector3(0.17, -0.62, 0.08);
const outwardPole = new THREE.Vector3(0.6, -0.35, 0.1);
const before = foot.getWorldPosition(new THREE.Vector3()).distanceTo(footTarget);
const after = solveLegContact(legRoot, 'left', footTarget, outwardPole);
assert.ok(after < before, 'Foot should approach its contact');
assert.ok(shin.getWorldPosition(new THREE.Vector3()).x > 0.12, 'Left knee must bend outside the frame');
const rightRoot = new THREE.Group();
const rightThigh = new THREE.Bone(); rightThigh.name = 'RightUpLeg';
const rightShin = new THREE.Bone(); rightShin.name = 'RightLeg'; rightShin.position.y = -0.45;
const rightFoot = new THREE.Bone(); rightFoot.name = 'RightFoot'; rightFoot.position.y = -0.45;
rightRoot.add(rightThigh); rightThigh.add(rightShin); rightShin.add(rightFoot);
solveLegContact(rightRoot, 'right', new THREE.Vector3(-0.17, -0.62, 0.08), new THREE.Vector3(-0.6, -0.35, 0.1));
assert.ok(rightShin.getWorldPosition(new THREE.Vector3()).x < -0.12, 'Right knee must bend outside the frame');

// 3. Vehicle Animation State Machine transitions (moto, bicycle, car)
{
  const motoMotion = createVehicleMotionSample('motorcycle');
  const rt = createVehicleRiderRuntime();
  for (let i = 0; i < 30; i++) {
    stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, i * 0.03, 0.03);
  }
  assert.equal(rt.state, 'STATIONARY_RIDING');
  assert.ok(rt.footDownBlend > 0.85, 'Stationary motorcycle must plant left foot down');

  motoMotion.speedMs = 15;
  motoMotion.throttleLoad = 0.8;
  for (let i = 0; i < 30; i++) {
    stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, 1 + i * 0.03, 0.03);
  }
  assert.equal(rt.state, 'ACCELERATING');
  assert.ok(rt.footDownBlend < 0.15, 'Moving motorcycle must lift foot back onto peg');

  motoMotion.steerAngle = 0.3;
  stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, 2.0, 0.03);
  assert.equal(rt.state, 'TURNING_LEFT');

  motoMotion.isBraking = true;
  motoMotion.throttleLoad = 0;
  stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, 2.1, 0.03);
  assert.equal(rt.state, 'BRAKING');

  motoMotion.isBraking = false;
  motoMotion.isReversing = true;
  motoMotion.speedMs = -1.2;
  stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, 2.2, 0.03);
  assert.equal(rt.state, 'REVERSING');

  motoMotion.disabledTimer = 1.0;
  stepVehicleRiderStateMachine(rt, VEHICLE_CONTACT_RIGS.xdiavel, motoMotion, 2.3, 0.03);
  assert.equal(rt.state, 'FALLING_AND_RECOVERY');

  // Bicycle standing pedaling & coasting
  const bikeMotion = createVehicleMotionSample('bicycle');
  const bikeRt = createVehicleRiderRuntime();
  bikeRt.mountProgress = 1;
  bikeMotion.speedMs = 2.5;
  bikeMotion.isPedaling = true;
  bikeMotion.throttleLoad = 1.0;
  for (let i = 0; i < 30; i++) {
    stepVehicleRiderStateMachine(bikeRt, VEHICLE_CONTACT_RIGS.huffy, bikeMotion, i * 0.03, 0.03);
  }
  assert.ok(bikeRt.standingPedalBlend > 0.5, 'Hard bicycle acceleration engages standing pedaling');
  bikeMotion.isPedaling = false;
  bikeMotion.throttleLoad = 0;
  for (let i = 0; i < 30; i++) {
    stepVehicleRiderStateMachine(bikeRt, VEHICLE_CONTACT_RIGS.huffy, bikeMotion, 1 + i * 0.03, 0.03);
  }
  assert.equal(bikeRt.state, 'COASTING');
  assert.ok(bikeRt.coastBlend > 0.5);
}
console.log('PASS: Vehicle animation state machine transitions verified');

// 4. Calibration override & reset API
{
  const orig = getCalibratedVehicleRig('xdiavel');
  setVehicleRigCalibrationOverride('xdiavel', { ...orig, kneeOutset: 0.33 });
  assert.equal(getCalibratedVehicleRig('xdiavel').kneeOutset, 0.33);
  resetVehicleRigCalibrationOverrides('xdiavel');
  assert.equal(getCalibratedVehicleRig('xdiavel').kneeOutset, orig.kneeOutset);
}
console.log('PASS: Vehicle calibration override API verified');

// 5. Full GLB retargeting & analytical 2-bone IK verification across male & female avatars on all 6 vehicles
async function verifyRealAvatarsOnVehicles(): Promise<void> {
  (globalThis as Record<string, unknown>).self = globalThis;
  (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
    width: 1,
    height: 1,
    close() {},
  });

  const loader = new GLTFLoader();
  const avatarFiles = [
    'model.glb',       // 54-joint male (1.85m)
    'model (2).glb',   // 54-joint tall male (1.91m)
    'model (3).glb',   // 52-joint static female (1.80m)
    'model (12).glb',  // 54-joint dynamic female (1.79m)
  ];
  const rigKeys: VehicleRigKey[] = ['xdiavel', 'sports', 'huffy', 'conceptCar', 'camaro', 'jeep'];

  const pose = createNeutralPose();
  const scratch = createPoseScratch();

  for (const avFile of avatarFiles) {
    const buf = fs.readFileSync(path.resolve('public/assets/models', avFile));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) =>
      loader.parse(ab, '', resolve, reject)
    );

    for (const rk of rigKeys) {
      const rig = VEHICLE_CONTACT_RIGS[rk];
      const frame = new THREE.Group();
      const avatarClone = SkeletonUtils.clone(gltf.scene);
      avatarClone.scale.set(0.98, 0.98, 0.98);
      frame.add(avatarClone);
      frame.updateMatrixWorld(true);

      const boneRig = buildAvatarBoneRig(avatarClone);
      const profile = getAvatarSkeletonProfile(avatarClone);
      assert.ok(profile.isComplete, `${avFile}: incomplete skeleton profile`);

      const mode = rk === 'huffy' ? 'ride_bike' : rk === 'xdiavel' || rk === 'sports' ? 'ride_moto' : 'drive_car';
      computeCharacterPose(mode, 0.6, pose);
      pose.torsoPitch = rig.posture!.torsoPitch;
      pose.headPitch = rig.posture!.headPitch;
      pose.torsoYaw = mode === 'ride_moto' || mode === 'ride_bike' ? 0.2 * 0.24 : 0;
      applyCharacterPoseToBoneRig(boneRig, pose, scratch);

      const seatWorld = new THREE.Vector3(...rig.seat);
      alignPelvisToSeat(avatarClone, profile, seatWorld, rig.posture!.pelvisClearanceY, 1.0);

      // Guard car roof clearance
      if (rig.posture?.cabinMaxHeadY && profile.head) {
        const hw = profile.head.getWorldPosition(new THREE.Vector3());
        if (hw.y + 0.15 > rig.posture.cabinMaxHeadY) {
          seatWorld.y -= hw.y + 0.15 - rig.posture.cabinMaxHeadY;
          alignPelvisToSeat(avatarClone, profile, seatWorld, rig.posture.pelvisClearanceY, 1.0);
        }
        const hwAfter = profile.head.getWorldPosition(new THREE.Vector3());
        assert.ok(
          hwAfter.y + 0.15 <= rig.posture.cabinMaxHeadY + 0.01,
          `${avFile} on ${rk}: head (${(hwAfter.y + 0.15).toFixed(3)}) clips roof (${rig.posture.cabinMaxHeadY})`
        );
      }

      // Solve hands with steered grips
      for (const side of ['left', 'right'] as const) {
        const sign = side === 'left' ? 1 : -1;
        const gripWorld = computeSteeredGripLocal(rig, side, 0.2, new THREE.Vector3());
        const arm = side === 'left' ? profile.leftArm! : profile.rightArm!;
        const shPos = arm.upper.getWorldPosition(new THREE.Vector3());
        const elbowPole = new THREE.Vector3(
          shPos.x + sign * rig.posture!.elbowOutset,
          shPos.y - 0.28,
          shPos.z - 0.18
        );
        const handErr = solveHandGripIK(
          profile,
          side,
          gripWorld,
          new THREE.Vector3(0, 0, 1),
          elbowPole,
          0.75,
          1.0
        );
        assert.ok(
          handErr < 0.09,
          `${avFile} on ${rk} ${side} hand missed grip (err=${handErr.toFixed(3)}m)`
        );
        // Ensure zero bone stretching
        assert.ok(Math.abs(arm.upper.scale.x - 1) < 1e-4 && Math.abs(arm.lower.scale.x - 1) < 1e-4);
      }

      // Solve feet onto pegs / pedals
      for (const side of ['left', 'right'] as const) {
        const sign = side === 'left' ? 1 : -1;
        const footTar =
          rk === 'huffy'
            ? pedalContact(rig, side, 0.5, new THREE.Vector3())
            : new THREE.Vector3(...(side === 'left' ? rig.leftFoot : rig.rightFoot));
        const kneePole = new THREE.Vector3(
          seatWorld.x + sign * (rig.kneeOutset ?? 0.2),
          seatWorld.y + 0.06,
          seatWorld.z + (footTar.z - seatWorld.z) * 0.65 + 0.25
        );
        const footErr = solveFootContactIK(
          profile,
          side,
          footTar,
          kneePole,
          new THREE.Vector3(0, 0, 1),
          0.065,
          0.044,
          1.0
        );
        assert.ok(
          footErr < 0.11,
          `${avFile} on ${rk} ${side} foot missed contact (err=${footErr.toFixed(3)}m)`
        );
        const leg = side === 'left' ? profile.leftLeg! : profile.rightLeg!;
        const kneePos = leg.lower.getWorldPosition(new THREE.Vector3());
        if (rk === 'xdiavel' || rk === 'sports' || rk === 'huffy') {
          assert.ok(
            kneePos.x * sign > 0.08,
            `${avFile} on ${rk} ${side} knee collapsed inward (x=${kneePos.x.toFixed(3)})`
          );
        }
      }
    }
  }
  console.log('PASS: Male & female avatars (52 & 54 joints) verified on all 6 vehicles with 2-bone IK & roof guards');
}

await verifyRealAvatarsOnVehicles();
