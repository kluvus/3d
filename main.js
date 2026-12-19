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

    this.startTimeMs = performance.now();
    this.lastTimeMs = this.startTimeMs;
    this.frameCount = 0;
    this.fpsTimer = 0;

    // 1. Сначала привязываем UI и кнопку заставки, чтобы интерфейс работал всегда
    this._initUI();

    // 2. Затем безопасно поднимаем WebGL-сцену и 3D-объекты
    try {
      this._initRenderer();
      this._initWorld();
      this._initBirds();
      this._animate();
    } catch (err) {
      if (typeof window.__showPortalError === 'function') {
        window.__showPortalError(`Ошибка 3D-инициализации: ${err?.message || err}`);
      }
    }
  }

  _dismissSplashFirst() {
    if (typeof window.hideSplashOverlay === 'function') {
      window.hideSplashOverlay();
    } else if (this.splash) {
      this.splash.classList.add('fade-out');
      this.splash.style.pointerEvents = 'none';
      setTimeout(() => {
        this.splash.style.display = 'none';
      }, 820);
    }
  }

  _unlockAudioSafe() {
    try {
      if (!this.audio.isInitialized) {
        this.audio.init();
      } else {
        this.audio.resume();
      }
    } catch (err) {
      if (typeof window.__showPortalError === 'function') {
        window.__showPortalError(`Аудио не запущено: ${err?.message || err}`);
      }
    }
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
    this.eqCtx = this.eqCanvas ? this.eqCanvas.getContext('2d') : null;

    this.birdCard = document.getElementById('bird-card');
    this.wingSpeedSlider = document.getElementById('wing-speed-slider');
    this.wingSpeedVal = document.getElementById('wing-speed-val');
    this.btnZenMode = document.getElementById('btn-zen-mode');
    this.btnExitZen = document.getElementById('btn-exit-zen');

    const startPortal = () => {
      // Сначала гарантированно убираем заставку
      this._dismissSplashFirst();
      // Затем безопасно запускаем AudioContext
      this._unlockAudioSafe();
    };

    if (this.enterBtn) {
      this.enterBtn.addEventListener('click', startPortal);
      this.enterBtn.addEventListener('touchstart', startPortal, { passive: true });
    }
    window.addEventListener('aetheria:enter', startPortal);

    // Если пользователь уже нажал на кнопку до окончания загрузки модулей
    if (window.__aetheriaEntered) {
      this._dismissSplashFirst();
    }

    // Мобильное и десктопное пробуждение AudioContext на любой первый клик/касание
    const resumeOnGesture = () => {
      this._unlockAudioSafe();
    };
    window.addEventListener('click', resumeOnGesture, { passive: true });
    window.addEventListener('touchstart', resumeOnGesture, { passive: true });

    document.querySelectorAll('.biome-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const biomeId = btn.dataset.biome;
        this.switchBiome(biomeId);
      });
    });

    if (this.timeSlider) {
      this.timeSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        this._updateTimeUI(val);
        if (this.world) this.world.setTimeOfDay(val);
      });
      this._updateTimeUI(parseFloat(this.timeSlider.value));
    }

    if (this.btnAudioToggle) {
      this.btnAudioToggle.addEventListener('click', () => {
        this.audioDrawer.classList.toggle('closed');
        this.btnAudioToggle.classList.toggle('active', !this.audioDrawer.classList.contains('closed'));
      });
    }
    if (this.btnCloseMixer) {
      this.btnCloseMixer.addEventListener('click', () => {
        this.audioDrawer.classList.add('closed');
        this.btnAudioToggle.classList.remove('active');
      });
    }

    if (this.btnMute) {
      this.btnMute.addEventListener('click', () => {
        this._unlockAudioSafe();
        const muted = this.audio.toggleMute();
        this.iconSoundOn.classList.toggle('hidden', muted);
        this.iconSoundOff.classList.toggle('hidden', !muted);
      });
    }

    if (this.autoMixCheckbox) {
      this.autoMixCheckbox.addEventListener('change', (e) => {
        this.autoMixEnabled = e.target.checked;
        if (this.autoMixEnabled && this.world) {
          const preset = this.audio.applyPreset(this.world.activeBiome);
          this._syncMixerSliders(preset);
        }
      });
    }

    const btnResetMix = document.getElementById('btn-reset-mix');
    if (btnResetMix) {
      btnResetMix.addEventListener('click', () => {
        this.autoMixEnabled = true;
        this.autoMixCheckbox.checked = true;
        const biomeId = this.world ? this.world.activeBiome : 'conifer';
        const preset = this.audio.applyPreset(biomeId);
        this._syncMixerSliders(preset);
      });
    }

    document.querySelectorAll('.mix-slider').forEach((slider) => {
      slider.addEventListener('input', (e) => {
        this._unlockAudioSafe();
        const layer = e.target.dataset.layer;
        const val = parseFloat(e.target.value);
        this.audio.setLayerVolume(layer, val);
        const valEl = document.getElementById(`val-${layer}`);
        if (valEl) valEl.textContent = `${Math.round(val * 100)}%`;

        this.autoMixEnabled = false;
        if (this.autoMixCheckbox) this.autoMixCheckbox.checked = false;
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

    const btnExitBird = document.getElementById('btn-exit-bird');
    const btnBackWorld = document.getElementById('btn-back-world');
    if (btnExitBird) btnExitBird.addEventListener('click', () => this.exitOrnithology());
    if (btnBackWorld) btnBackWorld.addEventListener('click', () => this.exitOrnithology());

    if (this.wingSpeedSlider) {
      this.wingSpeedSlider.addEventListener('input', (e) => {
        this.wingSpeed = parseFloat(e.target.value);
        this.wingSpeedVal.textContent = `${this.wingSpeed.toFixed(1)}x`;
      });
    }

    const btnBirdCall = document.getElementById('btn-bird-call');
    if (btnBirdCall) {
      btnBirdCall.addEventListener('click', () => {
        if (this.selectedBirdId) {
          this._unlockAudioSafe();
          this.audio.playBirdCall(this.selectedBirdId, 0.95);
        }
      });
    }

    if (this.btnZenMode) this.btnZenMode.addEventListener('click', () => this.setZenMode(true));
    if (this.btnExitZen) this.btnExitZen.addEventListener('click', () => this.setZenMode(false));

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.isZenMode) this.setZenMode(false);
        else if (this.mode === 'ornithology') this.exitOrnithology();
      }
    });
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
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
      if (!this.camera || !this.renderer) return;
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
    if (this.activeBiomeLabel) this.activeBiomeLabel.textContent = cfg.label;

    if (this.world) {
      this.world.setBiome(biomeId);
      this.world.setTimeOfDay(cfg.defaultTime);
    }
    if (this.timeSlider) {
      this.timeSlider.value = cfg.defaultTime;
      this._updateTimeUI(cfg.defaultTime);
    }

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
    if (!meta || !this.controls) return;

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

    this._unlockAudioSafe();
    this.audio.playBirdCall(birdId, 0.75);
  }

  exitOrnithology() {
    this.mode = 'world';
    this.selectedBirdId = null;

    document.querySelectorAll('.bird-btn').forEach((b) => b.classList.remove('active'));
    this.birdCard.classList.add('hidden');

    if (this.controls) {
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.controls.minDistance = 4;
      this.controls.maxDistance = 105;
    }

    const activeBiome = this.world ? this.world.activeBiome : 'conifer';
    const cfg = BIOME_CONFIG[activeBiome];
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
    if (!this.birds) return;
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
    if (!this.eqCtx || !this.audioDrawer || this.audioDrawer.classList.contains('closed')) return;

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
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, barW, barH);
      }
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const nowMs = performance.now();
    const delta = Math.min((nowMs - this.lastTimeMs) * 0.001, 0.05);
    this.lastTimeMs = nowMs;
    const elapsed = (nowMs - this.startTimeMs) * 0.001;

    if (this.world) this.world.update(elapsed);
    this._updateBirds(elapsed);

    if (this.cameraLerpActive && this.controls) {
      const lerpAlpha = 1 - Math.exp(-3.6 * delta);
      this.camera.position.lerp(this.desiredCamPos, lerpAlpha);
      this.controls.target.lerp(this.desiredTarget, lerpAlpha);
      if (this.camera.position.distanceTo(this.desiredCamPos) < 0.08) {
        this.cameraLerpActive = false;
      }
    } else if (this.isZenMode && this.mode === 'world' && this.world && this.controls) {
      const cfg = BIOME_CONFIG[this.world.activeBiome];
      const radius = cfg.cameraPos.distanceTo(cfg.target);
      const angle = elapsed * 0.085;
      this.camera.position.x = cfg.target.x + Math.sin(angle) * radius * 0.85;
      this.camera.position.z = cfg.target.z + Math.cos(angle) * radius * 0.85;
      this.camera.position.y = cfg.cameraPos.y + Math.sin(elapsed * 0.25) * 2.2;
      this.controls.target.lerp(cfg.target, 0.05);
    }

    if (this.controls) this.controls.update();
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
    this._drawEqualizer();

    this.frameCount++;
    this.fpsTimer += delta;
    if (this.fpsTimer >= 0.5 && this.fpsCounter) {
      const fps = Math.round(this.frameCount / this.fpsTimer);
      this.fpsCounter.textContent = `${fps} FPS`;
      this.frameCount = 0;
      this.fpsTimer = 0;
    }
  }
}

new AetheriaPortal();
