import React, { useState } from 'react';
import { ArrowLeft, Check, Coins, Star } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { STORE_ITEMS, WEAPONS } from '../data/gameData';
import { DifficultyLevel, GameSettings, GraphicsQuality, PlayerProfile, WeaponId } from '../types/game';

interface SubHeaderProps {
  title: string;
  subtitle: string;
  onBack: () => void;
  coins?: number;
  gold?: number;
}

const SubHeader: React.FC<SubHeaderProps> = ({ title, subtitle, onBack, coins, gold }) => (
  <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
    <div className="flex items-center gap-3">
      <button
        onClick={onBack}
        className="w-10 h-10 bg-slate-900 border border-slate-700 hover:border-amber-400 flex items-center justify-center text-white cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <div>
        <h1 className="font-display text-2xl font-extrabold uppercase tracking-wider text-white">{title}</h1>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>
    </div>
    {coins !== undefined && gold !== undefined && (
      <div className="flex items-center gap-3 font-mono-num text-sm font-bold">
        <span className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 px-3 py-1.5 text-amber-400">
          <Coins className="w-4 h-4" />
          {coins}
        </span>
        <span className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 px-3 py-1.5 text-yellow-300">
          <Star className="w-4 h-4" />
          {gold}
        </span>
      </div>
    )}
  </div>
);

