import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';

const viewport = document.querySelector('#viewport');
const renderFrame = document.querySelector('#render-frame');
const renderedPreviewImage = document.querySelector('#rendered-preview-image');
const previewRenderStatus = document.querySelector('#preview-render-status');
const saveRenderedPreviewButton = document.querySelector('#save-rendered-preview');
const returnLivePreviewButton = document.querySelector('#return-live-preview');
const toast = document.querySelector('#toast');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
const target = new THREE.Vector3(0, 0.9, 0);
camera.position.set(5.1, 3.8, 6.4);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.setClearColor(0x000000, 0);
renderFrame.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(target);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.8;
controls.maxDistance = 80;
controls.maxPolarAngle = Math.PI * 0.49;
controls.mouseButtons = {
  LEFT: THREE.MOUSE.PAN,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.ROTATE,
};
controls.touches = {
  ONE: THREE.TOUCH.PAN,
  TWO: THREE.TOUCH.ROTATE,
};
controls.update();

// Trackpad two-finger scroll produces pixel wheel events. Route those to orbit;
// regular mouse wheels and pinch gestures retain OrbitControls zoom behavior.
renderer.domElement.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.deltaMode !== 0) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const height = Math.max(1, renderFrame.clientHeight);
  controls.rotateLeft((2 * Math.PI * event.deltaX) / height);
  controls.rotateUp((2 * Math.PI * event.deltaY) / height);
  controls.update();
}, { capture: true, passive: false });

const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnvironment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = studioEnvironment;
scene.environmentIntensity = 1.2;

const ambient = new THREE.AmbientLight(0xffffff, 0.55);
ambient.name = 'produktstudio-ambient';
scene.add(ambient);
const keyLight = new THREE.DirectionalLight(0xfff3df, 3.2);
keyLight.name = 'produktstudio-key-light';
keyLight.position.set(-4.5, 7, 4.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -12;
keyLight.shadow.camera.right = 12;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -12;
keyLight.shadow.bias = -0.00015;
keyLight.shadow.normalBias = 0.025;
keyLight.shadow.radius = 5;
scene.add(keyLight, keyLight.target);

// A transparent ShadowMaterial makes the floor receive shadows without drawing a wall or visible floor.
const floorMaterial = new THREE.ShadowMaterial({ color: '#55524a', opacity: 0.65 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), floorMaterial);
floor.name = 'produktstudio-floor';
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.005;
floor.receiveShadow = true;
scene.add(floor);

const sceneObjects = [];
let activeObject = null;
let activeHdriEnvironment = null;
let activeEnvironmentSource = null;
let activeEnvironmentAsset = { kind: 'studio' };
const environmentPresetFiles = new Map(
  ['000011', '010100', '101000', '010111', '101011', '111100', '011111', '101111', '110111', '111011']
    .map((id) => [id, `${import.meta.env.BASE_URL}presets/${id}.png`]),
);
let toastTimer;
let renderWidth = 1200;
let renderHeight = 1200;
let renderedPreviewBlob = null;
let renderedPreviewUrl = null;
let renderedPreviewSize = null;
let renderedPreviewRevision = 0;
let cameraRoll = 0;
const cameraViews = loadCameraViews();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let transformGizmoClick = false;

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('rotate');
transformControls.setSize(0.9);
scene.add(transformControls.getHelper());
transformControls.addEventListener('dragging-changed', (event) => {
  controls.enabled = !event.value;
});
transformControls.addEventListener('objectChange', syncObjectControls);

const demoMaterial = new THREE.MeshStandardMaterial({ color: '#f1eee4', roughness: 0.48, metalness: 0.02 });
const demoGeometry = new THREE.BoxGeometry(1.38, 1.8, 0.35);
const demoRoot = new THREE.Group();
const demoMesh = new THREE.Mesh(demoGeometry, demoMaterial);
demoMesh.castShadow = true;
demoMesh.receiveShadow = true;
demoRoot.add(demoMesh);
demoRoot.position.y = 0.9;
scene.add(demoRoot);
sceneObjects.push(createSceneObject('Exempelobjekt', demoRoot, 0.9, true));
selectObject(sceneObjects[0]);

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}

function clearRenderedPreview() {
  if (renderedPreviewUrl) URL.revokeObjectURL(renderedPreviewUrl);
  renderedPreviewUrl = null;
  renderedPreviewBlob = null;
  renderedPreviewSize = null;
  renderedPreviewImage.removeAttribute('src');
  renderedPreviewImage.hidden = true;
  saveRenderedPreviewButton.hidden = true;
  returnLivePreviewButton.hidden = true;
  previewRenderStatus.textContent = 'REALTIME · WEBGL';
}

function invalidateRenderedPreview() {
  renderedPreviewRevision += 1;
  if (renderedPreviewBlob) clearRenderedPreview();
}

function showRenderedPreview(blob) {
  clearRenderedPreview();
  renderedPreviewBlob = blob;
  renderedPreviewSize = { width: renderWidth, height: renderHeight };
  renderedPreviewUrl = URL.createObjectURL(blob);
  renderedPreviewImage.src = renderedPreviewUrl;
  renderedPreviewImage.hidden = false;
  saveRenderedPreviewButton.hidden = false;
  returnLivePreviewButton.hidden = false;
  previewRenderStatus.textContent = 'PATH TRACING · SLUTBILD';
}

function downloadRenderedPreview() {
  if (!renderedPreviewBlob || !renderedPreviewSize) return;
  const url = URL.createObjectURL(renderedPreviewBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `produktbild-pathtracing-${renderedPreviewSize.width}x${renderedPreviewSize.height}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Slutbild sparad · ${renderedPreviewSize.width} × ${renderedPreviewSize.height} px`);
}

