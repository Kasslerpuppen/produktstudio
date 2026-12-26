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
scene.add(ambient);
const keyLight = new THREE.DirectionalLight(0xfff3df, 3.2);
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
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.005;
floor.receiveShadow = true;
scene.add(floor);

const sceneObjects = [];
let activeObject = null;
let activeHdriEnvironment = null;
const environmentPresetFiles = new Map(
  ['000011', '010100', '101000', '010111', '101011', '111100', '011111', '101111', '110111', '111011']
    .map((id) => [id, `${import.meta.env.BASE_URL}presets/${id}.png`]),
);
let toastTimer;
let renderWidth = 1200;
let renderHeight = 1200;
let cameraRoll = 0;
const cameraViews = loadCameraViews();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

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
  activeObject = item;
  transformControls.attach(item.root);
  transformControls.visible = true;
  renderObjectList();
  syncObjectControls();
  document.querySelector('#object-status').textContent = item.name;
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
  const buttons = [document.querySelector('#export-button'), document.querySelector('#export-button-bottom')];
  buttons.forEach((button) => { button.disabled = true; button.textContent = 'Renderar…'; });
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
    buttons[0].innerHTML = 'Exportera PNG';
    buttons[1].innerHTML = 'Exportera PNG <span>↗</span>';
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function setBackground() {
  const solid = document.querySelector('#background-mode').value === 'solid';
  const color = document.querySelector('#flat-background').value;
  document.querySelector('#flat-color-row').hidden = !solid;
  viewport.style.background = solid ? color : '';
  viewport.style.backgroundColor = solid ? color : 'transparent';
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
  if (transformControls.dragging) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(sceneObjects.map((item) => item.root), true)[0];
  if (!hit) return;
  let object = hit.object;
  while (object && !sceneObjects.some((item) => item.root === object)) object = object.parent;
  const item = sceneObjects.find((entry) => entry.root === object);
  if (item) selectObject(item);
});

controls.addEventListener('change', updateCameraAngles);
transformControls.addEventListener('mouseDown', () => { controls.enabled = false; });
transformControls.addEventListener('mouseUp', () => { controls.enabled = true; syncObjectControls(); });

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
async function loadEnvironmentMap(url, fileName, extension, revokeUrl = false) {
  let source = null;
  let environment = null;
  try {
    if (extension === 'hdr') source = await new RGBELoader().loadAsync(url);
    else if (extension === 'exr') source = await new EXRLoader().loadAsync(url);
    else source = await new THREE.TextureLoader().loadAsync(url);
    source.mapping = THREE.EquirectangularReflectionMapping;
    if (['jpg', 'jpeg', 'png'].includes(extension)) source.colorSpace = THREE.SRGBColorSpace;
    environment = pmrem.fromEquirectangular(source).texture;
    source.dispose();
    if (activeHdriEnvironment) activeHdriEnvironment.dispose();
    activeHdriEnvironment = environment;
    scene.environment = environment;
    scene.environmentIntensity = Number(document.querySelector('#light-intensity').value);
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
  const loaded = await loadEnvironmentMap(url, file.name, extension, true);
  if (loaded) document.querySelector('#environment-preset').value = '';
});

document.querySelector('#environment-preset').addEventListener('change', async (event) => {
  const id = event.target.value;
  const url = environmentPresetFiles.get(id);
  if (!url) return;
  const option = event.target.selectedOptions[0];
  const loaded = await loadEnvironmentMap(url, option.textContent, 'png');
  if (!loaded) event.target.value = '';
});
document.querySelectorAll('#export-button, #export-button-bottom').forEach((button) => button.addEventListener('click', exportImage));

document.querySelector('#camera-list').replaceChildren();
renderCameraViews();
const observer = new ResizeObserver(resizePreview);
observer.observe(viewport);
window.addEventListener('beforeunload', () => {
  if (activeHdriEnvironment) activeHdriEnvironment.dispose();
  studioEnvironment.dispose();
  pmrem.dispose();
});
setBackground();
setResolution(1200, 1200);
resizePreview();
animate();
