import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  Backpack,
  BrickWall,
  Camera,
  Car,
  ChevronUp,
  Compass,
  Crosshair,
  Eye,
  Gamepad2,
  HardHat,
  HeartHandshake,
  HeartPulse,
  LogOut,
  MapPin,
  Minus,
  Navigation,
  Package,
  Plus,
  Settings,
  Shield,
  Smile,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { SHARED_BR_POIS, WEAPONS } from '../data/gameData';
import { soundEngine } from '../audio/soundEngine';
import { GameEngine } from '../engine/GameEngine';
import { GameSettings, KillFeedEntry, LootItem, MapId, MatchHudSnapshot } from '../types/game';
import {
  AmmoBoxIcon,
  CoverWallIcon,
  CrouchFigureIcon,
  FireBulletIcon,
  FistPunchIcon,
  GrenadeIcon,
  JumpFigureIcon,
  MedkitBoxIcon,
  ParachuteIcon,
  ProneFigureIcon,
  ReloadBulletIcon,
  ScopeReticleIcon,
  SprintFigureIcon,
  TacticalBackpackIcon,
  WeaponSilhouetteIcon,
} from './HudIcons';

interface MatchHUDProps {
  engine: GameEngine | null;
  hud: MatchHudSnapshot;
  mapId: MapId;
  killFeed: KillFeedEntry[];
  toast: string | null;
  settings: GameSettings;
  isRotatedLandscape?: boolean;
  onUpdateSettings: (updater: (prev: GameSettings) => GameSettings) => void;
  onOpenSettings: () => void;
  onExitMatch: () => void;
}

const COMPASS_LABELS: Record<number, string> = {
  0: 'N',
  45: 'NE',
  90: 'E',
  135: 'SE',
  180: 'S',
  225: 'SW',
  270: 'W',
  315: 'NW',
};

function renderLootIcon(item: LootItem) {
  if (item.kind === 'weapon' && item.weaponId) {
    const spec = WEAPONS[item.weaponId];
    return <WeaponSilhouetteIcon category={spec.category} className="w-5 h-3.5 text-amber-300 shrink-0" />;
  }
  switch (item.kind) {
    case 'ammo':
      return <AmmoBoxIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
    case 'medkit':
    case 'bandage':
      return <HeartPulse className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    case 'energy':
      return <Zap className="w-3.5 h-3.5 text-sky-300 shrink-0" />;
    case 'armor':
      return <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    case 'helmet':
      return <HardHat className="w-3.5 h-3.5 text-sky-300 shrink-0" />;
    case 'backpack':
      return <Backpack className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
    case 'wall_kit':
      return <BrickWall className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case 'throwable':
      return <GrenadeIcon className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
    default:
      return <Package className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
  }
}

