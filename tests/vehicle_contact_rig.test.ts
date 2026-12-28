import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pedalContact, solveLegContact, solveLimbContact, VEHICLE_CONTACT_RIGS } from '../src/vehicles/vehicleContactRig';

const bike = VEHICLE_CONTACT_RIGS.huffy;
for (const [name, rig] of Object.entries(VEHICLE_CONTACT_RIGS)) {
  // Avaturn's LeftHand and LeftFoot rest on +X, RightHand and RightFoot on -X.
  assert.ok(rig.leftGrip[0] > rig.rightGrip[0], `${name}: grip sides reversed`);
  assert.ok(rig.leftFoot[0] > rig.rightFoot[0], `${name}: foot sides reversed`);
}
const left = new THREE.Vector3();
const right = new THREE.Vector3();
pedalContact(bike, 'left', 0, left);
pedalContact(bike, 'right', 0, right);
assert.equal(left.y, right.y);
assert.ok(Math.abs(left.z - right.z - 2 * bike.crank!.radius) < 1e-9);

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
