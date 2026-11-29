export type ScreenId =
  | 'lobby'
  | 'modeSelect'
  | 'loading'
  | 'match'
  | 'result'
  | 'store'
  | 'inventory'
  | 'weapons'
  | 'settings';

export type QueueMode = 'solo' | 'duo' | 'squad';
export type MatchRuleType = 'unranked' | 'ranked' | 'tdm' | 'zombies' | 'training';
export type MapId = 'registan_green' | 'desert_registan' | 'land_of_survival' | 'angangach';
export type MatchPhase = 'waiting' | 'plane' | 'freefall' | 'parachute' | 'combat' | 'killcam' | 'ended';
export type DifficultyLevel = 'easy' | 'normal' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type TimeOfDayMode = 'dynamic' | 'dawn' | 'noon' | 'sunset' | 'night';
export type WeatherState = 'clear' | 'cloudy' | 'rain' | 'fog' | 'sandstorm';
export type WeatherMode = 'dynamic' | WeatherState;

export type WeaponId =
  | 'fists'
  | 'pistol_p92'
  | 'smg_ump45'
  | 'ar_akm'
  | 'ar_m416'
  | 'shotgun_s12k'
  | 'sniper_kar98'
  | 'musket_1857';

export type ThrowableId = 'frag' | 'smoke' | 'flash';

export interface AttachmentLoadout {
  scope: 'iron' | 'red_dot' | '2x' | '4x' | '8x';
  grip: 'none' | 'vertical' | 'angled';
  mag: 'standard' | 'extended' | 'quickdraw';
  muzzle: 'none' | 'compensator' | 'suppressor';
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  category: 'melee' | 'pistol' | 'smg' | 'ar' | 'shotgun' | 'sniper' | 'musket';
  damage: number;
  headshotMult: number;
  fireRateMs: number;
  magSize: number;
  defaultReserve: number;
  reloadTimeSec: number;
  range: number;
  spreadDeg: number;
  recoil: number;
  bulletDrop: number;
  projectileSpeed: number;
  pellets: number;
  ammoType: 'none' | '9mm' | '45acp' | '7.62mm' | '5.56mm' | '12g' | 'musket_ball';
  auto: boolean;
  adsFov: number;
  description: string;
}

export interface WeaponInstance {
  weaponId: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
  attachments: AttachmentLoadout;
}

export interface MapLocationPOI {
  id: string;
  name: string;
  x: number; // world X (-mapHalf..+mapHalf)
  z: number; // world Z (-mapHalf..+mapHalf)
  radius: number;
  lootTier: 1 | 2 | 3;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  previewImage: string;
  worldSize: number; // e.g. 900m x 900m playable terrain
  skyColor: string;
  fogColor: string;
  sunColor: string;
  groundColorA: string;
  groundColorB: string;
  accentColor: string;
  pois: MapLocationPOI[];
}

export interface LootItem {
  id: string;
  kind:
    | 'weapon'
    | 'ammo'
    | 'medkit'
    | 'bandage'
    | 'energy'
    | 'armor'
    | 'helmet'
    | 'backpack'
    | 'wall_kit'
    | 'throwable'
    | 'teddy'
    | 'attachment';
  name: string;
  weaponId?: WeaponId;
  throwableId?: ThrowableId;
  level?: 1 | 2 | 3;
  amount: number;
  x: number;
  y: number;
  z: number;
  collected?: boolean;
  isAirdrop?: boolean;
}

export interface SquadMemberHud {
  id: string;
  badgeNumber: 1 | 2 | 3 | 4;
  name: string;
  hp: number;
  maxHp: number;
  knocked: boolean;
  dead: boolean;
  x: number;
  z: number;
  color: string;
}

export interface KillFeedEntry {
  id: string;
  killer: string;
  victim: string;
  weaponName: string;
  isHeadshot: boolean;
  isKnock: boolean;
  timestamp: number;
  killerIsPlayerOrSquad: boolean;
  victimIsPlayerOrSquad: boolean;
}

export interface MinimapEntity {
  id: string;
  x: number;
  z: number;
  kind: 'teammate' | 'enemy_firing' | 'vehicle' | 'airdrop';
  badgeNumber?: number;
  color?: string;
}

export interface SafeZoneState {
  phase: number;
  currentX: number;
  currentZ: number;
  currentRadius: number;
  targetX: number;
  targetZ: number;
  targetRadius: number;
  nextX: number;
  nextZ: number;
  nextRadius: number;
  phaseTimerSec: number;
  isShrinking: boolean;
  damagePerSec: number;
}

