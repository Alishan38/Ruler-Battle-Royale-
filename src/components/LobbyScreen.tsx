import React, { useState } from 'react';
import {
  Award,
  BarChart2,
  Coins,
  Crosshair,
  Edit3,
  FileText,
  Gamepad2,
  Gift,
  LogOut,
  Package,
  Settings,
  ShoppingBag,
  Star,
  Ticket,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { MAPS, STORE_ITEMS } from '../data/gameData';
import { getRankTierInfo } from '../engine/zoneAndCombatLogic';
import { LeaderboardEntry } from '../state/useGameStore';
import { GameSettings, MapId, MatchRuleType, PlayerProfile, QueueMode, ScreenId } from '../types/game';

interface LobbyScreenProps {
  profile: PlayerProfile;
  settings: GameSettings;
  queueMode: QueueMode;
  selectedMap: MapId;
  ruleType: MatchRuleType;
  toastText: string | null;
  muted: boolean;
  leaderboard: LeaderboardEntry[];
  onToggleMute: () => void;
  onChangeQueueMode: (q: QueueMode) => void;
  onNavigate: (s: ScreenId) => void;
  onStartBattle: () => void;
  onGrantFreeReward: (coins: number, cash?: number) => void;
  onRename: (name: string) => void;
  onToggleHideBanner: () => void;
  onClaimMission: (id: string) => void;
  onShowToast: (msg: string) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  profile,
  settings,
  queueMode,
  selectedMap,
  ruleType,
  toastText,
  muted,
  leaderboard,
  onToggleMute,
  onChangeQueueMode,
  onNavigate,
  onStartBattle,
  onGrantFreeReward,
  onRename,
  onToggleHideBanner,
  onClaimMission,
  onShowToast,
}) => {
  const [modal, setModal] = useState<'none' | 'leaderboard' | 'missions' | 'rename' | 'policy' | 'rate' | 'exit'>('none');
  const [nameInput, setNameInput] = useState(profile.name);

  const rankInfo = getRankTierInfo(profile.rankPoints);
  const kdRatio = (profile.kills / Math.max(1, profile.matches - profile.wins)).toFixed(2);
  const mapInfo = MAPS[selectedMap];
  const equippedSkin = STORE_ITEMS.find((s) => s.id === profile.equippedSkinId) || STORE_ITEMS[0];
  const myLeaderboardPos = leaderboard.findIndex((e) => e.isPlayer) + 1;

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-2 sm:p-3">
      {/* Top Row: Player Card (Left) & Currencies + Profile (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Player Card matching screenshot */}
        <div className="pointer-events-auto flex flex-col gap-1 w-[210px] sm:w-[250px]">
          <div className="bg-slate-950/88 border border-amber-500/45 angled-panel p-2 shadow-xl">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 bg-amber-500/20 border border-amber-400/70 flex items-center justify-center shrink-0 overflow-hidden">
                  {equippedSkin.previewImage ? (
                    <img
                      src={equippedSkin.previewImage}
                      alt={equippedSkin.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <Award className="w-4 h-4 text-amber-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm sm:text-base tracking-wide text-white truncate leading-tight">
                    {profile.name}
                  </div>
                  <div className="font-mono-num text-[10px] font-bold text-amber-400 leading-tight">
                    Lv. {profile.level}
                  </div>
                </div>
              </div>
              <div className="text-center shrink-0">
                <div className="w-8 h-8 rounded-full border-2 border-amber-500/70 bg-slate-900 flex items-center justify-center font-display font-extrabold text-sm text-amber-300 mx-auto">
                  {Math.floor(profile.rankPoints / 50)}
                </div>
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[9px] uppercase tracking-wider text-slate-400">Session Score</div>
                <div className="font-display text-lg font-extrabold text-amber-300 font-mono-num leading-none">
                  {profile.sessionScore}
                </div>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between text-[9px] mb-0.5">
                  <span className="font-bold uppercase" style={{ color: rankInfo.color }}>
                    {rankInfo.name}
                  </span>
                  <span className="font-mono-num text-slate-300">
                    {rankInfo.currentInTier}/{rankInfo.tierSpan}
                  </span>
                </div>
                <div className="h-1 bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-yellow-300"
                    style={{ width: `${Math.round(rankInfo.ratio * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Status 4-column grid */}
            <div className="mt-1.5 grid grid-cols-4 gap-1 border-t border-slate-800 pt-1 text-center">
              <div className="bg-slate-900/80 py-0.5">
                <div className="font-mono-num text-[11px] font-bold text-white leading-tight">{profile.matches}</div>
                <div className="text-[8px] text-slate-400">MATCHES</div>
              </div>
              <div className="bg-slate-900/80 py-0.5">
                <div className="font-mono-num text-[11px] font-bold text-emerald-400 leading-tight">{profile.wins}</div>
                <div className="text-[8px] text-slate-400">WINS</div>
              </div>
              <div className="bg-slate-900/80 py-0.5">
                <div className="font-mono-num text-[11px] font-bold text-amber-300 leading-tight">{profile.kills}</div>
                <div className="text-[8px] text-slate-400">KILLS</div>
              </div>
              <div className="bg-slate-900/80 py-0.5">
                <div className="font-mono-num text-[11px] font-bold text-sky-300 leading-tight">{kdRatio}</div>
                <div className="text-[8px] text-slate-400">K/D</div>
              </div>
            </div>
          </div>

          {/* My Rank + Leaderboard strip */}
          <div className="flex items-center gap-1.5">
            <div className="flex-1 bg-slate-950/88 border border-slate-700/80 px-2 py-1 flex items-center justify-between text-[10px]">
              <span className="text-slate-300 font-semibold">MY RANK</span>
              <span className="font-mono-num font-bold text-amber-400">#{myLeaderboardPos || 1}</span>
            </div>
            <button
              onClick={() => {
                soundEngine.playUiClick();
                setModal('leaderboard');
              }}
              className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/70 text-amber-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
            >
              <Trophy className="w-3 h-3" />
              <span>Leaderboard</span>
            </button>
          </div>
        </div>

        {/* Top-Right Metallic Currencies + Profile */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 bg-slate-950/85 border border-slate-600/80 px-2.5 py-1">
            <Ticket className="w-3.5 h-3.5 text-sky-400" />
            <span className="font-mono-num text-xs font-bold text-white">{profile.cash}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/85 border border-slate-600/80 px-2.5 py-1">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-mono-num text-xs font-bold text-white">{profile.coins}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-950/85 border border-slate-600/80 px-2.5 py-1">
            <Star className="w-3.5 h-3.5 text-yellow-300" />
            <span className="font-mono-num text-xs font-bold text-white">{profile.gold}</span>
          </div>
          <button
            onClick={() => {
              soundEngine.vibrate(9);
              onToggleMute();
            }}
            className="w-7 h-7 bg-slate-950/85 border border-slate-600/80 hover:border-amber-400 flex items-center justify-center text-slate-200 cursor-pointer"
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playUiClick();
              setModal('missions');
            }}
            className="w-7 h-7 bg-slate-950/85 border border-amber-500/60 hover:border-amber-400 flex items-center justify-center text-amber-300 cursor-pointer"
            title="Missions & Profile"
          >
            <User className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center Toast Banner ("Score Updated") */}
      {toastText && (
        <div className="self-center w-64 sm:w-80 bg-gradient-to-r from-transparent via-slate-950/85 to-transparent py-1 text-center text-xs font-semibold text-white tracking-wide">
          {toastText}
        </div>
      )}

      {/* Middle Left Icon Stack & Right Reward Tabs */}
      <div className="flex items-center justify-between my-auto">
        {/* Left Glowing Framed Tiles */}
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <button
            onClick={() => onNavigate('weapons')}
            className="w-16 sm:w-20 py-1.5 bg-gradient-to-b from-amber-500/30 to-slate-950/90 border border-amber-400/70 hover:brightness-110 flex flex-col items-center gap-0.5 text-[10px] font-display font-bold uppercase text-amber-200 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-amber-300" />
            <span>Weapons</span>
          </button>
          <button
            onClick={() => onNavigate('store')}
            className="w-16 sm:w-20 py-1.5 bg-gradient-to-b from-purple-600/30 to-slate-950/90 border border-purple-400/70 hover:brightness-110 flex flex-col items-center gap-0.5 text-[10px] font-display font-bold uppercase text-purple-200 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4 text-purple-300" />
            <span>Store</span>
          </button>
          <button
            onClick={() => onNavigate('inventory')}
            className="w-16 sm:w-20 py-1.5 bg-gradient-to-b from-sky-600/30 to-slate-950/90 border border-sky-400/70 hover:brightness-110 flex flex-col items-center gap-0.5 text-[10px] font-display font-bold uppercase text-sky-200 cursor-pointer"
          >
            <Package className="w-4 h-4 text-sky-300" />
            <span>Inventory</span>
          </button>
        </div>

        {/* Right Reward Tabs matching screenshot */}
        <div className="pointer-events-auto flex flex-col gap-1.5 items-end">
          <button
            onClick={() => {
              onGrantFreeReward(150, 0);
              onShowToast('Score Updated');
            }}
            className="px-2.5 py-1.5 bg-slate-950/85 hover:bg-slate-900 border border-amber-500/60 text-amber-300 text-[10px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Get Free</span>
          </button>
          <button
            onClick={() => {
              onGrantFreeReward(50, 25);
              onShowToast('Score Updated');
            }}
            className="px-2.5 py-1.5 bg-slate-950/85 hover:bg-slate-900 border border-purple-400/60 text-purple-200 text-[10px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-purple-300" />
            <span>Get More</span>
          </button>
          <button
            onClick={onToggleHideBanner}
            className="px-2.5 py-1 bg-slate-950/85 hover:bg-slate-900 border border-slate-600 text-slate-200 text-[10px] cursor-pointer"
          >
            {settings.hideBannerAd ? 'Show Banner AD' : 'Hide Banner AD'}
          </button>
        </div>
      </div>

      {/* Bottom Row: Queue/Map (Left), Utility Bar (Center), BATTLE CTA (Right) */}
      <div className="flex items-end justify-between gap-2">
        {/* Bottom-Left: Solo/Duo/Squad + Map Card */}
        <div className="pointer-events-auto flex flex-col gap-1">
          <div className="flex bg-slate-950/90 border border-slate-700 p-0.5 gap-0.5">
            {(['solo', 'duo', 'squad'] as QueueMode[]).map((q) => (
              <button
                key={q}
                onClick={() => onChangeQueueMode(q)}
                className={`px-2.5 py-1 text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer ${
                  queueMode === q
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          <button
            onClick={() => onNavigate('modeSelect')}
            className="relative w-32 sm:w-36 h-12 overflow-hidden border border-amber-500/60 text-left cursor-pointer group"
          >
            <img
              src={mapInfo.previewImage}
              alt={mapInfo.name}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
            <div className="relative z-10 h-full flex flex-col justify-end p-1.5">
              <div className="font-display font-bold text-xs text-sky-300 leading-none truncate">
                {mapInfo.name} <span className="text-amber-300 capitalize">{ruleType}</span>
              </div>
            </div>
          </button>
        </div>

        {/* Bottom-Center Utility Dock (Visible on Mobile Landscape!) */}
        <div className="pointer-events-auto flex items-center bg-slate-950/90 border border-slate-700/90 divide-x divide-slate-800">
          {[
            { icon: Edit3, label: 'NAME', onClick: () => { soundEngine.playUiClick(); setNameInput(profile.name); setModal('rename'); } },
            { icon: Gamepad2, label: 'CONTROLS', onClick: () => onNavigate('settings') },
            { icon: BarChart2, label: 'RATE US', onClick: () => { soundEngine.playUiClick(); setModal('rate'); } },
            { icon: FileText, label: 'POLICY', onClick: () => { soundEngine.playUiClick(); setModal('policy'); } },
            { icon: Settings, label: 'SETTINGS', onClick: () => onNavigate('settings') },
            { icon: LogOut, label: 'EXIT', onClick: () => { soundEngine.playUiClick(); setModal('exit'); } },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.label}
                onClick={btn.onClick}
                className="px-2 sm:px-3 py-1.5 hover:bg-slate-800 flex flex-col items-center gap-0.5 text-[8px] sm:text-[9px] font-bold text-slate-200 cursor-pointer"
              >
                <Icon className="w-3.5 h-3.5 text-slate-100" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        {/* Bottom-Right Gold BATTLE Button */}
        <button
          onClick={onStartBattle}
          className="pointer-events-auto px-6 sm:px-8 py-2.5 sm:py-3 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:brightness-110 active:scale-[0.98] text-slate-950 font-display font-extrabold text-xl sm:text-2xl tracking-widest uppercase angled-panel shadow-2xl border-2 border-yellow-200/70 cursor-pointer"
        >
          BATTLE
        </button>
      </div>

      {/* Modals */}
      {modal !== 'none' && (
        <div className="absolute inset-0 z-50 pointer-events-auto bg-black/75 flex items-center justify-center p-3">
          <div className="bg-slate-950 border border-amber-500/40 w-full max-w-md p-4 angled-panel shadow-2xl max-h-full overflow-y-auto">
            {modal === 'leaderboard' && (
              <>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-display text-lg font-bold uppercase text-amber-400">
                    Offline Leaderboard
                  </h2>
                  <button onClick={() => setModal('none')} className="text-xs text-slate-300 hover:text-white cursor-pointer">
                    Close
                  </button>
                </div>
                <div className="max-h-44 sm:max-h-56 overflow-y-auto divide-y divide-slate-800">
                  {leaderboard.map((row, idx) => (
                    <div
                      key={row.name}
                      className={`flex items-center justify-between py-1.5 px-2 text-xs ${
                        row.isPlayer ? 'bg-amber-500/15 text-amber-300 font-bold' : 'text-slate-200'
                      }`}
                    >
                      <span className="font-mono-num w-8">#{idx + 1}</span>
                      <span className="flex-1 truncate">{row.name}</span>
                      <span className="font-mono-num w-16 text-right">{row.kills} Kills</span>
                      <span className="font-mono-num w-16 text-right text-amber-400">{row.score}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {modal === 'missions' && (
              <>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-display text-lg font-bold uppercase text-amber-400">Daily Missions</h2>
                  <button onClick={() => setModal('none')} className="text-xs text-slate-300 hover:text-white cursor-pointer">
                    Close
                  </button>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {profile.missions.map((m) => (
                    <div key={m.id} className="bg-slate-900 border border-slate-800 p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white">{m.title}</div>
                        <div className="text-[10px] font-mono-num text-slate-400">
                          {m.progress} / {m.target} · {m.rewardCoins} Coins
                        </div>
                      </div>
                      <button
                        disabled={m.claimed || m.progress < m.target}
                        onClick={() => onClaimMission(m.id)}
                        className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          m.claimed
                            ? 'bg-slate-800 text-slate-500'
                            : m.progress >= m.target
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {m.claimed ? 'Claimed' : 'Claim'}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {modal === 'rename' && (
              <>
                <h2 className="font-display text-lg font-bold uppercase text-amber-400 mb-2">Change Callsign</h2>
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={16}
                  className="w-full bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-white focus:border-amber-400 outline-none"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button onClick={() => setModal('none')} className="px-3 py-1 bg-slate-800 text-xs text-slate-200 cursor-pointer">
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (nameInput.trim()) onRename(nameInput.trim());
                      setModal('none');
                    }}
                    className="px-3 py-1 bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    Save Name
                  </button>
                </div>
              </>
            )}

            {modal === 'policy' && (
              <>
                <h2 className="font-display text-lg font-bold uppercase text-amber-400 mb-2">Offline Privacy Policy</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Registan Royale operates 100% offline. Match state, stats, unlocks, and leaderboard data are stored locally on your device.
                </p>
                <div className="mt-3 flex justify-end">
                  <button onClick={() => setModal('none')} className="px-4 py-1 bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer">
                    Understood
                  </button>
                </div>
              </>
            )}

            {modal === 'rate' && (
              <>
                <h2 className="font-display text-lg font-bold uppercase text-amber-400 mb-2">Rate Registan Royale</h2>
                <p className="text-xs text-slate-300 mb-3">Enjoying offline 50-player desert battles? Leave a 5-star salute!</p>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setModal('none')} className="px-3 py-1 bg-slate-800 text-xs text-slate-200 cursor-pointer">
                    Later
                  </button>
                  <button
                    onClick={() => {
                      onShowToast('Thank you for rating 5 Stars!');
                      setModal('none');
                    }}
                    className="px-3 py-1 bg-amber-500 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    Submit 5 Stars
                  </button>
                </div>
              </>
            )}

            {modal === 'exit' && (
              <>
                <h2 className="font-display text-lg font-bold uppercase text-rose-400 mb-2">Exit Session</h2>
                <p className="text-xs text-slate-300 mb-3">Your progress and currencies are saved locally.</p>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setModal('none')} className="px-3 py-1 bg-slate-800 text-xs text-slate-200 cursor-pointer">
                    Stay
                  </button>
                  <button
                    onClick={() => {
                      onShowToast('Progress Saved Locally');
                      setModal('none');
                    }}
                    className="px-3 py-1 bg-rose-600 text-xs font-bold text-white cursor-pointer"
                  >
                    Save & Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
