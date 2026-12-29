import * as THREE from 'three';

export interface WheelPivotRig {
  steerYUp: THREE.Group[];
  spinX: THREE.Group[];
  flSteer?: THREE.Group;
  frSteer?: THREE.Group;
  flSpin?: THREE.Group;
  frSpin?: THREE.Group;
  rlSpin?: THREE.Group;
  rrSpin?: THREE.Group;
  flSusp?: THREE.Group;
  frSusp?: THREE.Group;
  rlSusp?: THREE.Group;
  rrSusp?: THREE.Group;
  pedalCrank?: THREE.Group;
  pedalLSpindle?: THREE.Group;
  pedalRSpindle?: THREE.Group;
  steeringWheel?: THREE.Group;
  disposables: THREE.BufferGeometry[];
}

/**
 * Computes the center of a node's descendants in `root` local space.
 */
function getWorldBoxInRoot(root: THREE.Object3D, objects: THREE.Object3D[]): THREE.Box3 {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const v = new THREE.Vector3();

  for (const obj of objects) {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox;
      if (!b) return;
      const mat = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
      // Transform 8 corners of geometry bbox into root local space
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            v.set(
              ix ? b.max.x : b.min.x,
              iy ? b.max.y : b.min.y,
              iz ? b.max.z : b.min.z
            ).applyMatrix4(mat);
            tmpBox.expandByPoint(v);
          }
        }
      }
      box.union(tmpBox);
      tmpBox.makeEmpty();
    });
  }
  return box;
}

/**
 * Wraps existing object(s) in root-aligned steer/spin/suspension pivots centered at their true axle.
 */
function wrapObjectsIntoPivot(
  root: THREE.Object3D,
  objects: THREE.Object3D[],
  withSteer: boolean
): { susp?: THREE.Group; steer?: THREE.Group; spin?: THREE.Group } {
  const valid = objects.filter(Boolean);
  if (valid.length === 0) return {};

  const box = getWorldBoxInRoot(root, valid);
  if (box.isEmpty()) return {};
  const center = box.getCenter(new THREE.Vector3());

  const susp = new THREE.Group();
  susp.position.copy(center);
  root.add(susp);

  let parent: THREE.Group = susp;
  let steer: THREE.Group | undefined;
  if (withSteer) {
    steer = new THREE.Group();
    susp.add(steer);
    parent = steer;
  }

  const spin = new THREE.Group();
  parent.add(spin);

  root.updateMatrixWorld(true);
  for (const obj of valid) {
    spin.attach(obj);
  }
  return { susp, steer, spin };
}

/**
 * Splits merged multi-wheel static meshes by triangle centroid in `root` space
 * into independent axle-centered spin/steer groups.
 */
function splitMergedMeshByBuckets(
  root: THREE.Object3D,
  mesh: THREE.Mesh,
  buckets: { key: string; match: (cx: number, cy: number, cz: number) => boolean }[],
  disposables: THREE.BufferGeometry[]
): Record<string, THREE.Mesh> {
  const srcGeo = mesh.geometry;
  const nonIdx = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo;
  const posAttr = nonIdx.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = nonIdx.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = nonIdx.getAttribute('uv') as THREE.BufferAttribute | undefined;

  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const toRoot = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
  const normalMat = new THREE.Matrix3().getNormalMatrix(toRoot);

  const bucketPos: Record<string, number[]> = {};
  const bucketNorm: Record<string, number[]> = {};
  const bucketUv: Record<string, number[]> = {};
  for (const b of buckets) {
    bucketPos[b.key] = [];
    bucketNorm[b.key] = [];
    bucketUv[b.key] = [];
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i + 2 < posAttr.count; i += 3) {
    a.fromBufferAttribute(posAttr, i).applyMatrix4(toRoot);
    b.fromBufferAttribute(posAttr, i + 1).applyMatrix4(toRoot);
    c.fromBufferAttribute(posAttr, i + 2).applyMatrix4(toRoot);
    const cx = (a.x + b.x + c.x) / 3;
    const cy = (a.y + b.y + c.y) / 3;
    const cz = (a.z + b.z + c.z) / 3;

    const target = buckets.find((bk) => bk.match(cx, cy, cz));
    if (!target) continue;

    const arrP = bucketPos[target.key];
    arrP.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);

    if (normAttr) {
      const arrN = bucketNorm[target.key];
      for (let k = 0; k < 3; k++) {
        n.fromBufferAttribute(normAttr, i + k).applyMatrix3(normalMat).normalize();
        arrN.push(n.x, n.y, n.z);
      }
    }
    if (uvAttr) {
      const arrU = bucketUv[target.key];
      for (let k = 0; k < 3; k++) {
        arrU.push(uvAttr.getX(i + k), uvAttr.getY(i + k));
      }
    }
  }

  const out: Record<string, THREE.Mesh> = {};
  let anyExtracted = false;
  for (const bk of buckets) {
    const pArr = bucketPos[bk.key];
    if (pArr.length === 0) continue;
    anyExtracted = true;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
    if (bucketNorm[bk.key].length === pArr.length) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucketNorm[bk.key], 3));
    } else {
      geo.computeVertexNormals();
    }
    if (bucketUv[bk.key].length > 0) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucketUv[bk.key], 2));
    }
    disposables.push(geo);

    const newMesh = new THREE.Mesh(geo, mesh.material);
    newMesh.castShadow = mesh.castShadow;
    newMesh.receiveShadow = mesh.receiveShadow;
    out[bk.key] = newMesh;
  }

  if (anyExtracted) {
    mesh.visible = false;
  }
  if (nonIdx !== srcGeo) {
    nonIdx.dispose();
  }
  return out;
}

