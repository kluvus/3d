**6 / 6 — `main.js`**

```javascript
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AudioEngine, BIOME_AUDIO_PRESETS } from './audioEngine.js';
import { BIRD_SPECIES_DATA, createProceduralBird } from './birdFactory.js';
import { WorldGenerator, BIOME_CONFIG } from './worldGenerator.js';

class AetheriaPortal {
  constructor() {
    this.container = document.getElementById('canvas-container');

    this.audio = new AudioEngine();
    this.autoMixEnabled = true;

    this.mode = 'world';
    this.isZenMode = false;
    this.selectedBirdId = null;
    this.wingSpeed = 1.0;

    this.cameraLerpActive = false;
    this.desiredCamPos = new THREE.Vector3();
    this.desiredTarget = new THREE.Vector3();

    this.clock = new THREE.Clock();
    this.frameCount = 0;
    this.fpsTimer = 0;

    this._initRenderer();
    this._initWorld();
    this._initBirds();
    this._initUI();
    this._animate();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.1,
      450
    );
    this.camera.position.copy(BIOME_CONFIG.conifer.cameraPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 105;
    this.controls.target.copy(BIOME_CONFIG.conifer.target);

    this.controls.addEventListener('start', () => {
      this.cameraLerpActive = false;
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initWorld() {
    this.world = new WorldGenerator(this.scene);
    this.world.setTimeOfDay(6.5);
  }

  _initBirds() {
    this.birds = {};
    this.inspectAnchor = new THREE.Vector3(0, 14, 0);

    Object.keys(BIRD_SPECIES_DATA).forEach((id) => {
      const bird = createProceduralBird(id);
      this.birds[id] = bird;
      this.scene.add(bird.group);
    });
  }

  _initUI() {
    this.splash = document.getElementById('splash-overlay');
    this.enterBtn = document.getElementById('enter-world-btn');
    this.activeBiomeLabel = document.getElementById('active-biome-label');
    this.fpsCounter = document.getElementById('fps-counter');

    this.timeSlider = document.getElementById('time-slider');
    this.timeDisplay = document.getElementById('time-display');
    this.timePhase = document.getElementById('time-phase');
    this.timeIcon = document.getElementById('time-icon');

    this.audioDrawer = document.getElementById('audio-drawer');
    this.btnAudioToggle = document.getElementById('btn-audio-toggle');
    this.btnCloseMixer = document.getElementById('btn-close-mixer');
    this.btnMute = document.getElementById('btn-mute');
    this.iconSoundOn = document.getElementById('icon-sound-on');
    this.iconSoundOff = document.getElementById('icon-sound-off');
    this.autoMixCheckbox = document.getElementById('auto-mix-checkbox');
    this.eqCanvas = document.getElementById('eq-canvas');
    this.eqCtx = this.eqCanvas.getContext('2d');

    this.birdCard = document.getElementById('bird-card');
    this.wingSpeedSlider = document.getElementById('wing-speed-slider');
    this.wingSpeedVal = document.getElementById('wing-speed-val');
    this.btnZenMode = document.getElementById('btn-zen-mode');
    this.btnExitZen = document.getElementById('btn-exit-zen');

    const startPortal = () => {
      this.audio.init();
      this.splash.classList.add('fade-out');
    };
    this.enterBtn.addEventListener('click', startPortal);

    const resumeAudioOnce = () => {
      if (!this.audio.isInitialized) this.audio.init();
      window.removeEventListener('pointerdown', resumeAudioOnce);
    };
    window.addEventListener('pointerdown', resumeAudioOnce);

    document.querySelectorAll('.biome-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const biomeId = btn.dataset.biome;
        this.switchBiome(biomeId);
      });
    });

    this.timeSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      this._updateTimeUI(val);
      this.world.setTimeOfDay(val);
    });
    this._updateTimeUI(parseFloat(this.timeSlider.value));

    this.btnAudioToggle.addEventListener('click', () => {
      this.audioDrawer.classList.toggle('closed');
      this.btnAudioToggle.classList.toggle('active', !this.audioDrawer.classList.contains('closed'));
    });
    this.btnCloseMixer.addEventListener('click', () => {
      this.audioDrawer.classList.add('closed');
      this.btnAudioToggle.classList.remove('active');
    });

    this.btnMute.addEventListener('click', () => {
      if (!this.audio.isInitialized) this.audio.init();
      const muted = this.audio.toggleMute();
      this.iconSoundOn.classList.toggle('hidden', muted);
      this.iconSoundOff.classList.toggle('hidden', !muted);
    });

    this.autoMixCheckbox.addEventListener('change', (e) => {
      this.autoMixEnabled = e.target.checked;
      if (this.autoMixEnabled) {
        const preset = this.audio.applyPreset(this.world.activeBiome);
        this._syncMixerSliders(preset);
      }
    });

    document.getElementById('btn-reset-mix').addEventListener('click', () => {
      this.autoMixEnabled = true;
      this.autoMixCheckbox.checked = true;
      const preset = this.audio.applyPreset(this.world.activeBiome);
      this._syncMixerSliders(preset);
    });

    document.querySelectorAll('.mix-slider').forEach((slider) => {
      slider.addEventListener('input', (e) => {
        if (!this.audio.isInitialized) this.audio.init();
        const layer = e.target.dataset.layer;
        const val = parseFloat(e.target.value);
        this.audio.setLayerVolume(layer, val);
        document.getElementById(`val-${layer}`).textContent = `${Math.round(val * 100)}%`;

        this.autoMixEnabled = false;
        this.autoMixCheckbox.checked = false;
      });
    });

    this._syncMixerSliders(BIOME_AUDIO_PRESETS.conifer);

    document.querySelectorAll('.bird-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const birdId = btn.dataset.bird;
        if (this.selectedBirdId === birdId && this.mode === 'ornithology') {
          this.exitOrnithology();
        } else {
          this.enterOrnithology(birdId);
        }
      });
    });

    document.getElementById('btn-exit-bird').addEventListener('click', () => this.exitOrnithology());
    document.getElementById('btn-back-world').addEventListener('click', () => this.exitOrnithology());

    this.wingSpeedSlider.addEventListener('input', (e) => {
      this.wingSpeed = parseFloat(e.target.value);
      this.wingSpeedVal.textContent = `${this.wingSpeed.toFixed(1)}x`;
    });

    document.getElementById('btn-bird-call').addEventListener('click', () => {
      if (this.selectedBirdId) {
        this.audio.playBirdCall(this.selectedBirdId, 0.95);
      }
    });

    this.btnZenMode.addEventListener('click', () => this.setZenMode(true));
    this.btnExitZen.addEventListener('click', () => this.setZenMode(false));

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.isZenMode) this.setZenMode(false);
        else if (this.mode === 'ornithology') this.exitOrnithology();
      }
    });
  }

  _syncMixerSliders(preset) {
    if (!preset) return;
    for (const [layer, val] of Object.entries(preset)) {
      const slider = document.getElementById(`mix-${layer}`);
      const label = document.getElementById(`val-${layer}`);
      if (slider) slider.value = val;
      if (label) label.textContent = `${Math.round(val * 100)}%`;
    }
  }

  _updateTimeUI(hours) {
    const h = Math.floor(hours) % 24;
    const m = Math.floor((hours - Math.floor(hours)) * 60);
    this.timeDisplay.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    let phase = 'День';
    let icon = '☀️';
    if (hours < 5 || hours >= 21.5) {
      phase = 'Глубокая ночь';
      icon = '🌙';
    } else if (hours < 8) {
      phase = 'Рассвет';
      icon = '🌅';
    } else if (hours < 17) {
      phase = 'Ясный день';
      icon = '☀️';
    } else {
      phase = 'Закат';
      icon = '🌇';
    }
    this.timePhase.textContent = phase;
    this.timeIcon.textContent = icon;
  }

  switchBiome(biomeId) {
    const cfg = BIOME_CONFIG[biomeId];
    if (!cfg) return;

    document.querySelectorAll('.biome-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.biome === biomeId);
    });
    this.activeBiomeLabel.textContent = cfg.label;

    this.world.setBiome(biomeId);
    this.timeSlider.value = cfg.defaultTime;
    this._updateTimeUI(cfg.defaultTime);
    this.world.setTimeOfDay(cfg.defaultTime);

    if (this.autoMixEnabled) {
      const preset = this.audio.applyPreset(biomeId);
      this._syncMixerSliders(preset);
    } else {
      this.audio.currentBiome = biomeId;
    }

    if (this.mode === 'world') {
      this.desiredCamPos.copy(cfg.cameraPos);
      this.desiredTarget.copy(cfg.target);
      this.cameraLerpActive = true;
    }
  }

  enterOrnithology(birdId) {
    const meta = BIRD_SPECIES_DATA[birdId];
    if (!meta) return;

    this.mode = 'ornithology';
    this.selectedBirdId = birdId;

    document.querySelectorAll('.bird-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.bird === birdId);
    });

    this.audioDrawer.classList.add('closed');
    this.btnAudioToggle.classList.remove('active');

    document.getElementById('bird-card-latin').textContent = meta.latin;
    document.getElementById('bird-card-name').textContent = meta.name;
    document.getElementById('bird-card-desc').textContent = meta.description;
    document.getElementById('bird-stat-wingspan').textContent = meta.wingspan;
    document.getElementById('bird-stat-speed').textContent = meta.speed;
    document.getElementById('bird-stat-habitat').textContent = meta.habitat;

    this.wingSpeed = meta.defaultWingSpeed;
    this.wingSpeedSlider.value = this.wingSpeed;
    this.wingSpeedVal.textContent = `${this.wingSpeed.toFixed(1)}x`;

    this.birdCard.classList.remove('hidden');

    this.inspectAnchor.set(0, 14, 0);
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 12;

    this.desiredTarget.copy(this.inspectAnchor);
    this.desiredCamPos.set(
      this.inspectAnchor.x + meta.inspectDistance * 0.8,
      this.inspectAnchor.y + meta.inspectDistance * 0.35,
      this.inspectAnchor.z + meta.inspectDistance * 0.85
    );
    this.cameraLerpActive = true;

    this.audio.playBirdCall(birdId, 0.75);
  }

  exitOrnithology() {
    this.mode = 'world';
    this.selectedBirdId = null;

    document.querySelectorAll('.bird-btn').forEach((b) => b.classList.remove('active'));
    this.birdCard.classList.add('hidden');

    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 105;

    const cfg = BIOME_CONFIG[this.world.activeBiome];
    this.desiredCamPos.copy(cfg.cameraPos);
    this.desiredTarget.copy(cfg.target);
    this.cameraLerpActive = true;
  }

  setZenMode(enabled) {
    this.isZenMode = enabled;
    document.body.classList.toggle('zen-active', enabled);
    this.btnExitZen.classList.toggle('hidden', !enabled);
    if (enabled && this.mode === 'ornithology') {
      this.exitOrnithology();
    }
  }

  _updateBirds(elapsed) {
    for (const [id, bird] of Object.entries(this.birds)) {
      const meta = BIRD_SPECIES_DATA[id];
      const isInspecting = this.mode === 'ornithology' && this.selectedBirdId === id;

      if (isInspecting) {
        const targetPos = new THREE.Vector3(
          this.inspectAnchor.x,
          this.inspectAnchor.y + Math.sin(elapsed * 1.4) * 0.14,
          this.inspectAnchor.z
        );
        bird.group.position.lerp(targetPos, 0.08);
        bird.group.rotation.set(0, Math.sin(elapsed * 0.35) * 0.15, 0);
        bird.update(elapsed, this.wingSpeed, true);
      } else {
        const p = meta.orbitPath;
        const angle = elapsed * p.speed + (id.charCodeAt(0) * 1.7);
        const nx = p.cx + Math.cos(angle) * p.rx;
        const nz = p.cz + Math.sin(angle) * p.rz;
        const ny = p.cy + Math.sin(elapsed * 0.8 + angle) * 1.8;

        const nextAngle = angle + 0.04;
        const tx = p.cx + Math.cos(nextAngle) * p.rx;
        const tz = p.cz + Math.sin(nextAngle) * p.rz;

        bird.group.position.lerp(new THREE.Vector3(nx, ny, nz), 0.12);
        bird.group.lookAt(tx, ny, tz);
        bird.group.rotateZ(0.22);
        bird.update(elapsed, meta.defaultWingSpeed, false);
      }
    }
  }

  _drawEqualizer() {
    if (this.audioDrawer.classList.contains('closed')) return;

    const ctx = this.eqCtx;
    const w = this.eqCanvas.width;
    const h = this.eqCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const data = this.audio.getFrequencyData();
    const bars = 28;
    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;

    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(100, 181, 246, 0.45)');
    grad.addColorStop(0.55, 'rgba(126, 232, 199, 0.85)');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;

    for (let i = 0; i < bars; i++) {
      const val = data ? data[i * 2] / 255 : 0.08 + Math.sin(performance.now() * 0.004 + i) * 0.04;
      const barH = Math.max(4, val * (h - 6));
      const x = i * (barW + gap);
      const y = h - barH;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 3);
      ctx.fill();
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.world.update(elapsed);
    this._updateBirds(elapsed);

    if (this.cameraLerpActive) {
      const lerpAlpha = 1 - Math.exp(-3.6 * delta);
      this.camera.position.lerp(this.desiredCamPos, lerpAlpha);
      this.controls.target.lerp(this.desiredTarget, lerpAlpha);
      if (this.camera.position.distanceTo(this.desiredCamPos) < 0.08) {
        this.cameraLerpActive = false;
      }
    } else if (this.isZenMode && this.mode === 'world') {
      const cfg = BIOME_CONFIG[this.world.activeBiome];
      const radius = cfg.cameraPos.distanceTo(cfg.target);
      const angle = elapsed * 0.085;
      this.camera.position.x = cfg.target.x + Math.sin(angle) * radius * 0.85;
      this.camera.position.z = cfg.target.z + Math.cos(angle) * radius * 0.85;
      this.camera.position.y = cfg.cameraPos.y + Math.sin(elapsed * 0.25) * 2.2;
      this.controls.target.lerp(cfg.target, 0.05);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._drawEqualizer();

    this.frameCount++;
    this.fpsTimer += delta;
    if (this.fpsTimer >= 0.5) {
      const fps = Math.round(this.frameCount / this.fpsTimer);
      this.fpsCounter.textContent = `${fps} FPS`;
      this.frameCount = 0;
      this.fpsTimer = 0;
    }
  }
}

new AetheriaPortal();
```

Все 6 файлов готовы. Помести их в одну папку и запусти локальный сервер в ней (`npx serve .` или `python3 -m http.server 8080`), затем открой `http://localhost:8080` в браузере.
