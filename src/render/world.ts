import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from "postprocessing";
import {
  buildBronzeStatue,
  buildExpressTrain,
  buildNewspaperCard,
  buildPlatform,
  buildPocketWatch,
  buildShibuyaStation,
  buildSuburbanYard,
  buildTree,
  buildUniversityWork,
  buildWristWatch,
  ExpressTrainRig,
  StationRig,
  StatueRig,
  updateVelvetCloth,
  YardRig,
} from "./models";
import { blendLights } from "./lights";
import { CHAR, TONE, twoTone, untone } from "./shade";
import { GradeEffect, GRADES } from "./grade";
import { InkPass, NOINK } from "./ink";
import { LensBlur } from "./lensblur";
import { Actor, buildStageAt, FxCard, Pool, SU } from "./cast";
import {
  cloudHD,
  discTex,
  disposePaintCache,
  disposeSceneObject,
  grassHD,
  haloTex,
  kawaraRoofHD,
  plazaBrickHD,
  rep,
  stoneHD,
} from "./paint";
import {
  camAtTime,
  clamp01,
  clockHandsAt,
  flashAlphaAt,
  HACHI_SPOT,
  mix1,
  newspaperAt,
  shotAtTime,
  smooth,
  trainStateAt,
  unveilingAt,
  weatherAt,
  WORK_ORIGIN,
  YARD_ORIGIN,
  yardGateAngleAt,
  activeLocaleAt,
} from "../story/timeline";
import { CUES } from "../story/timestamps";

