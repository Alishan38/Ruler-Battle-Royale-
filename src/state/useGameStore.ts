import { useCallback, useEffect, useState } from 'react';
import { BOT_NAMES, DEFAULT_MISSIONS } from '../data/gameData';
import { GameSettings, MatchResultSummary, PlayerProfile } from '../types/game';

const PROFILE_KEY = 'registan_royale_profile_v1';
const SETTINGS_KEY = 'registan_royale_settings_v1';

const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Shani_OP',
  level: 4,
  xp: 220,
  sessionScore: 1420,
  rankPoints: 34,
  matches: 12,
  wins: 3,
  kills: 29,
  totalDamage: 6420,
  cash: 120,
  coins: 2450,
  gold: 260,
  equippedSkinId: 'skin_rugged_survivor',
  equippedWeaponSkinId: 'wskin_standard',
  equippedParachuteId: 'chute_crimson_white',
  equippedEmotes: ['emote_salute'],
  unlockedItemIds: [
    'skin_rugged_survivor',
    'skin_white_tee',
    'wskin_standard',
    'chute_crimson_white',
    'emote_salute',
  ],
  missions: DEFAULT_MISSIONS,
  achievementsUnlocked: ['first_drop'],
};

const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'high',
  fpsCap: 60,
  shadows: true,
  viewDistance: 'far',
  timeOfDayMode: 'dynamic',
  weatherMode: 'dynamic',
  showFps: true,
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.85,
  voiceVolume: 0.75,
  lookSensitivity: 1.0,
  adsSensitivity: 0.75,
  scopeSensitivity: 0.55,
  gyroAim: false,
  hapticsEnabled: true,
  difficulty: 'normal',
  language: 'English',
  hideBannerAd: false,
  hudScale: 1.0,
  hudPositions: {},
};

export interface LeaderboardEntry {
  name: string;
  score: number;
  kills: number;
  wins: number;
  isPlayer?: boolean;
}

export function useGameStore() {
  const [profile, setProfile] = useState<PlayerProfile>(() => {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (raw) {
        const parsed = { ...DEFAULT_PROFILE, ...JSON.parse(raw) } as PlayerProfile;
        const unlocked = new Set(parsed.unlockedItemIds || []);
        unlocked.add('skin_rugged_survivor');
        return {
          ...parsed,
          equippedSkinId:
            !parsed.equippedSkinId || parsed.equippedSkinId === 'skin_white_tee'
              ? 'skin_rugged_survivor'
              : parsed.equippedSkinId,
          unlockedItemIds: Array.from(unlocked),
        };
      }
    } catch {}
    return DEFAULT_PROFILE;
  });

  const [settings, setSettings] = useState<GameSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {}
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  const recordMatchResult = useCallback((summary: MatchResultSummary) => {
    setProfile((prev) => {
      const nextXp = prev.xp + summary.xpEarned;
      const levelUps = Math.floor(nextXp / 500);
      const nextMissions = prev.missions.map((m) => {
        if (m.claimed) return m;
        let add = 0;
        if (m.type === 'kills') add = summary.kills;
        if (m.type === 'matches') add = 1;
        if (m.type === 'damage') add = summary.damage;
        if (m.type === 'top10' && summary.placement <= 10) add = 1;
        return { ...m, progress: Math.min(m.target, m.progress + add) };
      });
      const ach = new Set(prev.achievementsUnlocked);
      if (summary.won) ach.add('winner_chicken');
      if (summary.kills >= 5) ach.add('slayer_5');

      return {
        ...prev,
        level: prev.level + levelUps,
        xp: nextXp % 500,
        sessionScore: Math.max(0, prev.sessionScore + summary.kills * 85 + (summary.won ? 400 : 60)),
        rankPoints: Math.max(0, prev.rankPoints + summary.rankDelta),
        matches: prev.matches + 1,
        wins: prev.wins + (summary.won ? 1 : 0),
        kills: prev.kills + summary.kills,
        totalDamage: prev.totalDamage + summary.damage,
        coins: prev.coins + summary.coinsEarned,
        gold: prev.gold + (summary.won ? 25 : 0),
        missions: nextMissions,
        achievementsUnlocked: Array.from(ach),
      };
    });
  }, []);

  const purchaseOrEquipItem = useCallback(
    (itemId: string, category: 'skin' | 'weapon_skin' | 'parachute' | 'emote', priceCoins?: number, priceGold?: number) => {
      let ok = false;
      setProfile((prev) => {
        const unlocked = prev.unlockedItemIds.includes(itemId);
        let coins = prev.coins;
        let gold = prev.gold;
        let unlockedIds = prev.unlockedItemIds;
        if (!unlocked) {
          if (priceCoins && coins < priceCoins) return prev;
          if (priceGold && gold < priceGold) return prev;
          if (priceCoins) coins -= priceCoins;
          if (priceGold) gold -= priceGold;
          unlockedIds = [...unlockedIds, itemId];
        }
        ok = true;
        return {
          ...prev,
          coins,
          gold,
          unlockedItemIds: unlockedIds,
          equippedSkinId: category === 'skin' ? itemId : prev.equippedSkinId,
          equippedWeaponSkinId: category === 'weapon_skin' ? itemId : prev.equippedWeaponSkinId,
          equippedParachuteId: category === 'parachute' ? itemId : prev.equippedParachuteId,
          equippedEmotes: category === 'emote' ? [itemId] : prev.equippedEmotes,
        };
      });
      return ok;
    },
    [],
  );

  const claimMission = useCallback((missionId: string) => {
    setProfile((prev) => {
      const target = prev.missions.find((m) => m.id === missionId);
      if (!target || target.claimed || target.progress < target.target) return prev;
      return {
        ...prev,
        coins: prev.coins + target.rewardCoins,
        missions: prev.missions.map((m) => (m.id === missionId ? { ...m, claimed: true } : m)),
      };
    });
  }, []);

  const grantFreeReward = useCallback((coinsAdd: number, cashAdd = 0) => {
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + coinsAdd,
      cash: prev.cash + cashAdd,
      sessionScore: prev.sessionScore + 25,
    }));
  }, []);

  const getLeaderboard = useCallback((): LeaderboardEntry[] => {
    const entries: LeaderboardEntry[] = BOT_NAMES.slice(0, 14).map((name, idx) => ({
      name,
      score: Math.max(450, 2900 - idx * 145),
      kills: Math.max(8, 64 - idx * 3),
      wins: Math.max(1, 14 - idx),
    }));
    entries.push({
      name: profile.name,
      score: profile.sessionScore,
      kills: profile.kills,
      wins: profile.wins,
      isPlayer: true,
    });
    return entries.sort((a, b) => b.score - a.score);
  }, [profile]);

  return {
    profile,
    setProfile,
    settings,
    setSettings,
    recordMatchResult,
    purchaseOrEquipItem,
    claimMission,
    grantFreeReward,
    getLeaderboard,
  };
}
