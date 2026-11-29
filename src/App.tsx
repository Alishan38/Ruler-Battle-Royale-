import { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { LoadingScreen } from './components/LoadingScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { MatchHUD } from './components/MatchHUD';
import { ModeSelectScreen } from './components/ModeSelectScreen';
import { ResultScreen } from './components/ResultScreen';
import { SettingsScreen, StoreScreen, WeaponsScreen } from './components/SubScreens';
import { GameEngine } from './engine/GameEngine';
import { createInitialSafeZone } from './engine/zoneAndCombatLogic';
import { useGameStore } from './state/useGameStore';
import {
  KillFeedEntry,
  MapId,
  MatchHudSnapshot,
  MatchResultSummary,
  MatchRuleType,
  QueueMode,
  ScreenId,
} from './types/game';

const INITIAL_HUD: MatchHudSnapshot = {
  phase: 'waiting',
  aliveCount: 50,
  totalCount: 50,
  kills: 0,
  squadKills: 0,
  damageDealt: 0,
  waitingTimerSec: 9,
  zone: createInitialSafeZone(840),
  playerX: 0,
  playerY: 0,
  playerZ: 0,
  playerYawDeg: 0,
  hp: 100,
  maxHp: 100,
  energy: 0,
  armorLv: 0,
  armorDurability: 0,
  helmetLv: 0,
  backpackLv: 1,
  medkits: 1,
  bandages: 3,
  energies: 1,
  wallKits: 9,
  throwables: { frag: 2, smoke: 1, flash: 1 },
  activeThrowable: 'frag',
  slots: [
    null,
    null,
    {
      weaponId: 'fists',
      ammoInMag: 0,
      reserveAmmo: 0,
      attachments: { scope: 'iron', grip: 'none', mag: 'standard', muzzle: 'none' },
    },
  ],
  activeSlot: 2,
  stamina: 100,
  stance: 'stand',
  isAds: false,
  isFirstPerson: false,
  isFreeLook: false,
  isAutoSprint: false,
  inVehicle: false,
  vehicleType: null,
  vehicleSpeedKmh: 0,
  vehicleRpm: 0,
  vehicleGear: 1,
  vehicleHpPct: 100,
  nearbyVehicle: false,
  nearbyLoot: [],
  nearbyKnockedAlly: false,
  altitudeM: 0,
  verticalSpeedMs: 0,
  planeProgress: 0,
  planeStart: { x: -360, z: -240 },
  planeEnd: { x: 360, z: 240 },
  planePos: { x: 0, z: 0 },
  mapMarker: null,
  squad: [],
  minimapEntities: [],
  inSafeZone: true,
  crosshairSpreadPx: 8,
  hitMarkerTimer: 0,
  headshotMarkerTimer: 0,
  damageDirectionDeg: null,
  damageIndicators: [],
  fps: 60,
  reloadProgress: 0,
  healingProgress: 0,
  emoting: null,
  killcamActive: false,
};

export default function App() {
  const {
    profile,
    setProfile,
    settings,
    setSettings,
    recordMatchResult,
    purchaseOrEquipItem,
    claimMission,
    grantFreeReward,
    getLeaderboard,
  } = useGameStore();

  const [screen, setScreen] = useState<ScreenId>('lobby');
  const [previousScreen, setPreviousScreen] = useState<ScreenId>('lobby');
  const [queueMode, setQueueMode] = useState<QueueMode>('squad');
  const [selectedMap, setSelectedMap] = useState<MapId>('desert_registan');
  const [ruleType, setRuleType] = useState<MatchRuleType>('ranked');
  const [hud, setHud] = useState<MatchHudSnapshot>(INITIAL_HUD);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [toastText, setToastText] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(null);
  const [muted, setMuted] = useState(false);

  const [viewport, setViewport] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Mobile rotated landscape mode: auto-rotates 90deg whenever viewport is portrait (height > width)
  const isRotatedLandscape = viewport.h > viewport.w;

  useEffect(() => {
    const updateSize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);

    // Attempt native landscape lock when supported by mobile browser
    const lockLandscape = () => {
      const ori = screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } };
      if (window.screen?.orientation && 'lock' in window.screen.orientation) {
        (window.screen.orientation as unknown as { lock: (m: string) => Promise<void> })
          .lock('landscape')
          .catch(() => {});
      } else if (ori?.orientation?.lock) {
        ori.orientation.lock('landscape').catch(() => {});
      }
    };
    window.addEventListener('pointerdown', lockLandscape, { once: true });

    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 2600);
  }, []);

  useEffect(() => {
    soundEngine.syncSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!canvasContainerRef.current) return;
    const engine = new GameEngine(canvasContainerRef.current, profile, settings, {
      onHudUpdate: (snap) => setHud(snap),
      onKillFeed: (entry) => setKillFeed((prev) => [entry, ...prev].slice(0, 6)),
      onToast: (msg) => showToast(msg),
      onMatchEnd: (summary) => {
        setMatchResult(summary);
        recordMatchResult(summary);
        setScreen('result');
        showToast('Score Updated');
      },
    });
    engineRef.current = engine;
    engine.setRotatedLandscape(window.innerHeight > window.innerWidth);
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setRotatedLandscape(isRotatedLandscape);
  }, [isRotatedLandscape]);

  useEffect(() => {
    engineRef.current?.updateProfileAndSettings(profile, settings);
  }, [profile, settings]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const navigate = (next: ScreenId) => {
    soundEngine.playUiClick();
    if (!muted && next === 'lobby') {
      soundEngine.startLobbyMusic();
    }
    setPreviousScreen(screen);
    setScreen(next);
  };

  const startBattleFlow = (mapOverride?: MapId) => {
    soundEngine.playUiConfirm();
    soundEngine.stopLobbyMusic();
    if (mapOverride) setSelectedMap(mapOverride);
    setKillFeed([]);
    setMatchResult(null);
    setScreen('loading');
  };

  const handleLoadingComplete = useCallback(() => {
    engineRef.current?.startMatch(selectedMap, queueMode, ruleType);
    setScreen('match');
  }, [selectedMap, queueMode, ruleType]);

  const returnToLobby = () => {
    soundEngine.playUiClick();
    engineRef.current?.enterLobby();
    setScreen('lobby');
    if (!muted) soundEngine.startLobbyMusic();
  };

  const stageStyle: React.CSSProperties = isRotatedLandscape
    ? {
        position: 'fixed',
        left: '50%',
        top: '50%',
        width: `${viewport.h}px`,
        height: `${viewport.w}px`,
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
      }
    : {
        position: 'relative',
        width: '100%',
        height: '100%',
      };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080b12]">
      <div style={stageStyle} className="overflow-hidden bg-[#080b12]">
        {/* Isolated WebGL Viewport Container */}
        <div ref={canvasContainerRef} className="absolute inset-0 w-full h-full" />

        {screen === 'lobby' && (
          <LobbyScreen
            profile={profile}
            settings={settings}
            queueMode={queueMode}
            selectedMap={selectedMap}
            ruleType={ruleType}
            toastText={toastText}
            muted={muted}
            leaderboard={getLeaderboard()}
            onToggleMute={handleToggleMute}
            onChangeQueueMode={(q) => {
              soundEngine.playUiClick();
              setQueueMode(q);
            }}
            onNavigate={navigate}
            onStartBattle={() => startBattleFlow()}
            onGrantFreeReward={(c, cash) => {
              soundEngine.playUiClick();
              grantFreeReward(c, cash);
            }}
            onRename={(name) => {
              setProfile((p) => ({ ...p, name }));
              showToast('Callsign Updated');
            }}
            onToggleHideBanner={() => {
              soundEngine.playUiClick();
              setSettings((s) => ({ ...s, hideBannerAd: !s.hideBannerAd }));
            }}
            onClaimMission={(id) => {
              soundEngine.playUiClick();
              claimMission(id);
              showToast('Mission Reward Claimed');
            }}
            onShowToast={showToast}
          />
        )}

        {screen === 'modeSelect' && (
          <ModeSelectScreen
            selectedMap={selectedMap}
            ruleType={ruleType}
            onSelectRule={(r) => {
              soundEngine.playUiClick();
              setRuleType(r);
            }}
            onSelectMapAndStart={(mId) => startBattleFlow(mId)}
            onBack={() => navigate('lobby')}
          />
        )}

        {screen === 'loading' && (
          <LoadingScreen
            mapId={selectedMap}
            ruleType={ruleType}
            onComplete={handleLoadingComplete}
          />
        )}

        {screen === 'match' && (
          <MatchHUD
            engine={engineRef.current}
            hud={hud}
            mapId={selectedMap}
            killFeed={killFeed}
            toast={toastText}
            settings={settings}
            isRotatedLandscape={isRotatedLandscape}
            onUpdateSettings={setSettings}
            onOpenSettings={() => navigate('settings')}
            onExitMatch={returnToLobby}
          />
        )}

        {screen === 'result' && matchResult && (
          <ResultScreen
            result={matchResult}
            onReturnLobby={returnToLobby}
            onPlayAgain={() => startBattleFlow()}
          />
        )}

        {(screen === 'store' || screen === 'inventory') && (
          <StoreScreen
            profile={profile}
            mode={screen}
            onPurchaseOrEquip={(id, cat, coins, gold) => {
              soundEngine.playUiClick();
              const ok = purchaseOrEquipItem(id, cat, coins, gold);
              if (ok) showToast('Gear Equipped');
            }}
            onBack={() => navigate('lobby')}
          />
        )}

        {screen === 'weapons' && <WeaponsScreen onBack={() => navigate('lobby')} />}

        {screen === 'settings' && (
          <SettingsScreen
            settings={settings}
            onUpdate={setSettings}
            onBack={() => setScreen(previousScreen === 'match' ? 'match' : 'lobby')}
          />
        )}
      </div>
    </div>
  );
}
