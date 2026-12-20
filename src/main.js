import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';

const viewport = document.querySelector('#viewport');
const toast = document.querySelector('#toast');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#d9d8d2');

const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
const initialCamera = { position: new THREE.Vector3(5.1, 3.8, 6.4), target: new THREE.Vector3(0, 0.95, 0) };
camera.position.copy(initialCamera.position);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.setClearColor('#d9d8d2', 1);
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(initialCamera.target);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.2;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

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
keyLight.shadow.camera.left = -7;
keyLight.shadow.camera.right = 7;
keyLight.shadow.camera.top = 7;
keyLight.shadow.camera.bottom = -7;
keyLight.shadow.bias = -0.00015;
keyLight.shadow.normalBias = 0.025;
keyLight.shadow.radius = 5;
scene.add(keyLight);
scene.add(keyLight.target);

const floorMaterial = new THREE.MeshStandardMaterial({ color: '#d9d8d2', roughness: 0.86, metalness: 0 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), floorMaterial);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.025;
floor.receiveShadow = true;
scene.add(floor);

const modelRoot = new THREE.Group();
scene.add(modelRoot);
const placeholderMaterial = new THREE.MeshStandardMaterial({ color: '#f1eee4', roughness: 0.48, metalness: 0.02 });
const placeholder = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.8, 0.35), placeholderMaterial);
placeholder.position.set(0, 0.9, 0);
placeholder.castShadow = true;
placeholder.receiveShadow = true;
modelRoot.add(placeholder);
modelRoot.userData.baseHeight = 1.8;

let activeHdriUrl = null;
let toastTimer;
let renderWidth = 1200;
let renderHeight = 1200;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}

function resizePreview() {
  const { width, height } = viewport.getBoundingClientRect();
  if (width < 1 || height < 1) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

function prepareModel(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z) || 1;
  const scale = 1.8 / maxDimension;
  object.scale.multiplyScalar(scale);
  object.position.x -= center.x * scale;
  object.position.y -= box.min.y * scale;
  object.position.z -= center.z * scale;
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) material.needsUpdate = true;
      }
    }
  });
  return 1.8;
}

