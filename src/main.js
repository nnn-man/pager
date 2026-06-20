import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MMDAnimationHelper } from 'three/addons/animation/MMDAnimationHelper.js';
import { MMDLoader } from 'three/addons/loaders/MMDLoader.js';
import JSZip from 'jszip';

const canvas = document.querySelector('#stage');
const modelZipInput = document.querySelector('#modelZipInput');
const modelDirInput = document.querySelector('#modelDirInput');
const motionInput = document.querySelector('#motionInput');
const playButton = document.querySelector('#playButton');
const resetMotionButton = document.querySelector('#resetMotionButton');
const deviceButton = document.querySelector('#deviceButton');
const recenterButton = document.querySelector('#recenterButton');
const frameButton = document.querySelector('#frameButton');
const fullscreenButton = document.querySelector('#fullscreenButton');
const gridToggle = document.querySelector('#gridToggle');
const sensitivityRange = document.querySelector('#sensitivityRange');
const distanceRange = document.querySelector('#distanceRange');
const collapsePanel = document.querySelector('#collapsePanel');
const openPanel = document.querySelector('#openPanel');
const panel = document.querySelector('.panel');
const statusLine = document.querySelector('#statusLine');
const logBox = document.querySelector('#logBox');

const manager = new THREE.LoadingManager();
const loader = new MMDLoader(manager);
const clock = new THREE.Clock();
const scene = new THREE.Scene();

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = false;

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
camera.position.set(0, 12, 32);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 10, 0);
controls.update();

const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222244, 2.1);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(7, 14, 9);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xfff0f8, 0.8);
fillLight.position.set(-8, 7, -8);
scene.add(fillLight);

const grid = new THREE.GridHelper(40, 40, 0x62658f, 0x32354d);
grid.material.transparent = true;
grid.material.opacity = 0.32;
scene.add(grid);

const state = {
  assets: null,
  mesh: null,
  helper: null,
  modelBox: new THREE.Box3(),
  lookTarget: new THREE.Vector3(0, 10, 0),
  cameraRadius: 30,
  baseCameraRadius: 30,
  playing: false,
  motionUrls: [],
  motionUrlSet: new Set(),
  deviceCamera: {
    enabled: false,
    neutral: null,
    last: null,
    listener: null
  }
};

manager.setURLModifier((url) => resolveAssetUrl(url));
manager.onStart = (url, loaded, total) => {
  writeLog(`loading: ${shortUrl(url)} (${loaded}/${total})`);
};
manager.onError = (url) => {
  writeLog(`missing or failed: ${shortUrl(url)}`);
};

modelZipInput.addEventListener('change', async (event) => {
  const [file] = [...event.target.files];
  if (!file) return;
  await runSafely(async () => {
    setStatus('ZIPを展開しています…');
    const assets = await createAssetSetFromZip(file);
    await loadModelFromAssets(assets);
  });
  modelZipInput.value = '';
});

modelDirInput.addEventListener('change', async (event) => {
  const files = [...event.target.files];
  if (files.length === 0) return;
  await runSafely(async () => {
    setStatus('フォルダ内のPMX/PMDとテクスチャを登録しています…');
    const assets = createAssetSetFromFiles(files, 'local folder');
    await loadModelFromAssets(assets);
  });
  modelDirInput.value = '';
});

motionInput.addEventListener('change', async (event) => {
  const files = [...event.target.files];
  if (files.length === 0) return;
  await runSafely(async () => {
    await loadMotionFiles(files);
  });
  motionInput.value = '';
});

playButton.addEventListener('click', () => {
  state.playing = !state.playing;
  updatePlaybackButtons();
});

resetMotionButton.addEventListener('click', () => {
  if (!state.helper || !state.mesh) return;
  state.helper.objects?.get?.(state.mesh)?.mixer?.setTime?.(0);
  state.playing = false;
  updatePlaybackButtons();
});

deviceButton.addEventListener('click', async () => {
  await runSafely(async () => {
    if (state.deviceCamera.enabled) {
      disableDeviceCamera();
    } else {
      await enableDeviceCamera();
    }
  });
});

recenterButton.addEventListener('click', () => {
  if (!state.deviceCamera.last) return;
  state.deviceCamera.neutral = { ...state.deviceCamera.last };
  setStatus('現在のスマホ姿勢を正面として再設定しました。');
});

frameButton.addEventListener('click', () => frameModel());

fullscreenButton.addEventListener('click', async () => {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.();
  } else {
    await document.exitFullscreen?.();
  }
});

gridToggle.addEventListener('change', () => {
  grid.visible = gridToggle.checked;
});