export const StoreScreen: React.FC<{
  profile: PlayerProfile;
  mode: 'store' | 'inventory';
  onPurchaseOrEquip: (
    id: string,
    category: 'skin' | 'weapon_skin' | 'parachute' | 'emote',
    priceCoins?: number,
    priceGold?: number,
  ) => void;
  onBack: () => void;
}> = ({ profile, mode, onPurchaseOrEquip, onBack }) => {
  const [tab, setTab] = useState<'all' | 'skin' | 'weapon_skin' | 'parachute' | 'emote'>('all');

  const items = STORE_ITEMS.filter((item) => {
    if (mode === 'inventory' && !profile.unlockedItemIds.includes(item.id)) return false;
    if (tab !== 'all' && item.category !== tab) return false;
    return true;
  });

  return (
    <div className="absolute inset-0 z-30 bg-[#090d16] flex flex-col p-3 sm:p-5 overflow-hidden">
      <SubHeader
        title={mode === 'store' ? 'Armory Store' : 'Locker & Inventory'}
        subtitle={mode === 'store' ? 'Unlock outfits, weapon finishes, parachutes & emotes offline' : 'Equip your unlocked gear'}
        onBack={onBack}
        coins={profile.coins}
        gold={profile.gold}
      />

      <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
        {[
          { id: 'all', label: 'All Gear' },
          { id: 'skin', label: 'Outfits' },
          { id: 'weapon_skin', label: 'Weapon Skins' },
          { id: 'parachute', label: 'Parachutes' },
          { id: 'emote', label: 'Emotes' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              soundEngine.playUiClick();
              setTab(t.id as typeof tab);
            }}
            className={`px-3.5 py-1.5 text-xs font-bold uppercase cursor-pointer whitespace-nowrap ${
              tab === t.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 border border-slate-700 text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 content-start">
        {items.map((item) => {
          const unlocked = profile.unlockedItemIds.includes(item.id);
          const equipped =
            profile.equippedSkinId === item.id ||
            profile.equippedWeaponSkinId === item.id ||
            profile.equippedParachuteId === item.id ||
            profile.equippedEmotes.includes(item.id);
          const canAfford =
            (!item.priceCoins || profile.coins >= item.priceCoins) &&
            (!item.priceGold || profile.gold >= item.priceGold);

          return (
            <div
              key={item.id}
              className={`bg-slate-900/90 border p-4 flex flex-col justify-between gap-3 ${
                equipped ? 'border-amber-400' : 'border-slate-800'
              }`}
            >
              <div className="flex items-start gap-3">
                {item.previewImage ? (
                  <div className="w-16 h-24 border border-slate-600 shrink-0 overflow-hidden bg-white">
                    <img
                      src={item.previewImage}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                ) : (
                  <div
                    className="w-12 h-12 border border-slate-600 shrink-0 relative overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${item.colorHex} 55%, ${item.secondaryHex || '#1e293b'} 55%)`,
                    }}
                  />
                )}
                <div className="min-w-0">
                  <div className="font-display text-lg font-bold text-white uppercase">{item.name}</div>
                  <p className="text-xs text-slate-400 mt-0.5">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <span className="text-[11px] uppercase text-slate-400">{item.category.replace('_', ' ')}</span>
                <button
                  disabled={!unlocked && !canAfford}
                  onClick={() => onPurchaseOrEquip(item.id, item.category, item.priceCoins, item.priceGold)}
                  className={`px-3.5 py-1.5 text-xs font-bold uppercase cursor-pointer flex items-center gap-1 ${
                    equipped
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                      : unlocked
                      ? 'bg-amber-500 text-slate-950'
                      : canAfford
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {equipped ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Equipped</span>
                    </>
                  ) : unlocked ? (
                    'Equip'
                  ) : item.priceGold ? (
                    `${item.priceGold} Gold`
                  ) : (
                    `${item.priceCoins} Coins`
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const WeaponsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const weaponIds = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => id !== 'fists');
  const [selected, setSelected] = useState<WeaponId>('ar_m416');
  const spec = WEAPONS[selected];

  return (
    <div className="absolute inset-0 z-30 bg-[#090d16] flex flex-col p-3 sm:p-5 overflow-hidden">
      <SubHeader
        title="Weapons Ballistics"
        subtitle="Inspect damage, range, recoil, and magazine specs"
        onBack={onBack}
      />

      <div className="flex-1 flex flex-col sm:flex-row gap-3 sm:gap-4 min-h-0">
        <div className="sm:w-56 md:w-72 flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto shrink-0">
          {weaponIds.map((id) => {
            const w = WEAPONS[id];
            return (
              <button
                key={id}
                onClick={() => {
                  soundEngine.playUiClick();
                  setSelected(id);
                }}
                className={`p-3 border text-left cursor-pointer shrink-0 ${
                  selected === id
                    ? 'bg-amber-500/20 border-amber-400 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <div className="font-display font-bold text-base uppercase">{w.name}</div>
                <div className="text-[11px] text-amber-400 uppercase">{w.category} · {w.ammoType}</div>
              </button>
            );
          })}
        </div>

        <div className="flex-1 bg-slate-900/90 border border-slate-800 p-5 overflow-y-auto">
          <div className="flex items-start justify-between border-b border-slate-800 pb-3">
            <div>
              <span className="text-xs uppercase text-amber-400 font-semibold">{spec.category}</span>
              <h2 className="font-display text-3xl font-extrabold uppercase text-white">{spec.name}</h2>
              <p className="text-sm text-slate-300 mt-1">{spec.description}</p>
            </div>
            <div className="text-right font-mono-num">
              <div className="text-xs text-slate-400">Magazine</div>
              <div className="text-2xl font-bold text-amber-400">{spec.magSize} / {spec.defaultReserve}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
            {[
              { label: 'Base Damage', value: spec.damage, max: 100 },
              { label: 'Effective Range (m)', value: spec.range, max: 450 },
              { label: 'Fire Rate (RPM)', value: Math.round(60000 / spec.fireRateMs), max: 750 },
              { label: 'Stability (Low Recoil)', value: Math.max(10, Math.round(100 - spec.recoil * 22)), max: 100 },
            ].map((bar) => (
              <div key={bar.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">{bar.label}</span>
                  <span className="font-mono-num font-bold text-amber-300">{bar.value}</span>
                </div>
                <div className="h-2 bg-slate-800">
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${Math.min(100, (bar.value / bar.max) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Headshot Multiplier</div>
              <div className="font-mono-num font-bold text-white text-base">{spec.headshotMult}x</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Reload Time</div>
              <div className="font-mono-num font-bold text-white text-base">{spec.reloadTimeSec}s</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Muzzle Velocity</div>
              <div className="font-mono-num font-bold text-white text-base">{spec.projectileSpeed} m/s</div>
            </div>
            <div className="bg-slate-950 border border-slate-800 p-3">
              <div className="text-slate-400">Fire Mode</div>
              <div className="font-mono-num font-bold text-amber-300 text-base">{spec.auto ? 'FULL AUTO' : 'SEMI'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsScreen: React.FC<{
  settings: GameSettings;
  onUpdate: (updater: (prev: GameSettings) => GameSettings) => void;
  onBack: () => void;
}> = ({ settings, onUpdate, onBack }) => {
  return (
    <div className="absolute inset-0 z-30 bg-[#090d16] flex flex-col p-3 sm:p-5 overflow-hidden">
      <SubHeader
        title="Settings & Controls"
        subtitle="Graphics, audio channels, bot AI difficulty, and sensitivity"
        onBack={onBack}
      />

      <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
        {/* Graphics */}
        <div className="bg-slate-900/90 border border-slate-800 p-4 space-y-3">
          <h3 className="font-display text-lg font-bold uppercase text-amber-400">Graphics & Performance</h3>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Quality Preset</label>
            <div className="grid grid-cols-4 gap-1.5">
              {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((g) => (
                <button
                  key={g}
                  onClick={() => {
                    soundEngine.playUiClick();
                    onUpdate((p) => ({ ...p, graphics: g }));
                  }}
                  className={`py-1.5 text-xs font-bold uppercase cursor-pointer ${
                    settings.graphics === g ? 'bg-amber-500 text-slate-950' : 'bg-slate-950 text-slate-300 border border-slate-700'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs pt-2">
            <span className="text-slate-300">Dynamic Shadows</span>
            <button
              onClick={() => {
                soundEngine.playUiClick();
                onUpdate((p) => ({ ...p, shadows: !p.shadows }));
              }}
              className={`px-3 py-1 font-bold cursor-pointer ${
                settings.shadows ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {settings.shadows ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="pt-1">
            <label className="block text-xs text-slate-300 mb-1">Sky & Day-Night Cycle</label>
            <div className="grid grid-cols-5 gap-1">
              {(['dynamic', 'dawn', 'noon', 'sunset', 'night'] as const).map((tod) => (
                <button
                  key={tod}
                  onClick={() => {
                    soundEngine.playUiClick();
                    onUpdate((p) => ({ ...p, timeOfDayMode: tod }));
                  }}
                  className={`py-1 text-[10px] font-bold uppercase cursor-pointer ${
                    (settings.timeOfDayMode || 'dynamic') === tod
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-950 text-slate-300 border border-slate-700'
                  }`}
                >
                  {tod === 'dynamic' ? 'Cycle' : tod}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-1">
            <label className="block text-xs text-slate-300 mb-1">Weather Condition</label>
            <div className="grid grid-cols-3 gap-1">
              {(['dynamic', 'clear', 'cloudy', 'rain', 'fog', 'sandstorm'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => {
                    soundEngine.playUiClick();
                    onUpdate((p) => ({ ...p, weatherMode: w }));
                  }}
                  className={`py-1 text-[10px] font-bold uppercase cursor-pointer ${
                    (settings.weatherMode || 'dynamic') === w
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-950 text-slate-300 border border-slate-700'
                  }`}
                >
                  {w === 'dynamic' ? 'Cycle' : w}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Show FPS Counter</span>
            <button
              onClick={() => {
                soundEngine.playUiClick();
                onUpdate((p) => ({ ...p, showFps: !p.showFps }));
              }}
              className={`px-3 py-1 font-bold cursor-pointer ${
                settings.showFps ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {settings.showFps ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Haptic Vibration</span>
            <button
              onClick={() => {
                const nextVal = !settings.hapticsEnabled;
                onUpdate((p) => ({ ...p, hapticsEnabled: nextVal }));
                if (nextVal && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                  try {
                    navigator.vibrate(14);
                  } catch {}
                }
              }}
              className={`px-3 py-1 font-bold cursor-pointer ${
                settings.hapticsEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {settings.hapticsEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* AI Difficulty & Language */}
        <div className="bg-slate-900/90 border border-slate-800 p-4 space-y-3">
          <h3 className="font-display text-lg font-bold uppercase text-amber-400">Bot AI & Region</h3>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Offline Bot Difficulty</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['easy', 'normal', 'hard'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  onClick={() => onUpdate((p) => ({ ...p, difficulty: d }))}
                  className={`py-1.5 text-xs font-bold uppercase cursor-pointer ${
                    settings.difficulty === d ? 'bg-amber-500 text-slate-950' : 'bg-slate-950 text-slate-300 border border-slate-700'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Language</label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['English', 'हिन्दी (Hindi)'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => onUpdate((p) => ({ ...p, language: lang }))}
                  className={`py-1.5 text-xs font-bold cursor-pointer ${
                    settings.language === lang ? 'bg-amber-500 text-slate-950' : 'bg-slate-950 text-slate-300 border border-slate-700'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Audio */}
        <div className="bg-slate-900/90 border border-slate-800 p-4 space-y-3">
          <h3 className="font-display text-lg font-bold uppercase text-amber-400">Audio Channels</h3>
          {[
            { key: 'masterVolume' as const, label: 'Master Volume' },
            { key: 'musicVolume' as const, label: 'Lobby Music' },
            { key: 'sfxVolume' as const, label: 'Combat SFX' },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>{item.label}</span>
                <span className="font-mono-num">{Math.round(settings[item.key] * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings[item.key]}
                onChange={(e) => onUpdate((p) => ({ ...p, [item.key]: parseFloat(e.target.value) }))}
                className="w-full accent-amber-500"
              />
            </div>
          ))}
        </div>

        {/* Sensitivity */}
        <div className="bg-slate-900/90 border border-slate-800 p-4 space-y-3">
          <h3 className="font-display text-lg font-bold uppercase text-amber-400">Aim Sensitivity & HUD</h3>
          {[
            { key: 'lookSensitivity' as const, label: 'Free Look Sensitivity' },
            { key: 'adsSensitivity' as const, label: 'ADS / Scope Sensitivity' },
            { key: 'hudScale' as const, label: 'HUD Button Scale', min: 0.8, max: 1.25 },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>{item.label}</span>
                <span className="font-mono-num">{settings[item.key].toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={item.min ?? 0.3}
                max={item.max ?? 2.2}
                step={0.05}
                value={settings[item.key]}
                onChange={(e) => onUpdate((p) => ({ ...p, [item.key]: parseFloat(e.target.value) }))}
                className="w-full accent-amber-500"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