function loadCameraViews() {
  try {
    const parsed = JSON.parse(localStorage.getItem('produktstudio-camera-views') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistCameraViews() {
  try {
    localStorage.setItem('produktstudio-camera-views', JSON.stringify(cameraViews));
  } catch {
    showToast('Kameravyerna kunde inte sparas i webbläsaren.');
  }
}

function resizePreview() {
  const availableWidth = Math.max(1, viewport.clientWidth - 48);
  const availableHeight = Math.max(1, viewport.clientHeight - 24);
  const ratio = renderWidth / renderHeight;
  const frameWidth = Math.min(availableWidth, availableHeight * ratio);
  const frameHeight = frameWidth / ratio;
  renderFrame.style.width = `${frameWidth}px`;
  renderFrame.style.height = `${frameHeight}px`;
  camera.aspect = ratio;
  camera.updateProjectionMatrix();
  renderer.setSize(frameWidth, frameHeight, false);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

function createSceneObject(name, root, baseY, isPlaceholder = false) {
  return {
    id: `object-${crypto.randomUUID?.() || Date.now() + Math.random()}`,
    name,
    root,
    baseY,
    isPlaceholder,
    scale: { uniform: 1, x: 1, y: 1, z: 1 },
    pivot: 'geometric-center',
  };
}

function encodeBytes(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function decodeBytes(encoded) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function downloadProjectFile(project) {
  const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${(project.name || 'produktstudio-projekt').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '')}.produktstudio`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function saveProject() {
  try {
    const objects = await Promise.all(sceneObjects.map(async (item) => ({
      name: item.name,
      placeholder: item.isPlaceholder,
      baseY: item.baseY,
      position: item.root.position.toArray(),
      rotation: item.root.rotation.toArray(),
      scale: { ...item.scale },
      glb: item.assetData ? encodeBytes(new Uint8Array(await item.assetData.arrayBuffer())) : null,
    })));
    const project = {
      format: 'produktstudio', version: 1, name: 'Produktstudio-projekt',
      objects,
      camera: { position: camera.position.toArray(), target: controls.target.toArray(), up: camera.up.toArray(), roll: cameraRoll },
      cameraViews,
      output: { width: renderWidth, height: renderHeight, preset: document.querySelector('#preset').value },
      background: { mode: document.querySelector('#background-mode').value, color: document.querySelector('#flat-background').value },
      lighting: {
        environment: activeEnvironmentAsset,
        intensity: document.querySelector('#light-intensity').value,
        rotation: document.querySelector('#light-rotation').value,
        shadowColor: document.querySelector('#surface-color').value,
        shadowStrength: document.querySelector('#shadow-strength').value,
      },
    };
    downloadProjectFile(project);
    showToast('Projektfil sparad.');
  } catch (error) {
    console.error(error);
    showToast('Kunde inte spara projektfilen.');
  }
}

async function openProjectFile(file) {
  if (!file) return;
  try {
    const project = JSON.parse(await file.text());
    if (project?.format !== 'produktstudio' || project.version !== 1 || !Array.isArray(project.objects)) {
      throw new Error('Unsupported project file');
    }
    transformControls.detach();
    for (const item of [...sceneObjects]) {
      scene.remove(item.root);
      if (!item.isPlaceholder) disposeObject(item);
    }
    sceneObjects.length = 0;
    const loader = new GLTFLoader();
    for (const saved of project.objects) {
      let root;
      if (saved.placeholder || !saved.glb) {
        root = new THREE.Group();
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.38, 1.8, 0.35),
          new THREE.MeshStandardMaterial({ color: '#f1eee4', roughness: 0.48, metalness: 0.02 }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      } else {
        const modelBlob = new Blob([decodeBytes(saved.glb)], { type: 'model/gltf-binary' });
        const objectUrl = URL.createObjectURL(modelBlob);
        try { root = prepareModel((await loader.loadAsync(objectUrl)).scene).pivot; }
        finally { URL.revokeObjectURL(objectUrl); }
        root.traverse((child) => {
          if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
        });
      }
      const item = createSceneObject(saved.name, root, saved.baseY || 0, Boolean(saved.placeholder));
      item.assetData = saved.glb ? new Blob([decodeBytes(saved.glb)], { type: 'model/gltf-binary' }) : null;
      item.scale = saved.scale || { uniform: 1, x: 1, y: 1, z: 1 };
      root.position.fromArray(saved.position || [0, item.baseY, 0]);
      root.rotation.fromArray(saved.rotation || [0, 0, 0, 'XYZ']);
      root.scale.set(item.scale.uniform * item.scale.x, item.scale.uniform * item.scale.y, item.scale.uniform * item.scale.z);
      scene.add(root);
      sceneObjects.push(item);
    }
    if (!sceneObjects.length) throw new Error('Project has no scene objects');
    selectObject(sceneObjects[0]);
    const savedCamera = project.camera || {};
    camera.position.fromArray(savedCamera.position || [5.1, 3.8, 6.4]);
    camera.up.fromArray(savedCamera.up || [0, 1, 0]);
    controls.target.fromArray(savedCamera.target || [0, 0.9, 0]);
    cameraRoll = savedCamera.roll || 0;
    controls.update();
    cameraViews.splice(0, cameraViews.length, ...(Array.isArray(project.cameraViews) ? project.cameraViews : []));
    persistCameraViews();
    renderCameraViews();
    const background = project.background || {};
    document.querySelector('#background-mode').value = background.mode === 'solid' ? 'solid' : 'studio';
    document.querySelector('#flat-background').value = background.color || '#d9d8d2';
    setBackground();
    const output = project.output || {};
    document.querySelector('#preset').value = output.preset || 'custom';
    document.querySelector('#custom-size').hidden = output.preset !== 'custom';
    document.querySelector('#output-width').value = output.width || 1200;
    document.querySelector('#output-height').value = output.height || 1200;
    setResolution(output.width || 1200, output.height || 1200);
    const lighting = project.lighting || {};
    document.querySelector('#surface-color').value = lighting.shadowColor || '#55524a';
    floorMaterial.color.set(document.querySelector('#surface-color').value);
    document.querySelector('#surface-color-value').textContent = document.querySelector('#surface-color').value.toUpperCase();
    document.querySelector('#shadow-strength').value = lighting.shadowStrength ?? 65;
    floorMaterial.opacity = Number(document.querySelector('#shadow-strength').value) / 100;
    document.querySelector('#shadow-value').textContent = `${document.querySelector('#shadow-strength').value}%`;
    document.querySelector('#light-intensity').value = lighting.intensity ?? 1.2;
    document.querySelector('#light-rotation').value = lighting.rotation ?? 0;
    document.querySelector('#light-intensity').dispatchEvent(new Event('input'));
    document.querySelector('#light-rotation').dispatchEvent(new Event('input'));
    const environment = lighting.environment || { kind: 'studio' };
    if (environment.kind === 'preset' && environment.id && environmentPresetFiles.has(environment.id)) {
      document.querySelector('#environment-preset').value = environment.id;
      await loadEnvironmentMap(environmentPresetFiles.get(environment.id), `Inomhusmiljö ${environment.id}`, 'png', false, environment);
    } else if (environment.kind === 'file' && environment.data) {
      const ext = environment.extension;
      const envBlob = new Blob([decodeBytes(environment.data)]);
      const envUrl = URL.createObjectURL(envBlob);
      document.querySelector('#environment-preset').value = '';
      await loadEnvironmentMap(envUrl, environment.name, ext, true, environment);
    } else {
      if (activeHdriEnvironment) activeHdriEnvironment.dispose();
      if (activeEnvironmentSource) activeEnvironmentSource.dispose();
      activeHdriEnvironment = null;
      activeEnvironmentSource = null;
      scene.environment = studioEnvironment;
      scene.environmentIntensity = Number(document.querySelector('#light-intensity').value);
      scene.environmentRotation.y = THREE.MathUtils.degToRad(Number(document.querySelector('#light-rotation').value));
      activeEnvironmentAsset = { kind: 'studio' };
      document.querySelector('#hdri-name').textContent = 'Standardstudio · neutral';
      document.querySelector('#environment-preset').value = 'studio';
    }
    document.querySelector('#light-rotation').dispatchEvent(new Event('input'));
    updateShadowBounds();
    syncObjectControls();
    showToast('Projektet öppnades.');
  } catch (error) {
    console.error(error);
    showToast('Projektfilen kunde inte öppnas.');
  }
}

function renderObjectList() {
  const list = document.querySelector('#object-list');
  list.replaceChildren();
  for (const item of sceneObjects) {
    const row = document.createElement('div');
    row.className = `object-row${item === activeObject ? ' is-active' : ''}`;
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'object-select';
    select.textContent = item.name;
    select.title = 'Välj objekt';
    select.onclick = () => selectObject(item);
    row.appendChild(select);
    if (!item.isPlaceholder) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'object-remove';
      remove.textContent = '×';
      remove.title = `Ta bort ${item.name}`;
      remove.setAttribute('aria-label', `Ta bort ${item.name} från scenen`);
      remove.onclick = () => removeObject(item);
      row.appendChild(remove);
    }
    list.appendChild(row);
  }
  document.querySelector('#object-count').textContent = `${sceneObjects.length} objekt i scenen`;
}

function selectObject(item) {
  if (!item) return deselectObject();
  activeObject = item;
  setObjectControlAvailability(true);
  transformControls.attach(item.root);
  transformControls.visible = true;
  transformControls.getHelper().visible = true;
  renderObjectList();
  syncObjectControls();
  document.querySelector('#object-status').textContent = item.name;
}

function deselectObject() {
  activeObject = null;
  setObjectControlAvailability(false);
  transformControls.detach();
  transformControls.visible = false;
  transformControls.getHelper().visible = false;
  renderObjectList();
  document.querySelector('#object-status').textContent = 'Inget objekt valt';
}

function setObjectControlAvailability(enabled) {
  for (const selector of [
    '#object-scale', '#object-scale-x', '#object-scale-y', '#object-scale-z',
    '#object-x', '#object-y', '#object-z', '#object-y-position', '#place-on-ground',
  ]) {
    document.querySelector(selector).disabled = !enabled;
  }
}

function getGroundY(item) {
  item.root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(item.root);
  return item.root.position.y - bounds.min.y;
}

function syncObjectControls() {
  if (!activeObject) return;
  const rotation = activeObject.root.rotation;
  for (const axis of ['x', 'y', 'z']) {
    const input = document.querySelector(`#object-${axis}`);
    const degrees = THREE.MathUtils.radToDeg(rotation[axis]);
    input.value = Math.round(degrees);
    document.querySelector(`#object-${axis}-value`).textContent = `${Math.round(degrees)}°`;
  }
  document.querySelector('#object-scale').value = Math.round(activeObject.scale.uniform * 100);
  document.querySelector('#scale-value').textContent = `${Math.round(activeObject.scale.uniform * 100)}%`;
  for (const axis of ['x', 'y', 'z']) {
    document.querySelector(`#object-scale-${axis}`).value = Math.round(activeObject.scale[axis] * 100);
    document.querySelector(`#scale-${axis}-value`).textContent = `${Math.round(activeObject.scale[axis] * 100)}%`;
  }
  const groundY = getGroundY(activeObject);
  const offset = (activeObject.root.position.y - groundY) * 1000;
  document.querySelector('#object-y-position').value = Math.max(-100, Math.min(100, Math.round(offset)));
  document.querySelector('#object-y-position-value').textContent = `${Math.round(offset)} mm`;
  updateShadowBounds();
}

function updateShadowBounds() {
  const bounds = new THREE.Box3();
  for (const item of sceneObjects) bounds.union(new THREE.Box3().setFromObject(item.root));
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
  const halfExtent = Math.max(1, radius * 1.1 + 0.25);
  const lightDirection = new THREE.Vector3(-4.5, 7, 4.5).normalize();
  const lightDistance = Math.max(12, radius * 2 + 2);
  keyLight.target.position.copy(center);
  keyLight.position.copy(center).addScaledVector(lightDirection, lightDistance);
  keyLight.shadow.camera.left = -halfExtent;
  keyLight.shadow.camera.right = halfExtent;
  keyLight.shadow.camera.top = halfExtent;
  keyLight.shadow.camera.bottom = -halfExtent;
  keyLight.shadow.camera.near = 0.1;
  keyLight.shadow.camera.far = lightDistance + radius * 2 + 1;
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.needsUpdate = true;
}

function applyObjectScale() {
  if (!activeObject) return;
  const { uniform, x, y, z } = activeObject.scale;
  activeObject.root.scale.set(uniform * x, uniform * y, uniform * z);
  transformControls.updateMatrixWorld(true);
}

function disposeObject(item) {
  item.root.traverse((child) => {
    if (!child.isMesh) return;
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material?.dispose());
  });
}

function removeObject(item) {
  if (sceneObjects.length <= 1) {
    showToast('Scenen behöver ha minst ett objekt.');
    return;
  }
  if (activeObject === item) transformControls.detach();
  scene.remove(item.root);
  disposeObject(item);
  sceneObjects.splice(sceneObjects.indexOf(item), 1);
  selectObject(sceneObjects[0]);
}

function removeDemoObject() {
  const demo = sceneObjects.find((item) => item.isPlaceholder);
  if (!demo) return;
  if (activeObject === demo) transformControls.detach();
  scene.remove(demo.root);
  disposeObject(demo);
  sceneObjects.splice(sceneObjects.indexOf(demo), 1);
}

function prepareModel(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z) || 1;
  const normalizationScale = 1.8 / maxDimension;
  object.scale.multiplyScalar(normalizationScale);
  object.position.set(-center.x * normalizationScale, -center.y * normalizationScale, -center.z * normalizationScale);
  object.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => { if (material) material.needsUpdate = true; });
  });
  const pivot = new THREE.Group();
  pivot.add(object);
  const baseY = (size.y * normalizationScale) / 2;
  pivot.position.y = baseY;
  return { pivot, baseY };
}