function clearModel() {
  for (const child of [...modelRoot.children]) {
    modelRoot.remove(child);
    child.traverse?.((item) => {
      if (item.geometry) item.geometry.dispose();
      if (item.material) {
        const materials = Array.isArray(item.material) ? item.material : [item.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
}

async function loadModel(file) {
  if (!file) return;
  if (!/\.(glb|gltf)$/i.test(file.name)) {
    showToast('Välj en GLB- eller glTF-fil.');
    return;
  }
  const objectUrl = URL.createObjectURL(file);
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(objectUrl);
    clearModel();
    const model = gltf.scene;
    modelRoot.add(model);
    modelRoot.userData.baseHeight = prepareModel(model);
    modelRoot.scale.setScalar(1);
    document.querySelector('#model-name').textContent = file.name;
    document.querySelector('#object-status').textContent = file.name;
    document.querySelector('#object-scale').value = '100';
    document.querySelector('#scale-value').textContent = '100%';
    showToast('Modellen är inläst.');
  } catch (error) {
    console.error(error);
    showToast('Kunde inte läsa modellen. Kontrollera att GLB-filen är giltig.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function setResolution(width, height) {
  renderWidth = Math.max(64, Math.min(8192, Math.round(width || 1200)));
  renderHeight = Math.max(64, Math.min(8192, Math.round(height || 1200)));
  document.querySelector('#output-summary').textContent = `${renderWidth} × ${renderHeight} px`;
}

async function exportImage() {
  const buttons = [document.querySelector('#export-button'), document.querySelector('#export-button-bottom')];
  buttons.forEach((button) => { button.disabled = true; button.textContent = 'Renderar…'; });
  const previousAspect = camera.aspect;
  const previousPixelRatio = renderer.getPixelRatio();
  const previousSize = renderer.getSize(new THREE.Vector2());
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(renderWidth, renderHeight, false);
    camera.aspect = renderWidth / renderHeight;
    camera.updateProjectionMatrix();
    controls.update();
    renderer.render(scene, camera);
    const blob = await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG export returned an empty blob');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `produktbild-${renderWidth}x${renderHeight}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast(`PNG exporterad · ${renderWidth} × ${renderHeight} px`);
  } catch (error) {
    console.error(error);
    showToast('Exporten misslyckades. Prova en mindre bildstorlek.');
  } finally {
    renderer.setPixelRatio(previousPixelRatio);
    renderer.setSize(previousSize.x, previousSize.y, false);
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    buttons[0].innerHTML = 'Exportera PNG';
    buttons[1].innerHTML = 'Exportera PNG <span>↗</span>';
    buttons.forEach((button) => { button.disabled = false; });
  }
}

document.querySelector('#model-file').addEventListener('change', (event) => loadModel(event.target.files?.[0]));
document.querySelector('#model-dropzone').addEventListener('dragover', (event) => {
  event.preventDefault();
  event.currentTarget.classList.add('drag-over');
});
document.querySelector('#model-dropzone').addEventListener('dragleave', (event) => event.currentTarget.classList.remove('drag-over'));
document.querySelector('#model-dropzone').addEventListener('drop', (event) => {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  loadModel(event.dataTransfer.files?.[0]);
});

document.querySelector('#surface-color').addEventListener('input', (event) => {
  floorMaterial.color.set(event.target.value);
  renderer.setClearColor(event.target.value, 1);
  scene.background.set(event.target.value);
  document.querySelector('#surface-color-value').textContent = event.target.value.toUpperCase();
});
document.querySelector('#shadow-strength').addEventListener('input', (event) => {
  const strength = Number(event.target.value) / 100;
  keyLight.intensity = 0.8 + strength * 3.7;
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
  const scale = Number(event.target.value) / 100;
  modelRoot.scale.setScalar(scale);
  document.querySelector('#scale-value').textContent = `${event.target.value}%`;
});
document.querySelector('#object-rotation').addEventListener('input', (event) => {
  modelRoot.rotation.y = THREE.MathUtils.degToRad(Number(event.target.value));
  document.querySelector('#object-rotation-value').textContent = `${event.target.value}°`;
});
document.querySelector('#reset-camera').addEventListener('click', () => {
  camera.position.copy(initialCamera.position);
  controls.target.copy(initialCamera.target);
  controls.update();
});
document.querySelector('#preset').addEventListener('change', (event) => {
  const custom = document.querySelector('#custom-size');
  custom.hidden = event.target.value !== 'custom';
  if (event.target.value !== 'custom') {
    const [width, height] = event.target.value.split('x').map(Number);
    setResolution(width, height);
    document.querySelector('#output-width').value = width;
    document.querySelector('#output-height').value = height;
  } else {
    setResolution(document.querySelector('#output-width').value, document.querySelector('#output-height').value);
  }
});
for (const input of ['#output-width', '#output-height']) {
  document.querySelector(input).addEventListener('input', () => {
    setResolution(document.querySelector('#output-width').value, document.querySelector('#output-height').value);
  });
}

document.querySelector('#hdri-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!/\.(hdr)$/i.test(file.name)) {
    showToast('HDRI-import stöder .hdr i den här versionen.');
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const source = await new RGBELoader().loadAsync(url);
    const environment = pmrem.fromEquirectangular(source).texture;
    source.dispose();
    if (activeHdriUrl) URL.revokeObjectURL(activeHdriUrl);
    activeHdriUrl = url;
    scene.environment = environment;
    scene.environmentIntensity = Number(document.querySelector('#light-intensity').value);
    document.querySelector('#hdri-name').textContent = file.name;
    showToast('HDRI-ljuset är inläst.');
  } catch (error) {
    URL.revokeObjectURL(url);
    console.error(error);
    showToast('Kunde inte läsa HDR-filen.');
  }
});

document.querySelectorAll('#export-button, #export-button-bottom').forEach((button) => button.addEventListener('click', exportImage));
const observer = new ResizeObserver(resizePreview);
observer.observe(viewport);
window.addEventListener('beforeunload', () => {
  if (activeHdriUrl) URL.revokeObjectURL(activeHdriUrl);
  studioEnvironment.dispose();
  pmrem.dispose();
});
setResolution(1200, 1200);
resizePreview();
animate();
