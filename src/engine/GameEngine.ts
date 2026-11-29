import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/soundEngine';
import { BOT_NAMES, MAPS, SHARED_BR_POIS, STORE_ITEMS, WEAPONS } from '../data/gameData';
import {
  DamageIndicatorHud,
  GameSettings,
  KillFeedEntry,
  LootItem,
  MapId,
  MatchHudSnapshot,
  MatchPhase,
  MatchResultSummary,
  MatchRuleType,
  MinimapEntity,
  PlayerProfile,
  QueueMode,
  SafeZoneState,
  SquadMemberHud,
  ThrowableId,
  WeaponId,
  WeaponInstance,
} from '../types/game';
import { AtmosphereSystem } from './atmosphere';
import { CharacterAnimationController } from './characterAnimationController';
import {
  CharacterMotionState,
  createCharacterMotionState,
} from './characterMotion';
import {
  CharacterBlendShapeName,
  CharacterBlendShapeWeights,
  createAirdropCrate,
  createBuildingGroup,
  createDeathCrateMesh,
  createLootMesh,
  createPlaneModel,
  createRoadsidePropGroup,
  createSoldierModel,
  createVehicleModel,
  createWeaponMesh,
  getBurlapTexture,
  getRockTexture,
  getStuccoTexture,
  getWeaponMuzzleOffset,
  getWoodCrateTexture,
  SoldierRig,
} from './models';
import { buildTerrainMesh, createBrickTexture, createWaterNormalTexture, groundHeightAt, groundNormalAt, isOnRoad, surfaceTypeAt, WATER_LEVEL } from './terrain';
import {
  createVehiclePhysicsState,
  resolveVehicleToVehicleImpact,
  resolveVehicleWallImpact,
  stepVehicleHandling,
  VEHICLE_SPECS,
  VehiclePhysicsState,
} from './vehiclePhysics';
import {
  computeDamageIndicatorAngleDeg,
  computeRankDelta,
  computeWeaponDamage,
  createInitialSafeZone,
  isInsideSafeZone,
  stepSafeZone,
} from './zoneAndCombatLogic';

// Pre-allocated math helpers for GC-free loop
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _dummyObj = new THREE.Object3D();

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

interface CoverWallActor {
  id: string;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
}

interface VehicleActor {
  id: string;
  type: 'car' | 'bike' | 'jeep';
  group: THREE.Group;
  wheels: THREE.Object3D[];
  physics: VehiclePhysicsState;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  prevSpeed: number;
  pitch: number;
  roll: number;
  dustTimer: number;
  hp: number;
  occupantId: string | null;
}

interface BotActor {
  id: string;
  name: string;
  teamId: number; // 0 = player squad, >0 = enemy squads, 99 = zombies
  badgeNumber?: 1 | 2 | 3 | 4;
  color: string;
  rig: SoldierRig;
  motion: CharacterMotionState;
  animController: CharacterAnimationController;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  moveSpeed: number;
  yaw: number;
  hp: number;
  maxHp: number;
  knocked: boolean;
  dead: boolean;
  ragdollTimer: number;
  painTimer: number;
  deathCrateSpawned?: boolean;
  armorLv: 0 | 1 | 2 | 3;
  helmetLv: 0 | 1 | 2 | 3;
  weaponId: WeaponId;
  fireCooldown: number;
  firingFlashTimer: number;
  jumpTimeNorm: number; // when bot exits plane
  state: 'plane' | 'chute' | 'roam' | 'combat' | 'zombie';
  targetX: number;
  targetZ: number;
  aiThinkTimer: number;
  targetActorId: string | null;
  strafeSign: number;
  isZombie?: boolean;
}

interface ThrowableActor {
  kind: ThrowableId;
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
}

interface TracerFX {
  mesh: THREE.Mesh;
  life: number;
}

