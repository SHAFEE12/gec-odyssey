/**
 * Offline Asset & LOD Pipeline (Phase 11):
 * Builds lightweight, draw-ready vehicle GLBs in public/assets/models/lod/
 * while keeping original raw GLB files completely unmodified.
 *
 * Strategy:
 * - Preserves exact node hierarchy, transforms, node names, materials, images & samplers
 *   so wheel/steer/crank rigging & anchor calibrations remain 1:1 identical.
 * - Uses hybrid Three.js SimplifyModifier (for meshes <= 18k tris) and attribute-preserving
 *   spatial vertex clustering (for > 18k CAD/subdiv meshes like Huffy 1.56M / Sports Bike 641k).
 * - Packs compact tightly aligned BIN chunks & valid 4-byte padded GLB headers.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const JOBS = [
  {
    src: 'public/assets/models/huffy_del_lusso.glb',
    dst: 'public/assets/models/lod/huffy_del_lusso.glb',
    clusterThreshold: 1200,
    divsHuge: 26,
    divsMed: 20,
    maxTrisPerMesh: 1200,
    ratioMed: 0.14,
  },
  {
    src: 'public/assets/models/sports_bike.glb',
    dst: 'public/assets/models/lod/sports_bike.glb',
    clusterThreshold: 12000,
    divsHuge: 34,
    divsMed: 44,
    maxTrisPerMesh: 3500,
    ratioMed: 0.25,
  },
  {
    src: 'public/assets/models/jeep_wrangler_sport_s_1941_2025.glb',
    dst: 'public/assets/models/lod/jeep_wrangler.glb',
    clusterThreshold: 12000,
    divsHuge: 34,
    divsMed: 44,
    maxTrisPerMesh: 3500,
    ratioMed: 0.42,
  },
  {
    src: 'public/assets/models/vehicles/sports_car.glb',
    dst: 'public/assets/models/lod/sports_car.glb',
    clusterThreshold: 12000,
    divsHuge: 34,
    divsMed: 44,
    maxTrisPerMesh: 3500,
    ratioMed: 0.45,
  },
  {
    src: 'public/assets/models/1979_chevrolet_camaro_z28.glb',
    dst: 'public/assets/models/lod/camaro_z28.glb',
    clusterThreshold: 12000,
    divsHuge: 34,
    divsMed: 44,
    maxTrisPerMesh: 3500,
    ratioMed: 0.65,
  },
];

const simplifyModifier = new SimplifyModifier();

function readAccessorTyped(json, bin, accessorIdx) {
  const acc = json.accessors[accessorIdx];
  const bv = json.bufferViews[acc.bufferView];
  const stride = bv.byteStride || 0;
  const numComps =
    acc.type === 'SCALAR' ? 1 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC3' ? 3 : 4;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);

  let ArrayCtor = Float32Array;
  let bytesPerComp = 4;
  if (acc.componentType === 5120) { ArrayCtor = Int8Array; bytesPerComp = 1; }
  else if (acc.componentType === 5121) { ArrayCtor = Uint8Array; bytesPerComp = 1; }
  else if (acc.componentType === 5122) { ArrayCtor = Int16Array; bytesPerComp = 2; }
  else if (acc.componentType === 5123) { ArrayCtor = Uint16Array; bytesPerComp = 2; }
  else if (acc.componentType === 5125) { ArrayCtor = Uint32Array; bytesPerComp = 4; }
  else if (acc.componentType === 5126) { ArrayCtor = Float32Array; bytesPerComp = 4; }

  const out = new Float32Array(acc.count * numComps);
  const effectiveStride = stride > 0 ? stride : numComps * bytesPerComp;
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);

  for (let i = 0; i < acc.count; i++) {
    const row = baseOffset + i * effectiveStride;
    for (let c = 0; c < numComps; c++) {
      const off = row + c * bytesPerComp;
      let val = 0;
      if (acc.componentType === 5126) val = dv.getFloat32(off, true);
      else if (acc.componentType === 5125) val = dv.getUint32(off, true);
      else if (acc.componentType === 5123) val = dv.getUint16(off, true);
      else if (acc.componentType === 5121) val = dv.getUint8(off);
      else if (acc.componentType === 5122) val = dv.getInt16(off, true);
      else if (acc.componentType === 5120) val = dv.getInt8(off);
      if (acc.normalized && acc.componentType !== 5126) {
        if (acc.componentType === 5121) val /= 255;
        else if (acc.componentType === 5123) val /= 65535;
        else if (acc.componentType === 5120) val = Math.max(-1, val / 127);
        else if (acc.componentType === 5122) val = Math.max(-1, val / 32767);
      }
      out[i * numComps + c] = val;
    }
  }
  return { data: out, count: acc.count, numComps };
}

function readIndices(json, bin, accessorIdx, vertCount) {
  if (accessorIdx === undefined) {
    const arr = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i++) arr[i] = i;
    return arr;
  }
  const acc = json.accessors[accessorIdx];
  const bv = json.bufferViews[acc.bufferView];
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i++) {
    if (acc.componentType === 5125) out[i] = dv.getUint32(baseOffset + i * 4, true);
    else if (acc.componentType === 5123) out[i] = dv.getUint16(baseOffset + i * 2, true);
    else out[i] = dv.getUint8(baseOffset + i);
  }
  return out;
}

/**
 * Fast O(N) spatial vertex clustering preserving positions, normals, UVs and exact silhouettes.
 */