async function loadModels(files) {
  const glbFiles = [...files].filter((file) => /\.glb$/i.test(file.name));
  if (!glbFiles.length) {
    showToast('Välj en eller flera GLB-filer.');
    return;
  }
  const loader = new GLTFLoader();
  for (const file of glbFiles) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const gltf = await loader.loadAsync(objectUrl);
      const { pivot, baseY } = prepareModel(gltf.scene);
      removeDemoObject();
      pivot.position.x = sceneObjects.length * 2.2;
      scene.add(pivot);
      const item = createSceneObject(file.name, pivot, baseY);
      item.assetData = file.slice(0, file.size, 'model/gltf-binary');
      sceneObjects.push(item);
      selectObject(item);
      showToast(`${file.name} inläst.`);
    } catch (error) {
      console.error(error);
      showToast(`Kunde inte läsa ${file.name}. Kontrollera GLB-filen.`);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function setResolution(width, height) {
  invalidateRenderedPreview();
  renderWidth = Math.max(64, Math.min(8192, Math.round(width || 1200)));
  renderHeight = Math.max(64, Math.min(8192, Math.round(height || 1200)));
  document.querySelector('#output-summary').textContent = `${renderWidth} × ${renderHeight} px`;
  resizePreview();
}

function paintExportBackground(context) {
  if (document.querySelector('#background-mode').value === 'solid') {
    context.fillStyle = document.querySelector('#flat-background').value;
  } else {
    const gradient = context.createRadialGradient(renderWidth * 0.5, renderHeight * 0.37, 0, renderWidth * 0.5, renderHeight * 0.5, renderWidth * 0.82);
    gradient.addColorStop(0, '#eeeee8');
    gradient.addColorStop(0.58, '#d9d8d2');
    gradient.addColorStop(1, '#c2c1b9');
    context.fillStyle = gradient;
  }
  context.fillRect(0, 0, renderWidth, renderHeight);
}

async function exportImage() {
  const button = document.querySelector('#export-button');
  button.disabled = true;
  button.textContent = 'Renderar…';
  const previousAspect = camera.aspect;
  const previousPixelRatio = renderer.getPixelRatio();
  const transformGizmo = transformControls.getHelper();
  const previousGizmoVisibility = transformGizmo.visible;
  try {
    transformGizmo.visible = false;
    renderer.setPixelRatio(1);
    renderer.setSize(renderWidth, renderHeight, false);
    camera.aspect = renderWidth / renderHeight;
    camera.updateProjectionMatrix();
    controls.update();
    renderer.render(scene, camera);
    transformGizmo.visible = previousGizmoVisibility;
    const output = document.createElement('canvas');
    output.width = renderWidth;
    output.height = renderHeight;
    const context = output.getContext('2d');
    paintExportBackground(context);
    context.drawImage(renderer.domElement, 0, 0, renderWidth, renderHeight);
    const blob = await new Promise((resolve) => output.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG export returned an empty blob');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `produktbild-${renderWidth}x${renderHeight}.png`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`PNG exporterad · ${renderWidth} × ${renderHeight} px`);
  } catch (error) {
    console.error(error);
    showToast('Exporten misslyckades. Prova en mindre bildstorlek.');
  } finally {
    transformGizmo.visible = previousGizmoVisibility;
    renderer.setPixelRatio(previousPixelRatio);
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    resizePreview();
    button.innerHTML = 'Exportera PNG';
    button.disabled = false;
  }
}

function createStudioPathEnvironment() {
  const width = 512;
  const height = 256;
  const data = new Uint16Array(width * height * 4);
  const panels = [
    { u: 0.5, v: 0.18, du: 0.18, dv: 0.09, power: 6.5, tint: [1, 0.99, 0.96] },
    { u: 0.17, v: 0.38, du: 0.09, dv: 0.18, power: 3.2, tint: [1, 0.94, 0.84] },
    { u: 0.82, v: 0.4, du: 0.1, dv: 0.2, power: 3.5, tint: [0.88, 0.93, 1] },
  ];
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const index = (y * width + x) * 4;
      let r = 0.28;
      let g = 0.3;
      let b = 0.33;
      for (const panel of panels) {
        const horizontalDistance = Math.min(Math.abs(u - panel.u), 1 - Math.abs(u - panel.u));
        const falloff = Math.exp(-((horizontalDistance / panel.du) ** 4 + ((v - panel.v) / panel.dv) ** 4));
        r += panel.power * falloff * panel.tint[0];
        g += panel.power * falloff * panel.tint[1];
        b += panel.power * falloff * panel.tint[2];
      }
      data[index] = THREE.DataUtils.toHalfFloat(r);
      data[index + 1] = THREE.DataUtils.toHalfFloat(g);
      data[index + 2] = THREE.DataUtils.toHalfFloat(b);
      data[index + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createPathTracingEnvironment(source) {
  if (source.image?.data) return source.clone();

  const image = source.image;
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not read the environment image');

  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const texture = createStudioPathEnvironment();
  const data = texture.image.data;
  const toLinear = (value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  for (let index = 0; index < pixels.length; index += 4) {
    data[index] = THREE.DataUtils.toHalfFloat(toLinear(pixels[index]));
    data[index + 1] = THREE.DataUtils.toHalfFloat(toLinear(pixels[index + 1]));
    data[index + 2] = THREE.DataUtils.toHalfFloat(toLinear(pixels[index + 2]));
    data[index + 3] = THREE.DataUtils.toHalfFloat(pixels[index + 3] / 255);
  }
  texture.needsUpdate = true;
  return texture;
}

async function estimateAutoExposure(canvas, currentExposure) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return currentExposure;
  const bitmap = await createImageBitmap(blob);
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = Math.min(256, bitmap.width);
  sampleCanvas.height = Math.min(256, bitmap.height);
  const context = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    return currentExposure;
  }
  context.drawImage(bitmap, 0, 0, sampleCanvas.width, sampleCanvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
  const luminances = [];
  const toLinear = (value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  for (let index = 0; index < pixels.length; index += 16) {
    luminances.push(
      0.2126 * toLinear(pixels[index]) +
      0.7152 * toLinear(pixels[index + 1]) +
      0.0722 * toLinear(pixels[index + 2]),
    );
  }
  luminances.sort((a, b) => a - b);
  const displayLuminance = luminances[Math.floor((luminances.length - 1) * 0.95)];
  if (!Number.isFinite(displayLuminance) || displayLuminance <= 0.01) return currentExposure;

  // Invert the ACES curve so exposure is adjusted before tone mapping, rather
  // than clipping already-rendered channel values as a Levels operation does.
  const targetDisplayLuminance = 0.82;
  const inverseAces = (value) => {
    const a = 2.51 - 2.43 * value;
    const b = 0.03 - 0.59 * value;
    const c = -0.14 * value;
    return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  };
  const currentLinear = inverseAces(displayLuminance);
  const targetLinear = inverseAces(targetDisplayLuminance);
  const correction = targetLinear / currentLinear;
  return currentExposure * THREE.MathUtils.clamp(correction, 0.5, 4);
}

async function exportPathTracedImage() {
  const button = document.querySelector('#path-render-button');
  if (!navigator.gpu) {
    showToast('Path tracing kräver en webbläsare med WebGPU.');
    return;
  }
  if (renderWidth * renderHeight > 4_000_000) {
    showToast('Path tracing-prototypen stöder upp till 4 megapixlar per bild.');
    return;
  }

  invalidateRenderedPreview();
  const renderRevision = renderedPreviewRevision;
  const sampleTarget = 64;
  let pathRenderer;
  let pathTracer;
  let generatedPathEnvironment;
  let bootstrapPathEnvironment;
  const previousAspect = camera.aspect;
  const previousGizmoVisibility = transformControls.getHelper().visible;
  button.disabled = true;
  button.textContent = 'Förbereder path tracing…';

  try {
    await new Promise(requestAnimationFrame);
    const [{ WebGPURenderer }, { WebGPUPathTracer }] = await Promise.all([
      import('three/webgpu'),
      import('three-gpu-pathtracer/webgpu'),
    ]);
    const pathScene = scene.clone(true);
    const pathFloor = pathScene.getObjectByName(floor.name);
    if (pathFloor) {
      pathFloor.material = new THREE.MeshStandardMaterial({
        color: document.querySelector('#background-mode').value === 'solid'
          ? document.querySelector('#flat-background').value
          : '#d9d8d2',
        roughness: 1,
        metalness: 0,
      });
    }
    let pathGizmo;
    pathScene.traverse((object) => {
      if (object.isTransformControlsRoot) pathGizmo = object;
    });
    pathGizmo?.parent?.remove(pathGizmo);
    const pathKeyLight = pathScene.getObjectByName(keyLight.name);
    if (pathKeyLight) pathScene.remove(pathKeyLight);
    const pathAmbient = pathScene.getObjectByName(ambient.name);
    if (pathAmbient) pathScene.remove(pathAmbient);
    generatedPathEnvironment = activeEnvironmentSource
      ? createPathTracingEnvironment(activeEnvironmentSource)
      : createStudioPathEnvironment();
    // Build the megakernel against the known-good studio texture first. The
    // package can otherwise emit a WGSL sampler reference without a matching
    // binding when the environment texture is present during initial setup.
    bootstrapPathEnvironment = activeEnvironmentSource
      ? createStudioPathEnvironment()
      : null;
    pathScene.environment = bootstrapPathEnvironment || generatedPathEnvironment;
    pathScene.background = new THREE.Color(
      document.querySelector('#background-mode').value === 'solid'
        ? document.querySelector('#flat-background').value
        : '#d9d8d2',
    );

    const pathCamera = camera.clone();
    pathCamera.aspect = renderWidth / renderHeight;
    pathCamera.updateProjectionMatrix();
    pathScene.updateMatrixWorld(true);
    pathRenderer = new WebGPURenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true });
    pathRenderer.setPixelRatio(1);
    pathRenderer.setSize(renderWidth, renderHeight, false);
    pathRenderer.outputColorSpace = THREE.SRGBColorSpace;
    pathRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    pathRenderer.toneMappingExposure = renderer.toneMappingExposure;
    await pathRenderer.init();

    pathTracer = new WebGPUPathTracer(pathRenderer);
    // The pathtracer package's default wavefront kernel emits WGSL with nested runtime arrays,
    // which Safari rejects. The megakernel uses a WGSL layout Safari accepts.
    pathTracer.useMegakernel(true);
    pathTracer.maxSamples = sampleTarget;
    pathTracer.renderDelay = 0;
    pathTracer.minSamples = 1;
    pathTracer.renderScale = 1;
    pathTracer.setScene(pathScene, pathCamera);
    if (bootstrapPathEnvironment) {
      pathScene.environment = generatedPathEnvironment;
      pathTracer.updateEnvironment();
      bootstrapPathEnvironment.dispose();
      bootstrapPathEnvironment = null;
    }

    let counts = { min: 0 };
    let frame = 0;
    let autoExposureApplied = false;
    const renderStartedAt = performance.now();
    while (counts.min < sampleTarget) {
      if (renderRevision !== renderedPreviewRevision) throw new Error('RENDER_INVALIDATED');
      if (performance.now() - renderStartedAt > 180_000) throw new Error('Path-traced render timed out');
      await new Promise(requestAnimationFrame);
      pathTracer.renderSample();
      frame += 1;
      if (frame % 12 === 0) {
        counts = await pathTracer.getSampleCountsAsync();
        if (!autoExposureApplied && counts.min >= 12) {
          autoExposureApplied = true;
          const exposure = await estimateAutoExposure(pathRenderer.domElement, pathRenderer.toneMappingExposure);
          if (exposure !== pathRenderer.toneMappingExposure) {
            pathRenderer.toneMappingExposure = exposure;
            pathTracer.reset();
            counts = { min: 0 };
            frame = 0;
          }
        }
        button.textContent = `Renderar slutbild… ${Math.min(sampleTarget, Math.floor(counts.min))}/${sampleTarget}`;
      }
    }

    const blob = await new Promise((resolve) => pathRenderer.domElement.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Path-traced PNG export returned an empty blob');
    if (renderRevision !== renderedPreviewRevision) throw new Error('RENDER_INVALIDATED');
    showRenderedPreview(blob);
    showToast(`Slutbild klar · ${renderWidth} × ${renderHeight} px`);
  } catch (error) {
    console.error(error);
    if (error.message === 'RENDER_INVALIDATED') showToast('Scenen ändrades under renderingen. Rendera slutbild igen.');
    else showToast('GPU-renderingen misslyckades. Prova lägre bildstorlek och stäng andra grafikintensiva appar.');
  } finally {
    pathTracer?.dispose();
    pathRenderer?.dispose();
    bootstrapPathEnvironment?.dispose();
    generatedPathEnvironment?.dispose();
    transformControls.getHelper().visible = previousGizmoVisibility;
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    button.disabled = false;
    button.innerHTML = 'Rendera slutbild <span>✳</span>';
  }
}

function setBackground() {
  const solid = document.querySelector('#background-mode').value === 'solid';
  const color = document.querySelector('#flat-background').value;
  document.querySelector('#flat-color-row').hidden = !solid;
  renderFrame.style.background = solid ? color : '';
}

function focusObject() {
  if (!activeObject) return;
  const bounds = new THREE.Box3().setFromObject(activeObject.root);
  if (bounds.isEmpty()) return;
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const direction = camera.position.clone().sub(controls.target).normalize();
  const verticalDistance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
  const horizontalFov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  const horizontalDistance = sphere.radius / Math.sin(horizontalFov / 2);
  const distance = Math.max(verticalDistance, horizontalDistance) * 1.18;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  controls.update();
}

function cameraSnapshot(name) {
  return {
    id: `camera-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    position: camera.position.toArray(),
    target: controls.target.toArray(),
    up: camera.up.toArray(),
  };
}

function renderCameraViews() {
  const list = document.querySelector('#camera-list');
  list.replaceChildren();
  for (const view of cameraViews) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'camera-chip';
    button.textContent = view.name;
    button.title = 'Klicka för att återgå · högerklicka för fler val';
    button.onclick = () => {
      camera.position.fromArray(view.position);
      controls.target.fromArray(view.target);
      camera.up.fromArray(view.up);
      controls.update();
      showToast(`${view.name} återställd.`);
    };
    button.oncontextmenu = (event) => {
      event.preventDefault();
      const menu = document.querySelector('#camera-context-menu');
      menu.dataset.cameraId = view.id;
      menu.style.left = `${Math.min(event.clientX, window.innerWidth - 180)}px`;
      menu.style.top = `${Math.min(event.clientY, window.innerHeight - 90)}px`;
      menu.hidden = false;
    };
    list.appendChild(button);
  }
}

function updateCameraViewFromContext(action) {
  const index = cameraViews.findIndex((view) => view.id === document.querySelector('#camera-context-menu').dataset.cameraId);
  if (index < 0) return;
  const view = cameraViews[index];
  if (action === 'update') {
    const snapshot = cameraSnapshot(view.name);
    view.position = snapshot.position;
    view.target = snapshot.target;
    view.up = snapshot.up;
    showToast(`${view.name} uppdaterad.`);
  } else {
    cameraViews.splice(index, 1);
    showToast(`${view.name} raderad.`);
  }
  persistCameraViews();
  renderCameraViews();
  document.querySelector('#camera-context-menu').hidden = true;
}

function updateCameraAngles() {
  const offset = camera.position.clone().sub(controls.target);
  const spherical = new THREE.Spherical().setFromVector3(offset);
  const x = Math.round(90 - THREE.MathUtils.radToDeg(spherical.phi));
  const y = Math.round(THREE.MathUtils.radToDeg(spherical.theta));
  document.querySelector('#camera-x').value = Math.max(-60, Math.min(60, x));
  document.querySelector('#camera-y').value = ((y % 360) + 360) % 360;
  document.querySelector('#camera-x-value').textContent = `${document.querySelector('#camera-x').value}°`;
  document.querySelector('#camera-y-value').textContent = `${document.querySelector('#camera-y').value}°`;
  document.querySelector('#camera-z-value').textContent = `${cameraRoll}°`;
}

function applyCameraAngles() {
  const x = Number(document.querySelector('#camera-x').value);
  const y = Number(document.querySelector('#camera-y').value);
  cameraRoll = Number(document.querySelector('#camera-z').value);
  const radius = camera.position.distanceTo(controls.target);
  const spherical = new THREE.Spherical(radius, THREE.MathUtils.degToRad(90 - x), THREE.MathUtils.degToRad(y));
  camera.position.setFromSpherical(spherical).add(controls.target);
  camera.up.set(0, 1, 0);
  const viewDirection = controls.target.clone().sub(camera.position).normalize();
  camera.up.applyAxisAngle(viewDirection, THREE.MathUtils.degToRad(cameraRoll));
  controls.update();
  updateCameraAngles();
}

renderer.domElement.addEventListener('click', (event) => {
  if (transformGizmoClick) return;
  if (transformControls.dragging) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(sceneObjects.map((item) => item.root), true)[0];
  if (!hit) {
    deselectObject();
    return;
  }
  let object = hit.object;
  while (object && !sceneObjects.some((item) => item.root === object)) object = object.parent;
  const item = sceneObjects.find((entry) => entry.root === object);
  if (item) selectObject(item);
});

controls.addEventListener('change', () => {
  invalidateRenderedPreview();
  updateCameraAngles();
});
renderer.domElement.addEventListener('pointerdown', invalidateRenderedPreview);
transformControls.addEventListener('mouseDown', () => {
  controls.enabled = false;
  transformGizmoClick = true;
});
transformControls.addEventListener('mouseUp', () => {
  controls.enabled = true;
  syncObjectControls();
  setTimeout(() => { transformGizmoClick = false; }, 0);
});

document.querySelector('#model-file').addEventListener('change', (event) => loadModels(event.target.files || []));
const modelDropzone = document.querySelector('#model-dropzone');
modelDropzone.addEventListener('dragover', (event) => {
  event.preventDefault();
  modelDropzone.classList.add('drag-over');
});
modelDropzone.addEventListener('dragleave', () => modelDropzone.classList.remove('drag-over'));
modelDropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  modelDropzone.classList.remove('drag-over');
  loadModels(event.dataTransfer.files || []);
});

document.querySelector('#surface-color').addEventListener('input', (event) => {
  floorMaterial.color.set(event.target.value);
  document.querySelector('#surface-color-value').textContent = event.target.value.toUpperCase();
});
document.querySelector('#shadow-strength').addEventListener('input', (event) => {
  floorMaterial.opacity = Number(event.target.value) / 100;
  document.querySelector('#shadow-value').textContent = `${event.target.value}%`;
});
document.querySelector('#light-intensity').addEventListener('input', (event) => {
  scene.environmentIntensity = Number(event.target.value);
  ambient.intensity = 0.12 + Number(event.target.value) * 0.36;
  document.querySelector('#light-value').textContent = Number(event.target.value).toFixed(2).replace(/0$/, '');
});
document.querySelector('#light-rotation').addEventListener('input', (event) => {
  const radians = THREE.MathUtils.degToRad(Number(event.target.value));
  if (scene.environment) scene.environmentRotation.y = radians;
  document.querySelector('#rotation-value').textContent = `${event.target.value}°`;
});

document.querySelector('#object-scale').addEventListener('input', (event) => {
  activeObject.scale.uniform = Number(event.target.value) / 100;
  applyObjectScale();
  syncObjectControls();
});
for (const axis of ['x', 'y', 'z']) {
  document.querySelector(`#object-${axis}`).addEventListener('input', (event) => {
    activeObject.root.rotation[axis] = THREE.MathUtils.degToRad(Number(event.target.value));
    syncObjectControls();
  });
  document.querySelector(`#object-scale-${axis}`).addEventListener('input', (event) => {
    activeObject.scale[axis] = Number(event.target.value) / 100;
    applyObjectScale();
    syncObjectControls();
  });
}
document.querySelector('#object-y-position').addEventListener('input', (event) => {
  const offset = Number(event.target.value) / 1000;
  const groundY = getGroundY(activeObject);
  activeObject.root.position.y = groundY + offset;
  document.querySelector('#object-y-position-value').textContent = `${Math.round(offset * 1000)} mm`;
});
document.querySelector('#place-on-ground').addEventListener('click', () => {
  invalidateRenderedPreview();
  activeObject.root.position.y = getGroundY(activeObject);
  syncObjectControls();
  showToast('Objektets underkant placerad på markplanet.');
});

document.querySelector('#camera-x').addEventListener('input', applyCameraAngles);
document.querySelector('#camera-y').addEventListener('input', applyCameraAngles);
document.querySelector('#camera-z').addEventListener('input', applyCameraAngles);
document.querySelector('#focus-object').addEventListener('click', focusObject);
document.querySelector('#save-camera').addEventListener('click', () => {
  const view = cameraSnapshot(`Kamera ${cameraViews.length + 1}`);
  cameraViews.push(view);
  persistCameraViews();
  renderCameraViews();
  showToast(`${view.name} sparad.`);
});
document.querySelector('#camera-context-menu').addEventListener('click', (event) => {
  const action = event.target.closest('button')?.dataset.action;
  if (action) updateCameraViewFromContext(action);
});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.camera-chip') && !event.target.closest('#camera-context-menu')) {
    document.querySelector('#camera-context-menu').hidden = true;
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') document.querySelector('#camera-context-menu').hidden = true;
});
document.querySelector('#reset-camera').addEventListener('click', () => {
  cameraRoll = 0;
  camera.position.set(5.1, 3.8, 6.4);
  camera.up.set(0, 1, 0);
  controls.target.set(0, 0.9, 0);
  controls.update();
});
const workspace = document.querySelector('.workspace');
const previewFocusButton = document.querySelector('#toggle-preview-focus');
workspace.addEventListener('input', (event) => {
  if (!event.target.closest('#toggle-preview-focus')) invalidateRenderedPreview();
});
workspace.addEventListener('change', (event) => {
  if (!event.target.closest('#toggle-preview-focus')) invalidateRenderedPreview();
});
workspace.addEventListener('click', (event) => {
  if (event.target.closest('.object-remove')) invalidateRenderedPreview();
});
saveRenderedPreviewButton.addEventListener('click', downloadRenderedPreview);
returnLivePreviewButton.addEventListener('click', () => {
  clearRenderedPreview();
  showToast('Realtidsvyn återställd.');
});
function setPreviewFocus(enabled) {
  workspace.classList.toggle('preview-focus', enabled);
  previewFocusButton.setAttribute('aria-pressed', String(enabled));
  previewFocusButton.title = enabled ? 'Visa reglage igen' : 'Gör förhandsvisningen större';
  previewFocusButton.setAttribute('aria-label', previewFocusButton.title);
}
previewFocusButton.addEventListener('click', () => {
  setPreviewFocus(!workspace.classList.contains('preview-focus'));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && workspace.classList.contains('preview-focus')) setPreviewFocus(false);
});

