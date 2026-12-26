import * as THREE from 'three';

class AssetManager {
  private textures = new Map<string, THREE.CanvasTexture>();

  public getRoadTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('road', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4a4e54';
      ctx.fillRect(0, 0, w, h);
      // Subtle asphalt/concrete grain
      for (let i = 0; i < 1800; i++) {
        const x = (i * 73) % w;
        const y = (i * 137) % h;
        const v = 64 + ((i * 29) % 30);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        ctx.fillRect(x, y, 2, 2);
      }
      // Subtle edge curbs
      ctx.fillStyle = '#777b82';
      ctx.fillRect(0, 0, 10, h);
      ctx.fillRect(w - 10, 0, 10, h);
      // Center dashed line
      ctx.fillStyle = '#d8cfc0';
      for (let y = 16; y < h; y += 64) {
        ctx.fillRect(w / 2 - 3, y, 6, 32);
      }
    }, true, 1, 12);
  }

  public getPlazaTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('plaza', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#8b8378';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6f685e';
      ctx.lineWidth = 2;
      const step = 32;
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 10, 6);
  }

  public getGrassTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('grass', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4e7a3b';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        const x = (i * 53) % w;
        const y = (i * 97) % h;
        const g = 95 + ((i * 19) % 45);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.6)}, ${g}, ${Math.floor(g * 0.45)})`;
        ctx.fillRect(x, y, 2, 3);
      }
    }, true, 24, 24);
  }

  public getSolarPanelTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('solar', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#182b49';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6a8bb8';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 3, 2);
  }

  public getInteriorTileTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('interior_tile', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ddd7cb';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c2bab0';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 6, 3);
  }

  public getWoodTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('wood', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#7a4f32';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#6e452a' : '#855838';
        ctx.fillRect(0, i * 3.2, w, 1.5);
      }
    }, true, 1, 1);
  }

  public getSignTexture(
    key: string,
    title: string,
    subtitle: string,
    bgColor = '#7d2923',
    textColor = '#f7f3eb'
  ): THREE.CanvasTexture {
    return this.getOrCreateTexture(`sign_${key}`, 1024, 192, (ctx, w, h) => {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d8c8b4';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, w - 12, h - 12);

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 44px "Segoe UI", Arial, sans-serif';
      ctx.fillText(title, w / 2, subtitle ? h * 0.38 : h * 0.5);

      if (subtitle) {
        ctx.font = '600 26px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#e8dfd3';
        ctx.fillText(subtitle, w / 2, h * 0.72);
      }
    });
  }

  public disposeAll(): void {
    this.textures.forEach((tex) => tex.dispose());
    this.textures.clear();
  }

  private getOrCreateTexture(
    key: string,
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    repeat = false,
    repeatX = 1,
    repeatY = 1
  ): THREE.CanvasTexture {
    const existing = this.textures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx, width, height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
    }
    texture.needsUpdate = true;
    this.textures.set(key, texture);
    return texture;
  }
}

export const assetManager = new AssetManager();
