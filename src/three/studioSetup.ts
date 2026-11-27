import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Pre-allocated scratch math helpers (reused inside animation frames — zero per-frame allocations)
export const _vec3A = new THREE.Vector3();
export const _vec3B = new THREE.Vector3();
export const _quatA = new THREE.Quaternion();
export const _mat4A = new THREE.Matrix4();
export const _colorA = new THREE.Color();

export function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const raw = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(raw);
  } catch {
    return false;
  }
}

export function afterDraw(gl: WebGLRenderingContext | WebGL2RenderingContext, cb: () => void): () => void {
  let cancelled = false;
  const gl2 = gl as WebGL2RenderingContext;
  if (typeof gl2.fenceSync === 'function') {
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) {
      const poll = () => {
        if (cancelled) {
          gl2.deleteSync(sync);
          return;
        }
        const res = gl2.clientWaitSync(sync, 0, 0);
        if (res === gl2.TIMEOUT_EXPIRED) {
          requestAnimationFrame(poll);
        } else {
          gl2.deleteSync(sync);
          cb();
        }
      };
      requestAnimationFrame(poll);
      return () => {
        cancelled = true;
      };
    }
  }
  const rafId = requestAnimationFrame(() => {
    if (!cancelled) cb();
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

export interface StudioContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  resize: () => void;
  setCameraPreset: (pos: THREE.Vector3, target: THREE.Vector3) => void;
  stepCameraTransition: (dt: number) => void;
  dispose: () => void;
}

export function createStudioScene(container: HTMLElement): StudioContext {
  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(240, container.clientHeight || window.innerHeight);

  // Probe hardware vs software renderer safely
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  const isSoftwareGl = detectSoftwareWebGL(renderer);

  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(0x090f20);
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2(0x090f20, 0.028);

  // Mandatory Studio PBR IBL Environment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.68;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
  camera.position.set(0, 5.6, 8.6);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 14.5;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minPolarAngle = 0.15;
  controls.target.set(0, 0.9, 0);
  controls.update();

  // Warm key DirectionalLight + Cool HemisphereLight + Accent Rim Light
  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
  keyLight.position.set(5.5, 9.5, 5.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight(0x9fc2ff, 0x151b32, 0.92);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xa78bfa, 0.78);
  rimLight.position.set(-5.5, 4.5, -6.5);
  scene.add(rimLight);

  // Camera preset lerp state cancelled immediately on user pointer start
  let goalCamPos: THREE.Vector3 | null = null;
  let goalTarget: THREE.Vector3 | null = null;

  const cancelCamLerp = () => {
    goalCamPos = null;
    goalTarget = null;
  };
  controls.addEventListener('start', cancelCamLerp);

  const setCameraPreset = (pos: THREE.Vector3, target: THREE.Vector3) => {
    goalCamPos = pos.clone();
    goalTarget = target.clone();
  };

  const stepCameraTransition = (dt: number) => {
    if (!goalCamPos || !goalTarget) return;
    const alpha = 1 - Math.exp(-5.5 * dt);
    camera.position.lerp(goalCamPos, alpha);
    controls.target.lerp(goalTarget, alpha);
    if (camera.position.distanceTo(goalCamPos) < 0.03 && controls.target.distanceTo(goalTarget) < 0.03) {
      camera.position.copy(goalCamPos);
      controls.target.copy(goalTarget);
      cancelCamLerp();
    }
  };

  const resize = () => {
    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };

  const ro = new ResizeObserver(() => resize());
  ro.observe(container);

  const dispose = () => {
    ro.disconnect();
    controls.removeEventListener('start', cancelCamLerp);
    controls.dispose();

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat) continue;
          const record = mat as unknown as Record<string, unknown>;
          for (const key of Object.keys(record)) {
            const val = record[key];
            if (val && (val as THREE.Texture).isTexture) {
              (val as THREE.Texture).dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    envTex.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    scene,
    camera,
    renderer,
    controls,
    isSoftwareGl,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    resize,
    setCameraPreset,
    stepCameraTransition,
    dispose,
  };
}
