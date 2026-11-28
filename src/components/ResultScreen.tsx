import React from 'react';
import { Award, Coins, Crosshair, RotateCcw, Shield, Trophy } from 'lucide-react';
import { MAPS } from '../data/gameData';
import { MatchResultSummary } from '../types/game';

interface ResultScreenProps {
  result: MatchResultSummary;
  onReturnLobby: () => void;
  onPlayAgain: () => void;
}

export const ResultScreen: React.FC<ResultScreenProps> = ({ result, onReturnLobby, onPlayAgain }) => {
  const mins = Math.floor(result.survivalSec / 60);
  const secs = result.survivalSec % 60;

  return (
    <div className="absolute inset-0 z-40 bg-slate-950/92 flex items-center justify-center p-3 overflow-y-auto">
      <div className="w-full max-w-xl bg-slate-900 border border-amber-500/50 p-4 sm:p-6 angled-panel shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <div className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
              {MAPS[result.mapId].name} · {result.mode} ({result.queueMode})
            </div>
            <h1 className="font-display text-4xl font-extrabold uppercase tracking-wide text-white mt-1">
              {result.won ? 'Winner Winner!' : 'Better Luck Next Time'}
            </h1>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400 uppercase">Rank</div>
            <div className="font-display text-4xl font-extrabold text-amber-400 font-mono-num">
              #{result.placement}
              <span className="text-lg text-slate-400">/{result.totalPlayers}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-5">
          <div className="bg-slate-950 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Crosshair className="w-3.5 h-3.5 text-amber-400" />
              <span>Kills</span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-white mt-1">{result.kills}</div>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-sky-400" />
              <span>Damage</span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-white mt-1">{result.damage}</div>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Award className="w-3.5 h-3.5 text-emerald-400" />
              <span>Survived</span>
            </div>
            <div className="font-mono-num text-2xl font-bold text-white mt-1">
              {mins}:{String(secs).padStart(2, '0')}
            </div>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-yellow-300" />
              <span>Rank Points</span>
            </div>
            <div
              className={`font-mono-num text-2xl font-bold mt-1 ${
                result.rankDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {result.rankDelta >= 0 ? `+${result.rankDelta}` : result.rankDelta}
            </div>
          </div>
        </div>

        <div className="bg-slate-950/90 border border-slate-800 p-3 flex items-center justify-between text-sm mb-5">
          <span className="text-slate-300">Match Rewards Earned</span>
          <div className="flex items-center gap-4 font-mono-num font-bold">
            <span className="text-sky-300">+{result.xpEarned} XP</span>
            <span className="text-amber-400 flex items-center gap-1">
              <Coins className="w-4 h-4" />+{result.coinsEarned}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onReturnLobby}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-sm font-bold text-white cursor-pointer"
          >
            Return to Lobby
          </button>
          <button
            onClick={onPlayAgain}
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-sm font-extrabold uppercase text-slate-950 flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>
        </div>
      </div>
    </div>
  );
};