export interface DamageIndicatorHud {
  id: string;
  angleDeg: number; // 0 = top (ahead of view), 90 = right, 180 = behind, -90 = left
  opacity: number; // 0..1
  intensity: number; // 0..1
}

export interface MatchHudSnapshot {
  phase: MatchPhase;
  aliveCount: number;
  totalCount: number;
  kills: number;
  squadKills: number;
  damageDealt: number;
  waitingTimerSec: number;
  zone: SafeZoneState;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYawDeg: number;
  hp: number;
  maxHp: number;
  energy: number;
  armorLv: 0 | 1 | 2 | 3;
  armorDurability: number;
  helmetLv: 0 | 1 | 2 | 3;
  backpackLv: 1 | 2 | 3;
  medkits: number;
  bandages: number;
  energies: number;
  wallKits: number;
  throwables: Record<ThrowableId, number>;
  activeThrowable: ThrowableId;
  slots: [WeaponInstance | null, WeaponInstance | null, WeaponInstance]; // 2 gun slots + melee
  activeSlot: 0 | 1 | 2;
  stamina: number;
  stance: 'stand' | 'crouch' | 'prone' | 'swim' | 'crawl';
  isAds: boolean;
  isFirstPerson: boolean;
  isFreeLook: boolean;
  isAutoSprint: boolean;
  inVehicle: boolean;
  vehicleType: 'car' | 'bike' | 'jeep' | null;
  vehicleSpeedKmh: number;
  vehicleRpm: number;
  vehicleGear: number;
  vehicleHpPct: number;
  nearbyVehicle: boolean;
  nearbyLoot: LootItem[];
  nearbyKnockedAlly: boolean;
  altitudeM: number;
  verticalSpeedMs: number;
  planeProgress: number;
  planeStart: { x: number; z: number };
  planeEnd: { x: number; z: number };
  planePos: { x: number; z: number };
  mapMarker: { x: number; z: number } | null;
  squad: SquadMemberHud[];
  minimapEntities: MinimapEntity[];
  inSafeZone: boolean;
  crosshairSpreadPx: number;
  hitMarkerTimer: number;
  headshotMarkerTimer: number;
  damageDirectionDeg: number | null;
  damageIndicators: DamageIndicatorHud[];
  fps: number;
  waveNumber?: number;
  tdmScoreBlue?: number;
  tdmScoreRed?: number;
  reloadProgress: number; // 0..1 when reloading
  healingProgress: number; // 0..1 when healing
  emoting: string | null;
  killcamActive: boolean;
  weather?: WeatherState;
}

export interface MatchResultSummary {
  won: boolean;
  placement: number;
  totalPlayers: number;
  kills: number;
  damage: number;
  survivalSec: number;
  xpEarned: number;
  coinsEarned: number;
  rankDelta: number;
  mode: MatchRuleType;
  queueMode: QueueMode;
  mapId: MapId;
}

export interface StoreItem {
  id: string;
  category: 'skin' | 'weapon_skin' | 'parachute' | 'emote';
  name: string;
  description: string;
  priceCoins?: number;
  priceGold?: number;
  colorHex: string;
  secondaryHex?: string;
  isTeddy?: boolean;
  isHeroVariant?: boolean;
  previewImage?: string;
}

export interface MissionProgress {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
  type: 'kills' | 'matches' | 'damage' | 'top10' | 'walls';
}

export interface GameSettings {
  graphics: GraphicsQuality;
  fpsCap: 30 | 60 | 90;
  shadows: boolean;
  viewDistance: 'near' | 'medium' | 'far';
  timeOfDayMode: TimeOfDayMode;
  weatherMode?: WeatherMode;
  showFps: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  lookSensitivity: number;
  adsSensitivity: number;
  scopeSensitivity: number;
  gyroAim: boolean;
  hapticsEnabled: boolean;
  difficulty: DifficultyLevel;
  language: 'English' | 'हिन्दी (Hindi)';
  hideBannerAd: boolean;
  hudScale: number;
  hudPositions: Record<string, { x: number; y: number; scale: number }>;
}

export interface PlayerProfile {
  name: string;
  level: number;
  xp: number;
  sessionScore: number;
  rankPoints: number;
  matches: number;
  wins: number;
  kills: number;
  totalDamage: number;
  cash: number;
  coins: number;
  gold: number;
  equippedSkinId: string;
  equippedWeaponSkinId: string;
  equippedParachuteId: string;
  equippedEmotes: string[];
  unlockedItemIds: string[];
  missions: MissionProgress[];
  achievementsUnlocked: string[];
}