export function buildCarWheelRig(cloned: THREE.Object3D, url: string): WheelPivotRig {
  const rig: WheelPivotRig = { steerYUp: [], spinX: [], disposables: [] };

  if (url.includes('camaro')) {
    const fl = wrapObjectsIntoPivot(
      cloned,
      [
        cloned.getObjectByName('che_camaroz28_79_lod0_wheel_rim_')!,
        cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_')!,
        cloned.getObjectByName('che_camaroz28_79_rotorlf_lod0_rotorLF_rotor_')!,
        cloned.getObjectByName('che_camaroz28_79_rotorlf_lod0_rotorLF_hub_')!,
      ],
      true
    );
    const fr = wrapObjectsIntoPivot(
      cloned,
      [
        cloned.getObjectByName('che_camaroz28_79_lod0_wheel_rim_002')!,
        cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_002')!,
        cloned.getObjectByName('che_camaroz28_79_rotorrf_lod0_rotorRF_rotor_')!,
        cloned.getObjectByName('che_camaroz28_79_rotorrf_lod0_rotorRF_hub_')!,
      ],
      true
    );
    const rl = wrapObjectsIntoPivot(
      cloned,
      [
        cloned.getObjectByName('che_camaroz28_79_lod0_wheel_rim_001')!,
        cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_001')!,
        cloned.getObjectByName('che_camaroz28_79_rotorlr_lod0_rotorLR_drum_')!,
      ],
      false
    );
    const rr = wrapObjectsIntoPivot(
      cloned,
      [
        cloned.getObjectByName('che_camaroz28_79_lod0_wheel_rim_003')!,
        cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_003')!,
        cloned.getObjectByName('che_camaroz28_79_rotorrr_lod0_rotorRR_drum_')!,
      ],
      false
    );
    rig.flSteer = fl.steer;
    rig.frSteer = fr.steer;
    rig.flSpin = fl.spin;
    rig.frSpin = fr.spin;
    rig.rlSpin = rl.spin;
    rig.rrSpin = rr.spin;
    rig.flSusp = fl.susp;
    rig.frSusp = fr.susp;
    rig.rlSusp = rl.susp;
    rig.rrSusp = rr.susp;

    // Group Camaro steering wheel meshes into a column-aligned pivot
    const swParts = [
      cloned.getObjectByName('che_camaroz28_79_cockpit_steering_wheel_bump_plastic__bump_plastic_0')!,
      cloned.getObjectByName('che_camaroz28_79_cockpit_steering_wheel_bump_plastic2__bump_plastic2_0')!,
      cloned.getObjectByName('che_camaroz28_79_cockpit_steering_wheel_plastic__plastic_0')!,
    ].filter(Boolean);
    if (swParts.length > 0) {
      const swBox = getWorldBoxInRoot(cloned, swParts);
      const swCenter = swBox.getCenter(new THREE.Vector3());
      const swPivot = new THREE.Group();
      swPivot.position.copy(swCenter);
      cloned.add(swPivot);
      cloned.updateMatrixWorld(true);
      for (const p of swParts) swPivot.attach(p);
      rig.steeringWheel = swPivot;
    }
    return rig;
  }

  if (url.includes('jeep_wrangler')) {
    const wheelParent = cloned.getObjectByName(
      'Mopar 77072585AA 17-inch Bead-Lock Wheel, Lights Out Black_72'
    );
    if (wheelParent) {
      const bucketMeshes: Record<string, THREE.Mesh[]> = { fl: [], fr: [], rl: [], rr: [] };
      const buckets = [
        { key: 'fl', match: (cx: number, _cy: number, cz: number) => cx > 0.25 && cz > 0.4 },
        { key: 'fr', match: (cx: number, _cy: number, cz: number) => cx < -0.25 && cz > 0.4 },
        { key: 'rl', match: (cx: number, _cy: number, cz: number) => cx > 0.25 && cz < -0.4 && cz > -1.75 },
        { key: 'rr', match: (cx: number, _cy: number, cz: number) => cx < -0.25 && cz < -0.4 && cz > -1.75 },
      ];
      const spareKeep: THREE.Mesh[] = [];
      wheelParent.traverse((child) => {
        const m = child as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        const split = splitMergedMeshByBuckets(
          cloned,
          m,
          [...buckets, { key: 'spare', match: (_cx, _cy, cz) => cz <= -1.75 }],
          rig.disposables
        );
        for (const k of ['fl', 'fr', 'rl', 'rr'] as const) {
          if (split[k]) bucketMeshes[k].push(split[k]);
        }
        if (split.spare) spareKeep.push(split.spare);
      });
      for (const sp of spareKeep) cloned.add(sp);
      for (const [k, list] of Object.entries(bucketMeshes)) {
        if (list.length === 0) continue;
        const container = new THREE.Group();
        list.forEach((m) => container.add(m));
        cloned.add(container);
        const w = wrapObjectsIntoPivot(cloned, [container], k === 'fl' || k === 'fr');
        if (k === 'fl') { rig.flSteer = w.steer; rig.flSpin = w.spin; rig.flSusp = w.susp; }
        if (k === 'fr') { rig.frSteer = w.steer; rig.frSpin = w.spin; rig.frSusp = w.susp; }
        if (k === 'rl') { rig.rlSpin = w.spin; rig.rlSusp = w.susp; }
        if (k === 'rr') { rig.rrSpin = w.spin; rig.rrSusp = w.susp; }
      }
    }
    return rig;
  }

  // Default: CarConcept / sports_car.glb
  const fl = wrapObjectsIntoPivot(cloned, [cloned.getObjectByName('WheelFrontL')!], true);
  const fr = wrapObjectsIntoPivot(cloned, [cloned.getObjectByName('WheelFrontR')!], true);
  const rl = wrapObjectsIntoPivot(cloned, [cloned.getObjectByName('WheelRearL')!], false);
  const rr = wrapObjectsIntoPivot(cloned, [cloned.getObjectByName('WheelRearR')!], false);
  rig.flSteer = fl.steer;
  rig.frSteer = fr.steer;
  rig.flSpin = fl.spin;
  rig.frSpin = fr.spin;
  rig.rlSpin = rl.spin;
  rig.rrSpin = rr.spin;
  rig.flSusp = fl.susp;
  rig.frSusp = fr.susp;
  rig.rlSusp = rl.susp;
  rig.rrSusp = rr.susp;

  // Group CarConcept steering wheel / handles into a column-aligned pivot
  const swParts = [
    'InteriorSteeringWheel01',
    'InteriorSteeringWheel02',
    'InteriorSteeringWheel03',
    'InteriorSteeringWheel04',
    'InteriorSteeringEmblem',
    'InteriorSteeringHandleL',
    'InteriorSteeringHandleR',
  ]
    .map((n) => cloned.getObjectByName(n))
    .filter((o): o is THREE.Object3D => Boolean(o));
  if (swParts.length > 0) {
    const swCenter = getWorldBoxInRoot(cloned, [swParts[0]]).getCenter(new THREE.Vector3());
    const swPivot = new THREE.Group();
    swPivot.position.copy(swCenter);
    cloned.add(swPivot);
    cloned.updateMatrixWorld(true);
    for (const p of swParts) swPivot.attach(p);
    rig.steeringWheel = swPivot;
  }
  return rig;
}