document.querySelector('#background-mode').addEventListener('change', setBackground);
document.querySelector('#flat-background').addEventListener('input', setBackground);
document.querySelector('#preset').addEventListener('change', (event) => {
  const custom = event.target.value === 'custom';
  document.querySelector('#custom-size').hidden = !custom;
  if (!custom) {
    const [width, height] = event.target.value.split('x').map(Number);
    document.querySelector('#output-width').value = width;
    document.querySelector('#output-height').value = height;
    setResolution(width, height);
  } else {
    setResolution(document.querySelector('#output-width').value, document.querySelector('#output-height').value);
  }
});
for (const input of ['#output-width', '#output-height']) {
  document.querySelector(input).addEventListener('input', () => {
    setResolution(document.querySelector('#output-width').value, document.querySelector('#output-height').value);
  });
}
async function loadEnvironmentMap(url, fileName, extension, revokeUrl = false, asset = null) {
  let source = null;
  let environment = null;
  try {
    if (extension === 'hdr') source = await new RGBELoader().loadAsync(url);
    else if (extension === 'exr') source = await new EXRLoader().loadAsync(url);
    else source = await new THREE.TextureLoader().loadAsync(url);
    source.mapping = THREE.EquirectangularReflectionMapping;
    if (['jpg', 'jpeg', 'png'].includes(extension)) source.colorSpace = THREE.SRGBColorSpace;
    environment = pmrem.fromEquirectangular(source).texture;
    if (activeHdriEnvironment) activeHdriEnvironment.dispose();
    if (activeEnvironmentSource) activeEnvironmentSource.dispose();
    activeHdriEnvironment = environment;
    activeEnvironmentSource = source;
    scene.environment = environment;
    scene.environmentIntensity = Number(document.querySelector('#light-intensity').value);
    activeEnvironmentAsset = asset || { kind: 'preset', id: fileName.match(/\b\d{6}\b/)?.[0] || '' };
    document.querySelector('#hdri-name').textContent = fileName;
    showToast('Miljöljuset är inläst.');
    return true;
  } catch (error) {
    source?.dispose();
    environment?.dispose();
    console.error(error);
    showToast('Kunde inte läsa miljöbilden. Kontrollera filen.');
    return false;
  } finally {
    if (revokeUrl) URL.revokeObjectURL(url);
  }
}

