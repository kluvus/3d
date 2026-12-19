import * as THREE from 'three';

export const BIRD_SPECIES_DATA = {
  falcon: {
    id: 'falcon',
    name: 'Сокол-сапсан',
    latin: 'Falco peregrinus',
    wingspan: '95 – 115 см',
    speed: 'до 320 км/ч (в пике)',
    habitat: 'Горные хребты, скалистые берега, тундра и хвойные леса всех континентов',
    description:
      'Стремительный воздушный охотник с аэродинамичным силуэтом и серповидными крыльями. Контрастная тёмная «маска» под глазами снижает блики солнца при пикировании.',
    defaultWingSpeed: 1.0,
    inspectDistance: 3.4,
    orbitPath: { cx: 0, cy: 17, cz: 0, rx: 28, rz: 20, speed: 0.24 },
  },
  hummingbird: {
    id: 'hummingbird',
    name: 'Колибри рубиновогорлый',
    latin: 'Archilochus colubris',
    wingspan: '8 – 11 см',
    speed: 'до 55 км/ч (50+ взм./с)',
    habitat: 'Влажные тропические леса, цветущие опушки и горные долины Америки',
    description:
      'Миниатюрная птица с переливающимся изумрудным оперением и рубиновым горлом. Способна зависать на месте и летать назад благодаря движению крыльев по траектории восьмёрки.',
    defaultWingSpeed: 1.6,
    inspectDistance: 2.3,
    orbitPath: { cx: 6, cy: 10, cz: 6, rx: 10, rz: 8, speed: 0.42 },
  },
  seagull: {
    id: 'seagull',
    name: 'Чайка серебристая',
    latin: 'Larus argentatus',
    wingspan: '130 – 155 см',
    speed: 'до 65 км/ч (парение)',
    habitat: 'Морские побережья, океанские острова и прибрежные скалы Северного полушария',
    description:
      'Мастер динамического парения, использующий восходящие потоки ветра над гребнями волн. Длинные крылья с чёрно-белыми концами позволяют часами скользить без лишних усилий.',
    defaultWingSpeed: 0.85,
    inspectDistance: 3.7,
    orbitPath: { cx: -4, cy: 15, cz: -4, rx: 24, rz: 24, speed: 0.2 },
  },
  owl: {
    id: 'owl',
    name: 'Филин обыкновенный',
    latin: 'Bubo bubo',
    wingspan: '160 – 188 см',
    speed: 'до 70 км/ч (бесшумно)',
    habitat: 'Старовозрастные хвойные леса, скальные плато и ночные каньоны Евразии',
    description:
      'Величественный ночной хищник с мягким бахромчатым оперением, полностью гасящим свист воздуха. Крупные янтарные глаза и перьевые «ушки» делают его силуэт безошибочно узнаваемым.',
    defaultWingSpeed: 0.72,
    inspectDistance: 3.8,
    orbitPath: { cx: 4, cy: 14, cz: -6, rx: 20, rz: 16, speed: 0.18 },
  },
};

function makeMat(color, roughness = 0.6, metalness = 0.05, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function createArticulatedWing({
  side,
  innerLen,
  outerLen,
  chord,
  primaryMat,
  secondaryMat,
  tipMat,
  featherCount = 7,
  pointedTip = true,
}) {
  const innerPivot = new THREE.Group();
  const outerPivot = new THREE.Group();
  outerPivot.position.set(side * innerLen, 0, 0);
  innerPivot.add(outerPivot);

  const innerGeo = new THREE.BoxGeometry(innerLen, 0.055, chord);
  const innerMesh = new THREE.Mesh(innerGeo, secondaryMat);
  innerMesh.position.set(side * (innerLen * 0.5), 0, 0.05);
  innerMesh.castShadow = true;
  innerPivot.add(innerMesh);

  for (let i = 0; i < 4; i++) {
    const fGeo = new THREE.BoxGeometry(innerLen * 0.24, 0.022, chord * 0.85);
    const fMesh = new THREE.Mesh(fGeo, secondaryMat);
    fMesh.position.set(side * (innerLen * (0.18 + i * 0.22)), -0.01, chord * 0.35);
    fMesh.rotation.y = side * -0.08;
    innerPivot.add(fMesh);
  }

  const outerBaseGeo = new THREE.BoxGeometry(outerLen * 0.72, 0.04, chord * 0.68);
  const outerBase = new THREE.Mesh(outerBaseGeo, primaryMat);
  outerBase.position.set(side * (outerLen * 0.36), 0, 0.02);
  outerBase.rotation.y = side * 0.14;
  outerBase.castShadow = true;
  outerPivot.add(outerBase);

  for (let i = 0; i < featherCount; i++) {
    const t = i / (featherCount - 1);
    const fLen = outerLen * (pointedTip ? 0.55 - t * 0.15 : 0.45);
    const fChord = chord * (0.28 - t * 0.08);
    const fGeo = new THREE.BoxGeometry(fLen, 0.018, fChord);
    const mat = i >= featherCount - 2 && tipMat ? tipMat : primaryMat;
    const fMesh = new THREE.Mesh(fGeo, mat);

    const spreadAngle = side * (-0.18 + t * 0.58);
    fMesh.position.set(
      side * (outerLen * (0.45 + t * 0.52)),
      -0.005 * i,
      0.16 + t * 0.18
    );
    fMesh.rotation.y = spreadAngle;
    fMesh.castShadow = true;
    outerPivot.add(fMesh);
  }

  return { innerPivot, outerPivot };
}

function createEye(radius, irisColor, pupilColor = 0x05070a) {
  const eyeGroup = new THREE.Group();
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 14, 14),
    makeMat(irisColor, 0.18, 0.1)
  );
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.62, 12, 12),
    makeMat(pupilColor, 0.08, 0.2)
  );
  pupil.position.z = radius * 0.48;

  const glint = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.22, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  glint.position.set(radius * 0.22, radius * 0.26, radius * 0.85);

  eyeGroup.add(iris, pupil, glint);
  return eyeGroup;
}