sensitivityRange.addEventListener('input', () => {
  if (state.deviceCamera.last && state.deviceCamera.enabled) {
    setStatus('姿勢カメラの反応を変更しました。');
  }
});

distanceRange.addEventListener('input', () => {
  state.cameraRadius = state.baseCameraRadius * Number(distanceRange.value);
});

collapsePanel.addEventListener('click', () => {
  panel.classList.add('is-collapsed');
  openPanel.classList.add('is-visible');
});

openPanel.addEventListener('click', () => {
  panel.classList.remove('is-collapsed');
  openPanel.classList.remove('is-visible');
});

window.addEventListener('resize', resizeRenderer);
resizeRenderer();
animate();

async function runSafely(task) {
  try {
    await task();
  } catch (error) {
    console.error(error);
    setStatus(error?.message || String(error));
    writeLog(error?.stack || String(error));
  }
}

async function createAssetSetFromZip(zipFile) {
  const buffer = await zipFile.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer, { decodeFileName: decodeZipFileName });
  const assets = createEmptyAssetSet(zipFile.name);

  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const blob = await entry.async('blob');
    addBlobAsset(assets, blob, name);
  }

  return assets;
}

function createAssetSetFromFiles(files, label) {
  const assets = createEmptyAssetSet(label);
  for (const file of files) {
    const path = file.webkitRelativePath || file.name;
    addBlobAsset(assets, file, path);
  }
  return assets;
}

function createEmptyAssetSet(label) {
  return {
    label,
    entries: [],
    byPath: new Map(),
    byBaseName: new Map(),
    urlSet: new Set()
  };
}

function addBlobAsset(assets, blob, path) {
  const cleanPath = normalizeDisplayPath(path);
  const url = URL.createObjectURL(blob);
  const entry = {
    path: cleanPath,
    name: cleanPath.split('/').pop() || cleanPath,
    ext: extensionOf(cleanPath),
    blob,
    url
  };

  assets.entries.push(entry);
  assets.urlSet.add(url);
  assets.byPath.set(normalizeAssetKey(cleanPath), entry);

  const baseKey = normalizeAssetKey(entry.name);
  if (!assets.byBaseName.has(baseKey)) {
    assets.byBaseName.set(baseKey, entry);
  }
}

async function loadModelFromAssets(assets) {
  const modelEntry = findModelEntry(assets);
  if (!modelEntry) {
    disposeAssetSet(assets);
    throw new Error('ZIP/フォルダ内に .pmx または .pmd が見つかりませんでした。');
  }

  disposeModel();
  disposeAssetSet(state.assets);
  state.assets = assets;
  state.playing = false;
  updatePlaybackButtons();

  setStatus(`モデルを読み込んでいます: ${modelEntry.path}`);
  writeLog(`registered ${assets.entries.length} files from ${assets.label}`);

  // MMDLoader decides PMD/PMX by the URL extension before the LoadingManager
  // rewrites the request to the real object URL. Keep a virtual URL with the
  // original extension so local Blob models load correctly.
  const virtualModelUrl = `./__local_mmd__/${encodeURIComponent(modelEntry.name)}`;

  const mesh = await new Promise((resolve, reject) => {
    loader.load(
      virtualModelUrl,
      resolve,
      (progress) => {
        if (progress.total > 0) {
          setStatus(`モデル読み込み中… ${Math.round((progress.loaded / progress.total) * 100)}%`);
        }
      },
      reject
    );
  });

  state.mesh = mesh;
  mesh.position.set(0, 0, 0);
  scene.add(mesh);
  prepareModelMaterials(mesh);
  frameModel();
  frameButton.disabled = false;

  setStatus('モデルを読み込みました。VMDを選ぶと再生できます。');

  if (state.motionUrls.length > 0) {
    await applyCurrentMotion();
  }
}

function findModelEntry(assets) {
  const models = assets.entries.filter((entry) => entry.ext === '.pmx' || entry.ext === '.pmd');
  models.sort((a, b) => scoreModelEntry(b) - scoreModelEntry(a));
  return models[0] || null;
}

function scoreModelEntry(entry) {
  let score = 0;
  if (entry.ext === '.pmx') score += 10;
  if (!entry.path.toLowerCase().includes('/old/')) score += 1;
  if (!entry.path.toLowerCase().includes('/backup/')) score += 1;
  return score;
}

