**5 / 6 — `worldGenerator.js`**

```javascript
import * as THREE from 'three';

function hash2D(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x, z, octaves = 5) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

export const BIOME_CONFIG = {
  conifer: {
    label: 'Хвойный рассвет',
    defaultTime: 6.4,
    fogDensity: 0.0085,
    cameraPos: new THREE.Vector3(0, 18, 52),
    target: new THREE.Vector3(0, 7, 0),
  },
  ocean: {
    label: 'Океанский бриз',
    defaultTime: 10.5,
    fogDensity: 0.0055,
    cameraPos: new THREE.Vector3(-28, 16, 46),
    target: new THREE.Vector3(0, 2, 0),
  },
  jungle: {
    label: 'Тропический дождь',
    defaultTime: 14.2,
    fogDensity: 0.013,
    cameraPos: new THREE.Vector3(18, 13, 36),
    target: new THREE.Vector3(0, 5, 0),
  },
  starry: {
    label: 'Звездное плато',
    defaultTime: 23.2,
    fogDensity: 0.006,
    cameraPos: new THREE.Vector3(14, 10, 28),
    target: new THREE.Vector3(0, 3.5, 0),
  },
};

export class WorldGenerator {
  constructor(scene) {
    this.scene = scene;
    this.activeBiome = 'conifer';
    this.timeOfDay = 6.4;

    this.biomes = {};
    this.updaters = {};
    this.shaderUniforms = [];

    this._buildAtmosphere();
    this._buildConiferBiome();
    this._buildOceanBiome();
    this._buildJungleBiome();
    this._buildStarryBiome();

    this.setBiome('conifer');
  }

  _buildAtmosphere() {
    this.sunDir = new THREE.Vector3(0.4, 0.3, -0.8).normalize();

    this.skyUniforms = {
      uSunDir: { value: this.sunDir.clone() },
      uTopColor: { value: new THREE.Color(0x1b3a66) },
      uHorizonColor: { value: new THREE.Color(0xf6a473) },
      uSunColor: { value: new THREE.Color(0xfff1cc) },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uTime;
        varying vec3 vWorldPos;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          float horizonBand = pow(1.0 - max(dir.y, 0.0), 3.6);

          vec3 col = mix(uTopColor, uHorizonColor, horizonBand);

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 12.0) * 0.55 * (1.0 - uNightFactor * 0.85);
          float sunDisc = smoothstep(0.9982, 0.9994, sunDot) * (1.0 - uNightFactor * 0.9);
          col += uSunColor * (sunHalo + sunDisc * 2.2);

          if (dir.y > 0.02 && uNightFactor > 0.05) {
            vec3 starCell = floor(dir * 260.0);
            float starRnd = hash(starCell);
            if (starRnd > 0.9935) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + starRnd * 120.0);
              float starBright = smoothstep(0.02, 0.25, dir.y) * uNightFactor * twinkle;
              col += vec3(0.85, 0.93, 1.0) * starBright * 1.4;
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 24), skyMat);
    this.scene.add(this.skyDome);

    this.hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x2a3529, 0.75);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffe7c2, 1.8);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 160;
    const d = 58;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.scene.fog = new THREE.FogExp2(0x8aa8c4, 0.0085);
  }

  _createTerrain(size, segments, heightFn, colorFn) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = heightFn(x, z);
      pos.setY(i, y);

      colorFn(x, y, z, tmpColor);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  _buildConiferBiome() {
    const group = new THREE.Group();
    const heightAt = (x, z) => {
      const dist = Math.hypot(x, z);
      const valley = Math.min(1, Math.pow(dist / 52, 1.45));
      const base = fbm2D(x * 0.024, z * 0.024, 5) * 14 * valley;
      const ridge = Math.abs(fbm2D(x * 0.015 + 4.1, z * 0.015 - 2.3, 4)) * 16 * valley;
      return base + ridge - 1.5;
    };

    const geo = this._createTerrain(220, 128, heightAt, (x, y, z, c) => {
      if (y < 0.2) c.setHex(0x2a4536);
      else if (y < 7.5) c.setHex(0x36593c);
      else if (y < 14.5) c.setHex(0x4b5752);
      else c.setHex(0xdce6f2);
    });

    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })
    );
    terrain.receiveShadow = true;
    group.add(terrain);

    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(36, 48),
      new THREE.MeshStandardMaterial({
        color: 0x265466,
        roughness: 0.14,
        metalness: 0.65,
        transparent: true,
        opacity: 0.86,
      })
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.y = -0.35;
    lake.receiveShadow = true;
    group.add(lake);

    const treeCount = 620;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const tier1Geo = new THREE.ConeGeometry(1.55, 3.6, 7);
    tier1Geo.translate(0, 3.3, 0);
    const tier2Geo = new THREE.ConeGeometry(1.2, 3.1, 7);
    tier2Geo.translate(0, 5.0, 0);
    const tier3Geo = new THREE.ConeGeometry(0.82, 2.5, 7);
    tier3Geo.translate(0, 6.4, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452d1c, roughness: 0.95 });
    const needleMat = new THREE.MeshStandardMaterial({ color: 0x234f36, roughness: 0.82, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const tier1 = new THREE.InstancedMesh(tier1Geo, needleMat, treeCount);
    const tier2 = new THREE.InstancedMesh(tier2Geo, needleMat, treeCount);
    const tier3 = new THREE.InstancedMesh(tier3Geo, needleMat, treeCount);
    [trunks, tier1, tier2, tier3].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    });

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    for (let i = 0; i < 1600 && placed < treeCount; i++) {
      const angle = hash2D(i, 1.3) * Math.PI * 2;
      const rad = 14 + Math.pow(hash2D(i, 7.9), 0.72) * 82;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      const y = heightAt(x, z);
      if (y < 0.1 || y > 11.5) continue;

      const s = 0.7 + hash2D(i, 3.7) * 0.85;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.y = hash2D(i, 9.1) * Math.PI * 2;
      dummy.scale.set(s, s * (0.9 + hash2D(i, 5.2) * 0.35), s);
      dummy.updateMatrix();

      trunks.setMatrixAt(placed, dummy.matrix);
      tier1.setMatrixAt(placed, dummy.matrix);
      tier2.setMatrixAt(placed, dummy.matrix);
      tier3.setMatrixAt(placed, dummy.matrix);

      tint.setHSL(0.39 + (hash2D(i, 2.2) - 0.5) * 0.05, 0.42, 0.22 + hash2D(i, 4.4) * 0.12);
      tier1.setColorAt(placed, tint);
      tier2.setColorAt(placed, tint);
      tier3.setColorAt(placed, tint);
      placed++;
    }
    [trunks, tier1, tier2, tier3].forEach((m) => {
      m.count = placed;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });

    const pollenCount = 900;
    const pPos = new Float32Array(pollenCount * 3);
    const pSeed = new Float32Array(pollenCount);
    for (let i = 0; i < pollenCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 90;
      pPos[i * 3 + 1] = 0.5 + Math.random() * 18;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      pSeed[i] = Math.random() * 100;
    }
    const pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pollenGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 1));

    const pollenMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        attribute float aSeed;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.55 + aSeed) * 1.4;
          p.y += mod(uTime * 0.35 + aSeed, 10.0) * 0.35;
          p.z += cos(uTime * 0.45 + aSeed * 1.3) * 1.4;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 / -mv.z, 2.0, 7.0);
          vAlpha = 0.35 + 0.35 * sin(uTime * 1.6 + aSeed);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(1.0, 0.91, 0.62, glow * vAlpha);
        }
      `,
    });
    group.add(new THREE.Points(pollenGeo, pollenMat));

    const beamGroup = new THREE.Group();
    const beamGeo = new THREE.ConeGeometry(8, 52, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffdf9e,
      transparent: true,
      opacity: 0.055,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 6; i++) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set((i - 2.5) * 11, 20, -14 + (i % 2) * 10);
      beam.rotation.z = -0.35;
      beam.rotation.x = 0.25;
      beamGroup.add(beam);
    }
    group.add(beamGroup);

    this.biomes.conifer = group;
    this.updaters.conifer = (elapsed, sunHeight) => {
      pollenMat.uniforms.uTime.value = elapsed;
      beamMat.opacity = Math.max(0.0, sunHeight * 0.075);
    };
    this.scene.add(group);
  }

  _buildOceanBiome() {
    const group = new THREE.Group();

    const oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: this.skyUniforms.uSunDir,
      uSunColor: this.skyUniforms.uSunColor,
      uSkyColor: this.skyUniforms.uHorizonColor,
    };

    const oceanGeo = new THREE.PlaneGeometry(260, 260, 160, 160);
    oceanGeo.rotateX(-Math.PI / 2);

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveHeight;

        float wave(vec2 pos, vec2 dir, float freq, float speed, float amp) {
          return sin(dot(pos, dir) * freq + uTime * speed) * amp;
        }

        float evalHeight(vec2 p) {
          float h = 0.0;
          h += wave(p, normalize(vec2(1.0, 0.35)), 0.16, 1.5, 0.85);
          h += wave(p, normalize(vec2(-0.6, 0.8)), 0.24, 1.9, 0.45);
          h += wave(p, normalize(vec2(0.3, -0.9)), 0.42, 2.5, 0.22);
          h += wave(p, normalize(vec2(-0.85, -0.4)), 0.65, 3.1, 0.12);
          return h;
        }

        void main() {
          vec3 pos = position;
          float h = evalHeight(pos.xz);
          pos.y += h;
          vWaveHeight = h;

          float eps = 0.35;
          float hx = evalHeight(pos.xz + vec2(eps, 0.0));
          float hz = evalHeight(pos.xz + vec2(0.0, eps));
          vec3 n = normalize(vec3(h - hx, eps, h - hz));

          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * n);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveHeight;

        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 deepWater = vec3(0.015, 0.14, 0.24);
          vec3 shallowWater = vec3(0.04, 0.38, 0.46);

          float crest = clamp((vWaveHeight + 0.8) * 0.55, 0.0, 1.0);
          vec3 baseCol = mix(deepWater, shallowWater, crest);

          vec3 col = mix(baseCol, uSkyColor * 0.85, clamp(fresnel * 0.85, 0.0, 0.88));

          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 160.0);
          col += uSunColor * spec * 1.9;

          float foam = smoothstep(0.95, 1.45, vWaveHeight);
          col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.65);

          float dist = length(vWorldPos.xz);
          float fogFactor = smoothstep(70.0, 130.0, dist);
          col = mix(col, uSkyColor, fogFactor);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    group.add(oceanMesh);

    const shoreHeight = (x, z) => {
      const d = Math.hypot(x - 28, z - 22);
      const island = Math.max(0, 1 - d / 34);
      const crags = Math.abs(fbm2D(x * 0.06, z * 0.06, 4)) * 12;
      return island * (4.5 + crags) - 2.2;
    };
    const shoreGeo = this._createTerrain(90, 72, shoreHeight, (x, y, z, c) => {
      if (y < 0.8) c.setHex(0xc9b38b);
      else if (y < 3.6) c.setHex(0x696864);
      else c.setHex(0x4b6b45);
    });
    const shore = new THREE.Mesh(
      shoreGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, flatShading: true })
    );
    shore.position.set(10, 0, 8);
    shore.castShadow = true;
    shore.receiveShadow = true;
    group.add(shore);

    const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x575c63, roughness: 0.88, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 45);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 45; i++) {
      const a = hash2D(i, 4.1) * Math.PI * 2;
      const r = 16 + hash2D(i, 8.2) * 36;
      const rx = 20 + Math.cos(a) * r * 0.7;
      const rz = 16 + Math.sin(a) * r * 0.7;
      dummy.position.set(rx, -0.4 + hash2D(i, 1.5) * 2.2, rz);
      dummy.rotation.set(hash2D(i, 2) * 3, hash2D(i, 3) * 3, 0);
      const sc = 0.6 + hash2D(i, 6.4) * 2.1;
      dummy.scale.set(sc, sc * (0.7 + hash2D(i, 9) * 1.3), sc);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    group.add(rocks);

    this.biomes.ocean = group;
    this.updaters.ocean = (elapsed) => {
      oceanUniforms.uTime.value = elapsed;
    };
    this.scene.add(group);
  }

  _buildJungleBiome() {
    const group = new THREE.Group();

    const heightAt = (x, z) => {
      const d = Math.hypot(x, z);
      const basin = Math.min(1, d / 32);
      return fbm2D(x * 0.035, z * 0.035, 5) * 7.5 * basin - 0.8;
    };

    const geo = this._createTerrain(180, 100, heightAt, (x, y, z, c) => {
      if (y < 0.1) c.setHex(0x1f3622);
      else if (y < 3.5) c.setHex(0x214a29);
      else c.setHex(0x2c5e31);
    });

    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.12 })
    );
    terrain.receiveShadow = true;
    group.add(terrain);

    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(24, 42),
      new THREE.MeshStandardMaterial({ color: 0x16423d, roughness: 0.08, metalness: 0.72 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = -0.3;
    group.add(pool);

    const treeCount = 340;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 6.2, 6);
    trunkGeo.translate(0, 3.1, 0);
    const canopyGeo = new THREE.DodecahedronGeometry(2.6, 1);
    canopyGeo.scale(1.25, 0.65, 1.25);
    canopyGeo.translate(0, 6.2, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.4 });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x1f6b36,
      roughness: 0.25,
      metalness: 0.08,
      flatShading: true,
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, leafMat, treeCount);
    trunks.castShadow = true;
    canopies.castShadow = true;
    canopies.receiveShadow = true;
    group.add(trunks, canopies);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    for (let i = 0; i < 900 && placed < treeCount; i++) {
      const a = hash2D(i, 2.7) * Math.PI * 2;
      const r = 11 + Math.pow(hash2D(i, 5.1), 0.75) * 68;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = heightAt(x, z);
      if (y < -0.1) continue;

      const s = 0.75 + hash2D(i, 8.3) * 1.1;
      dummy.position.set(x, y - 0.3, z);
      dummy.rotation.set((hash2D(i, 1.1) - 0.5) * 0.12, hash2D(i, 3.3) * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.85 + hash2D(i, 6.1) * 0.6), s);
      dummy.updateMatrix();

      trunks.setMatrixAt(placed, dummy.matrix);
      canopies.setMatrixAt(placed, dummy.matrix);
      tint.setHSL(0.35 + (hash2D(i, 7.7) - 0.5) * 0.08, 0.58, 0.24 + hash2D(i, 9.2) * 0.12);
      canopies.setColorAt(placed, tint);
      placed++;
    }
    trunks.count = canopies.count = placed;
    trunks.instanceMatrix.needsUpdate = canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;

    const rainCount = 2400;
    const dropGeo = new THREE.PlaneGeometry(0.03, 1.35);
    const rainUniforms = { uTime: { value: 0 } };
    const rainMat = new THREE.ShaderMaterial({
      uniforms: rainUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        attribute vec3 aOffset;
        attribute float aSpeed;
        varying float vAlpha;
        void main() {
          vec3 pos = position;
          pos.x += pos.y * 0.08;
          vec3 worldCenter = aOffset;
          worldCenter.y = mod(aOffset.y - uTime * aSpeed, 36.0);
          worldCenter.x += mod(-uTime * 1.4, 36.0) * 0.05;

          vec4 mvCenter = modelViewMatrix * vec4(worldCenter, 1.0);
          mvCenter.xy += pos.xy;
          vAlpha = smoothstep(0.0, 4.0, worldCenter.y) * smoothstep(36.0, 28.0, worldCenter.y);
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(0.75, 0.88, 0.96, 0.34 * vAlpha);
        }
      `,
    });

    const rainMesh = new THREE.InstancedMesh(dropGeo, rainMat, rainCount);
    const offsets = new Float32Array(rainCount * 3);
    const speeds = new Float32Array(rainCount);
    const idMat = new THREE.Matrix4();
    for (let i = 0; i < rainCount; i++) {
      rainMesh.setMatrixAt(i, idMat);
      offsets[i * 3] = (Math.random() - 0.5) * 84;
      offsets[i * 3 + 1] = Math.random() * 36;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 84;
      speeds[i] = 24 + Math.random() * 14;
    }
    dropGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    dropGeo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
    rainMesh.frustumCulled = false;
    group.add(rainMesh);

    const ffCount = 260;
    const ffPos = new Float32Array(ffCount * 3);
    const ffPhase = new Float32Array(ffCount);
    for (let i = 0; i < ffCount; i++) {
      ffPos[i * 3] = (Math.random() - 0.5) * 58;
      ffPos[i * 3 + 1] = 0.8 + Math.random() * 7;
      ffPos[i * 3 + 2] = (Math.random() - 0.5) * 58;
      ffPhase[i] = Math.random() * 50;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ffPhase, 1));

    const ffMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        attribute float aPhase;
        varying float vPulse;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.9 + aPhase) * 1.8;
          p.y += cos(uTime * 1.2 + aPhase * 1.7) * 0.7;
          p.z += sin(uTime * 0.7 + aPhase * 2.1) * 1.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(32.0 / -mv.z, 3.0, 10.0);
          vPulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 3.1 + aPhase), 2.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vPulse;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float g = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(0.68, 1.0, 0.38, g * vPulse);
        }
      `,
    });
    group.add(new THREE.Points(ffGeo, ffMat));

    this.biomes.jungle = group;
    this.updaters.jungle = (elapsed) => {
      rainUniforms.uTime.value = elapsed;
      ffMat.uniforms.uTime.value = elapsed;
    };
    this.scene.add(group);
  }

  _buildStarryBiome() {
    const group = new THREE.Group();

    const heightAt = (x, z) => {
      const d = Math.hypot(x, z);
      const centerFlat = Math.min(1, Math.pow(d / 16, 2));
      const plateau = fbm2D(x * 0.028, z * 0.028, 4) * 5.2 * centerFlat;
      const outerMountains = Math.max(0, (d - 38) * 0.25) * (0.6 + Math.abs(fbm2D(x * 0.04, z * 0.04, 3)));
      return plateau + outerMountains;
    };

    const geo = this._createTerrain(200, 110, heightAt, (x, y, z, c) => {
      if (y < 2.2) c.setHex(0x282d38);
      else if (y < 7.0) c.setHex(0x394252);
      else c.setHex(0x9bb0c7);
    });
    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })
    );
    terrain.receiveShadow = true;
    group.add(terrain);

    const auroraUniforms = { uTime: { value: 0 } };
    const auroraMat = new THREE.ShaderMaterial({
      uniforms: auroraUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.z += sin(uv.x * 10.0 + uTime * 0.45) * 6.5;
          pos.x += cos(uv.x * 6.0 - uTime * 0.35) * 4.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;

        float wavePattern(float x, float t) {
          float w = sin(x * 12.0 + t) * 0.5 + 0.5;
          w *= sin(x * 29.0 - t * 1.4) * 0.5 + 0.5;
          w += 0.35 * sin(x * 53.0 + t * 2.1);
          return clamp(w, 0.0, 1.0);
        }

        void main() {
          float curtain = wavePattern(vUv.x, uTime * 0.6);
          float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float edgeFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);

          vec3 emerald = vec3(0.12, 0.96, 0.62);
          vec3 violet = vec3(0.48, 0.25, 0.95);
          vec3 col = mix(emerald, violet, smoothstep(0.25, 0.85, vUv.y));

          float alpha = curtain * verticalFade * edgeFade * 0.72;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const auroraGeo1 = new THREE.PlaneGeometry(180, 42, 72, 12);
    const aurora1 = new THREE.Mesh(auroraGeo1, auroraMat);
    aurora1.position.set(0, 46, -68);
    aurora1.rotation.x = 0.22;
    group.add(aurora1);

    const aurora2 = new THREE.Mesh(auroraGeo1, auroraMat);
    aurora2.position.set(-22, 52, -52);
    aurora2.rotation.y = 0.5;
    aurora2.rotation.x = 0.26;
    group.add(aurora2);

    const fireGroup = new THREE.Group();
    fireGroup.position.set(0, 0.1, 0);

    const stoneGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x525866, roughness: 0.9 });
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, 14);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 1.45, 0.12, Math.sin(a) * 1.45);
      dummy.rotation.set(i, i * 0.7, 0);
      dummy.scale.set(1.1, 0.75, 1.0);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
    }
    fireGroup.add(stones);

    const logMat = new THREE.MeshStandardMaterial({
      color: 0x3a2416,
      emissive: 0x992800,
      emissiveIntensity: 0.45,
      roughness: 0.9,
    });
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.8, 7), logMat);
      const a = (i / 5) * Math.PI * 2;
      log.position.set(Math.cos(a) * 0.4, 0.28, Math.sin(a) * 0.4);
      log.rotation.z = Math.PI * 0.34;
      log.rotation.y = a;
      fireGroup.add(log);
    }

    const flameUniforms = { uTime: { value: 0 } };
    const flameMat = new THREE.ShaderMaterial({
      uniforms: flameUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float sway = sin(uTime * 7.5 + p.y * 4.0) * 0.18 * uv.y;
          p.x += sway;
          p.z += cos(uTime * 6.2 + p.y * 3.5) * 0.15 * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
          float flicker = 0.75 + 0.25 * sin(uTime * 14.0 + vUv.y * 9.0);
          float shape = smoothstep(0.1, 0.85, radial) * (1.0 - vUv.y) * flicker;
          vec3 inner = vec3(1.0, 0.95, 0.65);
          vec3 outer = vec3(1.0, 0.32, 0.04);
          vec3 col = mix(outer, inner, smoothstep(0.2, 0.85, shape));
          gl_FragColor = vec4(col, clamp(shape * 1.4, 0.0, 1.0));
        }
      `,
    });
    const flameGeo = new THREE.ConeGeometry(0.75, 2.2, 16, 8, true);
    flameGeo.translate(0, 1.1, 0);
    const flameMesh = new THREE.Mesh(flameGeo, flameMat);
    fireGroup.add(flameMesh);

    const sparkCount = 140;
    const spPos = new Float32Array(sparkCount * 3);
    const spSeed = new Float32Array(sparkCount);
    for (let i = 0; i < sparkCount; i++) {
      spPos[i * 3] = (Math.random() - 0.5) * 0.9;
      spPos[i * 3 + 1] = 0.3;
      spPos[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
      spSeed[i] = Math.random() * 20;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    spGeo.setAttribute('aSeed', new THREE.BufferAttribute(spSeed, 1));
    const spMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        attribute float aSeed;
        varying float vLife;
        void main() {
          float life = fract(uTime * 0.42 + aSeed);
          vLife = 1.0 - life;
          vec3 p = position;
          p.y += life * 6.5;
          p.x += sin(uTime * 3.0 + aSeed * 8.0) * (0.3 + life * 0.9);
          p.z += cos(uTime * 2.5 + aSeed * 6.0) * (0.3 + life * 0.9);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 / -mv.z, 2.0, 7.0) * vLife;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying float vLife;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(1.0, 0.58, 0.14, vLife * smoothstep(0.5, 0.0, d));
        }
      `,
    });
    fireGroup.add(new THREE.Points(spGeo, spMat));

    const fireLight = new THREE.PointLight(0xff7b29, 8.5, 38, 1.4);
    fireLight.position.set(0, 1.4, 0);
    fireLight.castShadow = true;
    fireGroup.add(fireLight);

    group.add(fireGroup);

    const boulderGeo = new THREE.DodecahedronGeometry(1.3, 1);
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x383f4d, roughness: 0.9, flatShading: true });
    const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, 60);
    for (let i = 0; i < 60; i++) {
      const a = hash2D(i, 3.1) * Math.PI * 2;
      const r = 10 + hash2D(i, 6.7) * 44;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      dummy.position.set(bx, heightAt(bx, bz) + 0.3, bz);
      dummy.rotation.set(hash2D(i, 1.4) * 3, hash2D(i, 2.5) * 3, 0);
      const sc = 0.6 + hash2D(i, 8.8) * 1.9;
      dummy.scale.set(sc, sc * 0.75, sc);
      dummy.updateMatrix();
      boulders.setMatrixAt(i, dummy.matrix);
    }
    boulders.receiveShadow = true;
    group.add(boulders);

    this.biomes.starry = group;
    this.updaters.starry = (elapsed) => {
      auroraUniforms.uTime.value = elapsed;
      flameUniforms.uTime.value = elapsed;
      spMat.uniforms.uTime.value = elapsed;
      fireLight.intensity = 7.5 + Math.sin(elapsed * 13) * 1.2 + Math.cos(elapsed * 21) * 0.7;
    };
    this.scene.add(group);
  }

  setBiome(biomeId) {
    this.activeBiome = biomeId;
    for (const [id, grp] of Object.entries(this.biomes)) {
      grp.visible = id === biomeId;
    }
    const cfg = BIOME_CONFIG[biomeId];
    if (cfg && this.scene.fog) {
      this.scene.fog.density = cfg.fogDensity;
    }
    this.setTimeOfDay(this.timeOfDay);
  }

  setTimeOfDay(hours) {
    this.timeOfDay = hours;

    const sunAngle = ((hours - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = -0.55;

    this.sunDir.set(sunX, sunY, sunZ).normalize();
    this.skyUniforms.uSunDir.value.copy(this.sunDir);

    const isNight = sunY < -0.05;
    const lightDir = isNight
      ? new THREE.Vector3(-sunX, Math.max(0.35, -sunY), 0.45).normalize()
      : new THREE.Vector3(sunX, Math.max(0.12, sunY), sunZ).normalize();

    this.dirLight.position.copy(lightDir).multiplyScalar(75);

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.85, 0, 1);
    const twilightFactor = THREE.MathUtils.clamp(1 - Math.abs(sunY) * 3.4, 0, 1);
    const nightFactor = THREE.MathUtils.clamp((-sunY + 0.05) / 0.45, 0, 1);
    this.skyUniforms.uNightFactor.value = nightFactor;

    const nightTop = new THREE.Color(0x040712);
    const nightHorizon = new THREE.Color(0x111c33);
    const dawnTop = new THREE.Color(0x284770);
    const dawnHorizon = new THREE.Color(0xf29568);
    const dayTop = new THREE.Color(0x2368b5);
    const dayHorizon = new THREE.Color(0x9bd0ee);

    const topCol = nightTop.clone().lerp(dayTop, dayFactor).lerp(dawnTop, twilightFactor * 0.65);
    const horCol = nightHorizon.clone().lerp(dayHorizon, dayFactor).lerp(dawnHorizon, twilightFactor * 0.88);

    if (this.activeBiome === 'jungle') {
      topCol.lerp(new THREE.Color(0x2b3e42), 0.42);
      horCol.lerp(new THREE.Color(0x526b6e), 0.45);
    }

    this.skyUniforms.uTopColor.value.copy(topCol);
    this.skyUniforms.uHorizonColor.value.copy(horCol);

    const sunCol = new THREE.Color(0xfff6de).lerp(new THREE.Color(0xff9452), twilightFactor * 0.85);
    if (isNight) sunCol.setHex(0x88b2ff);
    this.skyUniforms.uSunColor.value.copy(sunCol);

    this.dirLight.color.copy(sunCol);
    this.dirLight.intensity = isNight ? 0.45 : 0.75 + dayFactor * 1.45;
    this.hemiLight.color.copy(horCol);
    this.hemiLight.groundColor.setHex(isNight ? 0x0c121a : 0x2a3629);
    this.hemiLight.intensity = isNight ? 0.35 : 0.55 + dayFactor * 0.45;

    if (this.scene.fog) {
      this.scene.fog.color.copy(horCol);
    }
  }

  update(elapsed) {
    this.skyUniforms.uTime.value = elapsed;
    const sunHeight = Math.max(0, this.sunDir.y);
    const fn = this.updaters[this.activeBiome];
    if (fn) fn(elapsed, sunHeight);
  }
}
```

Напиши «6» или «дальше», чтобы получить финальный файл `main.js`.
