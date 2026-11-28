import React, { useEffect, useState } from 'react';
import { LOADING_IMAGE_PATH, LOADING_TIPS, MAPS } from '../data/gameData';
import { MapId, MatchRuleType } from '../types/game';

interface LoadingScreenProps {
  mapId: MapId;
  ruleType: MatchRuleType;
  onComplete: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ mapId, ruleType, onComplete }) => {
  const [progress, setProgress] = useState(8);
  const [tipIndex] = useState(() => Math.floor(Math.random() * LOADING_TIPS.length));

  useEffect(() => {
    const start = performance.now();
    const duration = 1250;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setProgress(Math.round(8 + t * 92));
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        onComplete();
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [onComplete]);

  const mapInfo = MAPS[mapId];

  return (
    <div className="absolute inset-0 z-40 bg-slate-950 flex flex-col justify-between">
      <img
        src={LOADING_IMAGE_PATH}
        alt="Tactical Aerial Map"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-slate-950/70" />

      {/* Glowing Tactical Marker on Aerial Map */}
      <div className="relative z-10 flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center">
          <div className="w-6 h-6 rounded-full border-2 border-amber-400 bg-amber-400/25 shadow-[0_0_25px_rgba(245,158,11,0.9)]" />
          <div className="mt-2 px-3 py-1 bg-slate-950/85 border border-amber-400/50 text-xs font-display font-bold uppercase tracking-widest text-amber-300">
            Deploying to {mapInfo.name} · {ruleType}
          </div>
        </div>
      </div>

      {/* Bottom Thin Progress Bar & Tips */}
      <div className="relative z-10 px-6 pb-6">
        <div className="flex items-center justify-between text-xs text-slate-200 mb-2">
          <span className="font-medium text-amber-300">TIP: {LOADING_TIPS[tipIndex]}</span>
          <span className="font-mono-num font-bold">{progress}%</span>
        </div>
        <div className="h-1.5 w-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
};