async function loadMotionFiles(files) {
  revokeMotionUrls();
  const urls = [];
  const motionNames = [];

  for (const file of files) {
    if (extensionOf(file.name) === '.zip') {
      setStatus(`VMD ZIPを展開しています: ${file.name}`);
      const extracted = await extractVmdUrlsFromZip(file);
      urls.push(...extracted.urls);
      motionNames.push(...extracted.names);
    } else if (extensionOf(file.name) === '.vmd') {
      const url = URL.createObjectURL(file);
      state.motionUrlSet.add(url);
      urls.push(url);
      motionNames.push(file.name);
    }
  }

  if (urls.length === 0) {
    throw new Error('選択したファイル内に .vmd が見つかりませんでした。');
  }

  state.motionUrls = urls;
  writeLog(`motion: ${motionNames.join(', ')}`);

  if (!state.mesh) {
    setStatus('VMDを登録しました。次にモデルを読み込んでください。');
    return;
  }

  await applyCurrentMotion();
}

async function extractVmdUrlsFromZip(file) {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer, { decodeFileName: decodeZipFileName });
  const urls = [];
  const names = [];

  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || extensionOf(name) !== '.vmd') continue;
    const blob = await entry.async('blob');
    const url = URL.createObjectURL(blob);
    state.motionUrlSet.add(url);
    urls.push(url);
    names.push(normalizeDisplayPath(name));
  }

  return { urls, names };
}

async function applyCurrentMotion() {
  if (!state.mesh || state.motionUrls.length === 0) return;

  state.helper = new MMDAnimationHelper({ afterglow: 2.0 });
  state.playing = false;
  updatePlaybackButtons();
  setStatus('VMDをモデルへ適用しています…');

  const animation = await new Promise((resolve, reject) => {
    loader.loadAnimation(
      state.motionUrls,
      state.mesh,
      resolve,
      undefined,
      reject
    );
  });

  state.helper.add(state.mesh, {
    animation,
    physics: false
  });

  state.playing = true;
  updatePlaybackButtons();
  setStatus('VMD再生を開始しました。');
}

function updatePlaybackButtons() {
  const hasMotion = Boolean(state.mesh && state.helper);
  playButton.disabled = !hasMotion;
  resetMotionButton.disabled = !hasMotion;
  playButton.textContent = state.playing ? '一時停止' : '再生';
}

function prepareModelMaterials(mesh) {
  mesh.traverse((object) => {
    if (!object.isMesh) return;
    object.frustumCulled = false;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      material.side = THREE.FrontSide;
      material.needsUpdate = true;
    }
  });
}

function frameModel() {
  if (!state.mesh) return;

  state.modelBox.setFromObject(state.mesh);
  if (state.modelBox.isEmpty()) return;

  const size = state.modelBox.getSize(new THREE.Vector3());
  const center = state.modelBox.getCenter(new THREE.Vector3());
  const sphere = state.modelBox.getBoundingSphere(new THREE.Sphere());
  const height = Math.max(size.y, 1);

  state.lookTarget.set(center.x, state.modelBox.min.y + height * 0.58, center.z);
  state.baseCameraRadius = Math.max(sphere.radius * 2.25, height * 1.15, 12);
  state.cameraRadius = state.baseCameraRadius * Number(distanceRange.value);

  controls.target.copy(state.lookTarget);
  camera.position.set(
    state.lookTarget.x,
    state.lookTarget.y + height * 0.05,
    state.lookTarget.z + state.cameraRadius
  );
  camera.near = Math.max(0.05, state.cameraRadius / 120);
  camera.far = Math.max(2000, state.cameraRadius * 80);
  camera.updateProjectionMatrix();
  controls.update();
}

async function enableDeviceCamera() {
  if (!('DeviceOrientationEvent' in window)) {
    throw new Error('このブラウザではDeviceOrientationEventが使えません。PCではマウス/タッチで操作してください。');
  }

  const permissionFunction = DeviceOrientationEvent.requestPermission;
  if (typeof permissionFunction === 'function') {
    const permission = await permissionFunction.call(DeviceOrientationEvent);
    if (permission !== 'granted') {
      throw new Error('スマホの姿勢センサー許可が得られませんでした。ブラウザ設定を確認してください。');
    }
  }

  if (!state.deviceCamera.listener) {
    state.deviceCamera.listener = (event) => {
      if (event.beta == null || event.gamma == null) return;
      const current = {
        alpha: event.alpha ?? 0,
        beta: event.beta,
        gamma: event.gamma
      };
      state.deviceCamera.last = current;
      if (!state.deviceCamera.neutral) {
        state.deviceCamera.neutral = { ...current };
      }
    };
  }

  window.addEventListener('deviceorientation', state.deviceCamera.listener, true);
  state.deviceCamera.enabled = true;
  controls.enabled = false;
  deviceButton.textContent = '姿勢カメラ OFF';
  recenterButton.disabled = false;
  setStatus('姿勢カメラをONにしました。スマホを傾けると視点が動きます。');
}

