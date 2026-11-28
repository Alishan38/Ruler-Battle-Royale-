import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { MAPS } from '../data/gameData';
import { MapId, MatchRuleType } from '../types/game';

interface ModeSelectScreenProps {
  selectedMap: MapId;
  ruleType: MatchRuleType;
  onSelectRule: (rule: MatchRuleType) => void;
  onSelectMapAndStart: (mapId: MapId) => void;
  onBack: () => void;
}

const RULE_CATEGORIES: Array<{ id: MatchRuleType; label: string; desc: string }> = [
  { id: 'unranked', label: 'UnRanked Modes', desc: '50-Player Classic BR' },
  { id: 'tdm', label: 'TDM Modes', desc: '4v4 Arena Combat' },
  { id: 'ranked', label: 'Ranked Modes', desc: 'Competitive Rank Points' },
  { id: 'zombies', label: 'Zombies Modes', desc: 'Survive Endless Waves' },
  { id: 'training', label: 'Training Grounds', desc: 'Weapons & Range Practice' },
];

export const ModeSelectScreen: React.FC<ModeSelectScreenProps> = ({
  selectedMap,
  ruleType,
  onSelectRule,
  onSelectMapAndStart,
  onBack,
}) => {
  const mapList = Object.values(MAPS);

  return (
    <div className="absolute inset-0 z-30 bg-gradient-to-br from-[#0a1026] via-[#171133] to-[#0b132b] flex flex-col p-3 sm:p-5 overflow-hidden">
      {/* Animated Light Streaks */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-35">
        <div className="absolute top-1/4 -left-1/4 w-1/2 h-24 bg-gradient-to-r from-transparent via-indigo-400/30 to-transparent animate-streak" />
        <div
          className="absolute bottom-1/3 -left-1/4 w-2/3 h-16 bg-gradient-to-r from-transparent via-amber-400/20 to-transparent animate-streak"
          style={{ animationDelay: '2.5s' }}
        />
      </div>

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between mb-2.5 sm:mb-4">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onBack}
            className="w-8 h-8 sm:w-10 sm:h-10 bg-slate-900/90 border border-slate-700 hover:border-amber-400 flex items-center justify-center text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-3xl font-extrabold uppercase tracking-wider text-white leading-none">
              {RULE_CATEGORIES.find((r) => r.id === ruleType)?.label || 'UnRanked Match'}
            </h1>
            <p className="text-[10px] sm:text-xs text-slate-400">Select battle mode & deploy zone</p>
          </div>
        </div>
      </div>

      {/* Main Split: Left Mode Menu + 4 Tall Map Cards */}
      <div className="relative z-10 flex-1 flex flex-col sm:flex-row gap-2.5 sm:gap-4 min-h-0">
        {/* Left Category Tabs */}
        <div className="sm:w-44 md:w-56 flex sm:flex-col gap-1.5 overflow-x-auto sm:overflow-y-auto shrink-0">
          {RULE_CATEGORIES.map((cat) => {
            const active = ruleType === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => onSelectRule(cat.id)}
                className={`px-3 py-1.5 sm:px-4 sm:py-2.5 text-left border transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-amber-500/20 border-amber-400 text-white'
                    : 'bg-slate-950/75 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="font-display font-bold text-sm sm:text-base uppercase tracking-wide leading-tight">
                  {cat.label}
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:block">{cat.desc}</div>
              </button>
            );
          })}
        </div>

        {/* 4 Tall Map Cards */}
        <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 min-h-0">
          {mapList.map((m) => {
            const isSel = selectedMap === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onSelectMapAndStart(m.id)}
                className={`group relative overflow-hidden border text-left flex flex-col justify-end cursor-pointer transition-transform duration-200 hover:-translate-y-1 ${
                  isSel ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-slate-700/80 hover:border-amber-300/70'
                }`}
              >
                <img
                  src={m.previewImage}
                  alt={m.name}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/45 to-transparent" />
                {isSel && (
                  <div className="absolute top-2 right-2 w-6 h-6 bg-amber-500 text-slate-950 flex items-center justify-center">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </div>
                )}
                <div className="relative z-10 p-2 sm:p-3">
                  <div className="text-[9px] sm:text-[11px] uppercase tracking-wider font-semibold text-amber-400 truncate">
                    {m.subtitle}
                  </div>
                  <div className="font-display text-sm sm:text-lg font-extrabold uppercase text-white tracking-wide leading-tight">
                    {m.name}
                  </div>
                  <p className="text-[10px] text-slate-300 mt-0.5 line-clamp-2 hidden sm:block">{m.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