interface ParticleFX {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rotSpeed?: number;
  bounceGround?: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: MatchHudSnapshot) => void;
  onKillFeed: (entry: KillFeedEntry) => void;
  onToast: (msg: string) => void;
  onMatchEnd: (summary: MatchResultSummary) => void;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  autoSprint: boolean;
  firing: boolean;
  ads: boolean;
  jumpPressed: boolean;
  crouchToggle: boolean;
  proneToggle: boolean;
  reloadPressed: boolean;
  interactPressed: boolean;
  buildWallPressed: boolean;
  healPressed: boolean;
  throwPressed: boolean;
  vehicleTogglePressed: boolean;
  hornPressed: boolean;
  handbrake: boolean;
  freeLook: boolean;
  fpTogglePressed: boolean;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private destroyed = false;
  private lastTime = performance.now();

  private mode: 'lobby' | 'match' = 'lobby';
  private settings: GameSettings;
  private profile: PlayerProfile;

  // Lobby objects
  private lobbyGroup = new THREE.Group();
  private lobbyPlayerRig: SoldierRig | null = null;
  private lobbyAnimController: CharacterAnimationController | null = null;
  private lobbyAnimTime = 0;

  // Match state
  private matchGroup = new THREE.Group();
  private mapId: MapId = 'desert_registan';
  private queueMode: QueueMode = 'solo';
  private ruleType: MatchRuleType = 'unranked';
  private matchPhase: MatchPhase = 'waiting';
  private worldSize = 840;
  private waitingTimer = 10;
  private matchElapsed = 0;
  private safeZone: SafeZoneState = createInitialSafeZone(840);
  private zoneRingMesh: THREE.Mesh | null = null;
  private airdropSpawned = false;
  private lastAttackerId: string | null = null;
  private killCamTimer = 0;

  // Player state
  private playerRig: SoldierRig | null = null;
  private fpRigGroup = new THREE.Group();
  private fpWeaponMesh: THREE.Group | null = null;
  private playerMotion: CharacterMotionState = createCharacterMotionState();
  private playerAnimController: CharacterAnimationController | null = null;
  private sprintBreathTimer = 0;
  private recoilShoutTimer = 0;
  private unsubExertionAudio: (() => void) | null = null;
  private sampleGroundHeight = (x: number, z: number) => groundHeightAt(this.mapId, x, z);
  private sampleGroundNormal = (x: number, z: number) => groundNormalAt(this.mapId, x, z);
  private px = 0;
  private py = 2;
  private pz = 0;
  private pVx = 0;
  private pVz = 0;
  private pHorizSpeed = 0;
  private vy = 0;
  private grounded = true;
  private yaw = 0; // camera/player yaw in radians
  private pitch = -0.15;
  private freeLookYawOffset = 0;
  private cameraDipY = 0;
  private cameraShake = 0;
  private headBobPhase = 0;
  private hp = 100;
  private maxHp = 100;
  private energy = 0;
  private stamina = 100;
  private armorLv: 0 | 1 | 2 | 3 = 0;
  private armorDurability = 0;
  private helmetLv: 0 | 1 | 2 | 3 = 0;
  private backpackLv: 1 | 2 | 3 = 1;
  private medkits = 1;
  private bandages = 3;
  private energies = 1;
  private wallKits = 9;
  private throwables: Record<ThrowableId, number> = { frag: 2, smoke: 1, flash: 1 };
  private activeThrowable: ThrowableId = 'frag';
  private slots: [WeaponInstance | null, WeaponInstance | null, WeaponInstance] = [
    null,
    null,
    {
      weaponId: 'fists',
      ammoInMag: 0,
      reserveAmmo: 0,
      attachments: { scope: 'iron', grip: 'none', mag: 'standard', muzzle: 'none' },
    },
  ];
  private activeSlot: 0 | 1 | 2 = 2;
  private stance: 'stand' | 'crouch' | 'prone' | 'swim' | 'crawl' = 'stand';
  private isAds = false;
  private isFirstPerson = false;
  private fireCooldown = 0;
  private reloadTimer = 0;
  private reloadDuration = 0;
  private healTimer = 0;
  private healDuration = 0;
  private emoteTimer = 0;
  private activeEmote: string | null = null;
  private kills = 0;
  private squadKills = 0;
  private damageDealt = 0;
  private stepDistAccum = 0;
  private hitMarkerTimer = 0;
  private headshotMarkerTimer = 0;
  private damageHits: Array<{
    id: string;
    attackerId: string | null;
    srcX: number;
    srcZ: number;
    timer: number;
    maxTimer: number;
    intensity: number;
  }> = [];
  private recoilKick = 0;
  private recoilSpread = 0;
  private playerPainTimer = 0;
  private mapMarker: { x: number; z: number } | null = null;
  private markerMesh: THREE.Mesh | null = null;

  // Plane & chute
  private planeGroup: THREE.Group | null = null;
  private planeProps: THREE.Object3D[] = [];
  private decorPlane: THREE.Group | null = null;
  private planeStart = new THREE.Vector3(-360, 145, -240);
  private planeEnd = new THREE.Vector3(360, 145, 240);
  private planeProgress = 0;
  private vSpeed = 0;

  // World entities
  private colliders: BoxCollider[] = [];
  private coverWalls: CoverWallActor[] = [];
  private lootItems: LootItem[] = [];
  private lootMeshes = new Map<string, THREE.Group>();
  private vehicles: VehicleActor[] = [];
  private activeVehicle: VehicleActor | null = null;
  private bots: BotActor[] = [];
  private activeThrowables: ThrowableActor[] = [];
  private tracers: TracerFX[] = [];
  private particles: ParticleFX[] = [];
  private muzzleFlashMesh: THREE.Mesh | null = null;
  private muzzleLight: THREE.PointLight | null = null;
  private muzzleFlashTimer = 0;
  private brickTex: THREE.CanvasTexture;
  private waterNormalTex: THREE.CanvasTexture | null = null;
  private cloudGroup: THREE.Group | null = null;
  private cloudMat: THREE.MeshBasicMaterial | null = null;
  private atmosphere: AtmosphereSystem | null = null;
  private nightWindowMats: THREE.MeshPhysicalMaterial[] = [];

  // TDM & Zombies
  private waveNumber = 1;
  private tdmScoreBlue = 0;
  private tdmScoreRed = 0;
  private tdmRespawnTimer = 0;

  // Input state
  public input: InputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    autoSprint: false,
    firing: false,
    ads: false,
    jumpPressed: false,
    crouchToggle: false,
    proneToggle: false,
    reloadPressed: false,
    interactPressed: false,
    buildWallPressed: false,
    healPressed: false,
    throwPressed: false,
    vehicleTogglePressed: false,
    hornPressed: false,
    handbrake: false,
    freeLook: false,
    fpTogglePressed: false,
  };

  private hudEmitAccum = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private raycaster = new THREE.Raycaster();

  constructor(
    container: HTMLElement,
    profile: PlayerProfile,
    settings: GameSettings,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.profile = profile;
    this.settings = settings;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, settings.graphics === 'ultra' ? 2 : 1.5),
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.08,
      780,
    );
    this.camera.add(this.fpRigGroup);
    this.fpRigGroup.visible = false;
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x7c5c3e, 0.72);
    this.scene.add(this.hemiLight);

    const shadowRes = !this.isSoftwareGl && settings.graphics !== 'low' ? 2048 : 1024;
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.45);
    this.sunLight.position.set(85, 130, 65);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.shadows;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.radius = 2.5;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 320;
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -95;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.brickTex = createBrickTexture(this.renderer);

    this.scene.add(this.lobbyGroup);
    this.scene.add(this.matchGroup);

    window.addEventListener('resize', this.handleResize);
    this.unsubExertionAudio = soundEngine.onCombatExertion((evt) => {
      if (this.destroyed) return;
      if (evt.actorId === 'player') {
        this.playerAnimController?.handleExertionSound(evt);
        return;
      }
      if (evt.actorId === 'lobby') {
        this.lobbyAnimController?.handleExertionSound(evt);
        return;
      }
      for (let i = 0; i < this.bots.length; i++) {
        if (this.bots[i].id === evt.actorId) {
          this.bots[i].animController.handleExertionSound(evt);
          break;
        }
      }
    });
    this.buildLobbyScene();
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.tick();
  }

  private rotatedLandscape = false;

  public setRotatedLandscape(rotated: boolean) {
    if (this.rotatedLandscape === rotated) return;
    this.rotatedLandscape = rotated;
    this.handleResize();
  }

  private handleResize = () => {
    if (this.destroyed) return;
    const rawW = this.container.clientWidth || window.innerWidth;
    const rawH = this.container.clientHeight || window.innerHeight;
    const w = this.rotatedLandscape ? Math.max(rawW, rawH) : rawW;
    const h = this.rotatedLandscape ? Math.min(rawW, rawH) : rawH;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public updateProfileAndSettings(profile: PlayerProfile, settings: GameSettings) {
    this.profile = profile;
    this.settings = settings;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows;
    this.sunLight.castShadow = !this.isSoftwareGl && settings.shadows;
    if (this.mode === 'lobby') {
      this.rebuildLobbySoldier();
    }
  }

  public addLookDelta(dx: number, dy: number) {
    const sensScale = this.isAds ? this.settings.adsSensitivity : this.settings.lookSensitivity;
    const mult = 0.0062 * sensScale;
    if (this.input.freeLook) {
      const next = this.freeLookYawOffset - dx * mult;
      this.freeLookYawOffset = Math.atan2(Math.sin(next), Math.cos(next));
    } else {
      this.yaw -= dx * mult;
      this.freeLookYawOffset = THREE.MathUtils.damp(this.freeLookYawOffset, 0, 14, 0.016);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * mult, -1.22, 1.05);
  }

  public setMapMarker(pos: { x: number; z: number } | null) {
    this.mapMarker = pos;
    if (this.markerMesh) {
      if (pos) {
        const y = groundHeightAt(this.mapId, pos.x, pos.z);
        this.markerMesh.position.set(pos.x, y + 18, pos.z);
        this.markerMesh.visible = true;
      } else {
        this.markerMesh.visible = false;
      }
    }
  }

  public selectWeaponSlot(slot: 0 | 1 | 2) {
    if (slot !== 2 && !this.slots[slot]) return;
    this.activeSlot = slot;
    this.reloadTimer = 0;
    this.isAds = false;
    this.attachPlayerWeaponMesh();
  }

  public quickSwapWeapon() {
    if (this.activeSlot === 0 && this.slots[1]) this.selectWeaponSlot(1);
    else if (this.activeSlot === 1 && this.slots[0]) this.selectWeaponSlot(0);
    else if (this.slots[0]) this.selectWeaponSlot(0);
    else if (this.slots[1]) this.selectWeaponSlot(1);
    else this.selectWeaponSlot(2);
  }

  public cycleThrowable() {
    const order: ThrowableId[] = ['frag', 'smoke', 'flash'];
    const idx = order.indexOf(this.activeThrowable);
    this.activeThrowable = order[(idx + 1) % order.length];
  }

  public triggerEmote(name: string) {
    this.activeEmote = name;
    this.emoteTimer = 2.0;
  }

  public collectLootItem(itemId: string) {
    const idx = this.lootItems.findIndex((l) => l.id === itemId && !l.collected);
    if (idx === -1) return;
    const item = this.lootItems[idx];
    item.collected = true;
    const mesh = this.lootMeshes.get(item.id);
    if (mesh) {
      this.matchGroup.remove(mesh);
      this.lootMeshes.delete(item.id);
    }

    if (item.kind === 'weapon' && item.weaponId) {
      const spec = WEAPONS[item.weaponId];
      const wInst: WeaponInstance = {
        weaponId: item.weaponId,
        ammoInMag: spec.magSize,
        reserveAmmo: spec.defaultReserve,
        attachments: { scope: spec.category === 'sniper' ? '4x' : 'red_dot', grip: 'vertical', mag: 'extended', muzzle: 'compensator' },
      };
      if (!this.slots[0]) {
        this.slots[0] = wInst;
        this.selectWeaponSlot(0);
      } else if (!this.slots[1]) {
        this.slots[1] = wInst;
        this.selectWeaponSlot(1);
      } else {
        const swapIdx = this.activeSlot === 1 ? 1 : 0;
        this.slots[swapIdx] = wInst;
        this.selectWeaponSlot(swapIdx);
      }
      this.callbacks.onToast(`Equipped ${spec.name}`);
    } else if (item.kind === 'ammo') {
      const targetSlot = this.slots[this.activeSlot] && this.activeSlot !== 2 ? this.slots[this.activeSlot] : this.slots[0] || this.slots[1];
      if (targetSlot) targetSlot.reserveAmmo += item.amount;
      this.callbacks.onToast(`+${item.amount} Ammo`);
    } else if (item.kind === 'medkit') {
      this.medkits += 1;
      this.callbacks.onToast('+1 Medkit');
    } else if (item.kind === 'bandage') {
      this.bandages += item.amount;
      this.callbacks.onToast(`+${item.amount} Bandages`);
    } else if (item.kind === 'energy') {
      this.energies += 1;
      this.callbacks.onToast('+1 Energy Drink');
    } else if (item.kind === 'armor' && item.level) {
      if (item.level >= this.armorLv) {
        this.armorLv = item.level;
        this.armorDurability = 100;
        this.callbacks.onToast(`Equipped Lv.${item.level} Vest`);
      }
    } else if (item.kind === 'helmet' && item.level) {
      if (item.level >= this.helmetLv) {
        this.helmetLv = item.level;
        this.callbacks.onToast(`Equipped Lv.${item.level} Helmet`);
      }
    } else if (item.kind === 'backpack' && item.level) {
      if (item.level > this.backpackLv) {
        this.backpackLv = item.level;
        this.callbacks.onToast(`Lv.${item.level} Backpack`);
      }
    } else if (item.kind === 'wall_kit') {
      this.wallKits = Math.min(12, this.wallKits + item.amount);
      this.callbacks.onToast(`+${item.amount} Cover Walls`);
    } else if (item.kind === 'throwable' && item.throwableId) {
      this.throwables[item.throwableId] += 1;
      this.callbacks.onToast(`+1 ${item.name}`);
    } else if (item.kind === 'teddy') {
      this.energy = Math.min(100, this.energy + 50);
      this.callbacks.onToast('Found Lucky Teddy Bear! +50 Energy');
    }
    soundEngine.playUiClick();
  }

  public forceJumpFromPlane() {
    if (this.matchPhase !== 'plane') return;
    this.matchPhase = 'freefall';
    this.vy = -12;
    soundEngine.playUiConfirm();
    this.callbacks.onToast('Freefall! Steer with movement & open parachute.');
  }

  public forceDeployParachute() {
    if (this.matchPhase !== 'freefall') return;
    this.matchPhase = 'parachute';
    if (this.playerRig) this.playerRig.parachuteGroup.visible = true;
    soundEngine.playParachuteOpen();
  }

  public skipWaitingLobby() {
    if (this.matchPhase === 'waiting') {
      this.waitingTimer = 0.1;
    }
  }

  // ==================== LOBBY 3D DIORAMA ====================
  public enterLobby() {
    this.mode = 'lobby';
    this.matchGroup.visible = false;
    this.lobbyGroup.visible = true;
    this.fpRigGroup.visible = false;
    this.scene.background = new THREE.Color('#132238');
    this.scene.fog = new THREE.Fog('#1f3552', 24, 95);
    this.hemiLight.color.setHex(0x93c5fd);
    this.hemiLight.groundColor.setHex(0x7c5c3e);
    this.hemiLight.intensity = 0.72;
    this.sunLight.color.setHex(0xfff1d6);
    this.sunLight.intensity = 1.45;
    this.sunLight.position.set(12, 22, 14);
    this.sunLight.target.position.set(0, 1, 0);
    this.renderer.toneMappingExposure = 1.08;
    this.rebuildLobbySoldier();
  }

  private createLobbyPanoramaTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const ctx = c.getContext('2d')!;

    // Atmospheric alpine/valley sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, 560);
    sky.addColorStop(0, '#5a94c2');
    sky.addColorStop(0.45, '#a8cee4');
    sky.addColorStop(0.82, '#e3e8e6');
    sky.addColorStop(1, '#f7e9d2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2048, 1024);

    // Warm sun bloom & wispy clouds
    const sunGlow = ctx.createRadialGradient(720, 220, 18, 720, 220, 320);
    sunGlow.addColorStop(0, 'rgba(255, 252, 240, 0.92)');
    sunGlow.addColorStop(0.25, 'rgba(255, 244, 214, 0.45)');
    sunGlow.addColorStop(1, 'rgba(255, 244, 214, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(380, 0, 700, 560);

    for (let i = 0; i < 14; i++) {
      const cx = (i * 155 + 90) % 2048;
      const cy = 95 + (i % 4) * 44;
      const cw = 160 + (i % 3) * 75;
      const cg = ctx.createRadialGradient(cx, cy, 8, cx, cy, cw * 0.55);
      cg.addColorStop(0, 'rgba(255,255,255,0.42)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, 28 + (i % 3) * 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far misty ridge line
    ctx.fillStyle = '#758fa8';
    ctx.beginPath();
    ctx.moveTo(0, 520);
    [
      [140, 360], [320, 420], [520, 285], [710, 390], [920, 240], [1160, 355], [1380, 225], [1610, 340], [1830, 270], [2048, 420],
    ].forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(2048, 660);
    ctx.lineTo(0, 660);
    ctx.closePath();
    ctx.fill();

    // Closer jagged alpine peaks + shaded facets + snow caps
    const peakGrad = ctx.createLinearGradient(0, 220, 0, 560);
    peakGrad.addColorStop(0, '#44586c');
    peakGrad.addColorStop(1, '#2f3f4e');
    ctx.fillStyle = peakGrad;
    ctx.beginPath();
    ctx.moveTo(0, 540);
    [
      [180, 390], [340, 445], [560, 295], [760, 415], [1080, 255], [1310, 385], [1560, 275], [1780, 380], [2048, 470],
    ].forEach(([px, py]) => ctx.lineTo(px, py));
    ctx.lineTo(2048, 680);
    ctx.lineTo(0, 680);
    ctx.closePath();
    ctx.fill();

    // Sunlit snow caps & ridges
    [
      [560, 295, 70], [1080, 255, 92], [1560, 275, 76], [1380, 225, 55],
    ].forEach(([px, py, s]) => {
      ctx.fillStyle = 'rgba(248, 252, 255, 0.86)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + s, py + s * 0.85);
      ctx.lineTo(px + s * 0.15, py + s * 0.55);
      ctx.lineTo(px - s * 0.72, py + s * 0.72);
      ctx.closePath();
      ctx.fill();
    });

    // Midground forested slopes & cliffs
    const hillGrad = ctx.createLinearGradient(0, 450, 0, 780);
    hillGrad.addColorStop(0, '#365331');
    hillGrad.addColorStop(0.6, '#233b22');
    hillGrad.addColorStop(1, '#182817');
    ctx.fillStyle = hillGrad;
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.quadraticCurveTo(380, 460, 790, 565);
    ctx.quadraticCurveTo(1260, 430, 2048, 530);
    ctx.lineTo(2048, 860);
    ctx.lineTo(0, 860);
    ctx.closePath();
    ctx.fill();

    // Valley Lake with organic curving shoreline
    const lakeGrad = ctx.createLinearGradient(0, 540, 0, 710);
    lakeGrad.addColorStop(0, '#9bd0e2');
    lakeGrad.addColorStop(0.55, '#4b869b');
    lakeGrad.addColorStop(1, '#29576a');
    ctx.fillStyle = lakeGrad;
    ctx.beginPath();
    ctx.moveTo(180, 580);
    ctx.quadraticCurveTo(540, 548, 1280, 565);
    ctx.quadraticCurveTo(1480, 625, 1180, 695);
    ctx.quadraticCurveTo(660, 720, 210, 670);
    ctx.closePath();
    ctx.fill();

    // Subtle water shimmer highlights
    ctx.fillStyle = 'rgba(255, 250, 235, 0.25)';
    for (let s = 0; s < 18; s++) {
      ctx.fillRect(420 + (s * 43) % 720, 578 + (s % 5) * 14, 38 + (s % 4) * 18, 2);
    }

    // Cliff ledge + foaming waterfalls on right-center cliff
    ctx.fillStyle = '#4c5347';
    ctx.beginPath();
    ctx.moveTo(1280, 445);
    ctx.lineTo(1485, 435);
    ctx.lineTo(1520, 585);
    ctx.lineTo(1250, 585);
    ctx.closePath();
    ctx.fill();

    [
      [1340, 445, 22, 138],
      [1392, 452, 14, 132],
      [1428, 460, 9, 124],
    ].forEach(([wx, wy, ww, wh]) => {
      const wf = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      wf.addColorStop(0, 'rgba(245, 252, 255, 0.92)');
      wf.addColorStop(1, 'rgba(210, 238, 250, 0.65)');
      ctx.fillStyle = wf;
      ctx.fillRect(wx, wy, ww, wh);
      // Splash mist at waterfall base
      const sp = ctx.createRadialGradient(wx + ww * 0.5, wy + wh, 2, wx + ww * 0.5, wy + wh, 48);
      sp.addColorStop(0, 'rgba(255,255,255,0.75)');
      sp.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sp;
      ctx.beginPath();
      ctx.arc(wx + ww * 0.5, wy + wh, 48, 0, Math.PI * 2);
      ctx.fill();
    });

    // Multi-arch stone bridge spanning the lake
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(880, 574, 385, 24);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(880, 571, 385, 4);
    ctx.fillStyle = '#3b7388';
    for (let a = 0; a < 6; a++) {
      ctx.beginPath();
      ctx.arc(918 + a * 62, 598, 21, Math.PI, 0);
      ctx.fill();
    }

    // Small distant shoreline village lights
    for (let h = 0; h < 18; h++) {
      const hx = 260 + h * 34;
      const hy = 562 + Math.sin(h) * 8;
      ctx.fillStyle = '#e2dcd0';
      ctx.fillRect(hx, hy, 12, 8);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(hx - 1, hy - 3, 14, 4);
    }

    // Soft valley mist bank
    const mist = ctx.createLinearGradient(0, 470, 0, 680);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(0.5, 'rgba(235,246,255,0.38)');
    mist.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 470, 2048, 210);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  private buildLobbyScene() {
    this.lobbyGroup.clear();

    // Panoramic curved painted mountain/lake/bridge/waterfall backdrop
    const panoTex = this.createLobbyPanoramaTexture();
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(48, 48, 36, 42, 1, true, Math.PI * 0.55, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ map: panoTex, side: THREE.BackSide, fog: false }),
    );
    backdrop.position.set(0, 11, 4);
    this.lobbyGroup.add(backdrop);

    const earthTex = getStuccoTexture(0x475040);
    const rockTex = getRockTexture();
    const concreteTex = getStuccoTexture(0x64686b);
    const burlapTex = getBurlapTexture();
    const crateTex = getWoodCrateTexture();

    // Foreground concrete/earth outpost platform
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 20, 1.2, 32),
      new THREE.MeshStandardMaterial({
        map: earthTex,
        bumpMap: rockTex,
        bumpScale: 0.08,
        roughness: 0.92,
      }),
    );
    ground.position.set(0, -0.6, -2);
    ground.receiveShadow = true;
    this.lobbyGroup.add(ground);

    const concretePad = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.32, 6.8),
      new THREE.MeshStandardMaterial({
        map: concreteTex,
        bumpMap: concreteTex,
        bumpScale: 0.06,
        roughness: 0.88,
      }),
    );
    concretePad.position.set(3.2, 0.05, -2.5);
    concretePad.rotation.y = -0.25;
    concretePad.receiveShadow = true;
    this.lobbyGroup.add(concretePad);

    // Watchtower on right ridge
    const { group: tower } = createBuildingGroup('watchtower', 'registan_green');
    tower.position.set(4.8, 0.15, -4.8);
    tower.rotation.y = -0.35;
    tower.scale.setScalar(0.82);
    this.lobbyGroup.add(tower);

    // Smooth organic hero boulder pedestal with layered rock displacement
    const rockGeo = new THREE.IcosahedronGeometry(1.78, 3);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n =
        1 +
        Math.sin(vx * 3.1 + vz * 2.4) * 0.08 +
        Math.cos(vy * 4.2 + vx * 1.7) * 0.06 +
        Math.sin(vz * 5.3) * 0.03;
      pos.setXYZ(i, vx * n, vy * 0.42 * n, vz * n);
    }
    rockGeo.computeVertexNormals();
    const heroRock = new THREE.Mesh(
      rockGeo,
      new THREE.MeshStandardMaterial({
        map: rockTex,
        bumpMap: rockTex,
        bumpScale: 0.14,
        roughness: 0.92,
      }),
    );
    heroRock.position.set(0, 0.12, 0.1);
    heroRock.receiveShadow = true;
    heroRock.castShadow = true;
    this.lobbyGroup.add(heroRock);

    // Textured burlap sandbags (left)
    const sandMat = new THREE.MeshStandardMaterial({
      map: burlapTex,
      bumpMap: burlapTex,
      bumpScale: 0.04,
      roughness: 0.92,
    });
    for (let i = 0; i < 7; i++) {
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.65, 6, 10), sandMat);
      bag.rotation.z = Math.PI / 2 + (i % 2 === 0 ? 0.04 : -0.04);
      bag.rotation.y = 0.22 + (i % 3) * 0.08;
      bag.position.set(-3.0 + (i % 3) * 0.82, 0.22 + Math.floor(i / 3) * 0.33, 1.15 - Math.floor(i / 3) * 0.14);
      bag.castShadow = true;
      bag.receiveShadow = true;
      this.lobbyGroup.add(bag);
    }

    // Wooden supply crates + draped military tarp + ribbed fuel barrels + coiled barbed wire (right)
    const crateMat = new THREE.MeshStandardMaterial({
      map: crateTex,
      bumpMap: crateTex,
      bumpScale: 0.06,
      roughness: 0.82,
    });
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.95, 1.08), crateMat);
    crate1.position.set(2.9, 0.65, -0.6);
    crate1.rotation.y = 0.32;
    crate1.castShadow = true;
    crate1.receiveShadow = true;

    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.72, 0.78), crateMat);
    crate2.position.set(3.2, 1.48, -0.7);
    crate2.rotation.y = -0.2;
    crate2.castShadow = true;

    // Draped olive tarp mound behind crates
    const tarpGeo = new THREE.SphereGeometry(0.85, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const tPos = tarpGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const tx = tPos.getX(i);
      const ty = tPos.getY(i);
      const tz = tPos.getZ(i);
      const fold = 1 + Math.sin(tx * 6.5 + tz * 4.2) * 0.09;
      tPos.setXYZ(i, tx * 1.25 * fold, ty * 0.72, tz * 0.95 * fold);
    }
    tarpGeo.computeVertexNormals();
    const tarp = new THREE.Mesh(
      tarpGeo,
      new THREE.MeshStandardMaterial({ color: 0x767054, roughness: 0.88 }),
    );
    tarp.position.set(1.9, 0.18, -3.1);
    tarp.rotation.y = -0.3;
    tarp.castShadow = true;

    const barrelMat = new THREE.MeshStandardMaterial({
      map: getStuccoTexture(0x8c3a1a),
      roughness: 0.48,
      metalness: 0.48,
    });
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.05, 18), barrelMat);
    barrel.position.set(1.85, 0.68, -1.6);
    barrel.castShadow = true;
    [0.32, 0.68, 1.02].forEach((ry) => {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.022, 6, 20), barrelMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(1.85, ry, -1.6);
      this.lobbyGroup.add(rib);
    });
    // Tipped barrel next to crates
    const tippedBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.98, 18), barrelMat);
    tippedBarrel.rotation.set(Math.PI / 2, 0.4, 0.15);
    tippedBarrel.position.set(2.35, 0.42, -0.15);
    tippedBarrel.castShadow = true;

    this.lobbyGroup.add(crate1, crate2, tarp, barrel, tippedBarrel);

    // Coiled barbed wire rings with wooden fence pickets
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.82 });
    const picketMat = new THREE.MeshStandardMaterial({ color: 0x3f2e1d, roughness: 0.9 });
    for (let p = 0; p < 2; p++) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 6), picketMat);
      stake.position.set(2.05 + p * 0.72, 0.44, 0.65);
      stake.rotation.z = p === 0 ? 0.18 : -0.18;
      this.lobbyGroup.add(stake);
    }
    for (let w = 0; w < 6; w++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.022, 6, 18), wireMat);
      ring.position.set(2.02 + w * 0.14, 0.42, 0.65);
      ring.rotation.y = 0.4 + (w % 2) * 0.12;
      this.lobbyGroup.add(ring);
    }

    // Lush foreground 3-tier organic pine trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x244822, roughness: 0.86 });
    const leafTipMat = new THREE.MeshStandardMaterial({ color: 0x2f5a2a, roughness: 0.84 });
    for (let i = 0; i < 14; i++) {
      const tx = -12 + i * 2.0;
      const tz = -10.5 - (i % 3) * 2.4;
      const sc = 0.85 + (i % 4) * 0.18;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.4, 8), trunkMat);
      trunk.position.y = 1.2;
      const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.4, 12), leafMat);
      tier1.position.y = 2.5;
      const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.12, 2.1, 12), leafMat);
      tier2.position.y = 3.7;
      const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.74, 1.7, 12), leafTipMat);
      tier3.position.y = 4.75;
      tree.add(trunk, tier1, tier2, tier3);
      tree.position.set(tx, -0.35, tz);
      tree.rotation.y = i * 0.9;
      tree.scale.setScalar(sc);
      this.lobbyGroup.add(tree);
    }

    this.rebuildLobbySoldier();
  }

  private rebuildLobbySoldier() {
    if (this.lobbyPlayerRig) {
      this.lobbyGroup.remove(this.lobbyPlayerRig.root);
    }
    const skin = STORE_ITEMS.find((s) => s.id === this.profile.equippedSkinId) || STORE_ITEMS[0];
    const wSkin = STORE_ITEMS.find((s) => s.id === this.profile.equippedWeaponSkinId);
    const rig = createSoldierModel({
      shirtHex: skin.colorHex,
      pantsHex: skin.secondaryHex || '#e2e8f0',
      isTeddy: skin.isTeddy,
      heroVariant: skin.isHeroVariant,
      slungRifle: Boolean(skin.isHeroVariant),
      clenchLeftHand: Boolean(skin.isHeroVariant),
    });
    if (skin.isHeroVariant && !skin.isTeddy) {
      // Confident front 3/4 stance: weight shifted, feet apart, left fist near chest, right hand relaxed, rifle slung on left hip
      rig.pelvis.rotation.z = -0.05;
      rig.rightArm.rotation.set(-0.55, -0.18, 0.22);
      rig.rightForearm.rotation.set(-1.55, 0.35, 0);
      rig.leftArm.rotation.set(0.06, 0, -0.16);
      rig.leftForearm.rotation.set(-0.22, 0, 0);
      rig.leftLeg.rotation.set(-0.04, 0, -0.11);
      rig.leftShin.rotation.set(0.05, 0, 0);
      rig.rightLeg.rotation.set(0.09, 0.08, 0.12);
      rig.rightShin.rotation.set(0.14, 0, 0);
      rig.root.position.set(-0.15, 0.78, 0.15);
      rig.root.rotation.y = 0.28;
    } else {
      // Hold sniper rifle rested over shoulder with realistic elbow bend
      const rifle = createWeaponMesh('sniper_kar98', wSkin ? new THREE.Color(wSkin.colorHex).getHex() : 0x334155);
      rifle.rotation.set(0.45, -Math.PI / 2, -0.18);
      rifle.position.set(0.02, 0.08, 0.06);
      rig.weaponMount.add(rifle);
      rig.rightArm.rotation.set(-0.92, 0.16, 0.28);
      rig.rightForearm.rotation.set(-1.72, 0, 0);
      rig.leftArm.rotation.set(-0.08, 0.05, -0.16);
      rig.leftForearm.rotation.set(-0.32, 0, 0);
      rig.leftLeg.rotation.set(-0.05, 0, -0.04);
      rig.leftShin.rotation.set(0.08, 0, 0);
      rig.rightLeg.rotation.set(0.06, 0, 0.04);
      rig.rightShin.rotation.set(0.06, 0, 0);
      rig.root.position.set(-0.15, 0.78, 0.15);
      rig.root.rotation.y = 0.22;
    }
    this.lobbyGroup.add(rig.root);
    this.lobbyPlayerRig = rig;
    this.lobbyAnimController = new CharacterAnimationController({
      actorId: 'lobby',
      rig,
      bindExertionAudio: false,
    });
  }

  public setPlayerBlendShape(name: CharacterBlendShapeName, weight: number | null) {
    const controller = this.mode === 'lobby' ? this.lobbyAnimController : this.playerAnimController;
    controller?.setBlendShape(name, weight);
  }

  public getPlayerBlendShapes(): CharacterBlendShapeWeights | null {
    const controller = this.mode === 'lobby' ? this.lobbyAnimController : this.playerAnimController;
    if (controller) return controller.getBlendShapes();
    const activeRig = this.mode === 'lobby' ? this.lobbyPlayerRig : this.playerRig;
    return activeRig?.faceRig ? { ...activeRig.faceRig.blendWeights } : null;
  }

  private syncRigGear(rig: SoldierRig | null, armorLv: number, helmetLv: number, backpackLv: number) {
    if (!rig) return;
    rig.armorVest.visible = armorLv > 0;
    rig.helmetMesh.visible = helmetLv > 0;
    rig.backpackMesh.visible = backpackLv > 0;
    if (backpackLv > 0) {
      const sc = backpackLv === 3 ? 1.18 : backpackLv === 2 ? 1.02 : 0.84;
      rig.backpackMesh.scale.setScalar(sc);
    }
  }

  // ==================== START MATCH ====================
  public startMatch(mapId: MapId, queueMode: QueueMode, ruleType: MatchRuleType) {
    this.mode = 'match';
    this.lobbyGroup.visible = false;
    this.matchGroup.visible = true;
    this.mapId = mapId;
    this.queueMode = queueMode;
    this.ruleType = ruleType;

    // Reset match state
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.matchGroup.clear();
    this.colliders = [];
    this.coverWalls = [];
    this.lootItems = [];
    this.lootMeshes.clear();
    this.vehicles = [];
    this.activeVehicle = null;
    soundEngine.stopVehicleAudio();
    this.bots = [];
    this.activeThrowables = [];
    this.tracers = [];
    this.particles = [];
    this.airdropSpawned = false;
    this.mapMarker = null;
    this.cloudGroup = null;
    this.cloudMat = null;
    this.nightWindowMats = [];
    this.playerMotion = createCharacterMotionState();
    this.pVx = 0;
    this.pVz = 0;
    this.pHorizSpeed = 0;
    this.cameraDipY = 0;
    this.cameraShake = 0;
    this.headBobPhase = 0;
    this.muzzleFlashTimer = 0;
    this.damageHits = [];

    const mapDef = MAPS[mapId];
    this.worldSize = mapDef.worldSize;
    this.scene.background = new THREE.Color(mapDef.skyColor);
    this.scene.fog = new THREE.Fog(mapDef.fogColor, 115, this.settings.viewDistance === 'far' ? 490 : this.settings.viewDistance === 'medium' ? 360 : 240);
    this.sunLight.color.set(mapDef.sunColor);

    // Dynamic Skybox, Day-Night Cycle, Sun/Moon Shadow Orbit & Volumetric God Rays
    this.atmosphere = new AtmosphereSystem(mapDef);
    this.matchGroup.add(this.atmosphere.group);

    // Distant coastal mountain horizon ring
    const mtnColor = new THREE.Color(mapDef.fogColor).lerp(new THREE.Color(0x475569), 0.35);
    const mtnMat = new THREE.MeshStandardMaterial({ color: mtnColor, roughness: 0.96, flatShading: true });
    const mtnGeo = new THREE.ConeGeometry(65, 58, 7);
    const mtnInst = new THREE.InstancedMesh(mtnGeo, mtnMat, 28);
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      const dist = 485 + (i % 3) * 28;
      const hScale = 0.75 + (i % 4) * 0.32;
      _dummyObj.position.set(Math.cos(ang) * dist, 14 * hScale, Math.sin(ang) * dist);
      _dummyObj.rotation.set(0, ang * 1.7, 0);
      _dummyObj.scale.set(1.2 + (i % 2) * 0.4, hScale, 1.0);
      _dummyObj.updateMatrix();
      mtnInst.setMatrixAt(i, _dummyObj.matrix);
    }
    mtnInst.instanceMatrix.needsUpdate = true;
    mtnInst.computeBoundingSphere();
    this.matchGroup.add(mtnInst);

    // Soft drifting high-altitude clouds (tinted dynamically by sun/moon phase)
    const cloudGrp = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.cloudMat = cloudMat;
    const puffGeo = new THREE.SphereGeometry(14, 10, 8);
    for (let c = 0; c < 18; c++) {
      const cluster = new THREE.Group();
      const puffs = 3 + (c % 2);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1) * 14, (p % 2) * 3.5, ((p * 7) % 5) - 2);
        puff.scale.set(1.5, 0.38, 1.1);
        cluster.add(puff);
      }
      const ang = (c / 18) * Math.PI * 2 + 0.2;
      const rad = 110 + (c % 4) * 85;
      cluster.position.set(Math.cos(ang) * rad, 200 + (c % 3) * 14, Math.sin(ang) * rad);
      cloudGrp.add(cluster);
    }
    this.cloudGroup = cloudGrp;
    this.matchGroup.add(cloudGrp);

    // Build terrain + normal-mapped animated ocean
    const terrain = buildTerrainMesh(mapId, this.worldSize, this.renderer);
    this.matchGroup.add(terrain);

    if (!this.waterNormalTex) {
      this.waterNormalTex = createWaterNormalTexture(this.renderer);
    }
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.MeshPhysicalMaterial({
        color: 0x0c4a6e,
        roughness: 0.16,
        metalness: 0.28,
        clearcoat: 0.85,
        normalMap: this.waterNormalTex,
        normalScale: new THREE.Vector2(0.45, 0.45),
      }),
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = WATER_LEVEL;
    ocean.receiveShadow = true;
    this.matchGroup.add(ocean);

    // Build POI compounds & environmental props
    this.populateMapArchitecture(mapId);

    // Safe Zone ring visual
    this.safeZone = createInitialSafeZone(this.worldSize);
    const zoneGeo = new THREE.CylinderGeometry(1, 1, 80, 48, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneRingMesh = new THREE.Mesh(zoneGeo, zoneMat);
    this.matchGroup.add(this.zoneRingMesh);

    // Marker beacon mesh
    this.markerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 38, 8),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.65 }),
    );
    this.markerMesh.visible = false;
    this.matchGroup.add(this.markerMesh);

    // Player initialization
    const skin = STORE_ITEMS.find((s) => s.id === this.profile.equippedSkinId) || STORE_ITEMS[0];
    const chute = STORE_ITEMS.find((s) => s.id === this.profile.equippedParachuteId) || STORE_ITEMS[8];
    this.playerRig = createSoldierModel({
      shirtHex: skin.colorHex,
      pantsHex: skin.secondaryHex || '#e2e8f0',
      isTeddy: skin.isTeddy,
      heroVariant: skin.isHeroVariant,
      slungRifle: Boolean(skin.isHeroVariant),
      chuteColorA: chute.colorHex,
      chuteColorB: chute.secondaryHex || '#f8fafc',
    });
    this.matchGroup.add(this.playerRig.root);
    this.playerAnimController = new CharacterAnimationController({
      actorId: 'player',
      rig: this.playerRig,
      state: this.playerMotion,
      bindExertionAudio: false,
    });
    this.sprintBreathTimer = 0;
    this.recoilShoutTimer = 0;

    this.hp = 100;
    this.maxHp = 100;
    this.energy = 0;
    this.stamina = 100;
    this.armorLv = 0;
    this.armorDurability = 0;
    this.helmetLv = 0;
    this.backpackLv = 1;
    this.medkits = 1;
    this.bandages = 3;
    this.energies = 1;
    this.wallKits = 9;
    this.throwables = { frag: 2, smoke: 1, flash: 1 };
    this.kills = 0;
    this.squadKills = 0;
    this.damageDealt = 0;
    this.matchElapsed = 0;
    this.waveNumber = 1;
    this.tdmScoreBlue = 0;
    this.tdmScoreRed = 0;
    this.stance = 'stand';
    this.isFirstPerson = false;
    this.isAds = false;
    this.slots = [
      null,
      null,
      {
        weaponId: 'fists',
        ammoInMag: 0,
        reserveAmmo: 0,
        attachments: { scope: 'iron', grip: 'none', mag: 'standard', muzzle: 'none' },
      },
    ];
    this.activeSlot = 2;

    if (ruleType === 'training' || ruleType === 'tdm' || ruleType === 'zombies') {
      // Give starter AR + Sniper/Shotgun for instant action
      this.slots[0] = {
        weaponId: 'ar_m416',
        ammoInMag: 30,
        reserveAmmo: 150,
        attachments: { scope: 'red_dot', grip: 'vertical', mag: 'extended', muzzle: 'compensator' },
      };
      this.slots[1] = {
        weaponId: ruleType === 'training' ? 'sniper_kar98' : 'shotgun_s12k',
        ammoInMag: ruleType === 'training' ? 5 : 8,
        reserveAmmo: 40,
        attachments: { scope: '4x', grip: 'none', mag: 'standard', muzzle: 'none' },
      };
      this.activeSlot = 0;
      this.armorLv = 2;
      this.armorDurability = 100;
      this.helmetLv = 2;
    }
    this.attachPlayerWeaponMesh();
    this.syncRigGear(this.playerRig, this.armorLv, this.helmetLv, this.backpackLv);

    // Muzzle flash star mesh + dynamic point light
    const flashGeo = new THREE.OctahedronGeometry(0.18, 0);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.visible = false;
    this.muzzleLight = new THREE.PointLight(0xffb74d, 0, 15);
    this.matchGroup.add(this.muzzleFlashMesh, this.muzzleLight);

    // Spawn Loot & Vehicles
    this.spawnWorldLoot();
    this.spawnVehicles();

    // Setup Mode Flow
    if (ruleType === 'unranked' || ruleType === 'ranked') {
      this.matchPhase = 'waiting';
      this.waitingTimer = 9;
      // Waiting lobby island hub near Shree Nagar / Weapon House
      this.px = -45;
      this.pz = -45;
      this.py = groundHeightAt(mapId, this.px, this.pz);
      this.spawnBRBots();
    } else if (ruleType === 'tdm') {
      this.matchPhase = 'combat';
      this.px = -65;
      this.pz = -45;
      this.py = groundHeightAt(mapId, this.px, this.pz);
      this.spawnTDMBots();
      this.callbacks.onToast('Team Deathmatch — First squad to 20 kills wins!');
    } else if (ruleType === 'zombies') {
      this.matchPhase = 'combat';
      this.px = -45;
      this.pz = -45;
      this.py = groundHeightAt(mapId, this.px, this.pz);
      this.spawnZombieWave(1);
      this.callbacks.onToast('Wave 1 Incoming — Survive the Horde!');
    } else {
      // Training Grounds
      this.matchPhase = 'combat';
      this.px = -45;
      this.pz = -45;
      this.py = groundHeightAt(mapId, this.px, this.pz);
      this.spawnTrainingTargets();
      this.callbacks.onToast('Training Grounds — Test all weapons & cover walls.');
    }

    this.emitHudSnapshot();
  }

  private populateMapArchitecture(mapId: MapId) {
    const pushPropCollider = (
      x: number,
      y: number,
      z: number,
      rot: number,
      colliderHalf: [number, number, number] | null,
    ) => {
      if (!colliderHalf) return;
      const swap = Math.abs(Math.sin(rot)) > 0.7;
      const hx = swap ? colliderHalf[2] : colliderHalf[0];
      const hz = swap ? colliderHalf[0] : colliderHalf[2];
      this.colliders.push({
        minX: x - hx,
        maxX: x + hx,
        minZ: z - hz,
        maxZ: z + hz,
        maxY: y + colliderHalf[1] * 2,
      });
    };

    SHARED_BR_POIS.forEach((poi, idx) => {
      const count = poi.lootTier === 3 ? 6 : 4;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + idx * 0.7;
        const r = 13 + (i % 2) * 14;
        const bx = poi.x + Math.cos(ang) * r;
        const bz = poi.z + Math.sin(ang) * r;
        const by = groundHeightAt(mapId, bx, bz);

        let style: 'house' | 'warehouse' | 'container' | 'watchtower' | 'oil_tank' | 'crane' | 'rig' = 'house';
        if (poi.id === 'oil_factory') style = i % 2 === 0 ? 'oil_tank' : 'warehouse';
        else if (poi.id === 'novo' || mapId === 'land_of_survival') style = i === 0 ? 'crane' : i % 2 === 0 ? 'container' : 'warehouse';
        else if (poi.id === 'weapon_house') style = i === 0 ? 'rig' : i % 2 === 0 ? 'warehouse' : 'watchtower';
        else if (i === count - 1) style = 'watchtower';
        else if (i % 2 === 1) style = 'container';

        const { group, colliderHalf } = createBuildingGroup(style, mapId);
        group.position.set(bx, by, bz);
        const rot = (i * Math.PI) / 2;
        group.rotation.y = rot;
        group.traverse((obj) => {
          const m = (obj as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
          if (m && m.userData?.isNightWindow && !this.nightWindowMats.includes(m)) {
            this.nightWindowMats.push(m);
          }
        });
        this.matchGroup.add(group);
        pushPropCollider(bx, by, bz, rot, colliderHalf);
      }

      // Perimeter tactical bunkers & supply camps around each POI
      for (let p = 0; p < 2; p++) {
        const pang = idx * 1.1 + p * Math.PI + 0.5;
        const pr = 29 + p * 6;
        const px = poi.x + Math.cos(pang) * pr;
        const pz = poi.z + Math.sin(pang) * pr;
        const py = groundHeightAt(mapId, px, pz);
        if (py <= WATER_LEVEL + 0.4) continue;
        const pKind = p === 0 ? 'sandbag_bunker' : 'supply_camp';
        const { group, colliderHalf } = createRoadsidePropGroup(pKind, mapId);
        group.position.set(px, py, pz);
        group.rotation.y = pang + Math.PI;
        this.matchGroup.add(group);
        pushPropCollider(px, py, pz, pang + Math.PI, colliderHalf);
      }
    });

    // Highway checkpoints, roadside bunkers, supply camps, wrecks & streetlamps along ring road (r=195) & cross axes
    const roadProps: Array<{ x: number; z: number; rot: number; kind: 'checkpoint' | 'sandbag_bunker' | 'supply_camp' | 'wreck' }> = [
      { x: 10, z: -195, rot: 0, kind: 'checkpoint' },
      { x: 10, z: 195, rot: Math.PI, kind: 'checkpoint' },
      { x: -195, z: -25, rot: Math.PI / 2, kind: 'checkpoint' },
      { x: 195, z: -25, rot: -Math.PI / 2, kind: 'checkpoint' },
    ];
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + 0.14;
      const rad = i % 2 === 0 ? 204 : 184;
      const rx = Math.cos(ang) * rad;
      const rz = Math.sin(ang) * rad;
      const kind: 'sandbag_bunker' | 'supply_camp' | 'wreck' =
        i % 3 === 0 ? 'supply_camp' : i % 3 === 1 ? 'sandbag_bunker' : 'wreck';
      roadProps.push({ x: rx, z: rz, rot: ang + Math.PI / 2, kind });
    }
    for (const [cx, cz, rot] of [
      [-115, -34, 0.15],
      [115, -16, Math.PI - 0.1],
      [18, -110, Math.PI / 2],
      [2, 110, -Math.PI / 2],
      [-55, -80, 0.7],
      [45, -75, -0.5],
      [-85, 65, 1.2],
      [85, 75, -0.9],
    ] as const) {
      roadProps.push({ x: cx, z: cz, rot, kind: Math.abs(cx) > 70 ? 'wreck' : 'sandbag_bunker' });
    }

    for (const rp of roadProps) {
      const ry = groundHeightAt(mapId, rp.x, rp.z);
      if (ry <= WATER_LEVEL + 0.35) continue;
      const { group, colliderHalf } = createRoadsidePropGroup(rp.kind, mapId);
      group.position.set(rp.x, ry, rp.z);
      group.rotation.y = rp.rot;
      this.matchGroup.add(group);
      pushPropCollider(rp.x, ry, rp.z, rp.rot, colliderHalf);
    }

    // Streetlamps spaced around the ring road and central cross-highways
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const sx = Math.cos(ang) * 202.5;
      const sz = Math.sin(ang) * 202.5;
      const sy = groundHeightAt(mapId, sx, sz);
      if (sy <= WATER_LEVEL + 0.35) continue;
      const { group } = createRoadsidePropGroup('streetlamp', mapId);
      group.position.set(sx, sy, sz);
      group.rotation.y = -ang + Math.PI;
      this.matchGroup.add(group);
    }
    for (let d = -260; d <= 260; d += 52) {
      if (Math.abs(d) < 28) continue;
      const sy1 = groundHeightAt(mapId, 16.5, d);
      if (sy1 > WATER_LEVEL + 0.35) {
        const { group } = createRoadsidePropGroup('streetlamp', mapId);
        group.position.set(16.5, sy1, d);
        group.rotation.y = Math.PI;
        this.matchGroup.add(group);
      }
      const sy2 = groundHeightAt(mapId, d, -31.5);
      if (sy2 > WATER_LEVEL + 0.35) {
        const { group } = createRoadsidePropGroup('streetlamp', mapId);
        group.position.set(d, sy2, -31.5);
        group.rotation.y = Math.PI / 2;
        this.matchGroup.add(group);
      }
    }

    // Smooth multi-tier organic foliage & sculpted textured boulders across map
    const treeCount = 260;
    const isPineBiome = mapId === 'registan_green' || mapId === 'land_of_survival';
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.4, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b331f, roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

    const tier1Geo = isPineBiome ? new THREE.ConeGeometry(2.3, 3.2, 11) : new THREE.SphereGeometry(2.0, 12, 8);
    const tier2Geo = isPineBiome ? new THREE.ConeGeometry(1.75, 2.8, 11) : new THREE.SphereGeometry(1.55, 10, 8);
    const tier3Geo = isPineBiome ? new THREE.ConeGeometry(1.1, 2.2, 10) : new THREE.SphereGeometry(1.1, 10, 7);

    const canopyBaseHex = mapId === 'registan_green' ? 0x265223 : mapId === 'land_of_survival' ? 0x3b5332 : 0x527622;
    const canopyMat = new THREE.MeshStandardMaterial({ color: canopyBaseHex, roughness: 0.86 });
    const canopy1 = new THREE.InstancedMesh(tier1Geo, canopyMat, treeCount);
    const canopy2 = new THREE.InstancedMesh(tier2Geo, canopyMat, treeCount);
    const canopy3 = new THREE.InstancedMesh(tier3Geo, canopyMat, treeCount);

    const rockTex = getRockTexture();
    const rockGeo = new THREE.IcosahedronGeometry(2.15, 2);
    const rPos = rockGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const n =
        1 +
        Math.sin(vx * 2.1 + vz * 1.9) * 0.16 +
        Math.cos(vy * 3.4 - vx * 1.5) * 0.08;
      rPos.setXYZ(i, vx * n, vy * 0.72 * n, vz * n);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      bumpMap: rockTex,
      bumpScale: 0.16,
      roughness: 0.92,
    });
    const rockCount = 160;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const instColor = new THREE.Color();

    let tPlaced = 0;
    for (let i = 0; i < treeCount * 2 && tPlaced < treeCount; i++) {
      const ang = i * 2.39996;
      const rad = 22 + ((i * 37) % 345);
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;
      if (isOnRoad(mapId, tx, tz)) continue;
      const ty = groundHeightAt(mapId, tx, tz);
      if (ty <= WATER_LEVEL + 0.4) continue;
      const sc = 0.82 + (i % 5) * 0.14;
      const tilt = ((i % 3) - 1) * 0.05;

      _dummyObj.position.set(tx, ty + 2.0 * sc, tz);
      _dummyObj.rotation.set(tilt, ang, -tilt * 0.5);
      _dummyObj.scale.setScalar(sc);
      _dummyObj.updateMatrix();
      trunks.setMatrixAt(tPlaced, _dummyObj.matrix);

      if (isPineBiome) {
        _dummyObj.position.set(tx, ty + 3.1 * sc, tz);
        _dummyObj.scale.setScalar(sc);
        _dummyObj.updateMatrix();
        canopy1.setMatrixAt(tPlaced, _dummyObj.matrix);

        _dummyObj.position.set(tx, ty + 4.7 * sc, tz);
        _dummyObj.scale.setScalar(sc);
        _dummyObj.updateMatrix();
        canopy2.setMatrixAt(tPlaced, _dummyObj.matrix);

        _dummyObj.position.set(tx, ty + 6.1 * sc, tz);
        _dummyObj.scale.setScalar(sc);
        _dummyObj.updateMatrix();
        canopy3.setMatrixAt(tPlaced, _dummyObj.matrix);
      } else {
        // Multi-cluster broad desert acacia/palm crown
        _dummyObj.position.set(tx, ty + 4.1 * sc, tz);
        _dummyObj.scale.set(sc * 1.15, sc * 0.42, sc * 1.15);
        _dummyObj.updateMatrix();
        canopy1.setMatrixAt(tPlaced, _dummyObj.matrix);

        _dummyObj.position.set(tx + 0.9 * sc, ty + 4.5 * sc, tz - 0.5 * sc);
        _dummyObj.scale.set(sc * 0.95, sc * 0.36, sc * 0.95);
        _dummyObj.updateMatrix();
        canopy2.setMatrixAt(tPlaced, _dummyObj.matrix);

        _dummyObj.position.set(tx - 0.7 * sc, ty + 4.65 * sc, tz + 0.6 * sc);
        _dummyObj.scale.set(sc * 0.85, sc * 0.32, sc * 0.85);
        _dummyObj.updateMatrix();
        canopy3.setMatrixAt(tPlaced, _dummyObj.matrix);
      }

      const shade = 0.86 + (i % 5) * 0.07;
      instColor.setRGB(shade, shade * 1.03, shade * 0.95);
      canopy1.setColorAt(tPlaced, instColor);
      canopy2.setColorAt(tPlaced, instColor);
      canopy3.setColorAt(tPlaced, instColor);
      tPlaced++;
    }
    trunks.count = tPlaced;
    canopy1.count = tPlaced;
    canopy2.count = tPlaced;
    canopy3.count = tPlaced;
    trunks.instanceMatrix.needsUpdate = true;
    canopy1.instanceMatrix.needsUpdate = true;
    canopy2.instanceMatrix.needsUpdate = true;
    canopy3.instanceMatrix.needsUpdate = true;
    if (canopy1.instanceColor) canopy1.instanceColor.needsUpdate = true;
    if (canopy2.instanceColor) canopy2.instanceColor.needsUpdate = true;
    if (canopy3.instanceColor) canopy3.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopy1.computeBoundingSphere();
    canopy2.computeBoundingSphere();
    canopy3.computeBoundingSphere();
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    canopy1.castShadow = true;
    canopy1.receiveShadow = true;
    canopy2.castShadow = true;
    canopy2.receiveShadow = true;
    canopy3.castShadow = true;
    canopy3.receiveShadow = true;
    this.matchGroup.add(trunks, canopy1, canopy2, canopy3);

    let rPlaced = 0;
    for (let i = 0; i < rockCount * 2 && rPlaced < rockCount; i++) {
      const ang = i * 1.91;
      const rad = 24 + ((i * 53) % 340);
      const rx = Math.cos(ang) * rad;
      const rz = Math.sin(ang) * rad;
      if (isOnRoad(mapId, rx, rz)) continue;
      const ry = groundHeightAt(mapId, rx, rz);
      if (ry <= WATER_LEVEL + 0.35) continue;
      const sc = 0.62 + (i % 5) * 0.38;
      _dummyObj.position.set(rx, ry + sc * 0.72, rz);
      _dummyObj.rotation.set(i * 0.4, i * 0.8, 0);
      _dummyObj.scale.set(sc * 1.25, sc * 0.78, sc);
      _dummyObj.updateMatrix();
      rocks.setMatrixAt(rPlaced, _dummyObj.matrix);

      if (sc > 1.35) {
        this.colliders.push({
          minX: rx - sc * 1.85,
          maxX: rx + sc * 1.85,
          minZ: rz - sc * 1.7,
          maxZ: rz + sc * 1.7,
          maxY: ry + sc * 1.7,
        });
      }

      const tint = mapId === 'desert_registan' || mapId === 'angangach' ? 1.18 : 0.9;
      const v = (0.85 + (i % 4) * 0.08) * tint;
      instColor.setRGB(v, v * 0.94, v * 0.88);
      rocks.setColorAt(rPlaced, instColor);
      rPlaced++;
    }
    rocks.count = rPlaced;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.matchGroup.add(rocks);

    // Rich crossed multi-blade grass & desert scrub tufts (2,200 instances) + 450 pebbles
    const grassCount = 2200;
    const isDesertBiome = mapId === 'desert_registan' || mapId === 'angangach';
    const bladePositions: number[] = [];
    const bladeNormals: number[] = [];
    const bladeCountPerTuft = 3;
    const halfW = isDesertBiome ? 0.24 : 0.22;
    const hTuft = isDesertBiome ? 0.56 : 0.74;
    for (let b = 0; b < bladeCountPerTuft; b++) {
      const ba = (b / bladeCountPerTuft) * Math.PI;
      const cx = Math.cos(ba) * halfW;
      const cz = Math.sin(ba) * halfW;
      const leanX = Math.sin(ba) * 0.08;
      const leanZ = -Math.cos(ba) * 0.08;
      // 2 triangles per blade (tapered organic frond silhouette)
      bladePositions.push(
        -cx, 0, -cz,
        cx, 0, cz,
        cx * 0.35 + leanX, hTuft, cz * 0.35 + leanZ,
        -cx, 0, -cz,
        cx * 0.35 + leanX, hTuft, cz * 0.35 + leanZ,
        -cx * 0.35 + leanX, hTuft, -cz * 0.35 + leanZ,
      );
      for (let v = 0; v < 6; v++) bladeNormals.push(0, 1, 0);
    }
    const grassGeo = new THREE.BufferGeometry();
    grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions, 3));
    grassGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bladeNormals, 3));
    grassGeo.computeBoundingSphere();

    const grassMat = new THREE.MeshStandardMaterial({
      color: isDesertBiome ? 0x7c7d42 : mapId === 'registan_green' ? 0x3b6e2c : 0x4b5e3c,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    let gPlaced = 0;
    for (let i = 0; i < grassCount * 2 && gPlaced < grassCount; i++) {
      const ang = i * 2.39996 + 0.41;
      const rad = 8 + ((i * 23) % 355);
      const gx = Math.cos(ang) * rad;
      const gz = Math.sin(ang) * rad;
      if (isOnRoad(mapId, gx, gz)) continue;
      const gy = groundHeightAt(mapId, gx, gz);
      if (gy <= WATER_LEVEL + 0.35) continue;

      const sc = 0.65 + (i % 5) * 0.24;
      _dummyObj.position.set(gx, gy - 0.03, gz);
      _dummyObj.rotation.set(((i % 3) - 1) * 0.1, ang, ((i % 5) - 2) * 0.08);
      _dummyObj.scale.set(sc * (isDesertBiome ? 1.25 : 1.0), sc, sc * (isDesertBiome ? 1.25 : 1.0));
      _dummyObj.updateMatrix();
      grassInst.setMatrixAt(gPlaced, _dummyObj.matrix);

      const gShade = 0.76 + (i % 6) * 0.09;
      instColor.setRGB(gShade, gShade * (isDesertBiome ? 0.96 : 1.08), gShade * 0.84);
      grassInst.setColorAt(gPlaced, instColor);
      gPlaced++;
    }
    grassInst.count = gPlaced;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    grassInst.receiveShadow = true;
    this.matchGroup.add(grassInst);

    const pebbleCount = 450;
    const pebbleGeo = new THREE.IcosahedronGeometry(0.18, 0);
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: isDesertBiome ? 0x9c7b56 : 0x6b7280,
      roughness: 0.92,
      metalness: 0.04,
    });
    const pebbleInst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
    let pPlaced = 0;
    for (let i = 0; i < pebbleCount * 2 && pPlaced < pebbleCount; i++) {
      const ang = i * 1.71 + 0.8;
      const rad = 8 + ((i * 29) % 345);
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      if (isOnRoad(mapId, px, pz)) continue;
      const py = groundHeightAt(mapId, px, pz);
      if (py <= WATER_LEVEL + 0.25) continue;
      const sc = 0.7 + (i % 4) * 0.35;
      _dummyObj.position.set(px, py + 0.05 * sc, pz);
      _dummyObj.rotation.set(i * 0.5, i * 1.1, 0);
      _dummyObj.scale.set(sc * 1.2, sc * 0.55, sc);
      _dummyObj.updateMatrix();
      pebbleInst.setMatrixAt(pPlaced, _dummyObj.matrix);
      pPlaced++;
    }
    pebbleInst.count = pPlaced;
    pebbleInst.instanceMatrix.needsUpdate = true;
    pebbleInst.computeBoundingSphere();
    pebbleInst.receiveShadow = true;
    this.matchGroup.add(pebbleInst);
  }

  private spawnWorldLoot() {
    const weaponPool: WeaponId[] = [
      'pistol_p92',
      'smg_ump45',
      'ar_akm',
      'ar_m416',
      'shotgun_s12k',
      'sniper_kar98',
      'musket_1857',
    ];
    let counter = 0;

    SHARED_BR_POIS.forEach((poi) => {
      const itemsPerPoi = poi.lootTier === 3 ? 16 : 11;
      for (let i = 0; i < itemsPerPoi; i++) {
        const ang = (i / itemsPerPoi) * Math.PI * 2 + 0.3;
        const dist = 4 + (i % 4) * 9;
        const lx = poi.x + Math.cos(ang) * dist;
        const lz = poi.z + Math.sin(ang) * dist;
        const ly = groundHeightAt(this.mapId, lx, lz);

        let item: LootItem;
        const roll = (i + counter) % 10;
        if (roll <= 3) {
          const wId = weaponPool[(i + counter) % (poi.lootTier === 3 ? weaponPool.length : 5)];
          item = {
            id: `loot_${counter++}`,
            kind: 'weapon',
            name: WEAPONS[wId].name,
            weaponId: wId,
            amount: 1,
            x: lx,
            y: ly,
            z: lz,
          };
        } else if (roll === 4) {
          item = { id: `loot_${counter++}`, kind: 'ammo', name: 'Ammo Box', amount: 30, x: lx, y: ly, z: lz };
        } else if (roll === 5) {
          item = { id: `loot_${counter++}`, kind: 'medkit', name: 'Medkit', amount: 1, x: lx, y: ly, z: lz };
        } else if (roll === 6) {
          const lv = (poi.lootTier === 3 ? 3 : ((i % 2) + 1)) as 1 | 2 | 3;
          item = { id: `loot_${counter++}`, kind: 'armor', name: `Lv.${lv} Armor`, level: lv, amount: 1, x: lx, y: ly, z: lz };
        } else if (roll === 7) {
          const lv = (poi.lootTier === 3 ? 3 : ((i % 2) + 1)) as 1 | 2 | 3;
          item = { id: `loot_${counter++}`, kind: 'helmet', name: `Lv.${lv} Helmet`, level: lv, amount: 1, x: lx, y: ly, z: lz };
        } else if (roll === 8) {
          item = { id: `loot_${counter++}`, kind: 'wall_kit', name: 'Brick Wall Kit', amount: 3, x: lx, y: ly, z: lz };
        } else {
          item =
            i % 2 === 0
              ? { id: `loot_${counter++}`, kind: 'throwable', throwableId: 'frag', name: 'Frag Grenade', amount: 1, x: lx, y: ly, z: lz }
              : { id: `loot_${counter++}`, kind: 'teddy', name: 'Golden Teddy', amount: 1, x: lx, y: ly, z: lz };
        }
        this.addLootMesh(item);
      }
    });
  }

  private addLootMesh(item: LootItem) {
    this.lootItems.push(item);
    const mesh = createLootMesh(item);
    mesh.position.set(item.x, item.y, item.z);
    mesh.rotation.y = (item.x + item.z) * 0.4;
    this.matchGroup.add(mesh);
    this.lootMeshes.set(item.id, mesh);
  }

  private spawnVehicles() {
    const spots: Array<{ x: number; z: number; type: 'car' | 'bike' | 'jeep' }> = [
      { x: -32, z: -42, type: 'car' },
      { x: -56, z: -38, type: 'bike' },
      { x: 14, z: -25, type: 'jeep' },
      { x: 188, z: -25, type: 'car' },
      { x: -195, z: 12, type: 'jeep' },
      { x: 10, z: 195, type: 'bike' },
      { x: -240, z: -210, type: 'jeep' },
      { x: 250, z: -180, type: 'car' },
      { x: 125, z: 165, type: 'car' },
      { x: -210, z: 185, type: 'bike' },
    ];
    spots.forEach((s, idx) => {
      const { group, wheels } = createVehicleModel(s.type);
      const y = groundHeightAt(this.mapId, s.x, s.z);
      const initYaw = idx * 0.7;
      group.position.set(s.x, y, s.z);
      this.matchGroup.add(group);
      const physics = createVehiclePhysicsState(s.type, s.x, y, s.z, initYaw);
      this.vehicles.push({
        id: `veh_${idx}`,
        type: s.type,
        group,
        wheels,
        physics,
        x: s.x,
        y,
        z: s.z,
        yaw: initYaw,
        speed: 0,
        prevSpeed: 0,
        pitch: 0,
        roll: 0,
        dustTimer: 0,
        hp: physics.hp,
        occupantId: null,
      });
    });
  }

  private spawnBRBots() {
    const squadSize = this.queueMode === 'solo' ? 1 : this.queueMode === 'duo' ? 2 : 4;
    const squadColors = ['#22c55e', '#38bdf8', '#f59e0b', '#ec4899'];
    const botWeapons: WeaponId[] = ['pistol_p92', 'smg_ump45', 'ar_akm', 'ar_m416', 'shotgun_s12k'];

    for (let i = 0; i < 49; i++) {
      const isSquadMate = i < squadSize - 1;
      const teamId = isSquadMate ? 0 : Math.floor((i - (squadSize - 1)) / squadSize) + 1;
      const name = BOT_NAMES[i % BOT_NAMES.length];
      const skin = STORE_ITEMS[i % 5];
      const botSkinTones = [0xc88a62, 0xd89f78, 0xb67852, 0xe0b08c, 0x9b6444];
      const rig = createSoldierModel({
        shirtHex: isSquadMate ? squadColors[(i + 1) % 4] : skin.colorHex,
        pantsHex: skin.secondaryHex || '#1e293b',
        heroVariant: Boolean(skin.isHeroVariant),
        skinTone: botSkinTones[i % botSkinTones.length],
        eyeColor: i % 2 === 0 ? 0x5b92ad : 0x4b3621,
      });
      const wId = botWeapons[i % botWeapons.length];
      const wMesh = createWeaponMesh(wId);
      wMesh.rotation.set(Math.PI / 2, 0, 0);
      wMesh.position.set(0, -0.02, -0.02);
      rig.weaponMount.add(wMesh);
      rig.weaponMesh = wMesh;

      const armorLv = (i % 3 === 0 ? 1 : 0) as 0 | 1 | 2 | 3;
      const helmetLv = (i % 4 === 0 ? 1 : 0) as 0 | 1 | 2 | 3;
      this.syncRigGear(rig, armorLv, helmetLv, i % 2 === 0 ? 1 : 0);

      const ang = (i / 49) * Math.PI * 2;
      const r = 14 + (i % 5) * 7;
      const bx = -45 + Math.cos(ang) * r;
      const bz = -45 + Math.sin(ang) * r;
      const by = groundHeightAt(this.mapId, bx, bz);
      rig.root.position.set(bx, by, bz);
      this.matchGroup.add(rig.root);

      const animController = new CharacterAnimationController({
        actorId: `bot_${i}`,
        rig,
        bindExertionAudio: false,
      });

      this.bots.push({
        id: `bot_${i}`,
        name,
        teamId,
        badgeNumber: isSquadMate ? ((i + 2) as 1 | 2 | 3 | 4) : undefined,
        color: isSquadMate ? squadColors[i + 1] : '#ef4444',
        rig,
        motion: animController.state,
        animController,
        x: bx,
        y: by,
        z: bz,
        vx: 0,
        vz: 0,
        moveSpeed: 0,
        yaw: ang,
        hp: 100,
        maxHp: 100,
        knocked: false,
        dead: false,
        ragdollTimer: 0,
        painTimer: 0,
        armorLv,
        helmetLv,
        weaponId: wId,
        fireCooldown: 0.5 + Math.random(),
        firingFlashTimer: 0,
        jumpTimeNorm: 0.14 + Math.random() * 0.72,
        state: 'roam',
        targetX: bx,
        targetZ: bz,
        aiThinkTimer: Math.random() * 0.5,
        targetActorId: null,
        strafeSign: i % 2 === 0 ? 1 : -1,
      });
    }
  }

  private spawnTDMBots() {
    for (let i = 0; i < 7; i++) {
      const isAlly = i < 3;
      const teamId = isAlly ? 0 : 1;
      const rig = createSoldierModel({
        shirtHex: isAlly ? '#2563eb' : '#dc2626',
        pantsHex: '#1e293b',
      });
      const wId: WeaponId = i % 2 === 0 ? 'ar_m416' : 'smg_ump45';
      const wMesh = createWeaponMesh(wId);
      wMesh.rotation.set(Math.PI / 2, 0, 0);
      wMesh.position.set(0, -0.02, -0.02);
      rig.weaponMount.add(wMesh);
      rig.weaponMesh = wMesh;
      this.syncRigGear(rig, 1, 1, 1);
      const bx = isAlly ? -65 + i * 6 : -15 + i * 5;
      const bz = -45 + (i % 3) * 8;
      const by = groundHeightAt(this.mapId, bx, bz);
      rig.root.position.set(bx, by, bz);
      this.matchGroup.add(rig.root);

      const animController = new CharacterAnimationController({
        actorId: `tdm_${i}`,
        rig,
        bindExertionAudio: false,
      });

      this.bots.push({
        id: `tdm_${i}`,
        name: BOT_NAMES[i],
        teamId,
        badgeNumber: isAlly ? ((i + 2) as 1 | 2 | 3 | 4) : undefined,
        color: isAlly ? '#38bdf8' : '#ef4444',
        rig,
        motion: animController.state,
        animController,
        x: bx,
        y: by,
        z: bz,
        vx: 0,
        vz: 0,
        moveSpeed: 0,
        yaw: isAlly ? 0 : Math.PI,
        hp: 100,
        maxHp: 100,
        knocked: false,
        dead: false,
        ragdollTimer: 0,
        painTimer: 0,
        armorLv: 1,
        helmetLv: 1,
        weaponId: wId,
        fireCooldown: 0.5,
        firingFlashTimer: 0,
        jumpTimeNorm: 0,
        state: 'combat',
        targetX: -45,
        targetZ: -45,
        aiThinkTimer: 0.1,
        targetActorId: null,
        strafeSign: 1,
      });
    }
  }

  private spawnZombieWave(wave: number) {
    const count = 8 + wave * 4;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = 42 + Math.random() * 25;
      const bx = this.px + Math.cos(ang) * dist;
      const bz = this.pz + Math.sin(ang) * dist;
      const by = groundHeightAt(this.mapId, bx, bz);
      const rig = createSoldierModel({
        shirtHex: '#3f6212',
        pantsHex: '#1f2937',
        skinTone: 0x65a30d,
        eyeColor: 0xdc2626,
      });
      rig.root.position.set(bx, by, bz);
      this.matchGroup.add(rig.root);

      const animController = new CharacterAnimationController({
        actorId: `zom_${wave}_${i}`,
        rig,
        bindExertionAudio: false,
      });

      this.bots.push({
        id: `zom_${wave}_${i}`,
        name: `Infected #${i + 1}`,
        teamId: 99,
        color: '#84cc16',
        rig,
        motion: animController.state,
        animController,
        x: bx,
        y: by,
        z: bz,
        vx: 0,
        vz: 0,
        moveSpeed: 0,
        yaw: 0,
        hp: 65 + wave * 18,
        maxHp: 65 + wave * 18,
        knocked: false,
        dead: false,
        ragdollTimer: 0,
        painTimer: 0,
        armorLv: 0,
        helmetLv: 0,
        weaponId: 'fists',
        fireCooldown: 0.8,
        firingFlashTimer: 0,
        jumpTimeNorm: 0,
        state: 'zombie',
        targetX: this.px,
        targetZ: this.pz,
        aiThinkTimer: 0.1,
        targetActorId: 'player',
        strafeSign: 1,
        isZombie: true,
      });
    }
  }

  private spawnTrainingTargets() {
    for (let i = 0; i < 8; i++) {
      const bx = -20 + (i % 4) * 12;
      const bz = -68 - Math.floor(i / 4) * 18;
      const by = groundHeightAt(this.mapId, bx, bz);
      const rig = createSoldierModel({ shirtHex: '#f59e0b', pantsHex: '#334155' });
      const armorLv = (i % 3) as 0 | 1 | 2;
      const helmetLv = (i % 2) as 0 | 1;
      this.syncRigGear(rig, armorLv, helmetLv, 0);
      rig.root.position.set(bx, by, bz);
      this.matchGroup.add(rig.root);
      const animController = new CharacterAnimationController({
        actorId: `target_${i}`,
        rig,
        bindExertionAudio: false,
      });
      this.bots.push({
        id: `target_${i}`,
        name: `Target Dummy ${i + 1}`,
        teamId: 5,
        color: '#f59e0b',
        rig,
        motion: animController.state,
        animController,
        x: bx,
        y: by,
        z: bz,
        vx: 0,
        vz: 0,
        moveSpeed: 0,
        yaw: Math.PI,
        hp: 150,
        maxHp: 150,
        knocked: false,
        dead: false,
        ragdollTimer: 0,
        painTimer: 0,
        armorLv,
        helmetLv,
        weaponId: 'fists',
        fireCooldown: 99,
        firingFlashTimer: 0,
        jumpTimeNorm: 0,
        state: 'roam',
        targetX: bx,
        targetZ: bz,
        aiThinkTimer: 99,
        targetActorId: null,
        strafeSign: 1,
      });
    }
  }

  private beginPlanePhase() {
    this.matchPhase = 'plane';
    const angle = Math.random() * Math.PI * 2;
    const dist = this.worldSize * 0.46;
    this.planeStart.set(Math.cos(angle) * dist, 148, Math.sin(angle) * dist);
    this.planeEnd.set(-Math.cos(angle) * dist, 148, -Math.sin(angle) * dist);
    this.planeProgress = 0;

    const { group, propellers } = createPlaneModel();
    this.planeGroup = group;
    this.planeProps = propellers;
    this.matchGroup.add(group);

    // Distant decorative second plane
    const { group: dPlane } = createPlaneModel();
    dPlane.position.set(-220, 175, 190);
    dPlane.rotation.y = angle + 0.6;
    this.decorPlane = dPlane;
    this.matchGroup.add(dPlane);

    // Put bots into plane state
    this.bots.forEach((b) => {
      b.state = 'plane';
      b.rig.root.visible = false;
    });
    if (this.playerRig) this.playerRig.root.visible = false;
    this.callbacks.onToast('Cargo Plane Airborne — Tap JUMP to deploy!');
  }

  private attachPlayerWeaponMesh() {
    if (this.fpWeaponMesh) {
      this.fpRigGroup.remove(this.fpWeaponMesh);
      this.fpWeaponMesh = null;
    }
    if (!this.playerRig) return;
    if (this.playerRig.weaponMesh) {
      this.playerRig.weaponMount.remove(this.playerRig.weaponMesh);
      this.playerRig.weaponMesh = null;
    }
    const inst = this.slots[this.activeSlot];
    if (!inst || inst.weaponId === 'fists') return;
    const wSkin = STORE_ITEMS.find((s) => s.id === this.profile.equippedWeaponSkinId);
    const tint = wSkin ? new THREE.Color(wSkin.colorHex).getHex() : 0x334155;

    // Third-person weapon in character hands (barrel rotated along torso +Z)
    const mesh = createWeaponMesh(inst.weaponId, tint);
    mesh.rotation.set(Math.PI / 2, 0, 0);
    mesh.position.set(0, -0.02, -0.02);
    this.playerRig.weaponMount.add(mesh);
    this.playerRig.weaponMesh = mesh;

    // Dedicated First-Person camera-space weapon viewmodel
    const fpMesh = createWeaponMesh(inst.weaponId, tint);
    fpMesh.rotation.set(0, Math.PI, 0);
    fpMesh.scale.setScalar(0.85);
    fpMesh.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = false;
    });
    this.fpRigGroup.add(fpMesh);
    this.fpWeaponMesh = fpMesh;
  }

  // ==================== MAIN SIMULATION TICK ====================
  private tick = () => {
    if (this.destroyed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (rawDt > 0) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();
      this.currentFps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
    }

    if (this.mode === 'lobby') {
      this.updateLobby(dt);
    } else {
      this.updateMatch(dt);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateLobby(dt: number) {
    this.lobbyAnimTime += dt;
    if (this.lobbyPlayerRig) {
      const breath = Math.sin(this.lobbyAnimTime * 2.1);
      this.lobbyPlayerRig.pelvis.position.y = 0.93 + breath * 0.012;
      this.lobbyPlayerRig.torso.rotation.x = 0.03 + breath * 0.018;
      this.lobbyPlayerRig.head.rotation.y = Math.sin(this.lobbyAnimTime * 0.78) * 0.14;
      this.lobbyPlayerRig.head.rotation.x = Math.sin(this.lobbyAnimTime * 1.1) * 0.04;
      this.lobbyPlayerRig.leftArm.rotation.z = -0.16 + breath * 0.02;
      this.lobbyAnimController?.updateFacialOnly({
        dt,
        time: this.lobbyAnimTime,
        speed: 0,
        isSprinting: false,
        isAds: false,
        pitch: 0,
        knocked: false,
        dead: false,
        emote: null,
      });
    }
    const camX = Math.sin(this.lobbyAnimTime * 0.25) * 1.1 + 0.35;
    const camY = 2.05 + Math.cos(this.lobbyAnimTime * 0.35) * 0.12;
    this.camera.position.set(camX, camY, 4.9);
    this.camera.lookAt(0.25, 1.55, 0);
  }

  private updateMatch(dt: number) {
    this.matchElapsed += dt;
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.035) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * 0.022) % 1;
    }
    if (this.cloudGroup) {
      this.cloudGroup.rotation.y += dt * 0.004;
    }
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.headshotMarkerTimer > 0) this.headshotMarkerTimer = Math.max(0, this.headshotMarkerTimer - dt);
    if (this.playerPainTimer > 0) this.playerPainTimer = Math.max(0, this.playerPainTimer - dt);
    if (this.damageHits.length > 0) {
      for (let i = this.damageHits.length - 1; i >= 0; i--) {
        this.damageHits[i].timer -= dt;
        if (this.damageHits[i].timer <= 0) {
          this.damageHits.splice(i, 1);
        }
      }
    }
    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 14, dt);
    this.recoilSpread = THREE.MathUtils.damp(this.recoilSpread, 0, 8, dt);

    // Kill Cam Replay Phase
    if (this.matchPhase === 'killcam') {
      this.killCamTimer -= dt;
      const killer = this.bots.find((b) => b.id === this.lastAttackerId) ?? this.bots.find((b) => b.teamId !== 0 && !b.dead) ?? null;
      if (killer) {
        const camDist = 4.2;
        const cx = killer.x - Math.sin(killer.yaw) * camDist;
        const cz = killer.z - Math.cos(killer.yaw) * camDist;
        const cy = killer.y + 2.2;
        this.camera.position.set(cx, cy, cz);
        this.camera.lookAt(killer.x, killer.y + 1.1, killer.z);
      }
      if (this.killCamTimer <= 0) {
        this.finishMatch(false);
      }
      return;
    }

    // Waiting Lobby countdown
    if (this.matchPhase === 'waiting') {
      const prevSec = Math.ceil(this.waitingTimer);
      this.waitingTimer -= dt;
      const nextSec = Math.ceil(this.waitingTimer);
      if (nextSec !== prevSec && nextSec > 0 && nextSec <= 5) {
        soundEngine.playCountdownBeep(nextSec === 1);
      }
      if (this.waitingTimer <= 0) {
        this.beginPlanePhase();
      }
    }

    // Plane phase
    if (this.matchPhase === 'plane' || (this.planeGroup && this.planeProgress < 1)) {
      this.planeProgress += dt * 0.045;
      this.planeProps.forEach((p) => (p.rotation.z += dt * 28));
      if (this.planeGroup) {
        _v1.lerpVectors(this.planeStart, this.planeEnd, Math.min(1, this.planeProgress));
        this.planeGroup.position.copy(_v1);
        this.planeGroup.lookAt(this.planeEnd);
        if (this.matchPhase === 'plane') {
          this.px = _v1.x;
          this.py = _v1.y;
          this.pz = _v1.z;
          if (this.planeProgress >= 0.94) {
            this.forceJumpFromPlane();
          }
        }
      }
      if (this.decorPlane) {
        this.decorPlane.position.x += dt * 24;
      }
    }

    // Bots jump from plane
    this.bots.forEach((bot) => {
      if (bot.state === 'plane' && this.planeProgress >= bot.jumpTimeNorm) {
        bot.state = 'chute';
        const pPos = this.planeGroup ? this.planeGroup.position : _v1;
        bot.x = pPos.x + (Math.random() - 0.5) * 16;
        bot.z = pPos.z + (Math.random() - 0.5) * 16;
        bot.y = pPos.y - 4;
        bot.rig.root.visible = true;
        bot.rig.parachuteGroup.visible = true;
        const poi = SHARED_BR_POIS[Math.floor(Math.random() * SHARED_BR_POIS.length)];
        bot.targetX = poi.x + (Math.random() - 0.5) * 28;
        bot.targetZ = poi.z + (Math.random() - 0.5) * 28;
      }
    });

    // Safe Zone progression in BR combat
    if (this.matchPhase === 'combat' && (this.ruleType === 'unranked' || this.ruleType === 'ranked')) {
      const prevShrinking = this.safeZone.isShrinking;
      this.safeZone = stepSafeZone(this.safeZone, dt, this.worldSize);
      if (!prevShrinking && this.safeZone.isShrinking) {
        soundEngine.playZoneAlert();
        this.callbacks.onToast(`Safe Zone Phase ${this.safeZone.phase} Shrinking!`);
      }
      if (!this.airdropSpawned && this.matchElapsed > 45) {
        this.airdropSpawned = true;
        const ax = this.safeZone.nextX + (Math.random() - 0.5) * 30;
        const az = this.safeZone.nextZ + (Math.random() - 0.5) * 30;
        const ay = groundHeightAt(this.mapId, ax, az);
        const crate = createAirdropCrate();
        crate.position.set(ax, ay, az);
        this.matchGroup.add(crate);
        this.addLootMesh({
          id: 'airdrop_kar98',
          kind: 'weapon',
          weaponId: 'sniper_kar98',
          name: 'Kar98k Airdrop',
          amount: 1,
          x: ax + 1.2,
          y: ay,
          z: az,
          isAirdrop: true,
        });
        this.addLootMesh({
          id: 'airdrop_lv3',
          kind: 'armor',
          level: 3,
          name: 'Lv.3 Vest',
          amount: 1,
          x: ax - 1.2,
          y: ay,
          z: az,
          isAirdrop: true,
        });
        this.callbacks.onToast('Airdrop Crate Deployed Inside Safe Zone!');
      }
      if (!isInsideSafeZone(this.px, this.pz, this.safeZone)) {
        this.applyDamageToPlayer(this.safeZone.damagePerSec * dt, null, 'Safe Zone');
      }
    }

    if (this.zoneRingMesh) {
      this.zoneRingMesh.position.set(this.safeZone.currentX, 20, this.safeZone.currentZ);
      this.zoneRingMesh.scale.set(this.safeZone.currentRadius, 1, this.safeZone.currentRadius);
    }

    // Update Player Movement / Actions (or Ragdoll if player fell)
    if (this.matchPhase !== 'ended') {
      this.updatePlayer(dt);
    } else if (this.hp <= 0 && this.playerRig && !this.isFirstPerson) {
      this.playerRig.root.visible = true;
      this.playerAnimController?.update({
        dt,
        time: this.matchElapsed,
        speed: 0,
        vy: 0,
        grounded: true,
        stance: 'stand',
        isSprinting: false,
        isAds: false,
        hasWeapon: false,
        pitch: 0,
        strafeInput: 0,
        knocked: false,
        dead: true,
        inParachute: false,
        inFreefall: false,
        reloadProgress: 0,
        emote: null,
        worldX: this.px,
        worldY: this.py,
        worldZ: this.pz,
        rootYaw: this.yaw + Math.PI,
        terrainHeightAt: this.sampleGroundHeight,
        terrainNormalAt: this.sampleGroundNormal,
      });
    }

    // Update Bots & Vehicles & FX
    this.updateBots(dt);
    this.updateVehicles(dt);
    this.updateEffects(dt);

    // Check match victory / defeat
    this.checkMatchEnd();

    // Update Camera
    this.updateCamera(dt);

    // Update Dynamic Skybox, Day-Night Cycle, Volumetric Lighting & Sun/Moon Shadow Orbit
    if (this.atmosphere) {
      const atmo = this.atmosphere.update(
        dt,
        this.matchElapsed,
        this.settings.timeOfDayMode || 'dynamic',
        { x: this.px, y: this.py, z: this.pz },
        this.camera,
        this.sunLight,
        this.hemiLight,
        this.scene,
        this.renderer,
      );
      if (this.cloudMat) {
        this.cloudMat.color.copy(atmo.cloudTint);
      }
      for (let i = 0; i < this.nightWindowMats.length; i++) {
        this.nightWindowMats[i].emissiveIntensity = atmo.windowEmissiveIntensity;
      }
    }

    // Emit HUD at ~18Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.055) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private updatePlayer(dt: number) {
    if (this.input.fpTogglePressed) {
      this.input.fpTogglePressed = false;
      this.isFirstPerson = !this.isFirstPerson;
    }

    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      if (this.emoteTimer <= 0) this.activeEmote = null;
    }

    // Energy regen
    if (this.energy > 0) {
      this.energy = Math.max(0, this.energy - dt * 1.4);
      if (this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * 2.2);
    }

    // Freefall & Parachute
    if (this.matchPhase === 'freefall' || this.matchPhase === 'parachute') {
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const horizSpeed = this.matchPhase === 'freefall' ? 24 : 18;
      this.px += (fwdX * this.input.moveY + rightX * this.input.moveX) * horizSpeed * dt;
      this.pz += (fwdZ * this.input.moveY + rightZ * this.input.moveX) * horizSpeed * dt;

      const targetSink = this.matchPhase === 'freefall' ? -36 : -9.5;
      this.vy = THREE.MathUtils.damp(this.vy, targetSink, 4, dt);
      this.py += this.vy * dt;
      this.vSpeed = Math.abs(this.vy);

      const gY = groundHeightAt(this.mapId, this.px, this.pz);
      if (this.matchPhase === 'freefall' && this.py - gY <= 44) {
        this.forceDeployParachute();
      }
      if (this.py <= gY + 0.1) {
        this.py = gY;
        this.vy = 0;
        this.grounded = true;
        this.matchPhase = 'combat';
        this.playerAnimController?.triggerLanding(12.5);
        soundEngine.playCombatExertion('landing_grunt', 0.85, 'player');
        this.cameraDipY = 0.26;
        this.spawnBurst(new THREE.Vector3(this.px, this.py + 0.1, this.pz), 0xc2a878, 8);
        if (this.playerRig) {
          this.playerRig.parachuteGroup.visible = false;
          this.playerRig.root.visible = true;
        }
        soundEngine.playLandingImpact(true);
        this.callbacks.onToast('Landed! Loot weapons and stay in the Safe Zone.');
      }
      if (this.playerRig) {
        this.playerRig.root.visible = true;
        this.playerRig.root.position.set(this.px, this.py, this.pz);
        this.playerRig.root.rotation.y = this.yaw + Math.PI;
        this.playerAnimController?.update({
          dt,
          time: this.matchElapsed,
          speed: Math.hypot(this.input.moveX, this.input.moveY) * horizSpeed,
          vy: this.vy,
          grounded: false,
          stance: 'stand',
          isSprinting: false,
          isAds: false,
          hasWeapon: false,
          pitch: this.pitch,
          strafeInput: this.input.moveX,
          knocked: false,
          dead: false,
          inParachute: this.matchPhase === 'parachute',
          inFreefall: this.matchPhase === 'freefall',
          reloadProgress: 0,
          emote: null,
        });
      }
      return;
    }

    if (this.matchPhase === 'plane') return;

    // Enter / Exit Vehicle
    if (this.input.vehicleTogglePressed) {
      this.input.vehicleTogglePressed = false;
      if (this.activeVehicle) {
        this.activeVehicle.occupantId = null;
        this.px = this.activeVehicle.x + 2.4;
        this.pz = this.activeVehicle.z;
        this.py = groundHeightAt(this.mapId, this.px, this.pz);
        this.activeVehicle = null;
        soundEngine.stopVehicleAudio();
        if (this.playerRig) this.playerRig.root.visible = true;
        soundEngine.playUiClick(true);
      } else {
        const near = this.vehicles.find(
          (v) => !v.occupantId && !v.physics.destroyed && Math.hypot(v.x - this.px, v.z - this.pz) < 5.5,
        );
        if (near) {
          this.activeVehicle = near;
          near.occupantId = 'player';
          if (this.playerRig) this.playerRig.root.visible = false;
          soundEngine.playUiClick(true);
        }
      }
    }

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const spec = VEHICLE_SPECS[v.type];
      const onRoad = isOnRoad(this.mapId, v.physics.x, v.physics.z);
      const stepRes = stepVehicleHandling(v.physics, {
        throttle: this.input.moveY,
        steer: this.input.moveX,
        handbrake: this.input.handbrake,
        dt,
        onRoad,
        groundAt: this.sampleGroundHeight,
        worldHalfSize: this.worldSize * 0.48,
      });

      // Suspension bottom-out / landing impact damage
      if (stepRes.landingImpactSpeed > 3.6) {
        soundEngine.playVehicleSuspensionThud(stepRes.landingImpactSpeed);
        if (stepRes.landingImpactSpeed > 13.5) {
          const dropDmg = Math.round((stepRes.landingImpactSpeed - 13.5) * (v.type === 'bike' ? 6.5 : 4.2));
          v.physics.hp = Math.max(0, v.physics.hp - dropDmg);
          this.cameraShake = Math.min(0.4, stepRes.landingImpactSpeed * 0.02);
          this.spawnBurst(new THREE.Vector3(v.physics.x, v.physics.y + 0.3, v.physics.z), 0xb89f78, 6);
        }
      }

      // Building / rock obstacle collisions & impact damage
      const vr = spec.collisionRadius;
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (
          v.physics.y < c.maxY - 0.2 &&
          v.physics.x > c.minX - vr &&
          v.physics.x < c.maxX + vr &&
          v.physics.z > c.minZ - vr &&
          v.physics.z < c.maxZ + vr
        ) {
          const dxMin = Math.abs(v.physics.x - (c.minX - vr));
          const dxMax = Math.abs(v.physics.x - (c.maxX + vr));
          const dzMin = Math.abs(v.physics.z - (c.minZ - vr));
          const dzMax = Math.abs(v.physics.z - (c.maxZ + vr));
          const pen = Math.min(dxMin, dxMax, dzMin, dzMax);
          let nx = 0;
          let nz = 0;
          if (pen === dxMin) nx = -1;
          else if (pen === dxMax) nx = 1;
          else if (pen === dzMin) nz = -1;
          else nz = 1;

          const imp = resolveVehicleWallImpact(v.physics, nx, nz, pen);
          if (imp.impactSpeed > 4.2) {
            soundEngine.playVehicleImpact(imp.impactSpeed, v.type);
            this.cameraShake = Math.min(0.48, imp.impactSpeed * 0.024);
            this.spawnBurst(
              new THREE.Vector3(v.physics.x - nx * vr * 0.8, v.physics.y + 0.7, v.physics.z - nz * vr * 0.8),
              0xfbbf24,
              5,
            );
            if (imp.occupantDamage > 0) {
              this.applyDamageToPlayer(imp.occupantDamage, null, 'Vehicle Impact', {
                x: v.physics.x - nx * 3,
                z: v.physics.z - nz * 3,
              });
            }
          }
        }
      }

      // Brick cover wall collisions (vehicles smash through cover walls on high-speed impact)
      for (let i = this.coverWalls.length - 1; i >= 0; i--) {
        const cw = this.coverWalls[i];
        const dx = v.physics.x - cw.x;
        const dz = v.physics.z - cw.z;
        const dist = Math.hypot(dx, dz);
        const hitDist = vr + 1.1;
        if (dist < hitDist) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          const imp = resolveVehicleWallImpact(v.physics, nx, nz, hitDist - dist);
          if (imp.impactSpeed > 4.2) {
            soundEngine.playVehicleImpact(imp.impactSpeed, v.type);
            this.cameraShake = Math.min(0.4, imp.impactSpeed * 0.02);
            cw.hp -= imp.impactSpeed * 18;
            this.spawnBurst(new THREE.Vector3(cw.x, cw.y + 1.0, cw.z), 0xb45309, 6);
            if (cw.hp <= 0) {
              this.matchGroup.remove(cw.mesh);
              this.coverWalls.splice(i, 1);
            }
          }
        }
      }

      // Vehicle-to-Vehicle collisions
      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (other === v) continue;
        const col = resolveVehicleToVehicleImpact(v.physics, other.physics);
        if (col.collided && col.impactSpeed > 4.0) {
          soundEngine.playVehicleImpact(col.impactSpeed, v.type);
          this.cameraShake = Math.min(0.45, col.impactSpeed * 0.022);
          this.spawnBurst(
            new THREE.Vector3((v.physics.x + other.physics.x) * 0.5, v.physics.y + 0.7, (v.physics.z + other.physics.z) * 0.5),
            0xfbbf24,
            6,
          );
          if (col.impactSpeed > 15) {
            this.applyDamageToPlayer(Math.round((col.impactSpeed - 14) * 1.6), null, 'Vehicle Collision');
          }
        }
      }

      // Vehicle-to-Bot / Zombie ramming damage & ragdoll launch
      const vehSpd = Math.hypot(v.physics.vx, v.physics.vz);
      if (vehSpd > 4.6) {
        const hitR = vr + 0.75;
        for (let i = 0; i < this.bots.length; i++) {
          const b = this.bots[i];
          if (b.dead || b.state === 'plane' || (!b.isZombie && b.teamId === 0)) continue;
          const dx = b.x - v.physics.x;
          const dz = b.z - v.physics.z;
          const d = Math.hypot(dx, dz);
          if (d < hitR) {
            const ramDmg = Math.round(vehSpd * (v.type === 'jeep' ? 5.6 : v.type === 'car' ? 4.8 : 3.4));
            b.hp -= ramDmg;
            this.damageDealt += ramDmg;
            this.hitMarkerTimer = 0.2;
            v.physics.vx *= 0.88;
            v.physics.vz *= 0.88;
            v.physics.hp = Math.max(0, v.physics.hp - (v.type === 'bike' ? 14 : 6));
            soundEngine.playVehicleImpact(vehSpd, v.type);
            this.spawnBurst(new THREE.Vector3(b.x, b.y + 0.9, b.z), 0xdc2626, 6);
            // Push bot clear of bumper
            const pushX = d > 1e-3 ? dx / d : Math.sin(v.physics.yaw);
            const pushZ = d > 1e-3 ? dz / d : Math.cos(v.physics.yaw);
            b.x += pushX * (hitR - d + 0.6);
            b.z += pushZ * (hitR - d + 0.6);
            if (b.hp <= 0) {
              this.handleActorEliminated(b, this.profile.name, spec.label, false, true, {
                srcX: v.physics.x - v.physics.vx,
                srcZ: v.physics.z - v.physics.vz,
                strength: THREE.MathUtils.clamp(vehSpd / 8.5, 1.15, 2.9),
              });
            }
          }
        }
      }

      // Sync mirrored VehicleActor fields & player rig position
      v.x = v.physics.x;
      v.y = v.physics.y;
      v.z = v.physics.z;
      v.yaw = v.physics.yaw;
      v.speed = v.physics.speed;
      v.pitch = v.physics.pitch;
      v.roll = v.physics.roll;
      v.hp = v.physics.hp;

      // Destroyed vehicle explosion & eject
      if (v.physics.hp <= 0 && !v.physics.destroyed) {
        v.physics.destroyed = true;
        v.occupantId = null;
        this.activeVehicle = null;
        soundEngine.stopVehicleAudio();
        soundEngine.playExplosion(0);
        this.cameraShake = 0.55;
        this.spawnBurst(new THREE.Vector3(v.x, v.y + 0.9, v.z), 0xf97316, 20);
        v.group.traverse((obj) => {
          const m = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (m && m.color) m.color.setHex(0x1f2937);
        });
        this.px = v.x + 2.4;
        this.pz = v.z;
        this.py = groundHeightAt(this.mapId, this.px, this.pz);
        if (this.playerRig) this.playerRig.root.visible = true;
        this.applyDamageToPlayer(35, null, 'Vehicle Explosion');
        this.callbacks.onToast(`${spec.label} Destroyed!`);
        return;
      }

      // Continuous Engine RPM & Tire Skid Audio
      const surface = surfaceTypeAt(this.mapId, v.x, v.z);
      soundEngine.updateVehicleAudio(v.type, v.physics.rpmNorm, this.input.moveY, v.physics.skidIntensity, surface);

      this.px = v.x;
      this.py = v.y + (v.type === 'bike' ? 1.15 : 1.35);
      this.pz = v.z;
      this.yaw = v.yaw + Math.PI;
      if (this.input.hornPressed) {
        this.input.hornPressed = false;
        soundEngine.playVehicleHorn();
      }
      return;
    }

    // Stance toggles
    if (this.input.crouchToggle) {
      this.input.crouchToggle = false;
      this.stance = this.stance === 'crouch' ? 'stand' : 'crouch';
    }
    if (this.input.proneToggle) {
      this.input.proneToggle = false;
      this.stance = this.stance === 'prone' ? 'stand' : 'prone';
    }

    // Ground / Swimming check
    const gHeight = groundHeightAt(this.mapId, this.px, this.pz);
    const inWater = gHeight <= WATER_LEVEL + 0.15;
    if (inWater && this.stance !== 'swim') this.stance = 'swim';
    else if (!inWater && this.stance === 'swim') this.stance = 'stand';

    // Horizontal locomotion with realistic momentum, inertia & terrain slope friction
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const moveMag = Math.min(1, Math.hypot(this.input.moveX, this.input.moveY));
    const isSprinting = (this.input.sprint || this.input.autoSprint) && this.input.moveY > 0.25 && this.stance === 'stand' && !this.isAds;
    const baseSpeed =
      this.stance === 'prone'
        ? 3.1
        : this.stance === 'crouch'
        ? 4.9
        : this.stance === 'swim'
        ? 4.4
        : isSprinting
        ? 10.6
        : 7.0;

    if (isSprinting && moveMag > 0.1) this.stamina = Math.max(0, this.stamina - dt * 10);
    else this.stamina = Math.min(100, this.stamina + dt * 16);

    if (this.recoilShoutTimer > 0) this.recoilShoutTimer = Math.max(0, this.recoilShoutTimer - dt);
    if ((isSprinting && moveMag > 0.45 && this.grounded) || this.stamina < 32) {
      this.sprintBreathTimer -= dt;
      if (this.sprintBreathTimer <= 0) {
        this.sprintBreathTimer = this.stamina < 30 ? 0.65 : 0.92;
        soundEngine.playCombatExertion(
          'sprint_breath',
          this.stamina < 30 ? 0.78 : 0.48,
          'player',
        );
      }
    } else {
      this.sprintBreathTimer = Math.min(this.sprintBreathTimer, 0.25);
    }

    const targetVx = (fwdX * this.input.moveY + rightX * this.input.moveX) * baseSpeed;
    const targetVz = (fwdZ * this.input.moveY + rightZ * this.input.moveX) * baseSpeed;
    const accelRate = this.grounded ? (this.stance === 'swim' ? 7 : 15) : 4.5;
    this.pVx = THREE.MathUtils.damp(this.pVx, targetVx, accelRate, dt);
    this.pVz = THREE.MathUtils.damp(this.pVz, targetVz, accelRate, dt);

    // Subtle uphill friction / downhill momentum
    const aheadGround = groundHeightAt(this.mapId, this.px + this.pVx * 0.15, this.pz + this.pVz * 0.15);
    const slopeGrad = (aheadGround - gHeight) / Math.max(0.25, Math.hypot(this.pVx, this.pVz) * 0.15);
    const slopeFactor = slopeGrad > 0.18 ? Math.max(0.62, 1 - (slopeGrad - 0.18) * 0.65) : 1.0;

    this.pHorizSpeed = Math.hypot(this.pVx, this.pVz) * slopeFactor;
    let nextX = this.px + this.pVx * slopeFactor * dt;
    let nextZ = this.pz + this.pVz * slopeFactor * dt;
    const half = this.worldSize * 0.48;
    nextX = THREE.MathUtils.clamp(nextX, -half, half);
    nextZ = THREE.MathUtils.clamp(nextZ, -half, half);

    // Building & cover wall collision push-out
    const pr = 0.45;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (this.py < c.maxY - 0.3 && nextX > c.minX - pr && nextX < c.maxX + pr && nextZ > c.minZ - pr && nextZ < c.maxZ + pr) {
        const dxMin = Math.abs(nextX - (c.minX - pr));
        const dxMax = Math.abs(nextX - (c.maxX + pr));
        const dzMin = Math.abs(nextZ - (c.minZ - pr));
        const dzMax = Math.abs(nextZ - (c.maxZ + pr));
        const m = Math.min(dxMin, dxMax, dzMin, dzMax);
        if (m === dxMin) {
          nextX = c.minX - pr;
          this.pVx = 0;
        } else if (m === dxMax) {
          nextX = c.maxX + pr;
          this.pVx = 0;
        } else if (m === dzMin) {
          nextZ = c.minZ - pr;
          this.pVz = 0;
        } else {
          nextZ = c.maxZ + pr;
          this.pVz = 0;
        }
      }
    }

    this.px = nextX;
    this.pz = nextZ;

    // Jump & gravity with realistic landing compression
    const wasGrounded = this.grounded;
    if (this.input.jumpPressed) {
      this.input.jumpPressed = false;
      if (this.grounded) {
        this.vy = 7.4;
        this.grounded = false;
        this.stance = 'stand';
        soundEngine.vibrate(8);
        soundEngine.playCombatExertion('jump_effort', 0.65, 'player');
      }
    }
    this.vy -= 20 * dt;
    const preLandVy = this.vy;
    this.py += this.vy * dt;
    const newGround = Math.max(WATER_LEVEL - 0.5, groundHeightAt(this.mapId, this.px, this.pz));
    if (this.py <= newGround) {
      this.py = newGround;
      this.vy = 0;
      this.grounded = true;
      if (!wasGrounded && preLandVy < -4.5) {
        this.playerAnimController?.triggerLanding(-preLandVy);
        this.cameraDipY = Math.min(0.28, (-preLandVy - 4.2) * 0.02);
        this.spawnBurst(new THREE.Vector3(this.px, this.py + 0.08, this.pz), 0xb89f78, 5);
        if (preLandVy < -6.5) {
          soundEngine.playLandingImpact(false);
          soundEngine.playCombatExertion('landing_grunt', Math.min(1, (-preLandVy - 5) / 8), 'player');
        }
      }
    }

    // Footsteps & head-bob accumulation
    if (this.grounded && this.pHorizSpeed > 0.6) {
      this.headBobPhase += dt * (isSprinting ? 13 : 8.8) * Math.min(1.2, this.pHorizSpeed / 7);
      this.stepDistAccum += this.pHorizSpeed * dt;
      if (this.stepDistAccum > 2.2) {
        this.stepDistAccum = 0;
        soundEngine.playFootstep(surfaceTypeAt(this.mapId, this.px, this.pz));
      }
    }

    // Build instant Brick Cover Wall
    if (this.input.buildWallPressed) {
      this.input.buildWallPressed = false;
      if (this.wallKits > 0) {
        this.wallKits -= 1;
        const wx = this.px + fwdX * 2.8;
        const wz = this.pz + fwdZ * 2.8;
        const wy = groundHeightAt(this.mapId, wx, wz);
        const wallMesh = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 2.3, 0.45),
          new THREE.MeshStandardMaterial({ map: this.brickTex, roughness: 0.85 }),
        );
        wallMesh.position.set(wx, wy + 1.15, wz);
        wallMesh.rotation.y = this.yaw;
        wallMesh.castShadow = true;
        wallMesh.receiveShadow = true;
        this.matchGroup.add(wallMesh);
        this.coverWalls.push({
          id: `wall_${Date.now()}_${Math.random()}`,
          mesh: wallMesh,
          x: wx,
          y: wy,
          z: wz,
          yaw: this.yaw,
          hp: 240,
          maxHp: 240,
        });
        soundEngine.playUiConfirm();
        this.callbacks.onToast('Cover Wall Deployed');
      } else {
        this.callbacks.onToast('No Cover Wall Kits Remaining');
      }
    }

    // Heal
    if (this.input.healPressed) {
      this.input.healPressed = false;
      if (this.healTimer <= 0 && this.hp < this.maxHp) {
        if (this.medkits > 0) {
          this.medkits -= 1;
          this.healDuration = 2.0;
          this.healTimer = 2.0;
          this.callbacks.onToast('Applying Medkit...');
        } else if (this.bandages > 0) {
          this.bandages -= 1;
          this.healDuration = 1.0;
          this.healTimer = 1.0;
          this.callbacks.onToast('Applying Bandage...');
        } else if (this.energies > 0) {
          this.energies -= 1;
          this.energy = Math.min(100, this.energy + 60);
          this.callbacks.onToast('Energy Boost Active');
        }
      }
    }
    if (this.healTimer > 0) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        this.hp = Math.min(this.maxHp, this.hp + (this.healDuration > 1.5 ? 75 : 25));
      }
    }

    // Ballistic Parabolic Throwable Launch
    if (this.input.throwPressed) {
      this.input.throwPressed = false;
      if (this.throwables[this.activeThrowable] > 0) {
        this.throwables[this.activeThrowable] -= 1;
        this.launchThrowable(this.activeThrowable);
      }
    }

    // Reload & Fire
    this.isAds = this.input.ads && this.activeSlot !== 2;
    const activeInst = this.slots[this.activeSlot];
    if (this.input.reloadPressed) {
      this.input.reloadPressed = false;
      if (activeInst && activeInst.weaponId !== 'fists') {
        const spec = WEAPONS[activeInst.weaponId];
        if (activeInst.ammoInMag < spec.magSize && activeInst.reserveAmmo > 0 && this.reloadTimer <= 0) {
          this.reloadDuration = spec.reloadTimeSec;
          this.reloadTimer = spec.reloadTimeSec;
          soundEngine.playReload();
        }
      }
    }
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0 && activeInst) {
        const spec = WEAPONS[activeInst.weaponId];
        const needed = spec.magSize - activeInst.ammoInMag;
        const take = Math.min(needed, activeInst.reserveAmmo);
        activeInst.ammoInMag += take;
        activeInst.reserveAmmo -= take;
      }
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.input.firing && this.fireCooldown <= 0 && this.reloadTimer <= 0) {
      this.firePlayerWeapon();
    }

    // Interact: quick pickup or revive knocked squad mate
    if (this.input.interactPressed) {
      this.input.interactPressed = false;
      const knockedAlly = this.bots.find((b) => b.teamId === 0 && b.knocked && !b.dead && Math.hypot(b.x - this.px, b.z - this.pz) < 4);
      if (knockedAlly) {
        knockedAlly.knocked = false;
        knockedAlly.hp = 60;
        this.callbacks.onToast(`Revived ${knockedAlly.name}!`);
      } else {
        const nearLoot = this.lootItems.find((l) => !l.collected && Math.hypot(l.x - this.px, l.z - this.pz) < 3.6);
        if (nearLoot) this.collectLootItem(nearLoot.id);
      }
    }

    // Update Articulated Soldier Rig & Equipment
    if (this.playerRig) {
      this.syncRigGear(this.playerRig, this.armorLv, this.helmetLv, this.backpackLv);
      if (this.playerRig.slungRifleGroup) {
        this.playerRig.slungRifleGroup.visible = this.activeSlot === 2;
      }
      this.playerRig.root.visible = !this.isFirstPerson;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.yaw + Math.PI;
      const isExerting =
        isSprinting ||
        !this.grounded ||
        this.stance === 'swim' ||
        this.stamina < 35 ||
        this.playerMotion.punchTimer > 0;
      this.playerAnimController?.update({
        dt,
        time: this.matchElapsed,
        speed: this.pHorizSpeed,
        vy: this.vy,
        grounded: this.grounded,
        stance: this.stance,
        isSprinting,
        isAds: this.isAds,
        hasWeapon: this.activeSlot !== 2,
        pitch: this.pitch,
        strafeInput: this.input.moveX,
        knocked: false,
        dead: false,
        inParachute: false,
        inFreefall: false,
        reloadProgress: this.reloadTimer > 0 ? 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration) : 0,
        emote: this.activeEmote,
        pain: this.playerPainTimer > 0,
        isFiring: this.muzzleFlashTimer > 0 || this.fireCooldown > 0.04,
        isExerting,
        isVictory: this.activeEmote === 'Wave' || this.activeEmote === 'Flex',
        worldX: this.px,
        worldY: this.py,
        worldZ: this.pz,
        rootYaw: this.yaw + Math.PI,
        terrainHeightAt: this.sampleGroundHeight,
        terrainNormalAt: this.sampleGroundNormal,
      });
    }
  }

  private launchThrowable(kind: ThrowableId) {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const color = kind === 'frag' ? 0x3f6212 : kind === 'smoke' ? 0x94a3b8 : 0xfef08a;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.4 }),
    );
    mesh.scale.set(0.9, 1.25, 0.9);
    mesh.castShadow = true;
    const sx = this.px + fwdX * 0.8;
    const sy = this.py + 1.55;
    const sz = this.pz + fwdZ * 0.8;
    mesh.position.set(sx, sy, sz);
    this.matchGroup.add(mesh);

    const speed = 18;
    this.activeThrowables.push({
      kind,
      mesh,
      x: sx,
      y: sy,
      z: sz,
      vx: fwdX * speed,
      vy: 7.2 + Math.sin(this.pitch) * 10,
      vz: fwdZ * speed,
      fuse: 1.55,
    });
    soundEngine.playUiClick(true);
  }

  private raycastWorldObstacle(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): { dist: number; surface: 'wall' | 'terrain' } | null {
    let bestDist = maxDist;
    let surface: 'wall' | 'terrain' | null = null;

    // Fast slab AABB intersection against buildings, boulders, bunkers & wrecks
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const tx1 = (c.minX - ox) * invX;
      const tx2 = (c.maxX - ox) * invX;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (-10 - oy) * invY;
      const ty2 = (c.maxY - oy) * invY;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (c.minZ - oz) * invZ;
      const tz2 = (c.maxZ - oz) * invZ;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.25, tmin) && tmin < bestDist) {
        bestDist = tmin;
        surface = 'wall';
      }
    }

    // Terrain height raymarch up to bestDist
    const step = 3.0;
    for (let t = step; t <= bestDist; t += step) {
      const rx = ox + dx * t;
      const ry = oy + dy * t;
      const rz = oz + dz * t;
      const gy = groundHeightAt(this.mapId, rx, rz);
      if (ry <= gy) {
        // Refine hit distance with 2 bisection steps
        let lo = t - step;
        let hi = t;
        for (let b = 0; b < 2; b++) {
          const mid = (lo + hi) * 0.5;
          const mgy = groundHeightAt(this.mapId, ox + dx * mid, oz + dz * mid);
          if (oy + dy * mid <= mgy) hi = mid;
          else lo = mid;
        }
        bestDist = hi;
        surface = 'terrain';
        break;
      }
    }

    return surface ? { dist: bestDist, surface } : null;
  }

  private firePlayerWeapon() {
    const inst = this.slots[this.activeSlot];
    if (!inst) return;
    const spec = WEAPONS[inst.weaponId];

    // Compute exact world-space muzzle tip from the active weapon model
    if (inst.weaponId !== 'fists') {
      if (this.isFirstPerson && this.fpWeaponMesh && this.fpRigGroup.visible) {
        this.camera.updateMatrixWorld(true);
        _v1.copy(getWeaponMuzzleOffset(inst.weaponId)).applyMatrix4(this.fpWeaponMesh.matrixWorld);
      } else if (this.playerRig?.weaponMesh) {
        this.playerRig.root.updateMatrixWorld(true);
        _v1.copy(getWeaponMuzzleOffset(inst.weaponId)).applyMatrix4(this.playerRig.weaponMesh.matrixWorld);
      } else {
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        _v1.set(this.px + fwdX * 0.9, this.py + 1.38, this.pz + fwdZ * 0.9);
      }
    }

    if (inst.weaponId !== 'fists') {
      if (inst.ammoInMag <= 0) {
        if (inst.reserveAmmo > 0) {
          this.reloadDuration = spec.reloadTimeSec;
          this.reloadTimer = spec.reloadTimeSec;
          soundEngine.playReload();
        }
        return;
      }
      inst.ammoInMag -= 1;
      this.playerAnimController?.triggerRecoil(Math.min(1, spec.recoil * 0.14));
      if (this.recoilShoutTimer <= 0 && (spec.recoil >= 4 || this.recoilSpread >= 2.2)) {
        this.recoilShoutTimer = 0.72;
        soundEngine.playCombatExertion('recoil_shout', Math.min(0.9, spec.recoil * 0.12), 'player');
      }
      this.cameraShake = Math.min(0.14, this.cameraShake + spec.recoil * 0.012);
      this.muzzleFlashTimer = 0.055;
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      if (this.muzzleFlashMesh && this.muzzleLight) {
        this.muzzleFlashMesh.position.copy(_v1);
        this.muzzleFlashMesh.scale.setScalar(this.isFirstPerson ? 0.36 : 0.82);
        this.muzzleFlashMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        this.muzzleFlashMesh.visible = true;
        this.muzzleLight.position.copy(_v1);
        this.muzzleLight.intensity = 4.5;
      }
      // Brass shell casing ejection
      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.055, 6),
        new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.9, roughness: 0.25 }),
      );
      casing.position.set(this.px + rightX * 0.35, this.py + 1.35, this.pz + rightZ * 0.35);
      this.matchGroup.add(casing);
      this.particles.push({
        mesh: casing,
        vx: rightX * (2.6 + Math.random() * 1.4) + (Math.random() - 0.5),
        vy: 2.5 + Math.random() * 1.2,
        vz: rightZ * (2.6 + Math.random() * 1.4) + (Math.random() - 0.5),
        life: 0.85,
        maxLife: 0.85,
        rotSpeed: 18,
        bounceGround: true,
      });
    } else {
      this.playerAnimController?.triggerMelee();
      soundEngine.playCombatExertion('melee_grunt', 0.88, 'player');
    }

    this.fireCooldown = spec.fireRateMs / 1000;
    this.recoilKick += spec.recoil * 0.015;
    this.recoilSpread = Math.min(8, this.recoilSpread + spec.recoil * 0.7);
    this.pitch = THREE.MathUtils.clamp(this.pitch + spec.recoil * 0.008, -1.22, 1.05);
    soundEngine.playGunshot(inst.weaponId, 0);

    // Ray from camera center
    _rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_rayDir);

    for (let p = 0; p < spec.pellets; p++) {
      const spreadRad = THREE.MathUtils.degToRad((spec.spreadDeg + this.recoilSpread) * (this.isAds ? 0.32 : 1));
      const dx = (Math.random() - 0.5) * spreadRad;
      const dy = (Math.random() - 0.5) * spreadRad;
      _v2.copy(_rayDir);
      _v2.x += dx;
      _v2.y += dy;
      _v2.normalize();

      let bestDist = spec.range;
      let hitSurface: 'wall' | 'terrain' | null = null;
      let hitBot: BotActor | null = null;
      let hitHead = false;
      let hitWall: CoverWallActor | null = null;

      // Check solid world buildings, rocks & terrain
      const worldHit = this.raycastWorldObstacle(
        _rayOrigin.x,
        _rayOrigin.y,
        _rayOrigin.z,
        _v2.x,
        _v2.y,
        _v2.z,
        bestDist,
      );
      if (worldHit) {
        bestDist = worldHit.dist;
        hitSurface = worldHit.surface;
      }

      // Check deployable Cover Walls
      for (const w of this.coverWalls) {
        _v3.set(w.x, w.y + 1.15, w.z).sub(_rayOrigin);
        const proj = _v3.dot(_v2);
        if (proj > 0 && proj < bestDist) {
          const perpSq = _v3.lengthSq() - proj * proj;
          if (perpSq < 2.2) {
            bestDist = proj;
            hitWall = w;
            hitSurface = null;
          }
        }
      }

      // Check Bots
      const minBotRayDist = this.isFirstPerson ? 0.35 : 1.0;
      for (const b of this.bots) {
        if (b.dead || b.teamId === 0 || b.state === 'plane') continue;
        _v3.set(b.x, b.y + 1.05, b.z).sub(_rayOrigin);
        const proj = _v3.dot(_v2);
        if (proj > minBotRayDist && proj < bestDist) {
          _v1.copy(_rayOrigin).addScaledVector(_v2, proj);
          const horizErr = Math.hypot(_v1.x - b.x, _v1.z - b.z);
          const vertErr = _v1.y - b.y;
          if (horizErr < 0.72 && vertErr >= 0 && vertErr <= 2.05) {
            bestDist = proj;
            hitBot = b;
            hitWall = null;
            hitSurface = null;
            hitHead = vertErr >= 1.48;
          }
        }
      }

      // Recompute muzzle origin in _v1 (since bot test overwrote _v1) and draw visual bullet tracer
      if (inst.weaponId !== 'fists') {
        if (this.isFirstPerson && this.fpWeaponMesh && this.fpRigGroup.visible) {
          _v1.copy(getWeaponMuzzleOffset(inst.weaponId)).applyMatrix4(this.fpWeaponMesh.matrixWorld);
        } else if (this.playerRig?.weaponMesh) {
          _v1.copy(getWeaponMuzzleOffset(inst.weaponId)).applyMatrix4(this.playerRig.weaponMesh.matrixWorld);
        } else {
          _v1.set(this.px, this.py + 1.4, this.pz);
        }
        _v3.copy(_rayOrigin).addScaledVector(_v2, bestDist);
        this.spawnTracer(_v1, _v3);
      }

      if (hitWall) {
        hitWall.hp -= spec.damage;
        this.spawnBurst(_rayOrigin.clone().addScaledVector(_v2, bestDist), 0xb45309, 4);
        if (hitWall.hp <= 0) {
          this.matchGroup.remove(hitWall.mesh);
          this.coverWalls = this.coverWalls.filter((cw) => cw.id !== hitWall!.id);
        }
      } else if (hitBot) {
        const dmg = computeWeaponDamage({
          weaponId: inst.weaponId,
          distance: bestDist,
          isHeadshot: hitHead,
          armorLv: hitBot.armorLv,
          helmetLv: hitBot.helmetLv,
        });
        this.damageDealt += dmg.hpDamage;
        hitBot.hp -= dmg.hpDamage;
        this.hitMarkerTimer = 0.22;
        if (hitHead) this.headshotMarkerTimer = 0.3;
        soundEngine.playHitMarker(hitHead);
        this.spawnBurst(_rayOrigin.clone().addScaledVector(_v2, bestDist), 0xdc2626, 5);

        if (hitBot.hp <= 0) {
          const hitStrength = spec.category === 'shotgun' || spec.category === 'sniper' ? 1.75 : 1.1;
          this.handleActorEliminated(hitBot, this.profile.name, spec.name, hitHead, true, {
            srcX: this.px,
            srcZ: this.pz,
            strength: hitStrength,
          });
        } else {
          hitBot.painTimer = 0.45;
          if (bestDist < 42) {
            soundEngine.playCombatExertion('pain_grunt', hitHead ? 0.95 : 0.72, hitBot.id, bestDist);
          }
        }
      } else if (hitSurface && inst.weaponId !== 'fists') {
        const impactColor = hitSurface === 'wall' ? 0xfbbf24 : 0xc2a878;
        this.spawnBurst(_rayOrigin.clone().addScaledVector(_v2, bestDist), impactColor, 3);
      }
    }
  }

  private detonateThrowable(kind: ThrowableId, x: number, y: number, z: number) {
    soundEngine.playExplosion(Math.hypot(x - this.px, z - this.pz));
    if (kind === 'frag') {
      this.spawnBurst(new THREE.Vector3(x, y + 0.5, z), 0xf97316, 18);
      for (const b of this.bots) {
        if (b.dead || b.teamId === 0) continue;
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < 11) {
          const dmg = Math.round((1 - d / 11) * 95);
          b.hp -= dmg;
          this.damageDealt += dmg;
          if (b.hp <= 0) {
            this.handleActorEliminated(b, this.profile.name, 'Frag Grenade', false, true, {
              srcX: x,
              srcZ: z,
              strength: 2.4,
            });
          }
        }
      }
    } else if (kind === 'smoke') {
      this.spawnBurst(new THREE.Vector3(x, y + 1.2, z), 0xcbd5e1, 22);
    } else {
      this.spawnBurst(new THREE.Vector3(x, y + 1.2, z), 0xfef08a, 14);
    }
  }

  private handleActorEliminated(
    victim: BotActor,
    killerName: string,
    weaponName: string,
    isHeadshot: boolean,
    killerIsPlayer: boolean,
    impact?: { srcX: number; srcZ: number; strength?: number },
  ) {
    if (victim.dead) return;

    if (this.ruleType === 'training') {
      victim.hp = victim.maxHp;
      this.callbacks.onToast(`${victim.name} Hit! (${isHeadshot ? 'HEADSHOT' : 'BODY'})`);
      return;
    }

    // DBNO Knocked state in Duo / Squad BR when squadmates are still alive
    const isTeamBR = this.queueMode !== 'solo' && (this.ruleType === 'unranked' || this.ruleType === 'ranked');
    const hasLivingMate =
      isTeamBR &&
      !victim.knocked &&
      !victim.isZombie &&
      (victim.teamId === 0 || this.bots.some((m) => m.id !== victim.id && m.teamId === victim.teamId && !m.dead && !m.knocked));

    if (hasLivingMate) {
      victim.knocked = true;
      victim.hp = 45;
      if (killerIsPlayer) {
        this.callbacks.onToast(`KNOCKED DOWN · ${victim.name}`);
      }
      this.callbacks.onKillFeed({
        id: `kf_${Date.now()}_${Math.random()}`,
        killer: killerName,
        victim: victim.name,
        weaponName,
        isHeadshot,
        isKnock: true,
        timestamp: Date.now(),
        killerIsPlayerOrSquad: killerIsPlayer,
        victimIsPlayerOrSquad: victim.teamId === 0,
      });
      return;
    }

    victim.dead = true;
    victim.knocked = false;
    victim.ragdollTimer = 2.4;
    victim.deathCrateSpawned = false;

    const impDirX = impact ? victim.x - impact.srcX : -Math.sin(victim.yaw);
    const impDirZ = impact ? victim.z - impact.srcZ : -Math.cos(victim.yaw);
    victim.animController.triggerDeathRagdoll(
      impDirX,
      impDirZ,
      impact?.strength ?? (isHeadshot ? 1.45 : 0.85),
      isHeadshot,
    );

    if (killerIsPlayer) {
      this.kills += 1;
      this.squadKills += 1;
      soundEngine.playKillPing();
      this.callbacks.onToast(isHeadshot ? `HEADSHOT ELIMINATION · ${victim.name}` : `Eliminated ${victim.name}`);
    }

    if (this.ruleType === 'tdm') {
      if (victim.teamId === 1) this.tdmScoreBlue += 1;
      else this.tdmScoreRed += 1;
      // Respawn TDM bot after brief delay
      setTimeout(() => {
        if (this.destroyed || this.matchPhase === 'ended') return;
        victim.dead = false;
        victim.ragdollTimer = 0;
        victim.motion.ragdoll = null;
        victim.rig.pelvis.position.set(0, 0.93, 0);
        victim.rig.pelvis.rotation.set(0, 0, 0);
        victim.hp = victim.maxHp;
        victim.x = victim.teamId === 0 ? -65 : -15;
        victim.z = -45 + (Math.random() - 0.5) * 18;
        victim.y = groundHeightAt(this.mapId, victim.x, victim.z);
        victim.rig.root.visible = true;
      }, 2800);
    }

    this.callbacks.onKillFeed({
      id: `kf_${Date.now()}_${Math.random()}`,
      killer: killerName,
      victim: victim.name,
      weaponName,
      isHeadshot,
      isKnock: false,
      timestamp: Date.now(),
      killerIsPlayerOrSquad: killerIsPlayer,
      victimIsPlayerOrSquad: victim.teamId === 0,
    });
  }

  private applyDamageToPlayer(
    amount: number,
    attacker: BotActor | null,
    sourceName: string,
    sourcePos?: { x: number; z: number },
  ) {
    if (this.matchPhase !== 'combat' && this.ruleType !== 'tdm' && this.ruleType !== 'zombies') return;
    if (this.hp <= 0) return;

    const mitigation = this.armorLv === 3 ? 0.45 : this.armorLv === 2 ? 0.32 : this.armorLv === 1 ? 0.18 : 0;
    const finalDmg = attacker ? amount * (1 - mitigation) : amount;
    this.hp = Math.max(0, this.hp - finalDmg);
    if (finalDmg > 0.5) {
      this.playerPainTimer = Math.max(this.playerPainTimer, attacker ? 0.68 : 0.35);
      if (attacker || finalDmg >= 6) {
        soundEngine.playCombatExertion(
          'pain_grunt',
          THREE.MathUtils.clamp(finalDmg / 22, 0.45, 1.0),
          'player',
        );
      }
    }

    const hitSrcX = attacker ? attacker.x : sourcePos?.x;
    const hitSrcZ = attacker ? attacker.z : sourcePos?.z;
    if (hitSrcX !== undefined && hitSrcZ !== undefined) {
      const hitIntensity = THREE.MathUtils.clamp(finalDmg / 24, 0.38, 1);
      const maxTimer = 1.35;
      const attackerId = attacker ? attacker.id : null;
      const existing = attackerId
        ? this.damageHits.find((h) => h.attackerId === attackerId && h.timer > maxTimer - 0.35)
        : undefined;

      if (existing) {
        existing.srcX = hitSrcX;
        existing.srcZ = hitSrcZ;
        existing.timer = maxTimer;
        existing.intensity = Math.min(1, Math.max(existing.intensity, hitIntensity) + 0.15);
      } else {
        this.damageHits.unshift({
          id: `dmg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          attackerId,
          srcX: hitSrcX,
          srcZ: hitSrcZ,
          timer: maxTimer,
          maxTimer,
          intensity: hitIntensity,
        });
        if (this.damageHits.length > 5) {
          this.damageHits.length = 5;
        }
      }
      soundEngine.playDamageImpact();
    }

    if (this.hp <= 0) {
      if (this.ruleType === 'tdm' || this.ruleType === 'training') {
        this.hp = 100;
        this.px = -65;
        this.pz = -45;
        this.py = groundHeightAt(this.mapId, this.px, this.pz);
        if (this.ruleType === 'tdm') this.tdmScoreRed += 1;
        this.callbacks.onToast(`Eliminated by ${sourceName} — Respawning!`);
        return;
      }
      if (this.matchPhase !== 'killcam') {
        const killer = attacker ?? this.bots.find((b) => b.teamId !== 0 && !b.dead) ?? null;
        this.lastAttackerId = killer?.id || null;
        this.matchPhase = 'killcam';
        this.killCamTimer = 3.5;
        this.callbacks.onToast(`Eliminated by ${sourceName} — Kill Cam Replay`);
        this.playerAnimController?.triggerDeathRagdoll(
          hitSrcX !== undefined ? this.px - hitSrcX : 0,
          hitSrcZ !== undefined ? this.pz - hitSrcZ : -1,
          attacker ? 1.25 : 0.7,
          false,
        );
        return;
      }
      this.finishMatch(false);
    }
  }

  // ==================== BOTS AI & LOD ====================
  private updateBots(dt: number) {
    const diffMult = this.settings.difficulty === 'hard' ? 1.35 : this.settings.difficulty === 'easy' ? 0.65 : 1.0;

    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      // Ragdoll death collapse & death crate drop
      if (b.dead) {
        if (b.ragdollTimer > 0) {
          b.ragdollTimer -= dt;
          b.animController.update({
            dt,
            time: this.matchElapsed,
            speed: 0,
            vy: 0,
            grounded: true,
            stance: 'stand',
            isSprinting: false,
            isAds: false,
            hasWeapon: false,
            pitch: 0,
            strafeInput: 0,
            knocked: false,
            dead: true,
            inParachute: false,
            inFreefall: false,
            reloadProgress: 0,
            emote: null,
            worldX: b.x,
            worldY: b.y,
            worldZ: b.z,
            rootYaw: b.yaw,
            terrainHeightAt: this.sampleGroundHeight,
            terrainNormalAt: this.sampleGroundNormal,
          });
          if (b.ragdollTimer <= 0) {
            b.rig.root.visible = false;
            if (!b.deathCrateSpawned && this.ruleType !== 'tdm' && !b.isZombie) {
              b.deathCrateSpawned = true;
              const crateX = b.motion.ragdoll ? b.motion.ragdoll.x : b.x;
              const crateZ = b.motion.ragdoll ? b.motion.ragdoll.z : b.z;
              const crateY = groundHeightAt(this.mapId, crateX, crateZ);
              const crate = createDeathCrateMesh();
              crate.position.set(crateX, crateY, crateZ);
              crate.rotation.y = b.yaw;
              this.matchGroup.add(crate);
            }
          }
        }
        continue;
      }
      if (b.state === 'plane') continue;
      if (b.firingFlashTimer > 0) b.firingFlashTimer = Math.max(0, b.firingFlashTimer - dt);
      if (b.painTimer > 0) b.painTimer = Math.max(0, b.painTimer - dt);

      if (b.state === 'chute') {
        const dx = b.targetX - b.x;
        const dz = b.targetZ - b.z;
        const d = Math.hypot(dx, dz) || 1;
        b.x += (dx / d) * 14 * dt;
        b.z += (dz / d) * 14 * dt;
        b.y -= 11 * dt;
        const gy = groundHeightAt(this.mapId, b.x, b.z);
        if (b.y <= gy) {
          b.y = gy;
          b.state = 'roam';
          b.rig.parachuteGroup.visible = false;
          b.animController.triggerLanding(10);
        }
        b.rig.root.position.set(b.x, b.y, b.z);
        b.rig.root.rotation.y = Math.atan2(dx, dz);
        b.animController.update({
          dt,
          time: this.matchElapsed,
          speed: 14,
          vy: -11,
          grounded: false,
          stance: 'stand',
          isSprinting: false,
          isAds: false,
          hasWeapon: b.weaponId !== 'fists',
          pitch: 0,
          strafeInput: 0,
          knocked: false,
          dead: false,
          inParachute: true,
          inFreefall: false,
          reloadProgress: 0,
          emote: null,
        });
        continue;
      }

      // DBNO Knocked bot bleed-out & crawl toward teammates
      if (b.knocked) {
        b.hp -= 2.4 * dt;
        if (b.hp <= 0) {
          this.handleActorEliminated(b, 'Bleed Out', 'Knocked Out', false, false);
          continue;
        }
        const mate =
          b.teamId === 0
            ? { x: this.px, z: this.pz }
            : this.bots.find((m) => m.id !== b.id && m.teamId === b.teamId && !m.dead && !m.knocked);
        const tx = mate ? mate.x : b.targetX;
        const tz = mate ? mate.z : b.targetZ;
        const dx = tx - b.x;
        const dz = tz - b.z;
        const dist = Math.hypot(dx, dz) || 1;
        const crawlSpd = dist > 2.2 ? 1.55 : 0;
        if (crawlSpd > 0) {
          b.x += (dx / dist) * crawlSpd * dt;
          b.z += (dz / dist) * crawlSpd * dt;
          b.yaw = Math.atan2(dx, dz);
        }
        b.y = Math.max(WATER_LEVEL, groundHeightAt(this.mapId, b.x, b.z));
        b.rig.root.position.set(b.x, b.y, b.z);
        b.rig.root.rotation.y = b.yaw;
        b.animController.update({
          dt,
          time: this.matchElapsed,
          speed: crawlSpd,
          vy: 0,
          grounded: true,
          stance: 'crawl',
          isSprinting: false,
          isAds: false,
          hasWeapon: false,
          pitch: 0,
          strafeInput: 0,
          knocked: true,
          dead: false,
          inParachute: false,
          inFreefall: false,
          reloadProgress: 0,
          emote: null,
        });
        continue;
      }

      const distToPlayer = Math.hypot(b.x - this.px, b.z - this.pz);
      // AI LOD: far bots think less often
      b.aiThinkTimer -= dt;
      if (b.aiThinkTimer <= 0) {
        b.aiThinkTimer = distToPlayer > 140 ? 0.55 : 0.18;

        if (b.isZombie) {
          b.targetX = this.px;
          b.targetZ = this.pz;
          b.targetActorId = 'player';
        } else if (b.teamId === 0) {
          // Squad teammate follows player & fights nearby hostiles
          let nearestEnemy: BotActor | null = null;
          let bestD = 55;
          for (const other of this.bots) {
            if (!other.dead && other.teamId !== 0) {
              const od = Math.hypot(other.x - b.x, other.z - b.z);
              if (od < bestD) {
                bestD = od;
                nearestEnemy = other;
              }
            }
          }
          if (nearestEnemy) {
            b.state = 'combat';
            b.targetActorId = nearestEnemy.id;
            b.targetX = nearestEnemy.x;
            b.targetZ = nearestEnemy.z;
          } else {
            b.state = 'roam';
            b.targetActorId = null;
            b.targetX = this.px + (b.badgeNumber || 2) * 3.5;
            b.targetZ = this.pz + 4;
          }
        } else {
          // Hostile BR / TDM bot
          let nearestDist = 68;
          let targetId: string | null = null;
          let tx = b.targetX;
          let tz = b.targetZ;

          if (this.matchPhase === 'combat' && distToPlayer < nearestDist && this.ruleType !== 'training') {
            nearestDist = distToPlayer;
            targetId = 'player';
            tx = this.px;
            tz = this.pz;
          }

          if (this.matchPhase === 'combat') {
            for (let j = 0; j < this.bots.length; j += 2) {
              const other = this.bots[j];
              if (other.dead || other.teamId === b.teamId || other.state === 'plane') continue;
              const d = Math.hypot(other.x - b.x, other.z - b.z);
              if (d < nearestDist) {
                nearestDist = d;
                targetId = other.id;
                tx = other.x;
                tz = other.z;
              }
            }
          }

          if (targetId) {
            b.state = 'combat';
            b.targetActorId = targetId;
            b.targetX = tx;
            b.targetZ = tz;
          } else {
            b.state = 'roam';
            b.targetActorId = null;
            // Move inside Safe Zone
            if (!isInsideSafeZone(b.x, b.z, this.safeZone)) {
              b.targetX = this.safeZone.currentX + (Math.random() - 0.5) * 40;
              b.targetZ = this.safeZone.currentZ + (Math.random() - 0.5) * 40;
            } else if (Math.hypot(b.targetX - b.x, b.targetZ - b.z) < 5) {
              b.targetX = b.x + (Math.random() - 0.5) * 70;
              b.targetZ = b.z + (Math.random() - 0.5) * 70;
            }
          }
        }
      }

      // Move toward target
      const dx = b.targetX - b.x;
      const dz = b.targetZ - b.z;
      const dist = Math.hypot(dx, dz) || 1;
      const desiredSpeed = b.isZombie ? 5.6 : b.state === 'combat' ? 4.4 : 6.0;
      let actualMove = 0;
      let strafeInput = 0;

      if (b.state === 'combat' && dist < 24 && !b.isZombie) {
        b.x += (-dz / dist) * b.strafeSign * desiredSpeed * 0.65 * dt;
        b.z += (dx / dist) * b.strafeSign * desiredSpeed * 0.65 * dt;
        actualMove = desiredSpeed * 0.65;
        strafeInput = b.strafeSign;
      } else if (dist > 1.8) {
        b.x += (dx / dist) * desiredSpeed * dt;
        b.z += (dz / dist) * desiredSpeed * dt;
        actualMove = desiredSpeed;
      }
      b.moveSpeed = THREE.MathUtils.damp(b.moveSpeed, actualMove, 10, dt);

      const half = this.worldSize * 0.48;
      b.x = THREE.MathUtils.clamp(b.x, -half, half);
      b.z = THREE.MathUtils.clamp(b.z, -half, half);
      b.y = Math.max(WATER_LEVEL, groundHeightAt(this.mapId, b.x, b.z));
      if (this.ruleType !== 'training') {
        b.yaw = Math.atan2(dx, dz);
      }

      b.rig.root.position.set(b.x, b.y, b.z);
      b.rig.root.rotation.y = b.yaw;
      if (distToPlayer < 130) {
        b.animController.update({
          dt,
          time: this.matchElapsed,
          speed: b.moveSpeed,
          vy: 0,
          grounded: true,
          stance: b.y <= WATER_LEVEL + 0.15 ? 'swim' : 'stand',
          isSprinting: b.state === 'roam' && b.moveSpeed > 5.2,
          isAds: b.state === 'combat',
          hasWeapon: b.weaponId !== 'fists',
          pitch: 0,
          strafeInput,
          knocked: false,
          dead: false,
          inParachute: false,
          inFreefall: false,
          reloadProgress: 0,
          emote: null,
          pain: b.painTimer > 0,
          isFiring: b.firingFlashTimer > 0.45,
          isExerting: b.moveSpeed > 5.2 || b.y <= WATER_LEVEL + 0.15 || Boolean(b.isZombie),
          worldX: b.x,
          worldY: b.y,
          worldZ: b.z,
          rootYaw: b.yaw,
          terrainHeightAt: this.sampleGroundHeight,
          terrainNormalAt: this.sampleGroundNormal,
        });
      }

      // Zone damage for bots
      if (this.matchPhase === 'combat' && (this.ruleType === 'unranked' || this.ruleType === 'ranked')) {
        if (!isInsideSafeZone(b.x, b.z, this.safeZone)) {
          b.hp -= this.safeZone.damagePerSec * dt;
          if (b.hp <= 0) {
            this.handleActorEliminated(b, 'Safe Zone', 'Blue Zone', false, false);
            continue;
          }
        }
      }

      // Firing logic
      if ((b.state === 'combat' || b.state === 'zombie') && b.targetActorId && this.matchPhase === 'combat') {
        b.fireCooldown -= dt;
        if (b.fireCooldown <= 0) {
          b.fireCooldown = (b.isZombie ? 1.1 : 0.55 + Math.random() * 0.65) / diffMult;
          b.firingFlashTimer = 0.75;
          if (b.isZombie) {
            b.animController.triggerMelee();
            if (distToPlayer < 26) {
              soundEngine.playCombatExertion('melee_grunt', 0.85, b.id, distToPlayer);
            }
          } else {
            b.animController.triggerRecoil(0.35);
            if (distToPlayer < 95) {
              if (b.rig.weaponMesh) {
                b.rig.root.updateMatrixWorld(true);
                _v1.copy(getWeaponMuzzleOffset(b.weaponId)).applyMatrix4(b.rig.weaponMesh.matrixWorld);
              } else {
                _v1.set(b.x, b.y + 1.38, b.z);
              }
              _v3.set(b.targetX, b.y + 1.32, b.targetZ);
              this.spawnTracer(_v1, _v3);
            }
          }
          if (distToPlayer < 120) {
            soundEngine.playGunshot(b.weaponId, distToPlayer);
          }
          const hitRoll = Math.random();
          if (b.targetActorId === 'player' && dist < (b.isZombie ? 2.6 : 58)) {
            if (hitRoll < 0.24 * diffMult) {
              const dmg = b.isZombie ? 14 : 9 * diffMult;
              this.applyDamageToPlayer(dmg, b, b.name);
            }
          } else if (b.targetActorId !== 'player') {
            const targetBot = this.bots.find((tb) => tb.id === b.targetActorId && !tb.dead);
            if (targetBot && hitRoll < 0.32) {
              targetBot.hp -= 26;
              if (targetBot.hp <= 0) {
                const isSquadKiller = b.teamId === 0;
                if (isSquadKiller) this.squadKills += 1;
                this.handleActorEliminated(targetBot, b.name, WEAPONS[b.weaponId].name, Math.random() < 0.2, false, {
                  srcX: b.x,
                  srcZ: b.z,
                  strength: 1.05,
                });
              }
            }
          }
        }
      }
    }

    // Zombies next wave check
    if (this.ruleType === 'zombies' && this.matchPhase === 'combat') {
      const aliveZombies = this.bots.filter((b) => b.isZombie && !b.dead).length;
      if (aliveZombies === 0) {
        this.waveNumber += 1;
        this.hp = Math.min(100, this.hp + 35);
        this.spawnZombieWave(this.waveNumber);
        this.callbacks.onToast(`Wave ${this.waveNumber} Incoming!`);
      }
    }
  }

  private updateVehicles(dt: number) {
    for (const v of this.vehicles) {
      // Coast/settle unoccupied vehicles that still have momentum or are airborne
      if (!v.occupantId && (Math.abs(v.physics.vx) > 0.08 || Math.abs(v.physics.vz) > 0.08 || !v.physics.grounded)) {
        stepVehicleHandling(v.physics, {
          throttle: 0,
          steer: 0,
          handbrake: v.physics.destroyed,
          dt,
          onRoad: isOnRoad(this.mapId, v.physics.x, v.physics.z),
          groundAt: this.sampleGroundHeight,
          worldHalfSize: this.worldSize * 0.48,
        });
      }

      v.x = v.physics.x;
      v.y = v.physics.y;
      v.z = v.physics.z;
      v.yaw = v.physics.yaw;
      v.speed = v.physics.speed;
      v.pitch = v.physics.pitch;
      v.roll = v.physics.roll;
      v.hp = v.physics.hp;

      v.group.position.set(v.x, v.y + v.physics.suspOffset, v.z);
      v.group.rotation.order = 'YXZ';
      v.group.rotation.y = v.yaw;
      v.group.rotation.x = v.pitch;
      v.group.rotation.z = v.roll;

      const spec = VEHICLE_SPECS[v.type];
      const frontWheelCount = v.type === 'bike' ? 1 : 2;
      const wheelSpinDelta = (v.speed * dt) / Math.max(0.25, spec.wheelRadius);
      for (let wi = 0; wi < v.wheels.length; wi++) {
        const w = v.wheels[wi];
        w.rotation.order = 'YXZ';
        w.rotation.x += wheelSpinDelta;
        if (wi < frontWheelCount) {
          w.rotation.y = -v.physics.steerAngle;
        }
      }

      // Tire skid smoke / off-road dust kicks
      const offroadFast = Math.abs(v.speed) > 9.5 && !isOnRoad(this.mapId, v.x, v.z);
      if (v.physics.grounded && (v.physics.skidIntensity > 0.25 || offroadFast)) {
        v.dustTimer -= dt;
        if (v.dustTimer <= 0) {
          v.dustTimer = v.physics.skidIntensity > 0.35 ? 0.06 : 0.09;
          const bx = v.x - Math.sin(v.yaw) * (v.type === 'bike' ? 0.9 : 1.6);
          const bz = v.z - Math.cos(v.yaw) * (v.type === 'bike' ? 0.9 : 1.6);
          const particleColor = isOnRoad(this.mapId, v.x, v.z) ? 0xcbd5e1 : 0xb89f78;
          this.spawnBurst(new THREE.Vector3(bx, v.y + 0.22, bz), particleColor, 2);
        }
      }
    }
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3) {
    const dist = from.distanceTo(to);
    if (dist < 0.5) return;
    const geo = new THREE.CylinderGeometry(0.025, 0.025, Math.min(dist, 24), 4);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(from).lerp(to, 0.45);
    mesh.lookAt(to);
    this.matchGroup.add(mesh);
    this.tracers.push({ mesh, life: 0.08 });
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number, count: number) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.14, 1),
        new THREE.MeshBasicMaterial({ color: colorHex }),
      );
      m.position.copy(pos);
      this.matchGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 9,
        vy: Math.random() * 7 + 1,
        vz: (Math.random() - 0.5) * 9,
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  private updateEffects(dt: number) {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        if (this.muzzleFlashMesh) this.muzzleFlashMesh.visible = false;
        if (this.muzzleLight) this.muzzleLight.intensity = 0;
      }
    }

    // Bouncing parabolic throwables
    for (let i = this.activeThrowables.length - 1; i >= 0; i--) {
      const t = this.activeThrowables[i];
      t.fuse -= dt;
      t.vy -= 18 * dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;
      const gY = groundHeightAt(this.mapId, t.x, t.z) + 0.12;
      if (t.y <= gY) {
        t.y = gY;
        t.vy = Math.abs(t.vy) * 0.42;
        t.vx *= 0.65;
        t.vz *= 0.65;
      }
      t.mesh.position.set(t.x, t.y, t.z);
      t.mesh.rotation.x += dt * 10;
      t.mesh.rotation.z += dt * 7;

      if (t.fuse <= 0) {
        this.matchGroup.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.activeThrowables.splice(i, 1);
        this.detonateThrowable(t.kind, t.x, t.y, t.z);
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.matchGroup.remove(this.tracers[i].mesh);
        this.tracers[i].mesh.geometry.dispose();
        (this.tracers[i].mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.rotSpeed) {
        p.mesh.rotation.x += p.rotSpeed * dt;
        p.mesh.rotation.z += p.rotSpeed * 0.7 * dt;
      }
      if (p.bounceGround) {
        const gY = groundHeightAt(this.mapId, p.mesh.position.x, p.mesh.position.z) + 0.04;
        if (p.mesh.position.y <= gY) {
          p.mesh.position.y = gY;
          p.vy = Math.abs(p.vy) * 0.35;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
      }
      const s = p.bounceGround ? 1 : Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.matchGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  private checkMatchEnd() {
    if (this.matchPhase !== 'combat') return;
    if (this.ruleType === 'tdm') {
      if (this.tdmScoreBlue >= 20 || this.tdmScoreRed >= 20) {
        this.finishMatch(this.tdmScoreBlue >= 20);
      }
      return;
    }
    if (this.ruleType === 'unranked' || this.ruleType === 'ranked') {
      const enemyAlive = this.bots.filter((b) => !b.dead && b.teamId !== 0).length;
      if (enemyAlive === 0) {
        this.finishMatch(true);
      }
    }
  }

  private finishMatch(won: boolean) {
    if (this.matchPhase === 'ended') return;
    this.matchPhase = 'ended';
    soundEngine.stopVehicleAudio();
    const enemyAlive = this.bots.filter((b) => !b.dead && b.teamId !== 0).length;
    const placement = won ? 1 : enemyAlive + 1;
    const totalPlayers = this.ruleType === 'tdm' ? 8 : 50;
    const rankDelta = computeRankDelta(this.ruleType, placement, totalPlayers, this.kills);
    const xpEarned = 80 + this.kills * 35 + (won ? 200 : Math.round(this.matchElapsed * 0.8));
    const coinsEarned = 120 + this.kills * 45 + (won ? 350 : 40);

    this.callbacks.onMatchEnd({
      won,
      placement,
      totalPlayers,
      kills: this.kills,
      damage: Math.round(this.damageDealt),
      survivalSec: Math.round(this.matchElapsed),
      xpEarned,
      coinsEarned,
      rankDelta,
      mode: this.ruleType,
      queueMode: this.queueMode,
      mapId: this.mapId,
    });
  }

  private updateCamera(dt: number) {
    if (this.matchPhase === 'plane' && this.planeGroup) {
      this.fpRigGroup.visible = false;
      const lookDir = _v1.subVectors(this.planeEnd, this.planeStart).normalize();
      const camYaw = this.yaw + Math.PI;
      const dist = 28;
      _v2.set(
        this.planeGroup.position.x - Math.sin(camYaw) * dist - lookDir.x * 6,
        this.planeGroup.position.y + 9 + Math.sin(this.pitch) * 8,
        this.planeGroup.position.z - Math.cos(camYaw) * dist - lookDir.z * 6,
      );
      this.camera.position.lerp(_v2, 1 - Math.exp(-10 * dt));
      this.camera.lookAt(this.planeGroup.position);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 64, 8, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const activeInst = this.slots[this.activeSlot];
    const targetFov = this.isAds && activeInst ? WEAPONS[activeInst.weaponId].adsFov : this.activeVehicle ? 70 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    this.cameraDipY = THREE.MathUtils.damp(this.cameraDipY, 0, 12, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 18, dt);

    const totalYaw = this.yaw + this.freeLookYawOffset;
    const baseEyeY = this.stance === 'prone' ? 0.55 : this.stance === 'crouch' ? 1.1 : 1.62;
    const bobAmp = this.grounded && !this.activeVehicle ? Math.min(1, this.pHorizSpeed / 9) * (this.isAds ? 0.012 : 0.04) : 0;
    const bobY = Math.sin(this.headBobPhase) * bobAmp - this.cameraDipY;
    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;
    const eyeY = baseEyeY + bobY;

    if (this.isFirstPerson && !this.activeVehicle) {
      this.camera.position.set(this.px + shakeX, this.py + eyeY + shakeY, this.pz);
      _v1.set(
        this.px - Math.sin(totalYaw) * Math.cos(this.pitch) * 10,
        this.py + eyeY + Math.sin(this.pitch) * 10,
        this.pz - Math.cos(totalYaw) * Math.cos(this.pitch) * 10,
      );
      this.camera.lookAt(_v1);

      // Animate First-Person Weapon Viewmodel
      const hasGun = Boolean(this.fpWeaponMesh && activeInst && activeInst.weaponId !== 'fists');
      this.fpRigGroup.visible = hasGun && this.matchPhase !== 'freefall' && this.matchPhase !== 'parachute';
      if (this.fpRigGroup.visible) {
        const adsMix = this.isAds ? 1 : 0;
        const moveRatio = Math.min(1, this.pHorizSpeed / 9);
        const bobX = Math.cos(this.headBobPhase * 0.5) * 0.012 * moveRatio * (1 - adsMix * 0.7);
        const bobGunY = Math.abs(Math.sin(this.headBobPhase)) * 0.014 * moveRatio * (1 - adsMix * 0.7);
        const breathY = Math.sin(this.matchElapsed * 2.1) * 0.0025;
        const kickZ = Math.min(0.08, this.recoilKick * 0.45);
        const reloadTilt = this.reloadTimer > 0 ? Math.sin((1 - this.reloadTimer / Math.max(0.1, this.reloadDuration)) * Math.PI) : 0;

        const targetX = THREE.MathUtils.lerp(0.19, 0.0, adsMix) + bobX;
        const targetY = THREE.MathUtils.lerp(-0.18, -0.118, adsMix) - bobGunY + breathY - reloadTilt * 0.09;
        const targetZ = THREE.MathUtils.lerp(-0.36, -0.29, adsMix) + kickZ;

        this.fpRigGroup.position.set(
          THREE.MathUtils.damp(this.fpRigGroup.position.x, targetX, 20, dt),
          THREE.MathUtils.damp(this.fpRigGroup.position.y, targetY, 20, dt),
          THREE.MathUtils.damp(this.fpRigGroup.position.z, targetZ, 24, dt),
        );
        this.fpRigGroup.rotation.set(
          this.recoilKick * 0.35 - reloadTilt * 0.38,
          adsMix * 0.0 + (1 - adsMix) * 0.03,
          -reloadTilt * 0.32,
        );
      }
    } else {
      this.fpRigGroup.visible = false;
      const camDist = this.activeVehicle ? 7.2 : this.isAds ? 1.55 : this.matchPhase === 'freefall' ? 5.5 : 3.7;
      const shoulderOffset = this.activeVehicle ? 0 : this.isAds ? 0.48 : 0.65;

      // True spherical orbit with building collider pull-in for crisp 360 rotation near walls
      const horizDist = camDist * Math.cos(this.pitch);
      const pivotX = this.px + Math.cos(totalYaw) * shoulderOffset;
      const pivotY = this.py + eyeY + (this.activeVehicle ? 1.5 : 0.25);
      const pivotZ = this.pz - Math.sin(totalYaw) * shoulderOffset;

      let desiredX = pivotX + Math.sin(totalYaw) * horizDist;
      let desiredZ = pivotZ + Math.cos(totalYaw) * horizDist;
      let desiredY = pivotY - Math.sin(this.pitch) * camDist;

      if (!this.activeVehicle && this.matchPhase !== 'freefall' && this.matchPhase !== 'parachute') {
        const rdx = desiredX - pivotX;
        const rdy = desiredY - pivotY;
        const rdz = desiredZ - pivotZ;
        const rlen = Math.hypot(rdx, rdy, rdz);
        if (rlen > 0.35) {
          const invLen = 1 / rlen;
          const wallHit = this.raycastWorldObstacle(
            pivotX,
            pivotY,
            pivotZ,
            rdx * invLen,
            rdy * invLen,
            rdz * invLen,
            rlen,
          );
          if (wallHit && wallHit.surface === 'wall') {
            const safeT = Math.max(0.75, wallHit.dist - 0.35) * invLen;
            desiredX = pivotX + rdx * safeT;
            desiredY = pivotY + rdy * safeT;
            desiredZ = pivotZ + rdz * safeT;
          }
        }
      }

      const groundAtCam = groundHeightAt(this.mapId, desiredX, desiredZ) + 0.45;
      desiredY = Math.max(groundAtCam, desiredY);

      _v2.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
      this.camera.position.lerp(_v2, 1 - Math.exp(-36 * dt));
      _v1.set(
        this.px - Math.sin(totalYaw) * Math.cos(this.pitch) * 8 + Math.cos(totalYaw) * shoulderOffset,
        this.py + eyeY + Math.sin(this.pitch) * 8,
        this.pz - Math.cos(totalYaw) * Math.cos(this.pitch) * 8 - Math.sin(totalYaw) * shoulderOffset,
      );
      this.camera.lookAt(_v1);
    }
  }

  private emitHudSnapshot() {
    const enemyAlive = this.bots.filter((b) => !b.dead && b.teamId !== 0 && !b.isZombie).length;
    const totalAlive = this.ruleType === 'zombies' ? 1 : enemyAlive + 1 + this.bots.filter((b) => !b.dead && b.teamId === 0).length;

    const squad: SquadMemberHud[] = [
      {
        id: 'player',
        badgeNumber: 1,
        name: this.profile.name,
        hp: Math.round(this.hp),
        maxHp: this.maxHp,
        knocked: false,
        dead: this.hp <= 0,
        x: this.px,
        z: this.pz,
        color: '#22c55e',
      },
      ...this.bots
        .filter((b) => b.teamId === 0)
        .slice(0, 3)
        .map((b, idx) => ({
          id: b.id,
          badgeNumber: (idx + 2) as 1 | 2 | 3 | 4,
          name: b.name,
          hp: Math.max(0, Math.round(b.hp)),
          maxHp: b.maxHp,
          knocked: b.knocked,
          dead: b.dead,
          x: b.x,
          z: b.z,
          color: b.color,
        })),
    ];

    const minimapEntities: MinimapEntity[] = [];
    for (const b of this.bots) {
      if (b.dead) continue;
      if (b.teamId === 0) {
        minimapEntities.push({ id: b.id, x: b.x, z: b.z, kind: 'teammate', badgeNumber: b.badgeNumber, color: b.color });
      } else if (b.firingFlashTimer > 0 && Math.hypot(b.x - this.px, b.z - this.pz) < 160) {
        minimapEntities.push({ id: b.id, x: b.x, z: b.z, kind: 'enemy_firing' });
      }
    }
    for (const v of this.vehicles) {
      if (Math.hypot(v.x - this.px, v.z - this.pz) < 120) {
        minimapEntities.push({ id: v.id, x: v.x, z: v.z, kind: 'vehicle' });
      }
    }

    const nearbyLoot = this.lootItems
      .filter((l) => !l.collected && Math.hypot(l.x - this.px, l.z - this.pz) < 4.5)
      .slice(0, 5);
    const nearbyVehicle =
      !this.activeVehicle &&
      this.vehicles.some((v) => !v.occupantId && !v.physics.destroyed && Math.hypot(v.x - this.px, v.z - this.pz) < 5.5);
    const nearbyKnockedAlly = this.bots.some((b) => b.teamId === 0 && b.knocked && !b.dead && Math.hypot(b.x - this.px, b.z - this.pz) < 4);

    const activeInst = this.slots[this.activeSlot];
    const baseSpread = activeInst ? WEAPONS[activeInst.weaponId].spreadDeg * 4 : 6;
    const yawDeg = ((THREE.MathUtils.radToDeg(-this.yaw) % 360) + 360) % 360;

    const viewYaw = this.yaw + this.freeLookYawOffset;
    const damageIndicators: DamageIndicatorHud[] = this.damageHits.map((h) => ({
      id: h.id,
      angleDeg: computeDamageIndicatorAngleDeg(this.px, this.pz, viewYaw, h.srcX, h.srcZ),
      opacity: THREE.MathUtils.clamp((h.timer / h.maxTimer) * 1.35, 0, 1),
      intensity: h.intensity,
    }));

    this.callbacks.onHudUpdate({
      phase: this.matchPhase,
      aliveCount: totalAlive,
      totalCount: this.ruleType === 'tdm' ? 8 : this.ruleType === 'zombies' ? this.bots.filter((b) => !b.dead).length + 1 : 50,
      kills: this.kills,
      squadKills: this.squadKills,
      damageDealt: Math.round(this.damageDealt),
      waitingTimerSec: Math.max(0, Math.ceil(this.waitingTimer)),
      zone: this.safeZone,
      playerX: this.px,
      playerY: this.py,
      playerZ: this.pz,
      playerYawDeg: yawDeg,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      energy: Math.round(this.energy),
      armorLv: this.armorLv,
      armorDurability: this.armorDurability,
      helmetLv: this.helmetLv,
      backpackLv: this.backpackLv,
      medkits: this.medkits,
      bandages: this.bandages,
      energies: this.energies,
      wallKits: this.wallKits,
      throwables: { ...this.throwables },
      activeThrowable: this.activeThrowable,
      slots: [this.slots[0], this.slots[1], this.slots[2]],
      activeSlot: this.activeSlot,
      stamina: Math.round(this.stamina),
      stance: this.stance,
      isAds: this.isAds,
      isFirstPerson: this.isFirstPerson,
      isFreeLook: this.input.freeLook,
      isAutoSprint: this.input.autoSprint,
      inVehicle: Boolean(this.activeVehicle),
      vehicleType: this.activeVehicle ? this.activeVehicle.type : null,
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      vehicleRpm: this.activeVehicle ? this.activeVehicle.physics.rpm : 0,
      vehicleGear: this.activeVehicle ? this.activeVehicle.physics.gear : 1,
      vehicleHpPct: this.activeVehicle
        ? Math.round((this.activeVehicle.physics.hp / this.activeVehicle.physics.maxHp) * 100)
        : 100,
      nearbyVehicle,
      nearbyLoot,
      nearbyKnockedAlly,
      altitudeM: Math.max(0, Math.round(this.py - groundHeightAt(this.mapId, this.px, this.pz))),
      verticalSpeedMs: Math.round(this.vSpeed),
      planeProgress: this.planeProgress,
      planeStart: { x: this.planeStart.x, z: this.planeStart.z },
      planeEnd: { x: this.planeEnd.x, z: this.planeEnd.z },
      planePos: this.planeGroup ? { x: this.planeGroup.position.x, z: this.planeGroup.position.z } : { x: 0, z: 0 },
      mapMarker: this.mapMarker,
      squad,
      minimapEntities,
      inSafeZone: isInsideSafeZone(this.px, this.pz, this.safeZone),
      crosshairSpreadPx: Math.round(baseSpread + this.recoilSpread * 2.5),
      hitMarkerTimer: this.hitMarkerTimer,
      headshotMarkerTimer: this.headshotMarkerTimer,
      damageDirectionDeg: damageIndicators[0]?.angleDeg ?? null,
      damageIndicators,
      fps: this.currentFps,
      waveNumber: this.ruleType === 'zombies' ? this.waveNumber : undefined,
      tdmScoreBlue: this.ruleType === 'tdm' ? this.tdmScoreBlue : undefined,
      tdmScoreRed: this.ruleType === 'tdm' ? this.tdmScoreRed : undefined,
      reloadProgress: this.reloadTimer > 0 ? 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration) : 0,
      healingProgress: this.healTimer > 0 ? 1 - this.healTimer / Math.max(0.1, this.healDuration) : 0,
      emoting: this.activeEmote,
      killcamActive: this.matchPhase === 'killcam',
    });
  }

  public dispose() {
    this.destroyed = true;
    this.unsubExertionAudio?.();
    this.unsubExertionAudio = null;
    this.lobbyAnimController?.dispose();
    this.playerAnimController?.dispose();
    soundEngine.stopVehicleAudio();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.activeThrowables.forEach((t) => {
      t.mesh.geometry.dispose();
      (t.mesh.material as THREE.Material).dispose();
    });
    this.tracers.forEach((t) => {
      t.mesh.geometry.dispose();
      (t.mesh.material as THREE.Material).dispose();
    });
    this.particles.forEach((p) => {
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    });
    if (this.muzzleFlashMesh) {
      this.muzzleFlashMesh.geometry.dispose();
      (this.muzzleFlashMesh.material as THREE.Material).dispose();
    }
    this.atmosphere?.dispose();
    this.brickTex.dispose();
    this.waterNormalTex?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
