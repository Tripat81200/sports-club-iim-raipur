import React, { useState } from 'react';
import {
  Trophy,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  Users,
  Calendar,
  Award,
  Layers,
  Search,
} from 'lucide-react';
import { TournamentEvent, Team, SubEventGame } from '../../types';
import { api } from '../../services/api';
import {
  SECTION_WARS_DEFAULT_SECTIONS,
  buildPresetSubEvents,
} from '../../utils/sectionWarsPresets';

interface SectionWarsGamesManagerProps {
  currentEvent: TournamentEvent;
  teams: Team[];
  onUpdateEvent: (updated: Partial<TournamentEvent>) => Promise<void>;
  onRefreshAll: () => void;
  onOpenGameFixtures?: (subEventId: string) => void;
}

export const SectionWarsGamesManager: React.FC<SectionWarsGamesManagerProps> = ({
  currentEvent,
  teams,
  onUpdateEvent,
  onRefreshAll,
  onOpenGameFixtures,
}) => {
  const subEvents: SubEventGame[] = currentEvent.subEvents || [];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'completed'>('all');
  const [isSaving, setIsSaving] = useState(false);

  // Add custom game state
  const [newName, setNewName] = useState('');
  const [newSport, setNewSport] = useState('Football');
  const [newScoringType, setNewScoringType] = useState<'bracket' | 'direct'>('bracket');
  const [newWinnerPts, setNewWinnerPts] = useState<number>(50);
  const [newRunnerUpPts, setNewRunnerUpPts] = useState<number>(30);

  const handleInitSections = async () => {
    setIsSaving(true);
    try {
      for (const sec of SECTION_WARS_DEFAULT_SECTIONS) {
        const exists = teams.some(
          (t) => t.name.trim().toLowerCase() === sec.name.toLowerCase()
        );
        if (!exists) {
          await api.createTeam({
            eventId: currentEvent.id,
            name: sec.name,
            shortCode: sec.shortCode,
            color: sec.color,
            owner: `${sec.name} Rep`,
            coOwner: '',
            players: [],
          });
        }
      }
      onRefreshAll();
      alert('5 Sections (Section A to Section E) initialized!');
    } catch (err: any) {
      alert(err.message || 'Failed to initialize sections');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadPresets = async () => {
    setIsSaving(true);
    try {
      const presets = buildPresetSubEvents();
      const existingNames = new Set(subEvents.map((g) => g.name.trim().toLowerCase()));
      const toAdd = presets.filter((p) => !existingNames.has(p.name.trim().toLowerCase()));
      if (toAdd.length === 0) {
        alert('All preset Section Wars games & categories are already loaded.');
        return;
      }
      await onUpdateEvent({ subEvents: [...subEvents, ...toAdd] });
      alert(`Added ${toAdd.length} Section Wars games & categories!`);
    } catch (err: any) {
      alert(err.message || 'Failed to load preset games');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddCustomGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return alert('Please enter a game or category name.');
    setIsSaving(true);
    try {
      const newGame: SubEventGame = {
        id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: newName.trim(),
        sport: newSport.trim() || newName.trim(),
        scoringType: newScoringType,
        winnerPoints: Number(newWinnerPts) || 0,
        runnerUpPoints: Number(newRunnerUpPts) || 0,
        status: 'upcoming',
        winnerTeamId: null,
        winnerTeamName: null,
        runnerUpTeamId: null,
        runnerUpTeamName: null,
      };
      await onUpdateEvent({ subEvents: [...subEvents, newGame] });
      setNewName('');
    } catch (err: any) {
      alert(err.message || 'Failed to add game');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateGame = async (gameId: string, patch: Partial<SubEventGame>) => {
    setIsSaving(true);
    try {
      const updated = subEvents.map((g) => (g.id === gameId ? { ...g, ...patch } : g));
      await onUpdateEvent({ subEvents: updated });
    } catch (err: any) {
      alert(err.message || 'Failed to update game');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteGame = async (gameId: string, name: string) => {
    if (!confirm(`Remove "${name}" from Section Wars games?`)) return;
    setIsSaving(true);
    try {
      const updated = subEvents.filter((g) => g.id !== gameId);
      await onUpdateEvent({ subEvents: updated });
    } catch (err: any) {
      alert(err.message || 'Failed to delete game');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeclareResult = async (
    game: SubEventGame,
    winnerId: string,
    runnerUpId: string
  ) => {
    if (!winnerId) {
      await handleUpdateGame(game.id, {
        status: 'upcoming',
        winnerTeamId: null,
        winnerTeamName: null,
        runnerUpTeamId: null,
        runnerUpTeamName: null,
      });
      return;
    }
    if (winnerId && runnerUpId && winnerId === runnerUpId) {
      return alert('Winner and Runner-Up must be two different sections.');
    }
    const wTeam = teams.find((t) => t.id === winnerId);
    const rTeam = teams.find((t) => t.id === runnerUpId);
    await handleUpdateGame(game.id, {
      status: 'completed',
      winnerTeamId: winnerId,
      winnerTeamName: wTeam?.name || null,
      runnerUpTeamId: runnerUpId || null,
      runnerUpTeamName: rTeam?.name || null,
    });
  };

  const filteredGames = subEvents.filter((g) => {
    if (statusFilter === 'completed' && g.status !== 'completed') return false;
    if (statusFilter === 'upcoming' && g.status === 'completed') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (!g.name.toLowerCase().includes(q) && !g.sport.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const completedCount = subEvents.filter((g) => g.status === 'completed').length;

  return (
    <div className="space-y-6">
      {/* Quick Setup Banner */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight">
                Section Wars • Games, Categories &amp; Points Matrix
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Manage all sports &amp; categories under {currentEvent.name}. Points are awarded to each game&apos;s Winner &amp; Runner-Up and summed into one unified Section Wars points table.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {teams.length < 5 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleInitSections}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 transition-all"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Initialize Sections A–E</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={handleLoadPresets}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all shadow-md shadow-amber-500/20"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load 30 Preset Games</span>
            </button>
          </div>
        </div>

        {/* Add Custom Game / Category Form */}
        <form
          onSubmit={handleAddCustomGame}
          className="mt-5 pt-5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              Game / Category Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Badminton (MS) or Weightlifting (M<80)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              Format
            </label>
            <select
              value={newScoringType}
              onChange={(e) => setNewScoringType(e.target.value as 'bracket' | 'direct')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="bracket">5-Team Bracket (1v1)</option>
              <option value="direct">Direct Winner &amp; Runner-Up</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-emerald-400 uppercase tracking-wider mb-1">
              Winner Pts
            </label>
            <input
              type="number"
              min="0"
              value={newWinnerPts}
              onChange={(e) => setNewWinnerPts(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-white text-center"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-amber-400 uppercase tracking-wider mb-1">
              Runner-Up Pts
            </label>
            <input
              type="number"
              min="0"
              value={newRunnerUpPts}
              onChange={(e) => setNewRunnerUpPts(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-white text-center"
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all h-[34px]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Game</span>
          </button>
        </form>
      </div>

      {/* Games List */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-black text-white uppercase tracking-wider">
              Games &amp; Categories ({subEvents.length})
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {completedCount} Completed
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search game..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white w-44"
              />
            </div>

            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
              {(['all', 'upcoming', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${
                    statusFilter === st
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredGames.length === 0 ? (
          <div className="py-10 text-center text-slate-500 text-xs">
            No games added yet. Click &ldquo;Load 30 Preset Games&rdquo; above or add a custom game.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredGames.map((game) => (
              <div
                key={game.id}
                className="py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
              >
                {/* Left: Game Info */}
                <div className="min-w-[220px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-white">{game.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                        game.scoringType === 'direct'
                          ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                          : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                      }`}
                    >
                      {game.scoringType === 'direct' ? 'Direct W/RU' : 'Bracket'}
                    </span>
                    {game.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        Done
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-950 text-slate-400 border border-slate-800">
                        Pending
                      </span>
                    )}
                  </div>

                  {/* Direct Event Schedule Inputs (Date, Time, Venue) */}
                  {game.scoringType === 'direct' && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        aria-label={`Date for ${game.name}`}
                        defaultValue={game.scheduledDate || ''}
                        onBlur={(e) => {
                          if (e.target.value !== (game.scheduledDate || '')) {
                            handleUpdateGame(game.id, { scheduledDate: e.target.value });
                          }
                        }}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200"
                      />
                      <input
                        type="time"
                        aria-label={`Time for ${game.name}`}
                        defaultValue={game.scheduledTime || ''}
                        onBlur={(e) => {
                          if (e.target.value !== (game.scheduledTime || '')) {
                            handleUpdateGame(game.id, { scheduledTime: e.target.value });
                          }
                        }}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-200"
                      />
                      <input
                        type="text"
                        aria-label={`Venue for ${game.name}`}
                        placeholder="Venue (e.g. Swimming Pool)"
                        defaultValue={game.venueLocation || ''}
                        onBlur={(e) => {
                          if (e.target.value !== (game.venueLocation || '')) {
                            handleUpdateGame(game.id, { venueLocation: e.target.value });
                          }
                        }}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 w-44"
                      />
                    </div>
                  )}
                </div>

                {/* Middle: Points Configuration */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] font-bold text-emerald-400 uppercase">🥇 Win Pts:</span>
                    <input
                      type="number"
                      min="0"
                      defaultValue={game.winnerPoints}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val !== game.winnerPoints) handleUpdateGame(game.id, { winnerPoints: val });
                      }}
                      className="w-12 bg-slate-900 border border-slate-700 rounded-lg py-0.5 text-center text-xs font-bold text-white"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] font-bold text-slate-300 uppercase">🥈 RU Pts:</span>
                    <input
                      type="number"
                      min="0"
                      defaultValue={game.runnerUpPoints}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val !== game.runnerUpPoints) handleUpdateGame(game.id, { runnerUpPoints: val });
                      }}
                      className="w-12 bg-slate-900 border border-slate-700 rounded-lg py-0.5 text-center text-xs font-bold text-white"
                    />
                  </div>
                </div>

                {/* Right: Direct Winner / Runner-Up Declaration & Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Winner for ${game.name}`}
                    value={game.winnerTeamId || ''}
                    onChange={(e) =>
                      handleDeclareResult(game, e.target.value, game.runnerUpTeamId || '')
                    }
                    className="bg-slate-950 border border-emerald-500/30 rounded-xl px-2.5 py-1.5 text-xs text-emerald-300 font-semibold"
                  >
                    <option value="">🥇 Winner...</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        🥇 {t.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Runner-up for ${game.name}`}
                    value={game.runnerUpTeamId || ''}
                    onChange={(e) =>
                      handleDeclareResult(game, game.winnerTeamId || '', e.target.value)
                    }
                    className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-semibold"
                  >
                    <option value="">🥈 Runner-Up...</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        🥈 {t.name}
                      </option>
                    ))}
                  </select>

                  {game.scoringType === 'bracket' && onOpenGameFixtures && (
                    <button
                      type="button"
                      onClick={() => onOpenGameFixtures(game.id)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white transition-colors"
                      title="Manage bracket & fixtures for this game"
                    >
                      <Calendar className="w-3.5 h-3.5 text-amber-400" />
                      <span>Fixtures</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteGame(game.id, game.name)}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                    title="Delete game"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