export function buildBicycleWheelRig(cloned: THREE.Object3D): WheelPivotRig {
  const rig: WheelPivotRig = { steerYUp: [], spinX: [], disposables: [] };
  cloned.updateMatrixWorld(true);

  const frontMeshes: THREE.Object3D[] = [];
  const rearMeshes: THREE.Object3D[] = [];
  const steerMeshes: THREE.Object3D[] = [];
  const crankMeshes: THREE.Object3D[] = [];
  const pedalLMeshes: THREE.Object3D[] = [];
  const pedalRMeshes: THREE.Object3D[] = [];

  const tireBoxes: { front?: THREE.Box3; rear?: THREE.Box3; sprocket?: THREE.Box3 } = {};

  cloned.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const nm = (m.name + ' ' + (m.parent?.name ?? '')).toLowerCase();

    // Crankset, crank arms, sprocket & pedals
    if (nm.includes('pedal') || nm.includes('sproket')) {
      if (nm.includes('sproket')) {
        tireBoxes.sprocket = getWorldBoxInRoot(cloned, [m]);
        crankMeshes.push(m);
      } else if (nm.includes('arm') || nm.includes('big_screw')) {
        crankMeshes.push(m);
      } else if (nm.includes('l_pedal2') || nm.includes('nut5') || nm.includes('screw2')) {
        pedalRMeshes.push(m);
      } else {
        pedalLMeshes.push(m);
      }
      return;
    }

    // Steering assembly: fork, stem, handlebars, grips, front fender & cup holder
    if (
      nm.includes('handle') ||
      nm.includes('grip') ||
      nm.includes('front_fender') ||
      nm.includes('cup') ||
      nm.includes('polysurface128') ||
      nm.includes('polysurface126') ||
      nm.includes('polysurface122') ||
      nm.includes('polysurface123') ||
      nm.includes('polysurface129') ||
      nm.includes('polysurface130') ||
      nm.includes('polysurface40') ||
      nm.includes('polysurface41') ||
      nm.includes('l_fender_nut1') ||
      nm.includes('l_front_tire_washer_2') ||
      nm.includes('l_front_tire_nut3') ||
      nm.includes('r_fender_bolt2')
    ) {
      steerMeshes.push(m);
      return;
    }

    // Exclude static frame, fenders, chain, kickstand, seat & reflectors from wheels
    if (
      nm.includes('fender') ||
      nm.includes('chain') ||
      nm.includes('kickstand') ||
      nm.includes('seat') ||
      nm.includes('reflector') ||
      nm.includes('huffy') ||
      nm.includes('polysurface127')
    ) {
      return;
    }

    // Separate wheels strictly by geometric Z coordinate (Huffy GLB has duplicated "front" names at +Z rear!)
    const box = getWorldBoxInRoot(cloned, [m]);
    const c = box.getCenter(new THREE.Vector3());
    if (c.y < 60 && c.z < -26) {
      frontMeshes.push(m);
      if (nm.includes('fronttire_lo') && !nm.includes('spoke')) tireBoxes.front = box;
    } else if (c.y < 60 && c.z > 26) {
      rearMeshes.push(m);
      if (nm.includes('backtire_lo') && !nm.includes('spoke')) tireBoxes.rear = box;
    }
  });

  // 1. Rear wheel pivot at exact BackTire_Lo center
  if (rearMeshes.length > 0) {
    const rCenter = tireBoxes.rear
      ? tireBoxes.rear.getCenter(new THREE.Vector3())
      : getWorldBoxInRoot(cloned, rearMeshes).getCenter(new THREE.Vector3());
    const rearSpin = new THREE.Group();
    rearSpin.position.set(0, rCenter.y, rCenter.z);
    cloned.add(rearSpin);
    cloned.updateMatrixWorld(true);
    for (const m of rearMeshes) rearSpin.attach(m);
    rig.rlSpin = rearSpin;
  }

  // 2. Head-tube steering pivot (turns fork, handlebars, front fender & front wheel together)
  const steerHeadPivot = new THREE.Group();
  steerHeadPivot.position.set(0, 72, -31.5);
  cloned.add(steerHeadPivot);
  cloned.updateMatrixWorld(true);
  for (const sm of steerMeshes) steerHeadPivot.attach(sm);
  rig.flSteer = steerHeadPivot;

  // 3. Front wheel spin pivot at exact FrontTire_Lo center, parented under steering head tube
  if (frontMeshes.length > 0) {
    const fCenter = tireBoxes.front
      ? tireBoxes.front.getCenter(new THREE.Vector3())
      : getWorldBoxInRoot(cloned, frontMeshes).getCenter(new THREE.Vector3());
    const frontSpin = new THREE.Group();
    frontSpin.position.set(0, fCenter.y, fCenter.z);
    cloned.add(frontSpin);
    cloned.updateMatrixWorld(true);
    for (const m of frontMeshes) frontSpin.attach(m);
    steerHeadPivot.attach(frontSpin);
    rig.flSpin = frontSpin;
  }

  // 4. Bottom-bracket crankset pivot with level-stabilized pedal spindles
  const crankMeshesAll = [...crankMeshes, ...pedalLMeshes, ...pedalRMeshes];
  if (crankMeshesAll.length > 0) {
    const bbCenter = tireBoxes.sprocket
      ? tireBoxes.sprocket.getCenter(new THREE.Vector3())
      : new THREE.Vector3(0, 27.1, 8.5);
    const crankPivot = new THREE.Group();
    crankPivot.position.set(0, bbCenter.y, bbCenter.z);
    cloned.add(crankPivot);
    cloned.updateMatrixWorld(true);
    for (const m of crankMeshes) crankPivot.attach(m);

    if (pedalLMeshes.length > 0) {
      const pLBox = getWorldBoxInRoot(cloned, pedalLMeshes);
      const pLCenter = pLBox.getCenter(new THREE.Vector3());
      const pLPivot = new THREE.Group();
      pLPivot.position.copy(pLCenter);
      cloned.add(pLPivot);
      cloned.updateMatrixWorld(true);
      for (const m of pedalLMeshes) pLPivot.attach(m);
      crankPivot.attach(pLPivot);
      rig.pedalLSpindle = pLPivot;
    }

    if (pedalRMeshes.length > 0) {
      const pRBox = getWorldBoxInRoot(cloned, pedalRMeshes);
      const pRCenter = pRBox.getCenter(new THREE.Vector3());
      const pRPivot = new THREE.Group();
      pRPivot.position.copy(pRCenter);
      cloned.add(pRPivot);
      cloned.updateMatrixWorld(true);
      for (const m of pedalRMeshes) pRPivot.attach(m);
      crankPivot.attach(pRPivot);
      rig.pedalRSpindle = pRPivot;
    }

    rig.pedalCrank = crankPivot;
  }

  return rig;
}