const DEG = Math.PI / 180;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uC[5];
uniform float uE[5];
varying vec3 vDir;
void main() {
  float el = degrees(asin(clamp(normalize(vDir).y, -1.0, 1.0)));
  vec3 col = uC[0];
  for (int i = 0; i < 4; i++) {
    col = mix(col, uC[i + 1], smoothstep(uE[i], uE[i + 1], el));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const str = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
}

export interface WorldFrameInfo {
  shotId: number;
  flashAlpha: number;
  isSoftwareGl: boolean;
}

export class HachikoWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly isSoftwareGl: boolean;

  private container: HTMLElement;
  private composer: EffectComposer | null = null;
  private inkPass: InkPass | null = null;
  private lensBlur: LensBlur | null = null;
  private grade: GradeEffect | null = null;
  private bloom: BloomEffect | null = null;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private skyMat: THREE.ShaderMaterial;
  private skyDome: THREE.Mesh;
  private outerGround: THREE.Mesh;
  private sunDisc: THREE.Sprite;
  private sunHalo: THREE.Sprite;
  private cloudMats: THREE.SpriteMaterial[] = [];
  private cloudGroup: THREE.Group;

  // Dynamically mounted/unmounted scene layers (only active scene lives in memory)
  private plazaGroup: THREE.Group | null = null;
  private stationRig: StationRig | null = null;
  private platformGroup: THREE.Group | null = null;
  private trainRig: ExpressTrainRig | null = null;
  private lampGlowMats: THREE.MeshBasicMaterial[] = [];
  private lampLight: THREE.PointLight | null = null;

  private workGroup: THREE.Group | null = null;
  private yardGroup: THREE.Group | null = null;
  private yardRig: YardRig | null = null;
  private statueRig: StatueRig | null = null;

  private pocketWatch: THREE.Group | null = null;
  private wristWatch: THREE.Group | null = null;
  private newspaperCard: THREE.Mesh | null = null;

  private snowPoints: THREE.Points | null = null;
  private snowBase: Float32Array | null = null;
  private snowPos: Float32Array | null = null;
  private snowVel: Float32Array | null = null;
  private snowMat: THREE.PointsMaterial | null = null;

  private sakuraPoints: THREE.Points | null = null;
  private sakuraBase: Float32Array | null = null;
  private sakuraPos: Float32Array | null = null;
  private sakuraVel: Float32Array | null = null;
  private sakuraMat: THREE.PointsMaterial | null = null;

  private flashMesh: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;

  private pool = new Pool(24, 6);
  private actors: Actor[] = [];
  private fxCards: FxCard[] = [];
  private fog = new THREE.Fog("#bad2ee", 28, 260);
  private resizeObserver: ResizeObserver;
  private fixedSize?: { width: number; height: number };

  // Scratch objects (zero allocations during render loop)
  private _pos = new THREE.Vector3();
  private _look = new THREE.Vector3();
  private _fwd = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _up = new THREE.Vector3();
  private _sunVec = new THREE.Vector3();
  private _camRight = new THREE.Vector3();
  private _propRight = new THREE.Vector3();
  private _propUp = new THREE.Vector3();
  private _propFwd = new THREE.Vector3();
  private _tmpCol = new THREE.Color();
  private _baseMat = new THREE.Matrix4();
  private _lastOrbitLocale: "plaza" | "work" | "yard" = "plaza";
  private _disposed = false;

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  constructor(
    container: HTMLElement,
    opts?: { width?: number; height?: number; preserveDrawingBuffer?: boolean },
  ) {
    this.container = container;
    if (opts?.width && opts?.height) {
      this.fixedSize = { width: opts.width, height: opts.height };
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: opts?.preserveDrawingBuffer ?? true,
    });
    const dpr = this.fixedSize ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    const initW = this.fixedSize?.width ?? (container.clientWidth || window.innerWidth);
    const initH = this.fixedSize?.height ?? (container.clientHeight || window.innerHeight);
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const gl = renderer.getContext();
    this.isSoftwareGl = detectSoftwareGl(gl);
    renderer.toneMapping = this.isSoftwareGl ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;

    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = this.fog;
    this.scene = scene;

    // Studio IBL environment for bronze statue & brass watch reflections
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 0.45;

    const w = initW;
    const h = initH;
    const camera = new THREE.PerspectiveCamera(38, w / Math.max(1, h), 0.2, 1200);
    camera.layers.enable(NOINK);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 1.4;
    controls.maxDistance = 28;
    controls.target.set(HACHI_SPOT[0], 0.95, HACHI_SPOT[2]);
    controls.enabled = false;
    this.controls = controls;

    // Lighting
    this.hemi = new THREE.HemisphereLight("#dcecff", "#b49a78", 0.55);
    scene.add(this.hemi);

    const sun = new THREE.DirectionalLight("#fff4e2", 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 160;
    const sd = 26;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    // Sky Dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uC: { value: Array.from({ length: 5 }, () => new THREE.Color("#bad2ee")) },
        uE: { value: [0, 3, 9, 18, 42] },
      },
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), this.skyMat);
    this.skyDome.layers.set(NOINK);
    scene.add(this.skyDome);

    this.sunDisc = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: discTex(), transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.sunDisc.scale.set(28, 28, 1);
    this.sunDisc.layers.set(NOINK);
    scene.add(this.sunDisc);

    this.sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex(),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.sunHalo.scale.set(95, 95, 1);
    this.sunHalo.layers.set(NOINK);
    scene.add(this.sunHalo);

    // Cumulus Cloud Ring
    this.cloudGroup = new THREE.Group();
    const cloudCoords: [number, number, number, number, number][] = [
      [-55, 36, -120, 42, 19],
      [40, 44, -145, 52, 24],
      [115, 34, -95, 38, 18],
      [-115, 30, -85, 34, 16],
      [88, 38, -110, 46, 21],
    ];
    cloudCoords.forEach(([x, y, z, sx, sy], idx) => {
      const mat = new THREE.SpriteMaterial({
        map: cloudHD(idx + 1, { lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9" }),
        transparent: true,
        depthWrite: false,
        fog: true,
      });
      this.cloudMats.push(mat);
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z);
      sp.scale.set(sx, sy, 1);
      sp.layers.set(NOINK);
      this.cloudGroup.add(sp);
    });
    scene.add(this.cloudGroup);

    // Base grass ground spanning active locale anchors
    const grassMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(grassHD(), 24, 24) }), 0.9, 0.92);
    this.outerGround = new THREE.Mesh(new THREE.PlaneGeometry(380, 260), grassMat);
    this.outerGround.rotation.x = -Math.PI / 2;
    this.outerGround.position.set(0, -0.02, 0);
    this.outerGround.receiveShadow = true;
    scene.add(this.outerGround);

    // White transition flash quad inside WebGL so recorded exports capture flashes cleanly
    this.flashMat = new THREE.MeshBasicMaterial({
      color: "#fffaf0",
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), this.flashMat);
    this.flashMesh.renderOrder = 999;
    this.flashMesh.layers.set(NOINK);
    this.flashMesh.visible = false;
    scene.add(this.flashMesh);

    // Post-processing Composer (active on hardware GPUs, bypassed on software fallback)
    if (!this.isSoftwareGl) {
      const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
      composer.addPass(new RenderPass(scene, camera));
      const inkPass = new InkPass(scene, camera);
      composer.addPass(inkPass);
      const lensBlur = new LensBlur({ maxCoC: 18, nearScale: 1.1 });
      composer.addPass(new EffectPass(camera, lensBlur.pre));
      composer.addPass(new EffectPass(camera, lensBlur.main));
      const bloom = new BloomEffect({ intensity: 0.25, luminanceThreshold: 1.05, mipmapBlur: true });
      const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
      const grade = new GradeEffect(GRADES.day, 0.85);
      composer.addPass(new EffectPass(camera, bloom, toneMapping, grade));

      this.composer = composer;
      this.inkPass = inkPass;
      this.lensBlur = lensBlur;
      this.bloom = bloom;
      this.grade = grade;
      composer.setSize(w, h);
    }

    // ResizeObserver for crisp viewport-matched framing
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  private mountPlazaLayer() {
    if (this.plazaGroup) return;
    const g = new THREE.Group();

    const brickMat = twoTone(
      new THREE.MeshLambertMaterial({ map: rep(plazaBrickHD(), 16, 12) }),
      0.85,
      0.92,
    );
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(72, 0.4, 48), brickMat);
    plaza.position.set(0, -0.2, -2);
    plaza.receiveShadow = true;
    g.add(plaza);

    const curbMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(stoneHD("curb"), 14, 1) }), 0.9, 0.85);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(72, 0.14, 0.7), curbMat);
    curb.position.set(0, 0.04, 8.5);
    curb.receiveShadow = true;
    curb.castShadow = true;
    g.add(curb);

    this.stationRig = buildShibuyaStation();
    g.add(this.stationRig.group);

    this.platformGroup = buildPlatform();
    g.add(this.platformGroup);

    this.buildFlankingTown(g);

    const lampLight = new THREE.PointLight("#ffcf7d", 0, 14);
    lampLight.position.set(1.2, 2.9, -4.1);
    g.add(lampLight);
    this.lampLight = lampLight;

    const ironMat = twoTone(new THREE.MeshPhongMaterial({ color: "#2d3038", specular: "#666666", shininess: 35 }), 0.25);
    const lampSpots: [number, number][] = [
      [-4.6, -5.8],
      [4.9, -5.8],
      [-7.2, 1.5],
      [7.2, 1.5],
    ];
    this.lampGlowMats = [];
    for (const [lx, lz] of lampSpots) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 3.2, 8), ironMat);
      pole.position.set(lx, 1.6, lz);
      pole.castShadow = true;
      g.add(pole);
      const gm = new THREE.MeshBasicMaterial({ color: "#ffe7a3" });
      this.lampGlowMats.push(gm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), gm);
      bulb.position.set(lx, 3.3, lz);
      bulb.layers.set(NOINK);
      g.add(bulb);
    }

    const plazaTrees: [boolean, number, number, number, number][] = [
      [true, -9.8, -6.5, 1.05, 1],
      [true, 9.6, -6.2, 1.0, 2],
      [false, -14.2, 4.5, 1.25, 3],
      [false, 13.5, 4.8, 1.15, 4],
    ];
    for (const [sak, tx, tz, sc, sd2] of plazaTrees) {
      const t = buildTree(sak, sc, sd2);
      t.position.set(tx, 0, tz);
      g.add(t);
    }

    this.plazaGroup = g;
    this.scene.add(g);
  }

  private unmountPlazaLayer() {
    if (!this.plazaGroup) return;
    disposeSceneObject(this.plazaGroup, this.scene);
    this.plazaGroup = null;
    this.stationRig = null;
    this.platformGroup = null;
    this.lampLight = null;
    this.lampGlowMats = [];
    this.renderer.renderLists.dispose();
  }

  private mountTrainLayer() {
    if (this.trainRig) return;
    this.trainRig = buildExpressTrain();
    this.scene.add(this.trainRig.train);
  }

  private unmountTrainLayer() {
    if (!this.trainRig) return;
    disposeSceneObject(this.trainRig.train, this.scene);
    this.trainRig = null;
    this.renderer.renderLists.dispose();
  }

  private mountWorkLayer() {
    if (this.workGroup) return;
    const g = new THREE.Group();
    g.add(buildUniversityWork());
    const workTrees: [boolean, number, number, number, number][] = [
      [true, WORK_ORIGIN[0] - 6.5, WORK_ORIGIN[2] - 1.5, 1.0, 7],
      [false, WORK_ORIGIN[0] + 6.8, WORK_ORIGIN[2] + 1.2, 1.1, 8],
    ];
    for (const [sak, tx, tz, sc, sd2] of workTrees) {
      const t = buildTree(sak, sc, sd2);
      t.position.set(tx, 0, tz);
      g.add(t);
    }
    this.workGroup = g;
    this.scene.add(g);
  }

  private unmountWorkLayer() {
    if (!this.workGroup) return;
    disposeSceneObject(this.workGroup, this.scene);
    this.workGroup = null;
    this.renderer.renderLists.dispose();
  }

  private mountYardLayer() {
    if (this.yardGroup) return;
    const g = new THREE.Group();
    this.yardRig = buildSuburbanYard();
    g.add(this.yardRig.group);
    const yardTrees: [boolean, number, number, number, number][] = [
      [true, YARD_ORIGIN[0] - 5.5, YARD_ORIGIN[2] + 3.2, 0.95, 5],
      [false, YARD_ORIGIN[0] + 6.0, YARD_ORIGIN[2] + 2.4, 1.05, 6],
    ];
    for (const [sak, tx, tz, sc, sd2] of yardTrees) {
      const t = buildTree(sak, sc, sd2);
      t.position.set(tx, 0, tz);
      g.add(t);
    }
    this.yardGroup = g;
    this.scene.add(g);
  }

  private unmountYardLayer() {
    if (!this.yardGroup) return;
    disposeSceneObject(this.yardGroup, this.scene);
    this.yardGroup = null;
    this.yardRig = null;
    this.renderer.renderLists.dispose();
  }

  private mountStatueLayer() {
    if (this.statueRig) return;
    this.statueRig = buildBronzeStatue();
    this.scene.add(this.statueRig.group);
  }

  private unmountStatueLayer() {
    if (!this.statueRig) return;
    disposeSceneObject(this.statueRig.group, this.scene);
    this.statueRig = null;
  }

  private mountSnowLayer() {
    if (this.snowPoints) return;
    const snowCount = 320;
    this.snowBase = new Float32Array(snowCount * 3);
    this.snowPos = new Float32Array(snowCount * 3);
    this.snowVel = new Float32Array(snowCount);
    for (let i = 0; i < snowCount; i++) {
      const rx = ((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 78.233 + 2.7) * 43758.5453) % 1 + 1) % 1;
      const rz = ((Math.sin(i * 39.425 + 4.1) * 43758.5453) % 1 + 1) % 1;
      const rv = ((Math.sin(i * 91.71 + 0.5) * 43758.5453) % 1 + 1) % 1;
      this.snowBase[i * 3] = (rx - 0.5) * 18;
      this.snowBase[i * 3 + 1] = ry * 7.5;
      this.snowBase[i * 3 + 2] = -10 + rz * 14;
      this.snowPos[i * 3] = this.snowBase[i * 3];
      this.snowPos[i * 3 + 1] = this.snowBase[i * 3 + 1];
      this.snowPos[i * 3 + 2] = this.snowBase[i * 3 + 2];
      this.snowVel[i] = 0.7 + rv * 0.9;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({
      color: "#ffffff",
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.layers.set(NOINK);
    this.scene.add(this.snowPoints);
  }

  private unmountSnowLayer() {
    if (!this.snowPoints) return;
    disposeSceneObject(this.snowPoints, this.scene);
    this.snowPoints = null;
    this.snowBase = null;
    this.snowPos = null;
    this.snowVel = null;
    this.snowMat = null;
  }

  private mountSakuraLayer() {
    if (this.sakuraPoints) return;
    const petalCount = 70;
    this.sakuraBase = new Float32Array(petalCount * 3);
    this.sakuraPos = new Float32Array(petalCount * 3);
    this.sakuraVel = new Float32Array(petalCount);
    for (let i = 0; i < petalCount; i++) {
      const rx = ((Math.sin(i * 19.31 + 3.1) * 43758.5453) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 53.17 + 1.9) * 43758.5453) % 1 + 1) % 1;
      const rz = ((Math.sin(i * 83.41 + 5.2) * 43758.5453) % 1 + 1) % 1;
      const rv = ((Math.sin(i * 27.63 + 2.4) * 43758.5453) % 1 + 1) % 1;
      this.sakuraBase[i * 3] = (rx - 0.5) * 20;
      this.sakuraBase[i * 3 + 1] = 0.4 + ry * 6;
      this.sakuraBase[i * 3 + 2] = -10 + rz * 12;
      this.sakuraPos[i * 3] = this.sakuraBase[i * 3];
      this.sakuraPos[i * 3 + 1] = this.sakuraBase[i * 3 + 1];
      this.sakuraPos[i * 3 + 2] = this.sakuraBase[i * 3 + 2];
      this.sakuraVel[i] = 0.4 + rv * 0.6;
    }
    const sakuraGeo = new THREE.BufferGeometry();
    sakuraGeo.setAttribute("position", new THREE.BufferAttribute(this.sakuraPos, 3));
    this.sakuraMat = new THREE.PointsMaterial({
      color: "#ffc6d7",
      size: 0.11,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.sakuraPoints = new THREE.Points(sakuraGeo, this.sakuraMat);
    this.sakuraPoints.layers.set(NOINK);
    this.scene.add(this.sakuraPoints);
  }

  private unmountSakuraLayer() {
    if (!this.sakuraPoints) return;
    disposeSceneObject(this.sakuraPoints, this.scene);
    this.sakuraPoints = null;
    this.sakuraBase = null;
    this.sakuraPos = null;
    this.sakuraVel = null;
    this.sakuraMat = null;
  }

  private buildFlankingTown(parent: THREE.Object3D) {
    const wallA = twoTone(new THREE.MeshLambertMaterial({ color: "#d9c8ae" }), 0.8);
    const wallB = twoTone(new THREE.MeshLambertMaterial({ color: "#b67e58" }), 0.75);
    const roofM = twoTone(new THREE.MeshLambertMaterial({ map: rep(kawaraRoofHD("#3e4554"), 2, 2) }), 0.7, 0.92);
    const woodM = twoTone(new THREE.MeshLambertMaterial({ color: "#5e3b25" }), 0.7);

    const blocks: [number, number, number, number, number, boolean][] = [
      [-16.5, -10.5, 6.2, 4.6, 5.2, true],
      [-23.5, -9.2, 6.8, 5.4, 5.4, false],
      [16.5, -10.5, 6.2, 4.6, 5.2, false],
      [23.5, -9.2, 6.8, 5.4, 5.4, true],
      [-18.0, 12.5, 7.2, 4.4, 5.0, false],
      [18.0, 12.5, 7.2, 4.4, 5.0, true],
    ];
    for (const [bx, bz, bw, bh, bd, alt] of blocks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), alt ? wallA : wallB);
      m.position.set(bx, bh / 2, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(bw * 0.72, 1.9, 4), roofM);
      rf.rotation.y = Math.PI / 4;
      rf.position.set(bx, bh + 0.95, bz);
      rf.castShadow = true;
      rf.receiveShadow = true;
      parent.add(rf);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.25, 0.25, bd + 0.25), woodM);
      beam.position.set(bx, bh * 0.45, bz);
      parent.add(beam);
    }
  }

  resize() {
    if (this._disposed) return;
    const w = this.fixedSize?.width ?? Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = this.fixedSize?.height ?? Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  renderAt(t: number, _dt: number, inspectOrbit: boolean): WorldFrameInfo {
    if (this._disposed) {
      return { shotId: 1, flashAlpha: 0, isSoftwareGl: this.isSoftwareGl };
    }

    const shot = shotAtTime(t);
    const mood = shot.mood(t);
    const L = blendLights(mood.from, mood.to, mood.mix);

    // Weather & Snow intensity (lazy-mount particles only during snow/sakura beats)
    const wx = weatherAt(t);
    TONE.uSnow.value = wx.snow * 0.92;

    if (wx.snow > 0.02) {
      this.mountSnowLayer();
      if (this.snowPoints && this.snowMat && this.snowBase && this.snowPos && this.snowVel) {
        this.snowMat.opacity = wx.snow * 0.92;
        const count = this.snowVel.length;
        for (let i = 0; i < count; i++) {
          const yRaw = this.snowBase[i * 3 + 1] - t * this.snowVel[i] * 2.2;
          const y = 0.05 + (((yRaw % 7.5) + 7.5) % 7.5);
          const x = this.snowBase[i * 3] + Math.sin(t * 2.4 + i) * 0.45;
          this.snowPos[i * 3] = x;
          this.snowPos[i * 3 + 1] = y;
        }
        (this.snowPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    } else {
      this.unmountSnowLayer();
    }

    const sakuraAlpha = shot.id === 2 ? smooth((t - CUES.FLASH_TO_1924) / 1.2) : shot.id === 3 ? Math.max(0, 1 - (t - CUES.SPRING_DAY) / 3) : 0;
    if (sakuraAlpha > 0.02) {
      this.mountSakuraLayer();
      if (this.sakuraPoints && this.sakuraMat && this.sakuraBase && this.sakuraPos && this.sakuraVel) {
        this.sakuraMat.opacity = sakuraAlpha * 0.85;
        const count = this.sakuraVel.length;
        for (let i = 0; i < count; i++) {
          const yRaw = this.sakuraBase[i * 3 + 1] - t * this.sakuraVel[i] * 0.9;
          const xRaw = this.sakuraBase[i * 3] + t * 0.85;
          const y = 0.08 + (((yRaw % 6.2) + 6.2) % 6.2);
          const x = -10 + ((((xRaw + 10) % 21) + 21) % 21) + Math.cos(t * 1.8 + i) * 0.25;
          this.sakuraPos[i * 3] = x;
          this.sakuraPos[i * 3 + 1] = y;
        }
        (this.sakuraPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    } else {
      this.unmountSakuraLayer();
    }

    // Camera Pose (Cinematic Timeline vs OrbitControls Inspect Mode)
    const camState = camAtTime(t);
    const locale = activeLocaleAt(t);
    this.controls.enabled = inspectOrbit;

    if (!inspectOrbit) {
      this._pos.set(...camState.pos);
      this._look.set(...camState.look);
      this._fwd.subVectors(this._look, this._pos).normalize();
      this._right.crossVectors(this._fwd, THREE.Object3D.DEFAULT_UP).normalize();
      this._up.crossVectors(this._right, this._fwd).normalize();

      let effectiveFov = camState.fov;
      if (this.camera.aspect < 1) {
        const expand = Math.min(1.62, Math.pow(1 / Math.max(0.45, this.camera.aspect), 0.78));
        effectiveFov = (2 * Math.atan(Math.tan((camState.fov * DEG) / 2) * expand)) / DEG;
      }
      this.camera.fov = effectiveFov;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this._pos);
      this.camera.up.copy(this._up);
      if (Math.abs(camState.roll) > 1e-5) {
        this.camera.up.applyAxisAngle(this._fwd, camState.roll);
      }
      this.camera.lookAt(this._look);
      this.camera.updateMatrixWorld();
      this._lastOrbitLocale = locale;
    } else {
      if (this._lastOrbitLocale !== locale) {
        this._lastOrbitLocale = locale;
        if (locale === "yard") {
          this.controls.target.set(YARD_ORIGIN[0], 0.85, YARD_ORIGIN[2] - 2);
          this.camera.position.set(YARD_ORIGIN[0] + 4.2, 2.2, YARD_ORIGIN[2] - 8.8);
        } else if (locale === "work") {
          this.controls.target.set(WORK_ORIGIN[0], 0.85, WORK_ORIGIN[2]);
          this.camera.position.set(WORK_ORIGIN[0] + 3.2, 2.1, WORK_ORIGIN[2] - 6.2);
        } else {
          this.controls.target.set(HACHI_SPOT[0], 0.95, HACHI_SPOT[2]);
          this.camera.position.set(HACHI_SPOT[0] + 3.4, 2.1, HACHI_SPOT[2] + 5.2);
        }
      }
      this.controls.update();
      this.camera.updateMatrixWorld();
    }

    // Apply Lighting & Sky Uniforms
    const azR = L.az * DEG;
    const elR = L.el * DEG;
    this._sunVec.set(Math.cos(elR) * Math.sin(azR), Math.sin(elR), Math.cos(elR) * Math.cos(azR)).normalize();
    const anchorX = locale === "yard" ? YARD_ORIGIN[0] : locale === "work" ? WORK_ORIGIN[0] : 0;
    const anchorZ = locale === "yard" ? YARD_ORIGIN[2] : locale === "work" ? WORK_ORIGIN[2] : -5;
    this.sun.position.set(anchorX + this._sunVec.x * 55, this._sunVec.y * 55, anchorZ + this._sunVec.z * 55);
    this.sun.target.position.set(anchorX, 0, anchorZ);
    this.sun.target.updateMatrixWorld();
    this.sun.color.set(L.sunCol);
    this.sun.intensity = L.sunI;
    this.sun.shadow.bias = L.bias;
    this.sun.shadow.normalBias = L.normalBias;

    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;

    TONE.uLitCol.value.set(...L.lit);
    TONE.uShadeCol.value.set(...L.shade);
    TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert;
    TONE.uSideK.value = L.sideK;
    TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(...L.bounce);
    TONE.uSat.value = L.sat;

    CHAR.uCharTint.value.set(...L.charTint);
    CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad;
    CHAR.uSideTint.value.set(...L.sideTint);

    const skyStops = this.skyMat.uniforms.uC.value as THREE.Color[];
    for (let i = 0; i < 5; i++) skyStops[i].set(L.skyStops.c[i]);
    this.skyMat.uniforms.uE.value = L.skyStops.e;

    this.sunDisc.position.copy(this.camera.position).addScaledVector(this._sunVec, 450);
    (this.sunDisc.material as THREE.SpriteMaterial).color.set(L.sunDisc);
    this.sunDisc.visible = L.sunDisc !== "#000000";
    this.sunHalo.position.copy(this.sunDisc.position);
    (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunCol);
    this.sunHalo.visible = this.sunDisc.visible;

    this.fog.color.copy(untone(L.fog, this._tmpCol));
    this.fog.near = L.fogNear;
    this.fog.far = L.fogFar;

    // Cloud tint modulation
    for (const cm of this.cloudMats) {
      cm.color.set(L.cloud.lit);
    }

    // Grade & LensBlur DOF
    this.grade?.set(GRADES[mood.from], GRADES[mood.to], mood.mix);
    if (this.lensBlur && !inspectOrbit) {
      const distToLook = this._pos.distanceTo(this._look);
      this.lensBlur.focus = camState.focusDist ?? distToLook;
      this.lensBlur.cInf = camState.cInf;
    } else if (this.lensBlur && inspectOrbit) {
      this.lensBlur.cInf = 0;
    }

    // Mount active environment layer & unmount/dispose inactive ones
    const twiWarm = shot.id === 8 ? smooth((t - CUES.TWILIGHT_START) / 0.8) : 0;
    const tr = trainStateAt(t);
    const unv = unveilingAt(t);

    if (locale === "plaza") {
      this.unmountWorkLayer();
      this.unmountYardLayer();
      this.mountPlazaLayer();

      if (this.stationRig) {
        const hands = clockHandsAt(t);
        this.stationRig.hourPivot.rotation.z = hands.hourRad;
        this.stationRig.minPivot.rotation.z = hands.minRad;
        for (const lm of this.stationRig.lanternMats) {
          lm.color.set(twiWarm > 0.2 ? "#ffcf66" : "#fff1c7");
        }
        this.stationRig.gateGlow.color.set(twiWarm > 0.2 ? "#ffcf7a" : "#ffe8b0");
      }
      if (this.lampLight) {
        this.lampLight.intensity = twiWarm * 3.8;
      }
      for (const lm of this.lampGlowMats) {
        lm.color.set(twiWarm > 0.2 ? "#ffd670" : "#ffefbf");
      }

      if (tr.visible) {
        this.mountTrainLayer();
        if (this.trainRig) {
          this.trainRig.train.position.x = tr.x;
          const dShift = tr.doorOpen * 0.92;
          this.trainRig.doorLeft.position.x = -0.5 - dShift;
          this.trainRig.doorRight.position.x = 0.5 + dShift;
          this.trainRig.headlight.intensity = twiWarm > 0.1 ? 3.2 : 0.4;
        }
      } else {
        this.unmountTrainLayer();
      }

      if (unv.showStatue) {
        this.mountStatueLayer();
        if (this.statueRig) {
          updateVelvetCloth(this.statueRig, unv.clothDrop);
        }
      } else {
        this.unmountStatueLayer();
      }
    } else if (locale === "work") {
      this.unmountPlazaLayer();
      this.unmountTrainLayer();
      this.unmountStatueLayer();
      this.unmountYardLayer();
      this.mountWorkLayer();
    } else {
      this.unmountPlazaLayer();
      this.unmountTrainLayer();
      this.unmountStatueLayer();
      this.unmountWorkLayer();
      this.mountYardLayer();
      if (this.yardRig) {
        this.yardRig.gatePivot.rotation.y = yardGateAngleAt(t);
      }
    }

    // Foreground Hero Props (Pocket Watch in Shot 6, Wristwatch in Shot 8, Newspaper in Shot 9)
    this.updateForegroundProps(t, inspectOrbit);

    // 2D Character Cast & Expressive Effects
    this._camRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    const stage = buildStageAt(t, this.camera.position, this._camRight, this._sunVec);

    let ai = 0;
    for (const p of stage.places) {
      let a = this.actors[ai];
      if (!a) {
        a = new Actor(this.scene, this.pool);
        this.actors.push(a);
      }
      a.r = this.pool.req(p.key, p.size[0], p.size[1], p.size[2], p.draw);
      const sc = p.scale ?? 1;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.scale.set(p.mirror ? -sc : sc, sc, 1);
      a.mesh.rotation.set(0, Math.atan2(this.camera.position.x - p.x, this.camera.position.z - p.z), 0);
      a.mesh.castShadow = L.actorShadow;
      a.mesh.visible = true;
      ai++;
    }
    while (this.actors.length > ai) {
      this.actors.pop()!.dispose();
    }

    let fi = 0;
    for (const f of stage.fx) {
      let c = this.fxCards[fi];
      if (!c) {
        c = new FxCard(this.scene, this.pool);
        this.fxCards.push(c);
      }
      c.r = this.pool.req(f.key, f.cw, f.ch, f.cw / (f.cw === 600 ? 600 : f.cw), f.draw);
      c.use(!!f.soft, f.opacity ?? 1);
      c.mesh.position.set(f.x, f.y, f.z);
      c.mesh.scale.set(f.w, f.h, 1);
      if (f.flat) {
        c.mesh.rotation.set(-Math.PI / 2, 0, f.rot ?? 0);
      } else {
        c.mesh.rotation.set(0, Math.atan2(this.camera.position.x - f.x, this.camera.position.z - f.z), 0);
      }
      c.mesh.visible = true;
      fi++;
    }
    while (this.fxCards.length > fi) {
      this.fxCards.pop()!.dispose();
    }

    this.pool.flush();
    for (let i = 0; i < ai; i++) this.actors[i].bind();
    for (let i = 0; i < fi; i++) this.fxCards[i].bind();

    const flashAlpha = flashAlphaAt(t);
    this.flashMesh.visible = flashAlpha > 0.005;
    if (this.flashMesh.visible) {
      this.flashMat.opacity = flashAlpha;
      this.camera.updateMatrixWorld();
      this._propFwd.setFromMatrixColumn(this.camera.matrixWorld, 2).negate();
      this.flashMesh.position.copy(this.camera.position).addScaledVector(this._propFwd, 0.35);
      this.flashMesh.quaternion.copy(this.camera.quaternion);
    }

    // Render Scene synchronously through composer (or fallback renderer)
    this.renderComposerSync();

    return {
      shotId: shot.id,
      flashAlpha,
      isSoftwareGl: this.isSoftwareGl,
    };
  }

  /** Synchronously render the current scene through EffectComposer (or WebGLRenderer fallback) */
  renderComposerSync() {
    if (this._disposed) return;
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** Flush GPU command queue before headless frame capture */
  finishGpu() {
    if (this._disposed) return;
    this.renderer.getContext().finish();
  }

  private updateForegroundProps(t: number, inspectOrbit: boolean) {
    // Basis in world space attached slightly in front of camera
    this.camera.updateMatrixWorld();
    this._baseMat.copy(this.camera.matrixWorld);
    const camRight = this._propRight.setFromMatrixColumn(this._baseMat, 0);
    const camUp = this._propUp.setFromMatrixColumn(this._baseMat, 1);
    const camFwd = this._propFwd.setFromMatrixColumn(this._baseMat, 2).negate();
    const isPortrait = this.camera.aspect < 1;
    const horizScale = isPortrait ? Math.max(0.44, Math.min(1, this.camera.aspect / 1.1)) : 1;

    // 1. Pocket Watch (Shot 6: 39.02..44.83s)
    const showPocket = !inspectOrbit && t >= CUES.COMMUTER_WATCH && t < CUES.SUMMER_HEAT - 0.1;
    if (showPocket) {
      if (!this.pocketWatch) {
        this.pocketWatch = buildPocketWatch();
        this.scene.add(this.pocketWatch);
      }
      const enter = smooth((t - CUES.COMMUTER_WATCH) / 0.55);
      const exit = smooth((t - (CUES.SUMMER_HEAT - 0.55)) / 0.45);
      const vis = enter * (1 - exit);
      this.pocketWatch.position
        .copy(this.camera.position)
        .addScaledVector(camFwd, 2.35)
        .addScaledVector(camRight, -0.68 * horizScale)
        .addScaledVector(camUp, mix1(-0.85, isPortrait ? -0.34 : -0.22, vis));
      this.pocketWatch.quaternion.copy(this.camera.quaternion);
      this.pocketWatch.rotateY(0.28 + Math.sin(t * 2.2) * 0.08);
      this.pocketWatch.rotateZ(Math.sin(t * 1.9) * 0.06);
      this.pocketWatch.scale.setScalar((isPortrait ? 1.18 : 1.35) * vis);
    } else if (this.pocketWatch) {
      disposeSceneObject(this.pocketWatch, this.scene);
      this.pocketWatch = null;
    }

    // 2. Wristwatch (Shot 8: 50.755..53.65s — "dogs don't track time on a wristwatch")
    const showWrist = !inspectOrbit && t >= CUES.TWILIGHT_START && t < CUES.SCENT_TRAILS + 0.15;
    if (showWrist) {
      if (!this.wristWatch) {
        this.wristWatch = buildWristWatch();
        this.scene.add(this.wristWatch);
      }
      const enter = smooth((t - CUES.TWILIGHT_START) / 0.45);
      const exit = smooth((t - (CUES.SCENT_TRAILS - 0.35)) / 0.45);
      const vis = enter * (1 - exit);
      this.wristWatch.position
        .copy(this.camera.position)
        .addScaledVector(camFwd, 1.55)
        .addScaledVector(camRight, -0.45 * horizScale)
        .addScaledVector(camUp, mix1(-0.55, isPortrait ? -0.24 : -0.14, vis));
      this.wristWatch.quaternion.copy(this.camera.quaternion);
      this.wristWatch.rotateY(0.32);
      this.wristWatch.rotateZ(-0.24 + Math.sin(t * 3.1) * 0.06);
      this.wristWatch.scale.setScalar((isPortrait ? 1.2 : 1.4) * vis);
    } else if (this.wristWatch) {
      disposeSceneObject(this.wristWatch, this.scene);
      this.wristWatch = null;
    }

    // 3. Spinning Newspaper (Shot 9: 64.36..67.3s)
    const np = newspaperAt(t);
    if (!inspectOrbit && np.visible) {
      if (!this.newspaperCard) {
        this.newspaperCard = buildNewspaperCard();
        this.scene.add(this.newspaperCard);
      }
      this.newspaperCard.position
        .copy(this.camera.position)
        .addScaledVector(camFwd, 2.25)
        .addScaledVector(camRight, isPortrait ? -0.14 : -0.42)
        .addScaledVector(camUp, isPortrait ? 0.28 : 0.08);
      this.newspaperCard.quaternion.copy(this.camera.quaternion);
      this.newspaperCard.rotateZ(np.spin);
      this.newspaperCard.scale.setScalar(Math.max(0.001, (isPortrait ? 0.92 : 1.15) * np.scale));
      (this.newspaperCard.material as THREE.MeshBasicMaterial).opacity = np.alpha;
    } else if (this.newspaperCard) {
      disposeSceneObject(this.newspaperCard, this.scene);
      this.newspaperCard = null;
    }
  }

  /** Software-GL vs Hardware pacing helper per Three.js skill guidance */
  afterDraw(tick: () => void) {
    if (this._disposed) return;
    if (!this.isSoftwareGl) {
      requestAnimationFrame(tick);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      setTimeout(tick, 50);
      return;
    }
    gl.flush();
    const check = () => {
      if (this._disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
        gl.deleteSync(sync);
        requestAnimationFrame(tick);
      } else {
        setTimeout(check, 16);
      }
    };
    setTimeout(check, 8);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.resizeObserver.disconnect();
    this.controls.dispose();

    this.unmountPlazaLayer();
    this.unmountTrainLayer();
    this.unmountWorkLayer();
    this.unmountYardLayer();
    this.unmountStatueLayer();
    this.unmountSnowLayer();
    this.unmountSakuraLayer();

    disposeSceneObject(this.pocketWatch);
    this.pocketWatch = null;
    disposeSceneObject(this.wristWatch);
    this.wristWatch = null;
    disposeSceneObject(this.newspaperCard);
    this.newspaperCard = null;

    this.actors.forEach((a) => a.dispose());
    this.actors = [];
    this.fxCards.forEach((f) => f.dispose());
    this.fxCards = [];
    this.pool.dispose();

    disposeSceneObject(this.skyDome);
    disposeSceneObject(this.outerGround);
    disposeSceneObject(this.sunDisc);
    disposeSceneObject(this.sunHalo);
    disposeSceneObject(this.cloudGroup);
    disposeSceneObject(this.flashMesh);
    this.cloudMats = [];

    this.composer?.dispose();
    this.inkPass?.dispose();
    this.lensBlur?.dispose();
    this.grade?.dispose();
    this.bloom?.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    disposePaintCache();

    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { SU };