function clusterSimplify(pos, norm, uv, idx, gridDivs) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const vCount = pos.length / 3;
  for (let i = 0; i < vCount; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(1e-5, maxX - minX);
  const spanY = Math.max(1e-5, maxY - minY);
  const spanZ = Math.max(1e-5, maxZ - minZ);
  const maxSpan = Math.max(spanX, spanY, spanZ);
  const cell = maxSpan / gridDivs;

  const cellMap = new Map();
  const remap = new Uint32Array(vCount);
  const sumPos = [];
  const sumNorm = norm ? [] : null;
  const sumUv = uv ? [] : null;
  const counts = [];

  for (let i = 0; i < vCount; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const gx = Math.floor((x - minX) / cell);
    const gy = Math.floor((y - minY) / cell);
    const gz = Math.floor((z - minZ) / cell);
    const key = `${gx},${gy},${gz}`;
    let cid = cellMap.get(key);
    if (cid === undefined) {
      cid = counts.length;
      cellMap.set(key, cid);
      counts.push(0);
      sumPos.push(0, 0, 0);
      if (sumNorm) sumNorm.push(0, 0, 0);
      if (sumUv) sumUv.push(0, 0);
    }
    remap[i] = cid;
    counts[cid]++;
    sumPos[cid * 3] += x;
    sumPos[cid * 3 + 1] += y;
    sumPos[cid * 3 + 2] += z;
    if (sumNorm && norm) {
      sumNorm[cid * 3] += norm[i * 3];
      sumNorm[cid * 3 + 1] += norm[i * 3 + 1];
      sumNorm[cid * 3 + 2] += norm[i * 3 + 2];
    }
    if (sumUv && uv) {
      sumUv[cid * 2] += uv[i * 2];
      sumUv[cid * 2 + 1] += uv[i * 2 + 1];
    }
  }

  const outV = counts.length;
  const outPos = new Float32Array(outV * 3);
  const outNorm = sumNorm ? new Float32Array(outV * 3) : null;
  const outUv = sumUv ? new Float32Array(outV * 2) : null;
  for (let c = 0; c < outV; c++) {
    const inv = 1 / counts[c];
    outPos[c * 3] = sumPos[c * 3] * inv;
    outPos[c * 3 + 1] = sumPos[c * 3 + 1] * inv;
    outPos[c * 3 + 2] = sumPos[c * 3 + 2] * inv;
    if (outNorm && sumNorm) {
      const nx = sumNorm[c * 3], ny = sumNorm[c * 3 + 1], nz = sumNorm[c * 3 + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      outNorm[c * 3] = nx / len;
      outNorm[c * 3 + 1] = ny / len;
      outNorm[c * 3 + 2] = nz / len;
    }
    if (outUv && sumUv) {
      outUv[c * 2] = sumUv[c * 2] * inv;
      outUv[c * 2 + 1] = sumUv[c * 2 + 1] * inv;
    }
  }

  const triOut = [];
  const seen = new Set();
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = remap[idx[i]], b = remap[idx[i + 1]], c = remap[idx[i + 2]];
    if (a === b || b === c || a === c) continue;
    // Canonical undirected triple prevents overlapping double faces
    const min = Math.min(a, b, c), max = Math.max(a, b, c), mid = a + b + c - min - max;
    const tkey = `${min}_${mid}_${max}`;
    if (seen.has(tkey)) continue;
    seen.add(tkey);
    triOut.push(a, b, c);
  }

  return {
    pos: outPos,
    norm: outNorm,
    uv: outUv,
    idx: new Uint32Array(triOut),
  };
}