export function buildSportsBikeWheelRig(cloned: THREE.Object3D): WheelPivotRig {
  const rig: WheelPivotRig = { steerYUp: [], spinX: [], disposables: [] };
  const frontParts: THREE.Mesh[] = [];
  const rearParts: THREE.Mesh[] = [];

  cloned.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    if (!m.name.includes('tire_sw') && !m.name.includes('brakes')) return;
    const split = splitMergedMeshByBuckets(
      cloned,
      m,
      [
        { key: 'front', match: (_cx, _cy, cz) => cz > 0.2 },
        { key: 'rear', match: (_cx, _cy, cz) => cz < -0.2 },
        { key: 'mid', match: (_cx, _cy, cz) => cz >= -0.2 && cz <= 0.2 },
      ],
      rig.disposables
    );
    if (split.front) frontParts.push(split.front);
    if (split.rear) rearParts.push(split.rear);
    if (split.mid) cloned.add(split.mid);
  });

  if (frontParts.length > 0) {
    const fg = new THREE.Group();
    frontParts.forEach((p) => fg.add(p));
    cloned.add(fg);
    const f = wrapObjectsIntoPivot(cloned, [fg], true);
    rig.flSteer = f.steer;
    rig.flSpin = f.spin;
  }
  if (rearParts.length > 0) {
    const rg = new THREE.Group();
    rearParts.forEach((p) => rg.add(p));
    cloned.add(rg);
    const r = wrapObjectsIntoPivot(cloned, [rg], false);
    rig.rlSpin = r.spin;
  }

  return rig;
}
