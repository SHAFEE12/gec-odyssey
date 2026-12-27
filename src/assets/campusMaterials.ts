import * as THREE from 'three';

/**
 * Reusable procedural PBR material & micro-texture library for GEC-ODYSSEY.
 * Shares textures and materials across buildings, roads, and props to minimize
 * GPU memory and draw-call state switches on RTX 2050 4GB laptops.
 */
class CampusMaterialLibrary {
  private textures = new Map<string, THREE.CanvasTexture>();
  private materials = new Map<string, THREE.MeshStandardMaterial>();

  private getNoiseTex(
    key: string,
    baseHex: string,
    speckleMin: number,
    speckleMax: number,
    repeatX = 4,
    repeatY = 4
  ): THREE.CanvasTexture {
    const existing = this.textures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2200; i++) {
        const x = (i * 73) % 256;
        const y = (i * 137) % 256;
        const v = speckleMin + ((i * 31) % Math.max(1, speckleMax - speckleMin));
        ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    this.textures.set(key, tex);
    return tex;
  }

  public getWallCreamMaterial(): THREE.MeshStandardMaterial {
    const k = 'wall_cream';
    if (!this.materials.has(k)) {
      const tex = this.getNoiseTex('plaster_cream', '#dfd4c2', 145, 215, 4, 3);
      this.materials.set(
        k,
        new THREE.MeshStandardMaterial({
          color: '#dfd5c5',
          map: tex,
          bumpMap: tex,
          bumpScale: 0.015,
          roughness: 0.88,
        })
      );
    }
    return this.materials.get(k)!;
  }

  public getTerracottaMaterial(): THREE.MeshStandardMaterial {
    const k = 'wall_terracotta';
    if (!this.materials.has(k)) {
      const tex = this.getNoiseTex('plaster_terra', '#9e5940', 80, 145, 3, 2);
      this.materials.set(
        k,
        new THREE.MeshStandardMaterial({
          color: '#a35b42',
          map: tex,
          bumpMap: tex,
          bumpScale: 0.018,
          roughness: 0.82,
        })
      );
    }
    return this.materials.get(k)!;
  }

  public getMetalMaterial(): THREE.MeshStandardMaterial {
    const k = 'metal_dark';
    if (!this.materials.has(k)) {
      this.materials.set(
        k,
        new THREE.MeshStandardMaterial({
          color: '#4b5563',
          metalness: 0.65,
          roughness: 0.35,
        })
      );
    }
    return this.materials.get(k)!;
  }

  public getGlassMaterial(): THREE.MeshStandardMaterial {
    const k = 'glass_blue';
    if (!this.materials.has(k)) {
      this.materials.set(
        k,
        new THREE.MeshStandardMaterial({
          color: '#1e3548',
          metalness: 0.55,
          roughness: 0.08,
          envMapIntensity: 1.45,
        })
      );
    }
    return this.materials.get(k)!;
  }

  public disposeAll(): void {
    this.materials.forEach((m) => m.dispose());
    this.materials.clear();
    this.textures.forEach((t) => t.dispose());
    this.textures.clear();
  }
}

export const campusMaterials = new CampusMaterialLibrary();