function createTailFan(featherCount, length, width, mat, fanAngle = 0.55) {
  const tail = new THREE.Group();
  for (let i = 0; i < featherCount; i++) {
    const t = featherCount === 1 ? 0 : i / (featherCount - 1) - 0.5;
    const f = new THREE.Mesh(new THREE.BoxGeometry(width, 0.02, length), mat);
    f.position.set(t * width * 1.4, 0, -length * 0.48);
    f.rotation.y = -t * fanAngle;
    f.castShadow = true;
    tail.add(f);
  }
  return tail;
}

export function createProceduralBird(speciesId) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const neckGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  neckGroup.add(headGroup);
  bodyGroup.add(neckGroup);

  let leftWing, rightWing, tailGroup;

  if (speciesId === 'falcon') {
    const slate = makeMat(0x3a4a5e, 0.55);
    const cream = makeMat(0xe8e1d5, 0.65);
    const darkTip = makeMat(0x1f2630, 0.5);
    const yellow = makeMat(0xf2b705, 0.4);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 22, 18), slate);
    torso.scale.set(0.86, 0.82, 1.85);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const breast = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 16), cream);
    breast.scale.set(0.78, 0.72, 1.55);
    breast.position.set(0, -0.06, 0.14);
    bodyGroup.add(breast);

    neckGroup.position.set(0, 0.14, 0.54);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 16), slate);
    head.scale.set(0.92, 0.95, 1.1);
    headGroup.add(head);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), cream);
    cheek.position.set(0, -0.04, 0.03);
    headGroup.add(cheek);

    [-1, 1].forEach((side) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.07), darkTip);
      stripe.position.set(side * 0.12, -0.04, 0.09);
      stripe.rotation.z = side * 0.25;
      headGroup.add(stripe);

      const eye = createEye(0.036, 0x2b1d12);
      eye.position.set(side * 0.13, 0.03, 0.09);
      eye.rotation.y = side * 0.95;
      headGroup.add(eye);
    });

    const cere = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), yellow);
    cere.position.set(0, -0.01, 0.17);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 10), darkTip);
    beak.rotation.x = Math.PI * 0.58;
    beak.position.set(0, -0.03, 0.23);
    headGroup.add(cere, beak);

    tailGroup = createTailFan(5, 0.68, 0.1, slate, 0.35);
    tailGroup.position.set(0, 0.02, -0.52);
    bodyGroup.add(tailGroup);

    [-1, 1].forEach((s) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.1, 6, 8), yellow);
      leg.position.set(s * 0.1, -0.22, -0.18);
      leg.rotation.x = 1.1;
      bodyGroup.add(leg);
    });

    leftWing = createArticulatedWing({
      side: -1, innerLen: 0.62, outerLen: 0.88, chord: 0.44,
      primaryMat: slate, secondaryMat: slate, tipMat: darkTip, featherCount: 7, pointedTip: true,
    });
    rightWing = createArticulatedWing({
      side: 1, innerLen: 0.62, outerLen: 0.88, chord: 0.44,
      primaryMat: slate, secondaryMat: slate, tipMat: darkTip, featherCount: 7, pointedTip: true,
    });
    leftWing.innerPivot.position.set(-0.22, 0.08, 0.14);
    rightWing.innerPivot.position.set(0.22, 0.08, 0.14);
    bodyGroup.add(leftWing.innerPivot, rightWing.innerPivot);
  } else if (speciesId === 'hummingbird') {
    const emerald = makeMat(0x16a37f, 0.25, 0.45);
    const ruby = makeMat(0xe11d48, 0.22, 0.5, 0x881337, 0.45);
    const whiteBelly = makeMat(0xe2ece9, 0.55);
    const darkWing = makeMat(0x1f2f38, 0.38, 0.3);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), emerald);
    torso.scale.set(0.82, 0.88, 1.55);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), whiteBelly);
    belly.scale.set(0.75, 0.78, 1.3);
    belly.position.set(0, -0.05, 0.06);
    bodyGroup.add(belly);

    neckGroup.position.set(0, 0.12, 0.28);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 16), emerald);
    headGroup.add(head);

    const gorget = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 14), ruby);
    gorget.scale.set(1.02, 0.72, 0.85);
    gorget.position.set(0, -0.06, 0.05);
    headGroup.add(gorget);

    [-1, 1].forEach((side) => {
      const eye = createEye(0.028, 0x111111);
      eye.position.set(side * 0.105, 0.02, 0.06);
      eye.rotation.y = side * 0.9;
      headGroup.add(eye);
    });

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.42, 10), darkWing);
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(0, -0.01, 0.31);
    headGroup.add(beak);

    tailGroup = createTailFan(5, 0.38, 0.065, darkWing, 0.65);
    tailGroup.position.set(0, -0.02, -0.26);
    bodyGroup.add(tailGroup);

    leftWing = createArticulatedWing({
      side: -1, innerLen: 0.26, outerLen: 0.58, chord: 0.2,
      primaryMat: darkWing, secondaryMat: emerald, tipMat: darkWing, featherCount: 6, pointedTip: true,
    });
    rightWing = createArticulatedWing({
      side: 1, innerLen: 0.26, outerLen: 0.58, chord: 0.2,
      primaryMat: darkWing, secondaryMat: emerald, tipMat: darkWing, featherCount: 6, pointedTip: true,
    });
    leftWing.innerPivot.position.set(-0.14, 0.06, 0.06);
    rightWing.innerPivot.position.set(0.14, 0.06, 0.06);
    bodyGroup.add(leftWing.innerPivot, rightWing.innerPivot);
  } else if (speciesId === 'seagull') {
    const pureWhite = makeMat(0xf5f7fa, 0.5);
    const pearlGrey = makeMat(0x9fb0c2, 0.52);
    const blackTip = makeMat(0x161b22, 0.45);
    const beakYellow = makeMat(0xf59e0b, 0.35);
    const redSpot = makeMat(0xdc2626, 0.35);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 18), pureWhite);
    torso.scale.set(0.84, 0.8, 1.9);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 14), pearlGrey);
    mantle.scale.set(0.82, 0.55, 1.45);
    mantle.position.set(0, 0.1, -0.04);
    bodyGroup.add(mantle);

    neckGroup.position.set(0, 0.15, 0.56);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.22, 14), pureWhite);
    neck.rotation.x = 0.35;
    neckGroup.add(neck);

    headGroup.position.set(0, 0.1, 0.08);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 16), pureWhite);
    head.scale.set(0.92, 0.94, 1.15);
    headGroup.add(head);

    [-1, 1].forEach((side) => {
      const eye = createEye(0.032, 0xfcd34d);
      eye.position.set(side * 0.125, 0.03, 0.08);
      eye.rotation.y = side * 0.92;
      headGroup.add(eye);
    });

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.26, 12), beakYellow);
    beak.rotation.x = Math.PI * 0.52;
    beak.position.set(0, -0.02, 0.26);
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), redSpot);
    spot.position.set(0, -0.045, 0.31);
    headGroup.add(beak, spot);

    tailGroup = createTailFan(7, 0.58, 0.11, pureWhite, 0.5);
    tailGroup.position.set(0, 0.02, -0.58);
    bodyGroup.add(tailGroup);

    leftWing = createArticulatedWing({
      side: -1, innerLen: 0.72, outerLen: 0.98, chord: 0.46,
      primaryMat: pearlGrey, secondaryMat: pearlGrey, tipMat: blackTip, featherCount: 7, pointedTip: true,
    });
    rightWing = createArticulatedWing({
      side: 1, innerLen: 0.72, outerLen: 0.98, chord: 0.46,
      primaryMat: pearlGrey, secondaryMat: pearlGrey, tipMat: blackTip, featherCount: 7, pointedTip: true,
    });
    leftWing.innerPivot.position.set(-0.24, 0.08, 0.12);
    rightWing.innerPivot.position.set(0.24, 0.08, 0.12);
    bodyGroup.add(leftWing.innerPivot, rightWing.innerPivot);
  } else {
    const warmBrown = makeMat(0x6b472b, 0.75);
    const tawny = makeMat(0xa6784e, 0.72);
    const facialCream = makeMat(0xdcc7ab, 0.75);
    const darkBrown = makeMat(0x2f1e12, 0.7);
    const beakDark = makeMat(0x221b18, 0.45);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.38, 22, 18), warmBrown);
    torso.scale.set(0.98, 0.94, 1.55);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), tawny);
    chest.scale.set(0.88, 0.85, 1.32);
    chest.position.set(0, -0.05, 0.1);
    bodyGroup.add(chest);

    neckGroup.position.set(0, 0.2, 0.44);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 18), warmBrown);
    head.scale.set(1.06, 0.95, 0.95);
    headGroup.add(head);

    [-1, 1].forEach((side) => {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.04, 18), facialCream);
      disc.rotation.x = Math.PI * 0.5;
      disc.position.set(side * 0.105, 0.01, 0.2);
      headGroup.add(disc);

      const eye = createEye(0.058, 0xff8c00);
      eye.position.set(side * 0.105, 0.015, 0.21);
      headGroup.add(eye);

      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.19, 8), darkBrown);
      tuft.position.set(side * 0.17, 0.23, 0.06);
      tuft.rotation.z = side * -0.42;
      tuft.rotation.x = -0.25;
      headGroup.add(tuft);
    });

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 10), beakDark);
    beak.rotation.x = Math.PI * 0.62;
    beak.position.set(0, -0.04, 0.25);
    headGroup.add(beak);

    tailGroup = createTailFan(7, 0.55, 0.14, warmBrown, 0.62);
    tailGroup.position.set(0, -0.02, -0.52);
    bodyGroup.add(tailGroup);

    leftWing = createArticulatedWing({
      side: -1, innerLen: 0.72, outerLen: 0.84, chord: 0.58,
      primaryMat: warmBrown, secondaryMat: tawny, tipMat: darkBrown, featherCount: 7, pointedTip: false,
    });
    rightWing = createArticulatedWing({
      side: 1, innerLen: 0.72, outerLen: 0.84, chord: 0.58,
      primaryMat: warmBrown, secondaryMat: tawny, tipMat: darkBrown, featherCount: 7, pointedTip: false,
    });
    leftWing.innerPivot.position.set(-0.3, 0.08, 0.1);
    rightWing.innerPivot.position.set(0.3, 0.08, 0.1);
    bodyGroup.add(leftWing.innerPivot, rightWing.innerPivot);
  }

  function update(elapsed, speedMultiplier = 1.0, isInspecting = false) {
    const meta = BIRD_SPECIES_DATA[speciesId];
    const phase = elapsed * (speciesId === 'hummingbird' ? 18.0 : 5.4) * speedMultiplier;

    let glideFactor = 0;
    if (speciesId === 'falcon' || speciesId === 'seagull') {
      glideFactor = Math.max(0, Math.sin(elapsed * 0.65) - 0.15) * 1.15;
      glideFactor = Math.min(1, glideFactor);
    }

    const flapAmp = (speciesId === 'hummingbird' ? 0.85 : 0.62) * (1 - glideFactor * 0.88);
    const flapSin = Math.sin(phase);
    const flapCos = Math.cos(phase);

    leftWing.innerPivot.rotation.z = -flapSin * flapAmp - 0.06;
    rightWing.innerPivot.rotation.z = flapSin * flapAmp + 0.06;

    leftWing.outerPivot.rotation.z = -flapCos * flapAmp * 0.55;
    rightWing.outerPivot.rotation.z = flapCos * flapAmp * 0.55;

    if (speciesId === 'hummingbird') {
      leftWing.innerPivot.rotation.y = Math.cos(phase) * 0.35;
      rightWing.innerPivot.rotation.y = -Math.cos(phase) * 0.35;
      bodyGroup.rotation.x = -0.32;
    } else {
      bodyGroup.rotation.x = Math.sin(elapsed * 1.4) * 0.05;
    }

    bodyGroup.position.y = -flapSin * 0.07 * (1 - glideFactor);

    if (speciesId === 'owl') {
      headGroup.rotation.y = Math.sin(elapsed * 0.9) * (isInspecting ? 0.85 : 0.45);
      headGroup.rotation.z = Math.sin(elapsed * 1.3) * 0.14;
    } else {
      headGroup.rotation.y = Math.sin(elapsed * 1.2) * (isInspecting ? 0.38 : 0.18);
      headGroup.rotation.x = Math.cos(elapsed * 1.7) * 0.08;
    }

    if (tailGroup) {
      tailGroup.rotation.x = flapSin * 0.12 + 0.06;
    }

    return meta;
  }

  return {
    id: speciesId,
    group: root,
    bodyGroup,
    update,
  };
}