function disableDeviceCamera() {
  if (state.deviceCamera.listener) {
    window.removeEventListener('deviceorientation', state.deviceCamera.listener, true);
  }
  state.deviceCamera.enabled = false;
  controls.enabled = true;
  deviceButton.textContent = '姿勢カメラ ON';
  recenterButton.disabled = true;
  setStatus('姿勢カメラをOFFにしました。');
}

function updateDeviceCamera() {
  if (!state.deviceCamera.enabled || !state.deviceCamera.last || !state.deviceCamera.neutral || !state.mesh) return;

  const current = state.deviceCamera.last;
  const neutral = state.deviceCamera.neutral;
  const sensitivity = Number(sensitivityRange.value);
  const yawDegrees = clamp((current.gamma - neutral.gamma) * 1.25 * sensitivity, -68, 68);
  const pitchDegrees = clamp((neutral.beta - current.beta) * 0.82 * sensitivity, -36, 42);
  const yaw = THREE.MathUtils.degToRad(yawDegrees);
  const pitch = THREE.MathUtils.degToRad(pitchDegrees);
  const radius = state.cameraRadius;
  const horizontal = Math.cos(pitch) * radius;

  const desired = new THREE.Vector3(
    state.lookTarget.x + Math.sin(yaw) * horizontal,
    state.lookTarget.y + Math.sin(pitch) * radius * 0.72,
    state.lookTarget.z + Math.cos(yaw) * horizontal
  );

  camera.position.lerp(desired, 0.16);
  camera.lookAt(state.lookTarget);
}

function resolveAssetUrl(url) {
  if (!state.assets || state.assets.urlSet.has(url)) return url;

  const candidates = buildUrlCandidates(url);
  for (const candidate of candidates) {
    const pathKey = normalizeAssetKey(candidate);
    const direct = state.assets.byPath.get(pathKey);
    if (direct) return direct.url;

    const baseName = pathKey.split('/').pop();
    const byBase = state.assets.byBaseName.get(baseName);
    if (byBase) return byBase.url;
  }

  return url;
}

function buildUrlCandidates(url) {
  const noQuery = safeDecodeUri(url.split(/[?#]/)[0]).replaceAll('\\', '/');
  const candidates = new Set([noQuery]);

  try {
    const parsed = new URL(noQuery, window.location.href);
    candidates.add(parsed.pathname);
  } catch {
    // Object URLs and partially resolved blob paths can fail URL parsing.
  }

  const parts = noQuery.split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    candidates.add(parts.slice(i).join('/'));
  }
  candidates.add(parts.at(-1) || noQuery);

  return [...candidates];
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 1 / 20);

  if (state.playing && state.helper) {
    state.helper.update(delta);
  }

  if (state.deviceCamera.enabled) {
    updateDeviceCamera();
  } else {
    controls.update();
  }

  renderer.render(scene, camera);
}

function resizeRenderer() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function disposeModel() {
  if (state.mesh) {
    scene.remove(state.mesh);
    state.mesh.traverse((object) => {
      if (object.geometry) object.geometry.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value && value.isTexture) value.dispose?.();
        }
        material.dispose?.();
      }
    });
  }
  state.mesh = null;
  state.helper = null;
  frameButton.disabled = true;
}

function disposeAssetSet(assets) {
  if (!assets) return;
  for (const url of assets.urlSet) {
    URL.revokeObjectURL(url);
  }
}

function revokeMotionUrls() {
  for (const url of state.motionUrlSet) {
    URL.revokeObjectURL(url);
  }
  state.motionUrlSet.clear();
  state.motionUrls = [];
}

function setStatus(message) {
  statusLine.textContent = message;
}

function writeLog(message) {
  const next = `${new Date().toLocaleTimeString()}  ${message}`;
  const lines = `${next}\n${logBox.textContent}`.split('\n').slice(0, 18);
  logBox.textContent = lines.join('\n');
}

function decodeZipFileName(bytes) {
  for (const encoding of ['utf-8', 'shift_jis']) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      // Try the next encoding.
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function normalizeDisplayPath(path) {
  return String(path || '').replaceAll('\\', '/').replace(/^\.\//, '');
}

function normalizeAssetKey(path) {
  return normalizeDisplayPath(safeDecodeUri(path))
    .replace(/^\/+/, '')
    .toLowerCase();
}

function safeDecodeUri(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function extensionOf(path) {
  const clean = String(path).toLowerCase().split(/[?#]/)[0];
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

function shortUrl(url) {
  if (!url) return '';
  const text = String(url);
  return text.length > 78 ? `${text.slice(0, 38)}…${text.slice(-32)}` : text;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