document.querySelector('#hdri-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['hdr', 'exr', 'jpg', 'jpeg', 'png'].includes(extension)) {
    showToast('Välj en HDR-, EXR-, JPG- eller PNG-panorama.');
    return;
  }
  const url = URL.createObjectURL(file);
  const loaded = await loadEnvironmentMap(url, file.name, extension, true, {
    kind: 'file', name: file.name, extension,
    data: encodeBytes(new Uint8Array(await file.arrayBuffer())),
  });
  if (loaded) document.querySelector('#environment-preset').value = '';
});

document.querySelector('#environment-preset').addEventListener('change', async (event) => {
  const id = event.target.value;
  if (id === 'studio') {
    if (activeHdriEnvironment) activeHdriEnvironment.dispose();
    if (activeEnvironmentSource) activeEnvironmentSource.dispose();
    activeHdriEnvironment = null;
    activeEnvironmentSource = null;
    scene.environment = studioEnvironment;
    scene.environmentIntensity = Number(document.querySelector('#light-intensity').value);
    scene.environmentRotation.y = THREE.MathUtils.degToRad(Number(document.querySelector('#light-rotation').value));
    activeEnvironmentAsset = { kind: 'studio' };
    document.querySelector('#hdri-name').textContent = 'Standardstudio · neutral';
    showToast('Standardstudio-ljuset är aktivt.');
    return;
  }
  const url = environmentPresetFiles.get(id);
  if (!url) return;
  const option = event.target.selectedOptions[0];
  const loaded = await loadEnvironmentMap(url, option.textContent, 'png', false, { kind: 'preset', id });
  if (!loaded) event.target.value = '';
});
document.querySelector('#export-button').addEventListener('click', exportImage);
document.querySelector('#path-render-button').addEventListener('click', exportPathTracedImage);
document.querySelector('#save-project').addEventListener('click', saveProject);
document.querySelector('#project-file').addEventListener('change', (event) => {
  invalidateRenderedPreview();
  openProjectFile(event.target.files?.[0]);
  event.target.value = '';
});

document.querySelector('#camera-list').replaceChildren();
renderCameraViews();
const observer = new ResizeObserver(resizePreview);
observer.observe(viewport);
window.addEventListener('beforeunload', () => {
  if (activeHdriEnvironment) activeHdriEnvironment.dispose();
  if (activeEnvironmentSource) activeEnvironmentSource.dispose();
  studioEnvironment.dispose();
  pmrem.dispose();
});
setBackground();
setResolution(1200, 1200);
resizePreview();
animate();