export const MatchHUD: React.FC<MatchHUDProps> = ({
  engine,
  hud,
  mapId,
  killFeed,
  toast,
  settings,
  isRotatedLandscape = false,
  onUpdateSettings,
  onOpenSettings,
  onExitMatch,
}) => {
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullMapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [minimapZoom, setMinimapZoom] = useState(1.25);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [fullMapZoom, setFullMapZoom] = useState(1.0);
  const [fullMapCoords, setFullMapCoords] = useState<{ x: number; z: number } | null>(null);
  const [backpackOpen, setBackpackOpen] = useState(false);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  // Virtual Joystick & Look Surface state
  const joyOriginRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimTouchRef = useRef<{ x: number; y: number; id: number; moved: number } | null>(null);
  const lookSurfaceRef = useRef<HTMLDivElement | null>(null);

  // Desktop Pointer Lock support for effortless 360 mouse-look + left-click fire / right-click ADS
  useEffect(() => {
    if (!engine) return;
    if ((fullMapOpen || backpackOpen || layoutEditorOpen || emoteMenuOpen) && document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore browser sandbox exit errors
      }
    }

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== lookSurfaceRef.current) return;
      const dx = isRotatedLandscape ? e.movementY : e.movementX;
      const dy = isRotatedLandscape ? -e.movementX : e.movementY;
      engine.addLookDelta(dx, dy);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (document.pointerLockElement !== lookSurfaceRef.current) return;
      if (e.button === 0) engine.input.firing = true;
      else if (e.button === 2) engine.input.ads = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (document.pointerLockElement !== lookSurfaceRef.current) return;
      if (e.button === 0) engine.input.firing = false;
      else if (e.button === 2) engine.input.ads = false;
    };
    const onContextMenu = (e: MouseEvent) => {
      if (document.pointerLockElement === lookSurfaceRef.current) e.preventDefault();
    };
    const onPointerLockChange = () => {
      if (!document.pointerLockElement) {
        engine.input.firing = false;
        engine.input.ads = false;
      }
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }, [engine, isRotatedLandscape, fullMapOpen, backpackOpen, layoutEditorOpen, emoteMenuOpen]);

  // Keyboard bindings for desktop playability
  useEffect(() => {
    if (!engine) return;
    const keysDown = new Set<string>();

    const syncMove = () => {
      let mx = 0;
      let my = 0;
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) my += 1;
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) my -= 1;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) mx += 1;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) mx -= 1;
      const len = Math.hypot(mx, my);
      engine.input.moveX = len > 0 ? mx / len : 0;
      engine.input.moveY = len > 0 ? my / len : 0;
      engine.input.sprint = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      keysDown.add(e.code);
      syncMove();
      if (e.code === 'Space') {
        if (hud.phase === 'plane') engine.forceJumpFromPlane();
        else if (hud.phase === 'freefall') engine.forceDeployParachute();
        else {
          engine.input.jumpPressed = true;
          engine.input.handbrake = true;
        }
      }
      if (e.code === 'KeyC') engine.input.crouchToggle = true;
      if (e.code === 'KeyZ') engine.input.proneToggle = true;
      if (e.code === 'KeyR') engine.input.reloadPressed = true;
      if (e.code === 'KeyF') engine.input.interactPressed = true;
      if (e.code === 'KeyQ') engine.input.buildWallPressed = true;
      if (e.code === 'KeyH') engine.input.healPressed = true;
      if (e.code === 'KeyG') engine.input.throwPressed = true;
      if (e.code === 'KeyE') engine.input.vehicleTogglePressed = true;
      if (e.code === 'KeyV') engine.input.fpTogglePressed = true;
      if (e.code === 'KeyM') setFullMapOpen((o) => !o);
      if (e.code === 'Digit1') engine.selectWeaponSlot(0);
      if (e.code === 'Digit2') engine.selectWeaponSlot(1);
      if (e.code === 'Digit3') engine.selectWeaponSlot(2);
      if (e.code === 'AltLeft') engine.input.freeLook = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
      syncMove();
      if (e.code === 'Space') engine.input.handbrake = false;
      if (e.code === 'AltLeft') engine.input.freeLook = false;
    };

    const onBlur = () => {
      keysDown.clear();
      engine.input.moveX = 0;
      engine.input.moveY = 0;
      engine.input.firing = false;
      engine.input.ads = false;
      engine.input.handbrake = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, hud.phase]);

  // Draw Rotating Minimap
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const scale = 0.48 * minimapZoom;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = mapId === 'registan_green' ? '#1e3522' : mapId === 'land_of_survival' ? '#1e293b' : '#423322';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    ctx.rotate((hud.playerYawDeg * Math.PI) / 180);

    // Grid & roads
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let g = -400; g <= 400; g += 100) {
      ctx.beginPath();
      ctx.moveTo((g - hud.playerX) * scale, (-450 - hud.playerZ) * scale);
      ctx.lineTo((g - hud.playerX) * scale, (450 - hud.playerZ) * scale);
      ctx.stroke();
    }

    // Ring road
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.38)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-hud.playerX * scale, -hud.playerZ * scale, 195 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // POI buildings blocks
    ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
    SHARED_BR_POIS.forEach((p) => {
      const rx = (p.x - hud.playerX) * scale;
      const rz = (p.z - hud.playerZ) * scale;
      ctx.fillRect(rx - 4, rz - 4, 8, 8);
    });

    // Safe Zone circle (Green) & Next Zone (White dashed)
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc((hud.zone.currentX - hud.playerX) * scale, (hud.zone.currentZ - hud.playerZ) * scale, hud.zone.currentRadius * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Entities (teammates, enemy gunfire dots)
    hud.minimapEntities.forEach((ent) => {
      const ex = (ent.x - hud.playerX) * scale;
      const ez = (ent.z - hud.playerZ) * scale;
      ctx.fillStyle =
        ent.kind === 'teammate' ? ent.color || '#38bdf8' : ent.kind === 'enemy_firing' ? '#ef4444' : '#facc15';
      ctx.beginPath();
      ctx.arc(ex, ez, ent.kind === 'enemy_firing' ? 3.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });

    // World Marker
    if (hud.mapMarker) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc((hud.mapMarker.x - hud.playerX) * scale, (hud.mapMarker.z - hud.playerZ) * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Center Player Arrow
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half + 4.5, half + 5);
    ctx.lineTo(half, half + 2.5);
    ctx.lineTo(half - 4.5, half + 5);
    ctx.closePath();
    ctx.fill();
  }, [hud, minimapZoom, mapId]);

  // Draw Full Map Overlay
  useEffect(() => {
    if (!fullMapOpen) return;
    const canvas = fullMapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const baseScale = (Math.min(w, h) / 900) * fullMapZoom;

    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);

    // Island landmass
    ctx.fillStyle = mapId === 'registan_green' ? '#36532c' : mapId === 'land_of_survival' ? '#3f4752' : '#9a754c';
    ctx.beginPath();
    ctx.arc(0, 0, 385 * baseScale, 0, Math.PI * 2);
    ctx.fill();

    // Roads
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 195 * baseScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10 * baseScale, -330 * baseScale);
    ctx.lineTo(10 * baseScale, 330 * baseScale);
    ctx.moveTo(-330 * baseScale, -25 * baseScale);
    ctx.lineTo(330 * baseScale, -25 * baseScale);
    ctx.stroke();

    // Plane route line
    if (hud.phase === 'plane' || hud.phase === 'freefall' || hud.phase === 'parachute') {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hud.planeStart.x * baseScale, hud.planeStart.z * baseScale);
      ctx.lineTo(hud.planeEnd.x * baseScale, hud.planeEnd.z * baseScale);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Named POIs (Novo, Oil Factory, Slum, Gatral, Kathva, Weapon House, Leona, Gas Station, Baroo, Kakari, Shree Nagar, Jhopad Patti)
    ctx.font = 'bold 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    SHARED_BR_POIS.forEach((p) => {
      const px = p.x * baseScale;
      const pz = p.z * baseScale;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(px - 8, pz - 8, 16, 16);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(p.name, px, pz - 11);
    });

    // Safe Zone & Next Zone
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(hud.zone.currentX * baseScale, hud.zone.currentZ * baseScale, hud.zone.currentRadius * baseScale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(hud.zone.nextX * baseScale, hud.zone.nextZ * baseScale, hud.zone.nextRadius * baseScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Squad & Player dots
    hud.squad.forEach((m) => {
      if (m.dead) return;
      ctx.fillStyle = m.id === 'player' ? '#facc15' : m.color;
      ctx.beginPath();
      ctx.arc(m.x * baseScale, m.z * baseScale, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Map Marker
    if (hud.mapMarker) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(hud.mapMarker.x * baseScale, hud.mapMarker.z * baseScale, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillText('1', hud.mapMarker.x * baseScale, hud.mapMarker.z * baseScale + 3.5);
    }

    ctx.restore();
  }, [fullMapOpen, fullMapZoom, hud, mapId]);

  const handleFullMapTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = fullMapCanvasRef.current;
    if (!canvas || !engine) return;
    const rect = canvas.getBoundingClientRect();
    const dxFromCenter = e.clientX - (rect.left + rect.width / 2);
    const dyFromCenter = e.clientY - (rect.top + rect.height / 2);
    const lx = isRotatedLandscape ? dyFromCenter : dxFromCenter;
    const ly = isRotatedLandscape ? -dxFromCenter : dyFromCenter;
    const displayW = isRotatedLandscape ? rect.height : rect.width;
    const displayH = isRotatedLandscape ? rect.width : rect.height;
    const baseScale = (Math.min(canvas.width, canvas.height) / 900) * fullMapZoom;
    const wx = Math.round(lx / (baseScale * (displayW / canvas.width)));
    const wz = Math.round(ly / (baseScale * (displayH / canvas.height)));
    setFullMapCoords({ x: wx, z: wz });
    engine.setMapMarker({ x: wx, z: wz });
    soundEngine.playUiClick(true);
  };

  const formatTimer = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const activeWeapon = hud.slots[hud.activeSlot];
  const weaponSpec = activeWeapon ? WEAPONS[activeWeapon.weaponId] : WEAPONS.fists;

  return (
    <div
      className="absolute inset-0 z-20 pointer-events-none select-none overflow-hidden"
      style={{ fontSize: `${Math.round(settings.hudScale * 100)}%` }}
    >
      {/* Low Health Red Vignette */}
      {hud.hp <= 30 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(circle, transparent 52%, rgba(220, 38, 38, 0.55) 100%)',
          }}
        />
      )}

      {/* Freefall Speed Lines */}
      {hud.phase === 'freefall' && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-45">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="absolute w-0.5 h-32 bg-white/60 animate-speedline"
              style={{
                left: `${(i * 8.5 + 4) % 96}%`,
                top: `${(i * 17) % 70}%`,
                animationDelay: `${(i * 0.09) % 0.35}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Directional Damage Indicator Widget */}
      {hud.damageIndicators.length > 0 && (
        <>
          {/* Brief peripheral impact pulse */}
          {(() => {
            const peakOpacity = hud.damageIndicators.reduce((m, d) => Math.max(m, d.opacity), 0);
            return peakOpacity > 0.65 ? (
              <div
                className="absolute inset-0 pointer-events-none transition-opacity duration-150"
                style={{
                  opacity: Math.min(0.45, (peakOpacity - 0.65) * 1.2),
                  background:
                    'radial-gradient(circle at center, rgba(220,38,38,0) 56%, rgba(185,28,28,0.52) 100%)',
                }}
              />
            ) : null;
          })()}

          {/* Radial directional arcs around crosshair */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 sm:w-64 sm:h-64 pointer-events-none">
            {hud.damageIndicators.map((ind) => {
              const scale = 0.94 + ind.intensity * 0.14;
              return (
                <div
                  key={ind.id}
                  className="absolute inset-0 flex justify-center items-start"
                  style={{
                    opacity: ind.opacity,
                    transform: `rotate(${ind.angleDeg}deg) scale(${scale})`,
                  }}
                >
                  <svg
                    viewBox="0 0 120 40"
                    className="w-28 h-10 -mt-1 drop-shadow-[0_0_8px_rgba(239,68,68,0.85)]"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id={`dmgGrad-${ind.id}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fca5a5" stopOpacity="0.98" />
                        <stop offset="45%" stopColor="#ef4444" stopOpacity="0.92" />
                        <stop offset="100%" stopColor="#991b1b" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {/* Outward pointer chevron */}
                    <path
                      d="M60 2 L70 14 L60 10 L50 14 Z"
                      fill="#fecaca"
                      fillOpacity={0.95}
                    />
                    {/* Curved radial arc flanking the pointer */}
                    <path
                      d="M14 28 Q60 4 106 28 L98 35 Q60 15 22 35 Z"
                      fill={`url(#dmgGrad-${ind.id})`}
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Center Crosshair + Hit Markers */}
      {hud.phase !== 'plane' && !hud.inVehicle && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
          <div
            className="relative flex items-center justify-center"
            style={{ width: `${14 + hud.crosshairSpreadPx}px`, height: `${14 + hud.crosshairSpreadPx}px` }}
          >
            <div className="absolute top-0 w-0.5 h-2 bg-white shadow" />
            <div className="absolute bottom-0 w-0.5 h-2 bg-white shadow" />
            <div className="absolute left-0 h-0.5 w-2 bg-white shadow" />
            <div className="absolute right-0 h-0.5 w-2 bg-white shadow" />
            <div className="w-1 h-1 rounded-full bg-amber-400" />
          </div>
          {hud.hitMarkerTimer > 0 && (
            <div
              className={`absolute w-5 h-5 border-2 rotate-45 ${
                hud.headshotMarkerTimer > 0 ? 'border-rose-500 scale-125' : 'border-amber-300'
              }`}
            />
          )}
        </div>
      )}

      {/* Full-Viewport Drag-Aim & Desktop Pointer-Lock Look Layer */}
      <div
        ref={lookSurfaceRef}
        className="absolute inset-0 z-0 pointer-events-auto touch-none"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          aimTouchRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: 0 };
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic events
          }
        }}
        onPointerMove={(e) => {
          if (!aimTouchRef.current || aimTouchRef.current.id !== e.pointerId || !engine) return;
          const rawDx = e.clientX - aimTouchRef.current.x;
          const rawDy = e.clientY - aimTouchRef.current.y;
          aimTouchRef.current.x = e.clientX;
          aimTouchRef.current.y = e.clientY;
          aimTouchRef.current.moved += Math.hypot(rawDx, rawDy);
          const dx = isRotatedLandscape ? rawDy : rawDx;
          const dy = isRotatedLandscape ? -rawDx : rawDy;
          engine.addLookDelta(dx, dy);
        }}
        onPointerUp={(e) => {
          const cur = aimTouchRef.current;
          if (!cur || cur.id !== e.pointerId) return;
          const wasClick = cur.moved < 5 && e.pointerType === 'mouse' && e.button === 0;
          aimTouchRef.current = null;
          if (
            wasClick &&
            !fullMapOpen &&
            !backpackOpen &&
            !layoutEditorOpen &&
            !emoteMenuOpen &&
            document.pointerLockElement !== e.currentTarget
          ) {
            try {
              (e.currentTarget as HTMLElement).requestPointerLock?.();
            } catch {
              // Ignore iframe pointer lock denials; drag-to-look remains active
            }
          }
        }}
        onPointerCancel={(e) => {
          if (aimTouchRef.current?.id === e.pointerId) aimTouchRef.current = null;
        }}
      />

      {/* TOP BAR: Left Stats + Minimap + Squad | Center Compass | Right Settings + Big Jump */}
      <div className="relative z-10 pointer-events-none flex items-start justify-between p-1.5 sm:p-2 gap-2">
        {/* Top-Left Cluster */}
        <div className="flex flex-col gap-1 pointer-events-none">
          <div className="flex items-start gap-1.5 pointer-events-none">
            {/* ALIVE / KILL / SQ-KILL + Squad List */}
            <div className="flex flex-col gap-1 pointer-events-none">
              <div className="flex items-center gap-1.5 bg-slate-950/70 border border-white/25 px-2 py-0.5 text-[11px]">
                <div className="flex items-center gap-1 pr-2 border-r border-white/20">
                  <span className="text-slate-300 text-[9px] font-bold">ALIVE</span>
                  <span className="font-mono-num font-bold text-white">{hud.aliveCount}</span>
                </div>
                <div className="flex items-center gap-1 pr-2 border-r border-white/20">
                  <span className="text-slate-300 text-[9px] font-bold">KILL</span>
                  <span className="font-mono-num font-bold text-amber-300">{String(hud.kills).padStart(2, '0')}</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-300 text-[9px] font-bold">SQ-KILL</span>
                  <span className="font-mono-num font-bold text-emerald-300">{hud.squadKills}</span>
                </div>
              </div>

              {/* Squad Panel */}
              <div className="flex flex-col gap-0.5 w-36 sm:w-44">
                {hud.squad.map((m) => (
                  <div key={m.id} className="bg-slate-950/55 border border-white/15 px-1.5 py-0.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold truncate flex items-center gap-1 text-white">
                        <span
                          className="w-3.5 h-3.5 rounded-full text-[8px] font-bold flex items-center justify-center text-slate-950 shrink-0"
                          style={{ backgroundColor: m.color }}
                        >
                          {m.badgeNumber}
                        </span>
                        <span className="truncate">{m.name}</span>
                      </span>
                      {m.dead && <span className="text-rose-400 text-[9px] font-bold">DEAD</span>}
                    </div>
                    <div className="h-[3px] bg-slate-800/80 mt-0.5">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${Math.max(0, (m.hp / m.maxHp) * 100)}%`,
                          backgroundColor: m.knocked ? '#f59e0b' : '#f8fafc',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Gamepad HUD Layout Editor icon below Squad */}
              <div className="pointer-events-auto flex items-center gap-2 mt-0.5">
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    soundEngine.playUiClick();
                    setLayoutEditorOpen((v) => !v);
                  }}
                  className="w-7 h-7 rounded-full bg-slate-950/55 border border-white/30 hover:border-amber-400 flex items-center justify-center text-white cursor-pointer"
                  title="Edit HUD Controls"
                  aria-label="Edit HUD Controls"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Rotating Minimap with inner +/- & red alarm timer */}
            <div className="flex flex-col items-start gap-1">
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto relative border border-white/35 bg-slate-950/85 shadow-lg"
              >
                <canvas
                  ref={minimapCanvasRef}
                  width={108}
                  height={92}
                  onClick={() => {
                    soundEngine.playUiClick();
                    setFullMapOpen(true);
                  }}
                  className="w-[96px] h-[78px] sm:w-[112px] sm:h-[90px] cursor-pointer block"
                />
                {/* Inner corner +/- zoom controls matching reference */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    soundEngine.playUiClick();
                    setMinimapZoom((z) => Math.max(0.7, +(z - 0.2).toFixed(2)));
                  }}
                  className="absolute left-1 bottom-6 w-4 h-4 rounded-full bg-slate-950/75 hover:bg-slate-800 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Zoom out minimap"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    soundEngine.playUiClick();
                    setMinimapZoom((z) => Math.min(2.2, +(z + 0.2).toFixed(2)));
                  }}
                  className="absolute right-1 bottom-6 w-4 h-4 rounded-full bg-slate-950/75 hover:bg-slate-800 flex items-center justify-center text-white cursor-pointer"
                  aria-label="Zoom in minimap"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
                <div className="flex items-center justify-center gap-1.5 bg-slate-950/90 px-1.5 py-0.5 text-[11px] border-t border-white/15">
                  <AlarmClock className="w-3 h-3 text-rose-500" />
                  <span className="text-rose-500 font-mono-num font-bold tracking-wider">
                    {formatTimer(hud.zone.phaseTimerSec)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Top-Center Compass Bar & Waiting/Mode Banner */}
        <div className="flex flex-col items-center gap-1.5 pointer-events-none">
          <div className="bg-slate-950/55 border-b border-white/25 px-3 py-0.5 flex items-center gap-2.5">
            <Compass className="w-3 h-3 text-amber-400 shrink-0" />
            <div className="flex items-center gap-2.5 text-[11px] font-mono-num text-white/90">
              {[-60, -30, 0, 30, 60].map((offset) => {
                const deg = Math.round(((hud.playerYawDeg + offset) % 360 + 360) % 360);
                const snap45 = Math.round(deg / 45) * 45;
                const label = Math.abs(deg - snap45) <= 7 ? COMPASS_LABELS[snap45 % 360] : String(deg);
                return (
                  <span
                    key={offset}
                    className={offset === 0 ? 'text-orange-400 font-bold text-xs border-b-2 border-orange-400' : ''}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
            {hud.mapMarker && <MapPin className="w-3 h-3 text-amber-400" />}
          </div>

          {(hud.phase === 'killcam' || hud.killcamActive) && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center animate-pulse pointer-events-none">
              <div className="bg-rose-950/90 border-2 border-rose-500 text-rose-200 px-6 py-2 rounded shadow-2xl text-center">
                <div className="font-display font-extrabold text-sm uppercase tracking-widest text-rose-400">Kill Cam Replay</div>
                <div className="text-xs text-slate-300 font-mono mt-0.5">Attacker Perspective</div>
              </div>
            </div>
          )}

          {hud.phase === 'waiting' && (
            <div className="pointer-events-auto flex items-center gap-3 bg-slate-950/80 border border-amber-500/60 px-4 py-1">
              <div className="text-center">
                <div className="text-[9px] uppercase tracking-widest text-amber-300">Waiting Lobby</div>
                <div className="font-display text-xl font-extrabold text-white font-mono-num leading-none">
                  {hud.waitingTimerSec}s
                </div>
              </div>
              <button
                onClick={() => {
                  soundEngine.playUiConfirm();
                  engine?.skipWaitingLobby();
                }}
                className="px-2.5 py-1 bg-amber-500 text-slate-950 text-xs font-bold uppercase cursor-pointer"
              >
                Deploy Now
              </button>
            </div>
          )}

          {hud.tdmScoreBlue !== undefined && (
            <div className="flex items-center gap-3 bg-slate-950/75 border border-white/20 px-3 py-1 text-xs font-mono-num font-bold">
              <span className="text-sky-400">BLUE {hud.tdmScoreBlue}</span>
              <span className="text-slate-400">vs</span>
              <span className="text-rose-400">{hud.tdmScoreRed} RED</span>
            </div>
          )}

          {hud.waveNumber !== undefined && (
            <div className="bg-lime-950/80 border border-lime-500/60 px-3 py-1 text-xs font-bold text-lime-300">
              ZOMBIE WAVE {hud.waveNumber}
            </div>
          )}
        </div>

        {/* Top-Right: Settings, Leave, + BIG Circular JUMP Button */}
        <div className="pointer-events-auto flex items-start gap-2">
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  soundEngine.playUiClick(true);
                  onExitMatch();
                }}
                className="w-8 h-8 rounded-full bg-rose-950/60 border border-rose-400/50 hover:bg-rose-900/80 flex items-center justify-center text-rose-200 cursor-pointer"
                title="Leave Match"
                aria-label="Leave Match"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenSettings();
                }}
                className="w-9 h-9 rounded-full bg-slate-900/35 border border-white/40 hover:border-amber-400 flex items-center justify-center text-white cursor-pointer"
                title="Match Settings"
                aria-label="Match Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            {/* Right Utility Column below Settings: FP/TP, Emote + Throwable, Free Look + Scope */}
            <div className="flex flex-col items-end gap-1.5 mt-0.5">
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  if (engine) engine.input.fpTogglePressed = true;
                }}
                className="w-10 h-10 rounded-full bg-slate-900/35 border border-white/40 hover:border-amber-300 flex flex-col items-center justify-center text-white cursor-pointer shadow"
                title="Toggle First / Third Person Camera (V)"
                aria-label="Camera View Toggle"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="text-[8px] font-bold leading-none mt-0.5">{hud.isFirstPerson ? 'FP' : 'TP'}</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    setEmoteMenuOpen((v) => !v);
                  }}
                  className="w-10 h-10 rounded-full bg-slate-900/40 border-2 border-white/60 ring-2 ring-sky-300/40 hover:border-amber-300 flex items-center justify-center text-white cursor-pointer shadow"
                  title="Emotes"
                  aria-label="Emotes"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    soundEngine.vibrate(12);
                    if (engine) engine.input.throwPressed = true;
                  }}
                  className="relative w-10 h-10 rounded-full bg-slate-900/35 border border-white/40 hover:border-amber-300 flex items-center justify-center text-white cursor-pointer shadow"
                  title="Throw Grenade (G)"
                  aria-label="Throw Grenade"
                >
                  <GrenadeIcon className="w-4 h-4" />
                  <span className="absolute -bottom-0.5 -right-0.5 min-w-[14px] h-3.5 px-0.5 rounded-full bg-slate-950/90 border border-white/40 text-[8px] font-mono-num font-bold text-amber-300 flex items-center justify-center">
                    {hud.throwables[hud.activeThrowable]}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    soundEngine.vibrate(7);
                    if (engine) engine.input.freeLook = true;
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (engine) engine.input.freeLook = false;
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    if (engine) engine.input.freeLook = false;
                  }}
                  className="w-9 h-9 rounded-full bg-slate-900/45 border border-white/40 hover:border-amber-300 flex items-center justify-center text-white cursor-pointer shadow touch-none"
                  title="Hold for 360 Free Look (Alt)"
                  aria-label="Free Look"
                >
                  <Eye className="w-4 h-4" />
                </button>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    soundEngine.vibrate(8);
                    if (engine) engine.input.ads = !engine.input.ads;
                  }}
                  className={`w-11 h-11 rounded-full border-2 flex items-center justify-center cursor-pointer shadow transition-all ${
                    hud.isAds
                      ? 'bg-amber-500/80 text-slate-950 border-yellow-200 ring-2 ring-amber-300/60'
                      : 'bg-slate-900/45 text-white border-white/45 hover:border-amber-300'
                  }`}
                  title="Aim Down Sights / Scope"
                  aria-label="Scope ADS"
                >
                  <ScopeReticleIcon className="w-6 h-6" />
                </button>
              </div>
            </div>
          </div>

          {/* BIG Circular JUMP / HANDBRAKE DRIFT Button at Top-Right */}
          {hud.phase !== 'plane' && hud.phase !== 'freefall' && (
            hud.inVehicle ? (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  soundEngine.vibrate(10);
                  if (engine) engine.input.handbrake = true;
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  if (engine) engine.input.handbrake = false;
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  if (engine) engine.input.handbrake = false;
                }}
                className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full bg-rose-950/65 border-2 border-rose-400/70 hover:border-rose-300 active:scale-95 flex flex-col items-center justify-center text-rose-100 cursor-pointer shadow-xl select-none touch-none"
                title="Handbrake / Drift (Space)"
                aria-label="Handbrake Drift"
              >
                <span className="text-[11px] font-black tracking-wider">DRIFT</span>
                <span className="text-[9px] text-rose-200/80 font-semibold">BRAKE</span>
              </button>
            ) : (
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.vibrate(8);
                  if (engine) engine.input.jumpPressed = true;
                }}
                className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full bg-slate-900/45 border-2 border-white/50 hover:border-white active:scale-95 flex items-center justify-center text-white cursor-pointer shadow-xl"
                title="Jump (Space)"
                aria-label="Jump"
              >
                <JumpFigureIcon className="w-10 h-10 sm:w-11 sm:h-11" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Left-Side Kill Feed (compact, low opacity, no black box, positioned below minimap) */}
      <div className="absolute left-1.5 top-[156px] sm:top-44 flex flex-col gap-0.5 max-w-[168px] opacity-70 pointer-events-none">
        {killFeed.slice(0, 3).map((kf) => (
          <div
            key={kf.id}
            className="px-1 py-0 text-[9px] leading-tight flex items-center gap-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
          >
            <span className={kf.killerIsPlayerOrSquad ? 'text-amber-300 font-bold truncate max-w-[58px]' : 'text-white/90 font-semibold truncate max-w-[58px]'}>
              {kf.killer}
            </span>
            <span className="text-[8px] text-white/75 shrink-0">[{kf.weaponName}]</span>
            {kf.isHeadshot && <Crosshair className="w-2.5 h-2.5 text-rose-400 shrink-0" />}
            <span className="text-rose-300 font-semibold truncate max-w-[58px]">{kf.victim}</span>
          </div>
        ))}
      </div>

      {/* Center Status Toast & Reload/Heal Progress */}
      <div className="absolute left-1/2 top-20 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none">
        {!hud.inSafeZone && hud.phase === 'combat' && (
          <div className="bg-rose-950/65 px-2.5 py-0.5 text-[10px] font-bold text-rose-200">
            OUTSIDE SAFE ZONE · TAKING DAMAGE
          </div>
        )}
        {toast && (
          <div className="px-2 py-0.5 text-[10px] font-display font-bold uppercase tracking-wider text-amber-300 opacity-75 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {toast}
          </div>
        )}
        {(hud.reloadProgress > 0 || hud.healingProgress > 0) && (
          <div className="w-36 bg-slate-950/60 border border-white/20 p-1">
            <div className="text-[9px] text-center text-amber-300 mb-0.5">
              {hud.reloadProgress > 0 ? 'Reloading...' : 'Healing...'}
            </div>
            <div className="h-1 bg-slate-800/80">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${Math.round(Math.max(hud.reloadProgress, hud.healingProgress) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Quick-Pickup List (Center-Right above Weapon Bar) */}
      {hud.nearbyLoot.length > 0 && hud.phase !== 'plane' && (
        <div className="pointer-events-auto absolute right-4 bottom-48 flex flex-col gap-1 w-48">
          {hud.nearbyLoot.map((item) => (
            <button
              key={item.id}
              onClick={() => engine?.collectLootItem(item.id)}
              className="px-2.5 py-1.5 bg-slate-950/90 hover:bg-amber-500/20 border border-amber-400/50 text-left text-xs text-white flex items-center justify-between gap-1.5 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {renderLootIcon(item)}
                <span className="truncate font-semibold">{item.name}</span>
              </span>
              <span className="text-[10px] text-amber-300 font-bold shrink-0">PICK</span>
            </button>
          ))}
        </div>
      )}

      {/* Plane / Freefall / Parachute Readouts & Action Buttons */}
      {(hud.phase === 'plane' || hud.phase === 'freefall' || hud.phase === 'parachute') && (
        <div className="pointer-events-auto absolute right-6 bottom-28 flex flex-col items-end gap-2">
          {hud.phase !== 'plane' && (
            <div className="bg-slate-950/85 border border-slate-700 px-3 py-2 text-right font-mono-num">
              <div className="text-[10px] text-slate-400">ALTITUDE · SPEED</div>
              <div className="text-sm font-bold text-amber-300">
                {hud.altitudeM}m · {hud.verticalSpeedMs} m/s
              </div>
            </div>
          )}
          {hud.phase === 'plane' && (
            <button
              onClick={() => engine?.forceJumpFromPlane()}
              className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-xl uppercase tracking-wider angled-panel flex items-center gap-2 cursor-pointer shadow-xl"
              title="Jump from Plane (Space)"
            >
              <JumpFigureIcon className="w-6 h-6" />
              <span>JUMP</span>
            </button>
          )}
          {hud.phase === 'freefall' && (
            <button
              onClick={() => engine?.forceDeployParachute()}
              className="px-5 py-2.5 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-extrabold text-lg uppercase tracking-wider angled-panel flex items-center gap-2 cursor-pointer shadow-xl"
              title="Deploy Parachute (Space)"
            >
              <ParachuteIcon className="w-6 h-6" />
              <span>PARACHUTE</span>
            </button>
          )}
        </div>
      )}

      {/* Left-hand Quick Fire / Claw button (below minimap, matching reference) */}
      {hud.phase !== 'plane' && hud.phase !== 'freefall' && (
        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            if (engine) engine.input.firing = true;
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            if (engine) engine.input.firing = false;
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            if (engine) engine.input.firing = false;
          }}
          className="pointer-events-auto absolute left-56 sm:left-72 top-24 z-10 w-11 h-11 rounded-full bg-slate-900/45 border border-white/40 active:scale-95 flex items-center justify-center text-white cursor-pointer shadow touch-none"
          title={weaponSpec.id === 'fists' ? 'Left Punch' : 'Left Fire'}
          aria-label={weaponSpec.id === 'fists' ? 'Left Punch' : 'Left Fire'}
        >
          {weaponSpec.id === 'fists' ? (
            <FistPunchIcon className="w-6 h-6" />
          ) : (
            <FireBulletIcon className="w-6 h-6" />
          )}
        </button>
      )}

      {/* BOTTOM CONTROLS & WEAPON SLOTS */}
      <div className="absolute inset-x-0 bottom-0 z-10 pointer-events-none px-2.5 pb-2 pt-1 flex items-end justify-between gap-2">
        {/* Left Controls: Ergonomic Arc (Yellow Backpack, Auto-Sprint, Brick Wall, Joystick, Medkit) */}
        <div className="pointer-events-auto relative flex items-end gap-2">
          <div className="flex flex-col items-start gap-1">
            {/* Upper Row above Joystick: Yellow Backpack + Auto-Sprint + Brick Wall */}
            <div className="flex items-end gap-2 mb-0.5">
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.playUiClick();
                  setBackpackOpen(true);
                }}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-900/45 border border-white/45 hover:border-amber-300 active:scale-95 flex items-center justify-center cursor-pointer shadow-md"
                title="Backpack"
                aria-label="Backpack"
              >
                <TacticalBackpackIcon className="w-7 h-7" />
              </button>

              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.playUiClick();
                  if (engine) engine.input.autoSprint = !engine.input.autoSprint;
                }}
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border flex items-center justify-center cursor-pointer shadow-md active:scale-95 transition-all ${
                  hud.isAutoSprint
                    ? 'bg-amber-500/75 text-slate-950 border-yellow-200 ring-2 ring-amber-300/60'
                    : 'bg-slate-900/45 text-white border-white/45 hover:border-amber-300'
                }`}
                title="Toggle Auto-Sprint"
                aria-label="Auto Sprint"
              >
                <SprintFigureIcon className="w-7 h-7 sm:w-8 sm:h-8" />
              </button>

              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.vibrate(10);
                  if (engine) engine.input.buildWallPressed = true;
                }}
                className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-slate-900/45 border border-white/45 hover:border-amber-300 active:scale-95 flex flex-col items-center justify-center text-white cursor-pointer shadow-md"
                title="Place Brick Cover Wall (Q)"
                aria-label="Build Cover Wall"
              >
                <CoverWallIcon className="w-7 h-7 sm:w-8 sm:h-8" />
                <span className="absolute -bottom-0.5 px-1.5 rounded-sm bg-slate-950/75 text-[10px] font-mono-num font-bold text-white leading-tight">
                  {hud.wallKits}
                </span>
              </button>
            </div>

            {/* Bottom-Left: Medkit + Virtual Movement Joystick */}
            <div className="flex items-end gap-2">
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.playUiClick();
                  if (engine) engine.input.healPressed = true;
                }}
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-900/45 border border-white/45 hover:border-emerald-300 active:scale-95 flex flex-col items-center justify-center text-white cursor-pointer shadow-md"
                title="Use Medkit / Bandage (H)"
                aria-label="Heal"
              >
                <MedkitBoxIcon className="w-5 h-5" />
                <span className="text-[10px] font-mono-num font-bold leading-none mt-0.5">
                  {hud.medkits + hud.bandages}
                </span>
              </button>

              {/* Virtual Movement Joystick */}
              <div
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-900/25 border border-white/35 flex items-center justify-center touch-none"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  joyOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!joyOriginRef.current || joyOriginRef.current.id !== e.pointerId || !engine) return;
                  const sx = e.clientX - joyOriginRef.current.x;
                  const sy = e.clientY - joyOriginRef.current.y;
                  const dx = isRotatedLandscape ? sy : sx;
                  const dy = isRotatedLandscape ? sx : -sy;
                  const maxR = 40;
                  const dist = Math.hypot(dx, dy);
                  const clamped = Math.min(dist, maxR);
                  const nx = dist > 0 ? (dx / dist) * (clamped / maxR) : 0;
                  const ny = dist > 0 ? (dy / dist) * (clamped / maxR) : 0;
                  setJoyKnob({ x: nx * maxR, y: -ny * maxR });
                  engine.input.moveX = nx;
                  engine.input.moveY = ny;
                  engine.input.sprint = ny > 0.85;
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  if (joyOriginRef.current?.id !== e.pointerId) return;
                  joyOriginRef.current = null;
                  setJoyKnob({ x: 0, y: 0 });
                  if (engine) {
                    engine.input.moveX = 0;
                    engine.input.moveY = 0;
                    engine.input.sprint = false;
                  }
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  if (joyOriginRef.current?.id !== e.pointerId) return;
                  joyOriginRef.current = null;
                  setJoyKnob({ x: 0, y: 0 });
                  if (engine) {
                    engine.input.moveX = 0;
                    engine.input.moveY = 0;
                    engine.input.sprint = false;
                  }
                }}
              >
                <div
                  className="w-10 h-10 rounded-full bg-white/35 border-2 border-white/70 shadow-lg pointer-events-none"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>
            </div>

            {settings.showFps && (
              <div className="font-mono-num text-[9px] text-white/80 pl-1">
                FPS: {hud.fps}
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Center: Sleek Glass Weapon Bar (2 Gun Slots + Melee Slot with Swap Tab) + White HP Strip */}
        <div className="pointer-events-auto flex flex-col items-center gap-1 max-w-[400px] w-full">
          <div className="flex items-end gap-1.5 w-full justify-center">
            {/* Main 2 Gun Slots inside shared translucent panel */}
            <div className="flex-1 flex items-stretch bg-slate-900/45 border border-white/25">
              {([0, 1] as Array<0 | 1>).map((slotIdx) => {
                const inst = hud.slots[slotIdx];
                const isSelected = hud.activeSlot === slotIdx;
                const spec = inst ? WEAPONS[inst.weaponId] : null;
                return (
                  <button
                    key={slotIdx}
                    onClick={() => {
                      soundEngine.playUiClick();
                      engine?.selectWeaponSlot(slotIdx);
                    }}
                    className={`flex-1 px-2 py-1.5 flex flex-col justify-between text-left cursor-pointer transition-colors ${
                      slotIdx === 0 ? 'border-r border-white/15' : ''
                    } ${isSelected ? 'bg-amber-500/20 ring-1 ring-inset ring-amber-400/80 text-white' : 'text-slate-200'}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-bold uppercase truncate opacity-85">
                        {spec ? spec.name : `Slot ${slotIdx + 1}`}
                      </span>
                      {spec && (
                        <WeaponSilhouetteIcon
                          category={spec.category}
                          className={`w-7 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-white/70'}`}
                        />
                      )}
                    </div>
                    <div className="font-mono-num text-[11px] text-slate-200 leading-tight mt-0.5">
                      {inst && inst.weaponId !== 'fists'
                        ? `${inst.ammoInMag}/${inst.reserveAmmo}`
                        : '-/-'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Melee Slot (Slot 2) with Quick-Swap chevron tab on top */}
            {(() => {
              const meleeInst = hud.slots[2];
              const isMeleeSelected = hud.activeSlot === 2;
              const meleeSpec = meleeInst ? WEAPONS[meleeInst.weaponId] : WEAPONS.fists;
              return (
                <div className="flex flex-col items-stretch">
                  <button
                    onClick={() => {
                      soundEngine.playUiClick();
                      engine?.quickSwapWeapon();
                    }}
                    className="h-3.5 bg-slate-900/50 border border-b-0 border-white/25 hover:bg-amber-500/30 flex items-center justify-center text-white cursor-pointer"
                    title="Quick Swap Weapon"
                    aria-label="Quick Swap Weapon"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => {
                      soundEngine.playUiClick();
                      engine?.selectWeaponSlot(2);
                    }}
                    className={`w-14 h-11 border flex items-center justify-center cursor-pointer transition-colors ${
                      isMeleeSelected
                        ? 'bg-slate-950/75 border-amber-400 text-white'
                        : 'bg-slate-950/50 border-white/25 text-slate-200'
                    }`}
                    title={meleeSpec.name}
                    aria-label={meleeSpec.name}
                  >
                    <WeaponSilhouetteIcon category={meleeSpec.category} className="w-7 h-7" />
                  </button>
                </div>
              );
            })()}
          </div>

          {/* Sleek White HP & Armor Strip along bottom edge */}
          <div className="w-full flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 text-[9px] font-mono-num text-sky-300 bg-slate-950/55 border border-white/20 px-1 py-0.5 shrink-0">
              <Shield className="w-3 h-3" />
              <span>{hud.armorLv}/{hud.helmetLv}</span>
            </div>
            <div className="flex-1 flex flex-col gap-0.5">
              {hud.energy > 0 && (
                <div className="h-[2px] bg-amber-400" style={{ width: `${hud.energy}%` }} />
              )}
              <div className="h-2.5 bg-slate-950/60 border border-white/45 overflow-hidden">
                <div
                  className={`h-full transition-all ${hud.hp > 35 ? 'bg-white' : 'bg-rose-500'}`}
                  style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
                />
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold text-white bg-slate-950/55 border border-white/20 px-1 py-0.5 w-8 text-center">
              {hud.hp}
            </span>
          </div>
        </div>

        {/* Right Controls: Vehicle/Revive contextual + Bottom-Right Combat Arc (Reload, Big Fire/Punch, Crouch, Prone) */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {/* Contextual Drive / Horn / Revive */}
          {(hud.nearbyVehicle || hud.inVehicle || hud.nearbyKnockedAlly) && (
            <div className="flex items-center gap-1.5">
              {hud.inVehicle && (
                <div className="px-2.5 h-9 rounded-full bg-slate-950/75 border border-white/20 text-[10px] font-bold text-white flex items-center gap-2 shadow-lg">
                  <span className="text-amber-300 uppercase">{hud.vehicleType}</span>
                  <span className="text-sky-300">G{hud.vehicleGear}</span>
                  <span className="text-slate-300 tabular-nums">{hud.vehicleRpm} RPM</span>
                  <span className={hud.vehicleHpPct <= 35 ? 'text-rose-400 tabular-nums' : 'text-emerald-300 tabular-nums'}>
                    {hud.vehicleHpPct}%
                  </span>
                </div>
              )}
              {(hud.nearbyVehicle || hud.inVehicle) && (
                <button
                  onClick={() => engine && (engine.input.vehicleTogglePressed = true)}
                  className="px-3 h-9 rounded-full bg-amber-500/90 border border-yellow-200 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer shadow-lg"
                  title={hud.inVehicle ? 'Exit Vehicle (E)' : 'Drive Vehicle (E)'}
                >
                  <Car className="w-4 h-4" />
                  <span>{hud.inVehicle ? `Exit (${hud.vehicleSpeedKmh}km/h)` : 'Drive'}</span>
                </button>
              )}
              {hud.inVehicle && (
                <button
                  onClick={() => {
                    soundEngine.vibrate(14);
                    if (engine) engine.input.hornPressed = true;
                  }}
                  className="w-9 h-9 rounded-full bg-slate-900/50 border border-amber-400 text-amber-300 flex items-center justify-center cursor-pointer shadow"
                  title="Vehicle Horn"
                  aria-label="Vehicle Horn"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              )}
              {hud.nearbyKnockedAlly && (
                <button
                  onClick={() => {
                    soundEngine.playUiClick(true);
                    if (engine) engine.input.interactPressed = true;
                  }}
                  className="px-3 h-9 rounded-full bg-emerald-500/90 border border-emerald-200 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer shadow-lg"
                  title="Revive Teammate (F)"
                >
                  <HeartHandshake className="w-4 h-4" />
                  <span>REVIVE</span>
                </button>
              )}
            </div>
          )}

          {/* Ergonomic Bottom-Right Combat Arc */}
          <div className="flex items-end gap-2">
            {/* Reload circular button (bottom-left of right cluster) */}
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                soundEngine.vibrate(8);
                if (engine) engine.input.reloadPressed = true;
              }}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-900/45 border border-white/45 hover:border-amber-300 active:scale-95 flex items-center justify-center text-white cursor-pointer shadow-md mb-1"
              title="Reload Weapon (R)"
              aria-label="Reload"
            >
              <ReloadBulletIcon className="w-6 h-6" />
            </button>

            {/* Big FIRE / PUNCH circular button */}
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                if (engine) engine.input.firing = true;
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                if (engine) engine.input.firing = false;
              }}
              onPointerCancel={(e) => {
                e.stopPropagation();
                if (engine) engine.input.firing = false;
              }}
              className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full bg-slate-900/50 active:scale-95 border-2 border-white/55 hover:border-amber-300 flex items-center justify-center text-white shadow-xl cursor-pointer mb-5 touch-none"
              title={weaponSpec.id === 'fists' ? 'Punch' : 'Fire Weapon'}
              aria-label={weaponSpec.id === 'fists' ? 'Punch' : 'Fire Weapon'}
            >
              {weaponSpec.id === 'fists' ? (
                <FistPunchIcon className="w-9 h-9 sm:w-10 sm:h-10" />
              ) : (
                <FireBulletIcon className="w-9 h-9 sm:w-10 sm:h-10" />
              )}
            </button>

            {/* Right Edge Stack: CROUCH above PRONE */}
            <div className="flex flex-col items-center gap-2">
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.vibrate(8);
                  if (engine) engine.input.crouchToggle = true;
                }}
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 flex items-center justify-center cursor-pointer shadow-md active:scale-95 transition-all ${
                  hud.stance === 'crouch'
                    ? 'bg-amber-500/75 text-slate-950 border-yellow-200 ring-2 ring-amber-300/60'
                    : 'bg-slate-900/45 text-white border-white/45 hover:border-amber-300'
                }`}
                title="Crouch (C)"
                aria-label="Crouch"
              >
                <CrouchFigureIcon className="w-7 h-7 sm:w-8 sm:h-8" />
              </button>

              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  soundEngine.vibrate(8);
                  if (engine) engine.input.proneToggle = true;
                }}
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 flex items-center justify-center cursor-pointer shadow-md active:scale-95 transition-all ${
                  hud.stance === 'prone'
                    ? 'bg-amber-500/75 text-slate-950 border-yellow-200 ring-2 ring-amber-300/60'
                    : 'bg-slate-900/45 text-white border-white/45 hover:border-amber-300'
                }`}
                title="Prone (Z)"
                aria-label="Prone"
              >
                <ProneFigureIcon className="w-7 h-7 sm:w-8 sm:h-8" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Emotes Popup */}
      {emoteMenuOpen && (
        <div className="pointer-events-auto absolute right-4 bottom-44 bg-slate-950/95 border border-amber-500/40 p-2 flex flex-col gap-1">
          {['Salute', 'Victory Wave', 'Flex'].map((em) => (
            <button
              key={em}
              onClick={() => {
                soundEngine.playUiClick();
                engine?.triggerEmote(em);
                setEmoteMenuOpen(false);
              }}
              className="px-3 py-1.5 text-xs text-left text-white hover:bg-amber-500/20 cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Backpack Drawer */}
      {backpackOpen && (
        <div className="absolute inset-0 z-40 pointer-events-auto bg-black/75 flex items-center justify-center p-3">
          <div className="bg-slate-950 border border-amber-500/45 w-full max-w-md p-4 angled-panel">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-lg font-bold uppercase text-amber-400">
                Tactical Backpack (Lv.{hud.backpackLv})
              </h3>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  setBackpackOpen(false);
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-900 p-2.5 border border-slate-800">Medkits: {hud.medkits}</div>
              <div className="bg-slate-900 p-2.5 border border-slate-800">Bandages: {hud.bandages}</div>
              <div className="bg-slate-900 p-2.5 border border-slate-800">Energy Drinks: {hud.energies}</div>
              <div className="bg-slate-900 p-2.5 border border-slate-800">Cover Wall Kits: {hud.wallKits}</div>
              <div className="bg-slate-900 p-2.5 border border-slate-800">Frag Grenades: {hud.throwables.frag}</div>
              <div className="bg-slate-900 p-2.5 border border-slate-800">Smoke / Flash: {hud.throwables.smoke}/{hud.throwables.flash}</div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  engine?.cycleThrowable();
                }}
                className="px-3 py-1.5 bg-slate-800 text-xs text-amber-300 cursor-pointer"
              >
                Active Throwable: {hud.activeThrowable.toUpperCase()}
              </button>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  setBackpackOpen(false);
                }}
                className="px-4 py-1.5 bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HUD Layout Scale Editor */}
      {layoutEditorOpen && (
        <div className="absolute inset-0 z-40 pointer-events-auto bg-black/75 flex items-center justify-center p-3">
          <div className="bg-slate-950 border border-amber-500/45 w-full max-w-sm p-4 angled-panel">
            <h3 className="font-display text-lg font-bold uppercase text-amber-400 mb-3">HUD Controls Editor</h3>
            <label className="block text-xs text-slate-300 mb-1">
              HUD Scale: {Math.round(settings.hudScale * 100)}%
            </label>
            <input
              type="range"
              min={0.8}
              max={1.25}
              step={0.05}
              value={settings.hudScale}
              onChange={(e) =>
                onUpdateSettings((prev) => ({ ...prev, hudScale: parseFloat(e.target.value) }))
              }
              className="w-full accent-amber-500"
            />
            <label className="block text-xs text-slate-300 mt-3 mb-1">
              Look Sensitivity: {settings.lookSensitivity.toFixed(2)}
            </label>
            <input
              type="range"
              min={0.4}
              max={2.4}
              step={0.05}
              value={settings.lookSensitivity}
              onChange={(e) =>
                onUpdateSettings((prev) => ({ ...prev, lookSensitivity: parseFloat(e.target.value) }))
              }
              className="w-full accent-amber-500"
            />
            <label className="block text-xs text-slate-300 mt-3 mb-1">
              ADS Scope Sensitivity: {settings.adsSensitivity.toFixed(2)}
            </label>
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.05}
              value={settings.adsSensitivity}
              onChange={(e) =>
                onUpdateSettings((prev) => ({ ...prev, adsSensitivity: parseFloat(e.target.value) }))
              }
              className="w-full accent-amber-500"
            />
            <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
              <span>Auto-Sprint</span>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  if (engine) engine.input.autoSprint = !engine.input.autoSprint;
                }}
                className={`px-3 py-1 border font-bold cursor-pointer ${
                  hud.isAutoSprint
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-900 text-slate-300 border-slate-700'
                }`}
              >
                {hud.isAutoSprint ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  onUpdateSettings((prev) => ({
                    ...prev,
                    hudScale: 1,
                    lookSensitivity: 1,
                    adsSensitivity: 0.75,
                  }));
                }}
                className="px-3 py-1.5 bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Reset
              </button>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  setLayoutEditorOpen(false);
                }}
                className="px-4 py-1.5 bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Apply Layout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL MAP OVERLAY */}
      {fullMapOpen && (
        <div className="absolute inset-0 z-50 pointer-events-auto bg-black/85 flex items-center justify-center p-2 sm:p-3">
          <div className="bg-slate-950 border border-amber-500/50 p-2.5 sm:p-3 flex flex-col gap-2 max-w-[600px] w-full max-h-full overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="font-display font-bold text-base sm:text-lg uppercase text-amber-400">
                Tactical Sector Map · Tap to Place Pin
              </div>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  setFullMapOpen(false);
                }}
                className="w-7 h-7 bg-slate-900 border border-slate-700 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative flex justify-center bg-slate-900 border border-slate-800 p-1">
              <canvas
                ref={fullMapCanvasRef}
                width={560}
                height={420}
                onClick={handleFullMapTap}
                className="w-full max-w-[330px] sm:max-w-[440px] aspect-[4/3] mx-auto block cursor-crosshair"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    setFullMapZoom((z) => Math.max(0.85, +(z - 0.2).toFixed(2)));
                  }}
                  className="px-2 py-1 bg-slate-800 text-white cursor-pointer"
                >
                  -
                </button>
                <input
                  type="range"
                  min={0.85}
                  max={2.2}
                  step={0.05}
                  value={fullMapZoom}
                  onChange={(e) => setFullMapZoom(parseFloat(e.target.value))}
                  className="w-28 accent-amber-500"
                />
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    setFullMapZoom((z) => Math.min(2.2, +(z + 0.2).toFixed(2)));
                  }}
                  className="px-2 py-1 bg-slate-800 text-white cursor-pointer"
                >
                  +
                </button>
                <span className="font-mono-num text-amber-300">{fullMapZoom.toFixed(1)}x</span>
              </div>

              <div className="flex items-center gap-2">
                {fullMapCoords && (
                  <span className="font-mono-num text-slate-300">
                    Coords: ({fullMapCoords.x}, {fullMapCoords.z})
                  </span>
                )}
                <button
                  onClick={() => {
                    soundEngine.playUiClick();
                    setFullMapZoom(1.0);
                  }}
                  className="px-2.5 py-1 bg-slate-800 text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5 text-amber-400" />
                  <span>Locate</span>
                </button>
                <button
                  onClick={() => {
                    soundEngine.playUiClick(true);
                    if (hud.mapMarker) engine?.setMapMarker(null);
                    else engine?.setMapMarker({ x: Math.round(hud.playerX), z: Math.round(hud.playerZ) });
                  }}
                  className="px-3 py-1 bg-amber-500 text-slate-950 font-bold cursor-pointer"
                >
                  {hud.mapMarker ? 'Remove Marker' : 'Add Marker'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