function processGlb(job) {
  const tStart = performance.now();
  const buf = fs.readFileSync(job.src);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const srcBin = buf.subarray(binOffset);

  // Extract raw image buffers intact so we rebuild a clean compact BIN chunk without dead vertex data
  const binChunks = [];
  let binCursor = 0;
  function appendBin(bytes) {
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    const start = binCursor;
    binChunks.push(bytes);
    if (pad > 0) binChunks.push(Buffer.alloc(pad));
    binCursor += bytes.byteLength + pad;
    return { byteOffset: start, byteLength: bytes.byteLength };
  }

  // Remap image bufferViews cleanly first
  const newBufferViews = [];
  const newAccessors = [];

  for (const im of json.images || []) {
    if (im.bufferView !== undefined) {
      const oldBv = json.bufferViews[im.bufferView];
      const off = oldBv.byteOffset || 0;
      const slice = srcBin.subarray(off, off + oldBv.byteLength);
      const added = appendBin(slice);
      im.bufferView = newBufferViews.length;
      newBufferViews.push({
        buffer: 0,
        byteOffset: added.byteOffset,
        byteLength: added.byteLength,
      });
    }
  }

  let origTris = 0;
  let newTris = 0;

  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const posRaw = readAccessorTyped(json, srcBin, prim.attributes.POSITION);
      const normRaw =
        prim.attributes.NORMAL !== undefined
          ? readAccessorTyped(json, srcBin, prim.attributes.NORMAL)
          : null;
      const uvRaw =
        prim.attributes.TEXCOORD_0 !== undefined
          ? readAccessorTyped(json, srcBin, prim.attributes.TEXCOORD_0)
          : null;
      const idxRaw = readIndices(json, srcBin, prim.indices, posRaw.count);

      const pTris = idxRaw.length / 3;
      origTris += pTris;

      let finalPos = posRaw.data;
      let finalNorm = normRaw ? normRaw.data : null;
      let finalUv = uvRaw ? uvRaw.data : null;
      let finalIdx = idxRaw;

      if (pTris > 240) {
        if (pTris > job.clusterThreshold) {
          // O(N) spatial vertex clustering first for dense CAD parts
          const divs = pTris > 50000 ? job.divsHuge : job.divsMed;
          const cl = clusterSimplify(finalPos, finalNorm, finalUv, finalIdx, divs);
          if (cl.idx.length >= 12) {
            finalPos = cl.pos;
            finalNorm = cl.norm;
            finalUv = cl.uv;
            finalIdx = cl.idx;
          }
        } else {
          // Exact quadratic decimation via Three.js SimplifyModifier
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(finalPos, 3));
          if (finalNorm) geo.setAttribute('normal', new THREE.BufferAttribute(finalNorm, 3));
          if (finalUv) geo.setAttribute('uv', new THREE.BufferAttribute(finalUv, 2));
          geo.setIndex(new THREE.BufferAttribute(finalIdx, 1));
          const welded = mergeVertices(geo, 1e-4);
          geo.dispose();
          const ratio = pTris > job.maxTrisPerMesh ? job.ratioMed : 0.55;
          const targetRemove = Math.floor(
            welded.attributes.position.count * Math.max(0.05, 1 - ratio)
          );
          if (targetRemove > 8 && welded.attributes.position.count - targetRemove >= 12) {
            const sim = simplifyModifier.modify(welded, targetRemove);
            const simIdx = sim.index ? sim.index.array : null;
            if (simIdx && simIdx.length >= 12) {
              finalPos = new Float32Array(sim.attributes.position.array);
              finalNorm = sim.attributes.normal
                ? new Float32Array(sim.attributes.normal.array)
                : null;
              finalUv = sim.attributes.uv ? new Float32Array(sim.attributes.uv.array) : null;
              finalIdx = new Uint32Array(simIdx);
            }
            sim.dispose();
          }
          welded.dispose();
        }
      }

      newTris += finalIdx.length / 3;

      // Compute exact min/max for POSITION accessor (glTF 2.0 requirement)
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const vCount = finalPos.length / 3;
      for (let i = 0; i < vCount; i++) {
        const x = finalPos[i * 3], y = finalPos[i * 3 + 1], z = finalPos[i * 3 + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }

      const posBytes = Buffer.from(finalPos.buffer, finalPos.byteOffset, finalPos.byteLength);
      const posBv = appendBin(posBytes);
      const posBvIdx = newBufferViews.length;
      newBufferViews.push({
        buffer: 0,
        byteOffset: posBv.byteOffset,
        byteLength: posBv.byteLength,
        target: 34962,
      });
      const posAccIdx = newAccessors.length;
      newAccessors.push({
        bufferView: posBvIdx,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      });

      const attrs = { POSITION: posAccIdx };

      if (finalNorm) {
        const nBytes = Buffer.from(finalNorm.buffer, finalNorm.byteOffset, finalNorm.byteLength);
        const nBv = appendBin(nBytes);
        const nBvIdx = newBufferViews.length;
        newBufferViews.push({
          buffer: 0,
          byteOffset: nBv.byteOffset,
          byteLength: nBv.byteLength,
          target: 34962,
        });
        const nAccIdx = newAccessors.length;
        newAccessors.push({
          bufferView: nBvIdx,
          componentType: 5126,
          count: vCount,
          type: 'VEC3',
        });
        attrs.NORMAL = nAccIdx;
      }

      if (finalUv) {
        const uBytes = Buffer.from(finalUv.buffer, finalUv.byteOffset, finalUv.byteLength);
        const uBv = appendBin(uBytes);
        const uBvIdx = newBufferViews.length;
        newBufferViews.push({
          buffer: 0,
          byteOffset: uBv.byteOffset,
          byteLength: uBv.byteLength,
          target: 34962,
        });
        const uAccIdx = newAccessors.length;
        newAccessors.push({
          bufferView: uBvIdx,
          componentType: 5126,
          count: vCount,
          type: 'VEC2',
        });
        attrs.TEXCOORD_0 = uAccIdx;
      }

      // Use Uint16 indices whenever vCount <= 65535 (halves index buffer VRAM)
      const useU16 = vCount <= 65535;
      const compactIdx = useU16 ? new Uint16Array(finalIdx) : finalIdx;
      const iBytes = Buffer.from(compactIdx.buffer, compactIdx.byteOffset, compactIdx.byteLength);
      const iBv = appendBin(iBytes);
      const iBvIdx = newBufferViews.length;
      newBufferViews.push({
        buffer: 0,
        byteOffset: iBv.byteOffset,
        byteLength: iBv.byteLength,
        target: 34963,
      });
      const iAccIdx = newAccessors.length;
      newAccessors.push({
        bufferView: iBvIdx,
        componentType: useU16 ? 5123 : 5125,
        count: compactIdx.length,
        type: 'SCALAR',
      });

      prim.attributes = attrs;
      prim.indices = iAccIdx;
    }
  }

  json.bufferViews = newBufferViews;
  json.accessors = newAccessors;
  json.buffers = [{ byteLength: binCursor }];
  // Remove extensionsRequired if Draco was present since output is raw fast uncompressed buffers
  delete json.extensionsRequired;

  const outJsonStr = JSON.stringify(json);
  const jsonPad = (4 - (Buffer.byteLength(outJsonStr) % 4)) % 4;
  const jsonBuf = Buffer.concat([
    Buffer.from(outJsonStr, 'utf8'),
    Buffer.from(' '.repeat(jsonPad), 'utf8'),
  ]);
  const fullBin = Buffer.concat(binChunks);
  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + fullBin.byteLength;

  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(jsonBuf.byteLength, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const bHdr = Buffer.alloc(8);
  bHdr.writeUInt32LE(fullBin.byteLength, 0);
  bHdr.writeUInt32LE(0x004e4942, 4); // BIN\0

  fs.mkdirSync(path.dirname(job.dst), { recursive: true });
  fs.writeFileSync(job.dst, Buffer.concat([header, jHdr, jsonBuf, bHdr, fullBin]));

  const outMB = (totalLen / 1048576).toFixed(2);
  const inMB = (buf.byteLength / 1048576).toFixed(2);
  const ms = (performance.now() - tStart).toFixed(0);
  console.log(
    `${path.basename(job.src)}: ${inMB} MB (${Math.round(origTris)} tris) -> ${outMB} MB (${Math.round(newTris)} tris) in ${ms}ms`
  );
}

for (const job of JOBS) {
  processGlb(job);
}
