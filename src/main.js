import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import './style.css';

const ui = {
  intro: document.querySelector('#intro'),
  start: document.querySelector('#start-button'),
  title: document.querySelector('#mission-title'),
  copy: document.querySelector('#mission-copy'),
  timer: document.querySelector('#timer'),
  status: document.querySelector('#status'),
  toast: document.querySelector('#toast'),
  track: document.querySelector('#seed-track'),
  vr: document.querySelector('#vr-button'),
};

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.querySelector('#game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#70566d', 0.006);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 180);
camera.position.set(0, 1.65, 0);
camera.rotation.order = 'YXZ';
scene.add(camera);

const skyMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  side: THREE.BackSide,
  depthTest: false,
  depthWrite: false,
  vertexShader: `
    varying vec3 vSkyDirection;
    void main() {
      vSkyDirection = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    varying vec3 vSkyDirection;
    float hash(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    }
    void main() {
      vec3 direction = normalize(vSkyDirection);
      float height = direction.y;
      float daybreak = 1.0 - smoothstep(0.0, 0.37, abs(height - 0.035));
      float upperSky = smoothstep(-0.1, 0.82, height);
      vec3 color = mix(vec3(0.035, 0.075, 0.14), vec3(0.055, 0.09, 0.22), upperSky);
      color = mix(color, vec3(0.58, 0.25, 0.28), daybreak * 0.82);
      color += vec3(0.035, 0.09, 0.13) * smoothstep(-0.35, -0.04, -height);

      float sunAngle = dot(direction, normalize(vec3(-0.3, 0.14, -0.94)));
      float sunDisk = smoothstep(0.99915, 0.99965, sunAngle);
      float sunGlow = pow(max(sunAngle, 0.0), 28.0) * 0.65 + pow(max(sunAngle, 0.0), 7.0) * 0.16;
      color += vec3(1.0, 0.48, 0.23) * (sunDisk * 2.4 + sunGlow);

      float star = step(0.9987, hash(floor(direction * 260.0)));
      float starFade = smoothstep(0.12, 0.55, height) * (1.0 - daybreak * 0.8);
      color += vec3(0.52, 0.73, 1.0) * star * starFade * (0.5 + 0.5 * sin(uTime * 1.7 + sunAngle * 90.0));
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 48, 32), skyMaterial);
sky.renderOrder = -1000;
sky.frustumCulled = false;
scene.add(sky);
const sunCanvas = document.createElement('canvas');
sunCanvas.width = 256;
sunCanvas.height = 256;
const sunContext = sunCanvas.getContext('2d');
const sunGradient = sunContext.createRadialGradient(128, 128, 12, 128, 128, 128);
sunGradient.addColorStop(0, 'rgba(255, 247, 217, 1)');
sunGradient.addColorStop(0.16, 'rgba(255, 214, 159, 0.96)');
sunGradient.addColorStop(0.42, 'rgba(255, 169, 126, 0.46)');
sunGradient.addColorStop(1, 'rgba(255, 145, 128, 0)');
sunContext.fillStyle = sunGradient;
sunContext.fillRect(0, 0, 256, 256);
const sunTexture = new THREE.CanvasTexture(sunCanvas);
sunTexture.colorSpace = THREE.SRGBColorSpace;
const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({
  map: sunTexture,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
}));
sunDisc.position.set(-30, 13, -95);
sunDisc.scale.set(16, 16, 1);
sky.add(sunDisc);
scene.add(new THREE.HemisphereLight('#c2cbf1', '#29253b', 2.0));

const sun = new THREE.DirectionalLight('#fff1bd', 3.2);
sun.position.set(-16, 25, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -32;
sun.shadow.camera.right = 32;
sun.shadow.camera.top = 40;
sun.shadow.camera.bottom = -32;
sun.shadow.bias = -0.00025;
scene.add(sun);
const rimLight = new THREE.DirectionalLight('#70d3e2', 1.55);
rimLight.position.set(18, 12, -28);
scene.add(rimLight);

const world = new THREE.Group();
scene.add(world);
const clock = new THREE.Clock();
const handPosition = new THREE.Vector3();
const playerPosition = new THREE.Vector3();
const forward = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const playerVelocity = new THREE.Vector3();
const anchors = [];
const fruits = [];
const islands = [];
const pickupsGroup = new THREE.Group();
world.add(pickupsGroup);

const mats = {
  leafPink: new THREE.MeshStandardMaterial({ color: '#b47879', roughness: 0.84, flatShading: true }),
  leafLight: new THREE.MeshStandardMaterial({ color: '#79aa79', roughness: 0.82, flatShading: true }),
  vine: new THREE.MeshStandardMaterial({ color: '#a8bd70', roughness: 0.78, flatShading: true }),
  gold: new THREE.MeshStandardMaterial({ color: '#ffd17e', emissive: '#b45d3a', emissiveIntensity: 1.2, roughness: 0.3, metalness: 0.12 }),
  glow: new THREE.MeshStandardMaterial({ color: '#dcff9c', emissive: '#8be8b6', emissiveIntensity: 2.3, roughness: 0.26 }),
};

function makeBiome(colors) {
  return {
    bark: new THREE.MeshStandardMaterial({ color: colors.bark, roughness: 0.92, flatShading: true }),
    moss: new THREE.MeshStandardMaterial({ color: colors.moss, roughness: 0.94, flatShading: true }),
    grass: new THREE.MeshStandardMaterial({ color: colors.grass, roughness: 0.9, flatShading: true }),
    leaf: new THREE.MeshStandardMaterial({ color: colors.leaf, roughness: 0.86, flatShading: true }),
    leafLight: new THREE.MeshStandardMaterial({ color: colors.leafLight, roughness: 0.82, flatShading: true }),
    stone: new THREE.MeshStandardMaterial({ color: colors.stone, roughness: 0.97, flatShading: true }),
    stoneLight: new THREE.MeshStandardMaterial({ color: colors.stoneLight, roughness: 0.94, flatShading: true }),
  };
}

const biomes = {
  Start: makeBiome({ bark: '#76515a', moss: '#264c4b', grass: '#779e7a', leaf: '#326f6b', leafLight: '#9cb77e', stone: '#51485f', stoneLight: '#72627d' }),
  Fern: makeBiome({ bark: '#77565a', moss: '#27504a', grass: '#77a477', leaf: '#328071', leafLight: '#a5c584', stone: '#485165', stoneLight: '#6f7182' }),
  Tumble: makeBiome({ bark: '#805958', moss: '#59474a', grass: '#b59a6b', leaf: '#8a6d61', leafLight: '#dbc38a', stone: '#594a5b', stoneLight: '#827075' }),
  Kite: makeBiome({ bark: '#624d67', moss: '#285457', grass: '#72aa9d', leaf: '#378985', leafLight: '#a4d3bc', stone: '#46546a', stoneLight: '#728394' }),
  Lantern: makeBiome({ bark: '#885550', moss: '#51404e', grass: '#b38b70', leaf: '#8b655e', leafLight: '#deb58a', stone: '#524658', stoneLight: '#7c6570' }),
  Moss: makeBiome({ bark: '#685349', moss: '#294b42', grass: '#70986c', leaf: '#3e7759', leafLight: '#b0c586', stone: '#48495b', stoneLight: '#6d6a72' }),
  Moonbloom: makeBiome({ bark: '#70516e', moss: '#4b3b64', grass: '#9582aa', leaf: '#695a86', leafLight: '#bf91a7', stone: '#51445f', stoneLight: '#80697e' }),
};

const glowCanvas = document.createElement('canvas');
glowCanvas.width = 128;
glowCanvas.height = 128;
const glowContext = glowCanvas.getContext('2d');
const glowGradient = glowContext.createRadialGradient(64, 64, 1, 64, 64, 64);
glowGradient.addColorStop(0, 'rgba(255,255,255,0.82)');
glowGradient.addColorStop(0.18, 'rgba(255,255,255,0.52)');
glowGradient.addColorStop(0.52, 'rgba(255,255,255,0.16)');
glowGradient.addColorStop(1, 'rgba(255,255,255,0)');
glowContext.fillStyle = glowGradient;
glowContext.fillRect(0, 0, 128, 128);
const glowTexture = new THREE.CanvasTexture(glowCanvas);
glowTexture.colorSpace = THREE.SRGBColorSpace;

function glowSprite(parent, color, size, opacity = 0.56) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }));
  sprite.scale.set(size, size, 1);
  parent.add(sprite);
  return sprite;
}

function mesh(geometry, material, parent, position = [0, 0, 0], scale) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  if (scale) object.scale.set(...scale);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function addTree(parent, x, z, height, palette, bloom = false) {
  const groundY = 0.25;
  const trunk = mesh(new THREE.CylinderGeometry(0.08, 0.16, height, 7), palette.bark, parent,
    [x, groundY + height * 0.5, z]);
  trunk.rotation.z = (x > 0 ? -1 : 1) * 0.07;

  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1;
    const branch = mesh(new THREE.CylinderGeometry(0.035, 0.08, height * 0.48, 5), palette.bark, parent,
      [x + side * 0.26, groundY + height * 0.72, z]);
    branch.rotation.z = -side * 0.62;
  }

  const crownY = groundY + height + 0.18;
  const crownPositions = [[0, 0.22, 0], [-0.27, 0, 0.1], [0.25, 0.04, -0.16], [0.05, -0.08, 0.28]];
  crownPositions.forEach(([cx, cy, cz], i) => {
    const crownSize = 0.36 + (i % 2) * 0.075 + (bloom ? 0.11 : 0);
    const crown = mesh(new THREE.IcosahedronGeometry(crownSize, 1),
      bloom && i % 2 === 0 ? mats.leafPink : i % 2 ? palette.leafLight : palette.leaf,
      parent, [x + cx, crownY + cy, z + cz], [1.1, 0.82 + (i % 2) * 0.12, 1]);
    crown.rotation.y = i * 0.73;
  });

  if (bloom) {
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4;
      const petal = mesh(new THREE.IcosahedronGeometry(0.16, 1), mats.gold, parent,
        [x + Math.cos(angle) * 0.48, crownY + 0.12, z + Math.sin(angle) * 0.48], [0.7, 1.25, 0.7]);
      petal.rotation.z = Math.cos(angle) * 0.35;
    }
    mesh(new THREE.SphereGeometry(0.18, 10, 8), mats.glow, parent, [x, crownY + 0.16, z]);
  }
}

function addIsland(x, y, z, radius, label) {
  const palette = biomes[label] || biomes.Fern;
  const group = new THREE.Group();
  group.position.set(x, y, z);
  world.add(group);
  mesh(new THREE.CylinderGeometry(radius * 0.98, radius * 0.54, 1.42, 11, 2), palette.stone, group, [0, -0.57, 0]);
  mesh(new THREE.CylinderGeometry(radius, radius * 0.91, 0.25, 12), palette.moss, group, [0, 0.12, 0]);
  const turf = mesh(new THREE.CircleGeometry(radius * 0.94, 14), palette.grass, group, [0, 0.247, 0]);
  turf.rotation.x = -Math.PI / 2;

  const detailCount = label === 'Start' ? 8 : Math.max(10, Math.floor(radius * 4));
  for (let i = 0; i < detailCount; i++) {
    const angle = i * Math.PI * 2 / detailCount + (label.length % 3) * 0.21;
    const edge = radius * (0.64 + (i % 3) * 0.055);
    const px = Math.cos(angle) * edge;
    const pz = Math.sin(angle) * edge;
    const patchSize = label === 'Start' ? 0.105 : 0.24 + (i % 2) * 0.08;
    const patch = mesh(new THREE.IcosahedronGeometry(patchSize, 1),
      i % 3 === 0 ? palette.leafLight : palette.leaf, group, [px, 0.32, pz],
      [1.25, 0.52, 0.92]);
    patch.rotation.y = angle;
    for (let blade = 0; blade < 2; blade++) {
      const bladeAngle = angle + (blade ? 0.22 : -0.22);
      const bladeHeight = (0.16 + ((i + blade) % 3) * 0.045) * (label === 'Start' ? 0.62 : 1);
      const grassBlade = mesh(new THREE.ConeGeometry(0.055, bladeHeight, 4),
        blade ? palette.leafLight : palette.grass, group,
        [px + Math.cos(bladeAngle) * 0.12, 0.37 + bladeHeight * 0.42, pz + Math.sin(bladeAngle) * 0.12]);
      grassBlade.rotation.z = Math.sin(bladeAngle) * 0.32;
      grassBlade.rotation.x = Math.cos(bladeAngle) * 0.32;
    }
  }

  const treeCount = label === 'Moonbloom' ? 5 : label === 'Start' ? 0 : radius > 2.5 ? 2 : 1;
  for (let i = 0; i < treeCount; i++) {
    const angle = i * Math.PI * 2 / treeCount + label.length * 0.37;
    const treeX = Math.cos(angle) * radius * 0.5;
    const treeZ = Math.sin(angle) * radius * 0.5;
    addTree(group, treeX, treeZ, 1.35 + (i % 3) * 0.22, palette, label === 'Moonbloom' && i === 2);
  }

  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI * 0.5 + label.length;
    const flower = mesh(new THREE.SphereGeometry(0.13, 9, 7), mats.glow, group,
      [Math.cos(angle) * radius * 0.33, 0.4, Math.sin(angle) * radius * 0.33], [1.3, 0.55, 1]);
    flower.material = i % 2 ? mats.glow : mats.gold;
  }

  if (label !== 'Start') {
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4 + label.length;
      const shard = mesh(new THREE.IcosahedronGeometry(0.34 + (i % 2) * 0.12, 0),
        i % 2 ? palette.stoneLight : palette.stone, group,
        [Math.cos(angle) * radius * 0.58, -0.83 - (i % 3) * 0.14, Math.sin(angle) * radius * 0.58],
        [1.45, 1.05, 0.9]);
      shard.rotation.set(angle * 0.2, angle, angle * 0.15);
    }

    const water = new THREE.MeshBasicMaterial({
      color: '#70c8d0',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    for (let i = 0; i < 2; i++) {
      const angle = label.length * 0.3 + i * Math.PI;
      const length = 1.6 + (i % 2) * 0.65;
      const stream = mesh(new THREE.CylinderGeometry(0.035, 0.13, length, 7, 2), water, group,
        [Math.cos(angle) * radius * 0.44, -0.7 - length * 0.5, Math.sin(angle) * radius * 0.44]);
      stream.castShadow = false;
      stream.receiveShadow = false;
    }

    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 0.67 + label.length;
      const length = 1.15 + (i % 2) * 0.55;
      const root = mesh(new THREE.CylinderGeometry(0.018, 0.045, length, 5), mats.vine, group,
        [Math.cos(angle) * radius * 0.72, -0.42 - length * 0.5, Math.sin(angle) * radius * 0.72]);
      root.rotation.z = Math.cos(angle) * 0.1;
      root.rotation.x = Math.sin(angle) * 0.1;
    }
  }

  islands.push({ group, radius, label });
  return group;
}

function addAnchor(position, index) {
  const group = new THREE.Group();
  group.position.set(...position);
  world.add(group);
  const ring = mesh(new THREE.TorusGeometry(0.31, 0.065, 8, 16), mats.vine, group);
  ring.rotation.x = Math.PI / 2;
  mesh(new THREE.SphereGeometry(0.13, 9, 7), mats.glow, group);
  glowSprite(group, '#caffad', 1.2, 0.44);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.018, 6, 20),
    new THREE.MeshBasicMaterial({ color: '#caff90', transparent: true, opacity: 0.45 }));
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  anchors.push({ group, ring, halo, index });
}

function addFruit(position, index) {
  const group = new THREE.Group();
  group.position.set(...position);
  pickupsGroup.add(group);
  const body = mesh(new THREE.IcosahedronGeometry(0.22, 1), mats.gold, group);
  mesh(new THREE.SphereGeometry(0.07, 8, 6), mats.glow, group, [0, 0.05, 0.16]);
  const leaf = mesh(new THREE.ConeGeometry(0.07, 0.2, 4), mats.leafLight, group, [0, 0.26, 0]);
  leaf.rotation.z = -0.45;
  const aura = glowSprite(group, '#ffbd79', 1.8, 0.52);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 6, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe99a', transparent: true, opacity: 0.65 }));
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  fruits.push({ group, body, halo, aura, baseY: position[1], phase: index * 1.7, found: false });
}

const clouds = [];
const windLanes = [];
let moonGate;
function addCloud(position, size, phase) {
  const group = new THREE.Group();
  group.position.set(...position);
  world.add(group);
  const material = new THREE.MeshBasicMaterial({
    color: phase % 2 ? '#f2b5ae' : '#9da9c9',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  for (let i = 0; i < 7; i++) {
    const puff = mesh(new THREE.IcosahedronGeometry(1, 1), material, group,
      [(i - 3) * size * 0.34, Math.sin(i * 2.2 + phase) * size * 0.12, Math.cos(i * 1.7 + phase) * size * 0.1],
      [size * (0.34 + (i % 3) * 0.08), size * (0.22 + (i % 2) * 0.07), size * 0.25]);
    puff.castShadow = false;
    puff.receiveShadow = false;
  }
  clouds.push({ group, baseX: position[0], phase });
}

function addWindLane(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const veilMaterial = new THREE.MeshBasicMaterial({ color: '#62bfc8', transparent: true, opacity: 0.075, depthWrite: false });
  const veil = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.045, 7, false),
    veilMaterial);
  veil.castShadow = false;
  veil.renderOrder = 1;
  world.add(veil);
  const filamentMaterial = new THREE.MeshBasicMaterial({ color: '#5ac5c7', transparent: true, opacity: 0.28, depthWrite: false });
  const filament = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.012, 6, false),
    filamentMaterial);
  filament.castShadow = false;
  filament.renderOrder = 2;
  world.add(filament);
  windLanes.push({ veilMaterial, filamentMaterial, phase: windLanes.length * 1.8 });
}

function addMoonGate() {
  const frame = new THREE.Group();
  frame.position.set(-3.2, 15, -47);
  world.add(frame);
  moonGate = frame;
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: '#655975',
    emissive: '#342d57',
    emissiveIntensity: 0.7,
    roughness: 0.7,
    metalness: 0.1,
  });
  const outer = mesh(new THREE.TorusGeometry(12, 0.34, 10, 72), frameMaterial, frame);
  outer.rotation.y = -0.08;
  const inner = mesh(new THREE.TorusGeometry(10.6, 0.055, 8, 72), mats.glow, frame, [0, 0, 0]);
  inner.rotation.y = -0.08;
  inner.material = new THREE.MeshBasicMaterial({ color: '#f5b88d', transparent: true, opacity: 0.54, depthWrite: false });
  inner.castShadow = false;
  frame.rotation.z = -0.06;
}

addIsland(0, 0, 0, 3.7, 'Start');
addIsland(-1.6, 1.5, -8, 2.8, 'Fern');
addIsland(3.2, 3.55, -15.5, 2.55, 'Tumble');
addIsland(8, 5.3, -22, 2.35, 'Kite');
addIsland(2.4, 7.1, -28.5, 2.75, 'Lantern');
addIsland(-4.2, 8.9, -35.5, 2.65, 'Moss');
addIsland(-3.2, 10.35, -42, 4.1, 'Moonbloom');
addWindLane([[-1.4, 2.4, -4.2], [-2.4, 2.9, -8], [-0.7, 4.2, -11.8], [3.2, 4.9, -15.5]]);
addWindLane([[3.2, 4.9, -15.5], [6.8, 6.2, -18.6], [8, 6.6, -22], [5.4, 8, -25.7], [2.4, 8.4, -28.5]]);
addWindLane([[2.4, 8.4, -28.5], [-0.6, 9.5, -32], [-4.2, 10.3, -35.5], [-3.6, 11.6, -39], [-3.2, 12.6, -42]]);
addCloud([-13, 9, -26], 3.8, 1);
addCloud([12, 13, -39], 4.7, 2);
addCloud([-14, 17, -55], 5.6, 3);
addCloud([16, 8, -64], 4.2, 4);
addMoonGate();

[
  [-0.5, 1.8, -1.7], [-1.6, 3.8, -7.3], [1.4, 5.1, -12.7],
  [5.5, 6.7, -18.5], [6.9, 8.4, -23.5], [3, 9.3, -29.4],
  [-1.1, 11.3, -35.8], [-4.6, 12.6, -39],
].forEach((position, index) => addAnchor(position, index));

[
  [-0.2, 2.25, -5.7], [-2.4, 3.55, -10.1], [1.2, 5.0, -14.1],
  [5.6, 6.85, -20.3], [5.5, 8.45, -25.9], [1.8, 9.7, -32],
].forEach((position, index) => addFruit(position, index));

const goal = new THREE.Group();
goal.position.set(-3.2, 12.15, -42);
world.add(goal);
const goalRing = mesh(new THREE.TorusGeometry(1.05, 0.1, 10, 36), mats.glow, goal, [0, 0.5, 0]);
goalRing.rotation.x = Math.PI / 2;
const goalCore = mesh(new THREE.IcosahedronGeometry(0.38, 1), mats.gold, goal, [0, 0.5, 0]);
const goalAura = glowSprite(goal, '#caffad', 5.4, 0.36);
goalAura.position.y = 0.5;
const goalLight = new THREE.PointLight('#caff90', 5, 10);
goalLight.position.set(0, 0.7, 0);
goal.add(goalLight);

const skySeeds = new THREE.Group();
world.add(skySeeds);
for (let i = 0; i < 80; i++) {
  const seed = mesh(new THREE.SphereGeometry(0.025 + (i % 4) * 0.008, 5, 4), mats.glow, skySeeds,
    [Math.sin(i * 83.1) * 24, 4 + (i * 13 % 25), -5 - (i * 17 % 65)]);
  seed.material = new THREE.MeshBasicMaterial({ color: i % 5 ? '#d5ffb2' : '#ffeaa3', transparent: true, opacity: 0.48 });
  seed.castShadow = false;
}

const playerRig = { started: false, won: false, elapsed: 0, seedCount: 0, checkpointIsland: null };
const checkpointRoot = new THREE.Vector3();
const gamepadSources = new Map();
const handStates = new Map();
const controllerFactory = new XRControllerModelFactory();
const controllers = [];

for (let index = 0; index < 2; index++) {
  const controller = renderer.xr.getController(index);
  controller.addEventListener('connected', (event) => gamepadSources.set(controller, event.data));
  controller.addEventListener('disconnected', () => gamepadSources.delete(controller));
  controller.addEventListener('squeezestart', () => beginGrab(controller));
  controller.addEventListener('squeezeend', () => endGrab(controller));
  controller.addEventListener('selectstart', () => {
    if (!handStates.has(controller)) beginGrab(controller);
    collectFromHand(controller);
  });
  controller.addEventListener('selectend', () => endGrab(controller));
  scene.add(controller);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 8),
    new THREE.MeshStandardMaterial({ color: '#d6c98a', roughness: 0.66, emissive: '#6f8e3f', emissiveIntensity: 0.28 }));
  palm.position.z = -0.07;
  controller.add(palm);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 7, 14),
    new THREE.MeshStandardMaterial({ color: '#81b96d', roughness: 0.65 }));
  cuff.position.z = -0.07;
  controller.add(cuff);
  const grip = renderer.xr.getControllerGrip(index);
  grip.add(controllerFactory.createControllerModel(grip));
  scene.add(grip);
  controllers.push(controller);
}

const vrButton = VRButton.createButton(renderer);
vrButton.textContent = 'ENTER VR';
ui.vr.appendChild(vrButton);
const hideUnavailableVR = new MutationObserver(() => {
  if (/VR NOT (SUPPORTED|ALLOWED)/.test(vrButton.textContent)) {
    ui.vr.hidden = true;
    hideUnavailableVR.disconnect();
  }
});
hideUnavailableVR.observe(vrButton, { childList: true });
renderer.xr.addEventListener('sessionstart', () => {
  beginGame();
  toast('YOU’RE IN THE CANOPY');
});
renderer.xr.addEventListener('sessionend', () => {
  handStates.clear();
  playerVelocity.set(0, 0, 0);
});

for (let i = 0; i < fruits.length; i++) {
  const dot = document.createElement('span');
  dot.className = 'seed-dot';
  dot.setAttribute('aria-hidden', 'true');
  ui.track.appendChild(dot);
}

let audioContext;
function tone(frequency, duration = 0.12, type = 'sine', volume = 0.035) {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === 'suspended') audioContext.resume();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.55, audioContext.currentTime + duration);
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (error) {
    console.warn('Monket audio could not start:', error);
  }
}

let toastTimeout;
function toast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => ui.toast.classList.remove('visible'), 1750);
}

let statusTimeout;
function setStatus(message) {
  ui.status.textContent = message;
  ui.status.classList.add('visible');
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => ui.status.classList.remove('visible'), 1250);
}

function beginGame() {
  if (playerRig.started) return;
  playerRig.started = true;
  playerRig.elapsed = 0;
  ui.intro.classList.add('hidden');
  ui.status.textContent = 'GRIP A VINE. PULL. LET GO.';
  ui.status.classList.add('visible');
  setTimeout(() => ui.status.classList.remove('visible'), 2600);
}

ui.start.addEventListener('click', () => {
  beginGame();
  tone(460, 0.16);
});

const keys = new Set();
window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'KeyE' && !event.repeat) beginDesktopGrab();
  if (event.code === 'Space' && !event.repeat && playerRig.started) {
    playerVelocity.y = Math.max(playerVelocity.y, 4.5);
    tone(190, 0.12, 'triangle', 0.025);
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.code === 'KeyE') endGrab('desktop');
});
window.addEventListener('blur', () => keys.clear());

renderer.domElement.addEventListener('pointerdown', () => {
  if (playerRig.started && !renderer.xr.isPresenting) renderer.domElement.requestPointerLock?.();
});
window.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === renderer.domElement && !renderer.xr.isPresenting) {
    camera.rotation.y -= event.movementX * 0.0022;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - event.movementY * 0.0022, -1.45, 1.45);
  }
});

function nearestAnchor(position, maxDistance = 2.2) {
  let nearest = null;
  let closest = maxDistance;
  const anchorPosition = new THREE.Vector3();
  for (const anchor of anchors) {
    anchor.group.getWorldPosition(anchorPosition);
    const distance = anchorPosition.distanceTo(position);
    if (distance < closest) {
      nearest = anchor;
      closest = distance;
    }
  }
  return nearest;
}

function beginGrab(controller) {
  if (!playerRig.started || playerRig.won || handStates.has(controller)) return;
  controller.getWorldPosition(handPosition);
  const anchor = nearestAnchor(handPosition);
  if (!anchor) {
    setStatus('REACH FOR A GLOWING VINE');
    return;
  }
  handStates.set(controller, { previous: handPosition.clone(), anchor });
  anchor.group.scale.setScalar(1.28);
  setStatus('GOT IT — PULL AND RELEASE');
  tone(280, 0.1, 'triangle', 0.022);
}

function beginDesktopGrab() {
  if (!playerRig.started || playerRig.won || handStates.has('desktop')) return;
  camera.getWorldPosition(handPosition);
  const anchor = nearestAnchor(handPosition, 5.2);
  if (!anchor) {
    setStatus('MOVE CLOSER TO A GLOWING VINE');
    return;
  }
  handStates.set('desktop', { previous: handPosition.clone(), anchor });
  anchor.group.scale.setScalar(1.28);
  setStatus('VINE GRABBED — PULL WITH WASD');
  tone(280, 0.1, 'triangle', 0.022);
}

function endGrab(controller) {
  const state = handStates.get(controller);
  if (!state) return;
  state.anchor.group.scale.setScalar(1);
  handStates.delete(controller);
  if (playerVelocity.length() > 2.5) {
    tone(210, 0.15, 'sawtooth', 0.014);
    setStatus('LET THE CANOPY CARRY YOU');
  }
}

function collectFromHand(controller) {
  controller.getWorldPosition(handPosition);
  const localHand = world.worldToLocal(handPosition.clone());
  for (const fruit of fruits) {
    if (!fruit.found && fruit.group.position.distanceTo(localHand) < 1) collectFruit(fruit);
  }
}

function collectFruit(fruit) {
  if (fruit.found) return;
  fruit.found = true;
  pickupsGroup.remove(fruit.group);
  playerRig.seedCount++;
  ui.track.children[playerRig.seedCount - 1]?.classList.add('found');
  ui.track.setAttribute('aria-label', `Sunseeds collected: ${playerRig.seedCount} of 6`);
  ui.title.textContent = `${playerRig.seedCount} / 6 Sunseeds`;
  ui.copy.textContent = playerRig.seedCount === fruits.length ? 'The Moonbloom is awake. Find the glowing nest.' : 'The Moonbloom is waiting up ahead.';
  toast(playerRig.seedCount === fruits.length ? 'THE MOONBLOOM IS AWAKE' : 'SUNSEED FOUND');
  tone(490 + playerRig.seedCount * 75, 0.26, 'sine', 0.045);
  for (const controller of controllers) {
    const actuator = gamepadSources.get(controller)?.gamepad?.hapticActuators?.[0];
    actuator?.pulse?.(0.45, 90);
  }
}

function getPlayerPosition(target) {
  camera.getWorldPosition(target);
  return world.worldToLocal(target);
}

function translatePlayer(direction, distance) {
  world.position.addScaledVector(direction, -distance);
}

function updateDesktop(dt) {
  const x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const z = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const vertical = handStates.has('desktop')
    ? Number(keys.has('Space')) - Number(keys.has('ShiftLeft') || keys.has('ShiftRight'))
    : 0;
  if (!x && !z && !vertical) return;
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();
  const move = forward.multiplyScalar(z).addScaledVector(right, x);
  move.y = vertical;
  if (move.lengthSq()) move.normalize();
  if (handStates.has('desktop')) {
    const pull = move.clone().multiplyScalar(-dt * 4.5);
    world.position.add(pull);
    playerVelocity.copy(pull).multiplyScalar(-1 / dt);
  } else {
    translatePlayer(move, dt * 4.2);
  }
}

let snapTurnReady = true;
function updateXRInputs(dt) {
  for (const controller of controllers) {
    const source = gamepadSources.get(controller);
    const gamepad = source?.gamepad;
    if (!gamepad) continue;
    const axes = gamepad.axes;
    const offset = axes.length >= 4 ? 2 : 0;
    const x = axes[offset] || 0;
    const y = axes[offset + 1] || 0;
    if (source.handedness === 'left' && (Math.abs(x) > 0.14 || Math.abs(y) > 0.14)) {
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, up).normalize();
      const move = forward.multiplyScalar(-y).addScaledVector(right, x).normalize();
      translatePlayer(move, Math.hypot(x, y) * dt * 3.9);
    }
    if (source.handedness === 'right' && Math.abs(x) < 0.35) snapTurnReady = true;
    if (source.handedness === 'right' && Math.abs(x) > 0.7 && snapTurnReady) {
      const angle = -Math.sign(x) * Math.PI / 4;
      camera.getWorldPosition(handPosition);
      world.position.sub(handPosition);
      world.position.applyAxisAngle(up, angle);
      world.position.add(handPosition);
      world.rotation.y += angle;
      snapTurnReady = false;
    }
  }

  for (const [controller, state] of handStates) {
    if (controller === 'desktop') continue;
    controller.getWorldPosition(handPosition);
    const delta = handPosition.clone().sub(state.previous);
    if (delta.lengthSq() > 0.000002) {
      const pull = delta.multiplyScalar(1.22);
      world.position.sub(pull);
      playerVelocity.copy(pull).multiplyScalar(1 / dt);
      if (playerVelocity.length() > 13) playerVelocity.setLength(13);
    }
    state.previous.copy(handPosition);
  }
}

function settleOnPlatforms() {
  getPlayerPosition(playerPosition);
  const feetY = playerPosition.y - 1.65;
  let standing = null;
  for (const island of islands) {
    const localX = playerPosition.x - island.group.position.x;
    const localZ = playerPosition.z - island.group.position.z;
    const horizontalDistance = Math.hypot(localX, localZ);
    const top = island.group.position.y + 0.25;
    if (horizontalDistance < island.radius * 0.82 && feetY <= top + 0.12 && feetY >= top - 1.1) {
      if (!standing || top > standing.top) standing = { top, island };
    }
  }

  if (standing && playerVelocity.y <= 0) {
    world.position.y += feetY - standing.top;
    playerVelocity.y = 0;
    if (!playerRig.checkpointIsland) {
      playerRig.checkpointIsland = standing.island;
      checkpointRoot.copy(world.position);
    } else if (standing.island !== playerRig.checkpointIsland && standing.island.label !== 'Moonbloom') {
      playerRig.checkpointIsland = standing.island;
      checkpointRoot.copy(world.position);
      toast(`CHECKPOINT · ${standing.island.label.toUpperCase()}`);
    }
  }
}

function updateGame(dt) {
  const playing = playerRig.started && !playerRig.won;
  const frameTime = Math.min(dt, 0.04);
  if (playing) {
    playerRig.elapsed += frameTime;
    updateDesktop(frameTime);
    updateXRInputs(frameTime);
    if (!handStates.size) {
      playerVelocity.y -= 9.8 * frameTime;
      playerVelocity.x *= Math.exp(-0.2 * frameTime);
      playerVelocity.z *= Math.exp(-0.2 * frameTime);
      world.position.addScaledVector(playerVelocity, -frameTime);
    }
    settleOnPlatforms();
    getPlayerPosition(playerPosition);

    if (playerPosition.y < -8) {
      world.position.copy(checkpointRoot);
      playerVelocity.set(0, 0, 0);
      handStates.clear();
      toast('THE CANOPY CAUGHT YOU — TRY AGAIN');
      tone(130, 0.28, 'triangle', 0.025);
    }

    for (const fruit of fruits) {
      if (!fruit.found && fruit.group.position.distanceTo(playerPosition) < 0.9) collectFruit(fruit);
    }
    if (playerRig.seedCount === fruits.length && playerPosition.distanceTo(goal.position) < 2.25) {
      playerRig.won = true;
      ui.title.textContent = 'Moonbloom awake';
      ui.copy.textContent = 'A beautiful run. The canopy is yours.';
      ui.status.textContent = 'RUN COMPLETE';
      ui.status.classList.add('visible');
      toast(`CANOPY RUN COMPLETE · ${formatTime(playerRig.elapsed)}`);
      tone(520, 0.45, 'sine', 0.055);
      setTimeout(() => tone(780, 0.5, 'sine', 0.04), 180);
    }
    ui.timer.textContent = formatTime(playerRig.elapsed);
  }

  const time = clock.elapsedTime;
  for (const fruit of fruits) {
    if (fruit.found) continue;
    fruit.group.position.y = fruit.baseY + Math.sin(time * 1.65 + fruit.phase) * 0.16;
    fruit.group.rotation.y = time * 0.72 + fruit.phase;
    fruit.halo.rotation.z = time * 0.45;
    fruit.aura.material.opacity = 0.4 + (Math.sin(time * 2.2 + fruit.phase) + 1) * 0.08;
    fruit.aura.scale.setScalar(1.65 + Math.sin(time * 1.8 + fruit.phase) * 0.12);
  }
  for (const anchor of anchors) {
    anchor.group.rotation.y = time * 0.35 + anchor.index;
    anchor.halo.material.opacity = 0.34 + Math.sin(time * 2 + anchor.index) * 0.12;
  }
  for (const cloud of clouds) {
    cloud.group.position.x = cloud.baseX + Math.sin(time * 0.1 + cloud.phase) * 0.6;
  }
  for (const lane of windLanes) {
    lane.filamentMaterial.opacity = 0.21 + (Math.sin(time * 1.4 + lane.phase) + 1) * 0.08;
    lane.veilMaterial.opacity = 0.055 + (Math.sin(time * 1.1 + lane.phase) + 1) * 0.02;
  }
  if (moonGate) moonGate.rotation.z = -0.06 + Math.sin(time * 0.17) * 0.018;
  camera.getWorldPosition(sky.position);
  skyMaterial.uniforms.uTime.value = time;
  goal.rotation.y = Math.sin(time * 0.35) * 0.08;
  goalCore.rotation.y = time * 0.8;
  goalCore.rotation.x = time * 0.33;
  goalAura.material.opacity = 0.3 + (Math.sin(time * 1.7) + 1) * 0.05;
  goalAura.scale.setScalar(5.2 + Math.sin(time * 1.1) * 0.25);
  skySeeds.children.forEach((seed, index) => {
    seed.material.opacity = 0.27 + (Math.sin(time * 1.7 + index * 1.9) + 1) * 0.13;
  });
}

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
});

renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  updateGame(dt);
  renderer.render(scene, camera);
});
