import { ScoringRules, StandingsRow } from '../types';

export interface SportTableConfig {
  sportKey: 'football' | 'basketball' | 'cricket' | 'volleyball' | 'badminton' | 'table_tennis' | 'tennis' | 'chess' | 'carrom' | 'swimming' | 'frisbee' | 'general';
  scoreForLabel: string;
  scoreAgainstLabel: string;
  scoreDiffLabel: string;
  scoreForTitle: string;
  scoreAgainstTitle: string;
  scoreDiffTitle: string;
  scoreUnit: string;
  scoreUnitShort: string;
  tieBreakerText: string;
  topScorerTitle: string;
  topScorerAwardEmoji: string;
  topScorerPlaceholder: string;
  showDraws: boolean;
  drawLabel: string;
  playedLabel: string;
  wonLabel: string;
  lostLabel: string;
  supportsSetScoring?: boolean;
  setUnitLabel?: string;
  defaultNumSets?: number;
  allowedSetCounts?: number[];
}

/**
 * Returns sport-specific naming and points table format configurations.
 */
export function getSportConfig(
  sportName: string = 'Football',
  scoringRules?: ScoringRules,
  standings?: StandingsRow[]
): SportTableConfig {
  const s = (sportName || '').trim().toLowerCase();

  // Any draws recorded yet?
  const hasRecordedDraws = (standings || []).some((r) => Number(r.drawn || 0) > 0);
  const allowsDrawPoints = Boolean(scoringRules && scoringRules.pointsDraw > 0);

  // 1. BASKETBALL
  if (s.includes('basket')) {
    // In basketball, standard standings show PF (Points For), PA (Points Against), PD (Point Difference)
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'basketball',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For (Points Scored)',
      scoreAgainstTitle: 'Points Against (Points Conceded)',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
      topScorerTitle: 'Scoring Champion • Top Scorer',
      topScorerAwardEmoji: '🏀',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 2. CRICKET
  if (s.includes('cricket')) {
    return {
      sportKey: 'cricket',
      scoreForLabel: 'RF',
      scoreAgainstLabel: 'RA',
      scoreDiffLabel: 'RD',
      scoreForTitle: 'Runs For (Runs Scored)',
      scoreAgainstTitle: 'Runs Against (Runs Conceded)',
      scoreDiffTitle: 'Run Difference (RD = RF - RA) / NRR',
      scoreUnit: 'Runs',
      scoreUnitShort: 'R',
      tieBreakerText: 'Tie-breaker: Run Difference / Net Run Rate (NRR)',
      topScorerTitle: 'Orange Cap • Top Run Scorer',
      topScorerAwardEmoji: '🏏',
      topScorerPlaceholder: 'Runs',
      showDraws: true,
      drawLabel: 'T/NR',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 3. VOLLEYBALL (and Throwball)
  if (s.includes('volley') || s.includes('throwball')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'volleyball',
      scoreForLabel: 'SF',
      scoreAgainstLabel: 'SA',
      scoreDiffLabel: 'SD',
      scoreForTitle: 'Sets For (Sets Won)',
      scoreAgainstTitle: 'Sets Against (Sets Lost)',
      scoreDiffTitle: 'Set Difference (SD = SF - SA)',
      scoreUnit: 'Sets',
      scoreUnitShort: 'Sets',
      tieBreakerText: 'Tie-breaker: Set Difference (SD) & Set Point Difference',
      topScorerTitle: 'Leading Spiker • Top Scorer',
      topScorerAwardEmoji: '🏐',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
      supportsSetScoring: true,
      setUnitLabel: 'Set',
      defaultNumSets: 3,
      allowedSetCounts: [1, 3, 5],
    };
  }

  // 4. BADMINTON
  if (s.includes('badminton')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'badminton',
      scoreForLabel: 'SF',
      scoreAgainstLabel: 'SA',
      scoreDiffLabel: 'SD',
      scoreForTitle: 'Sets / Games Won',
      scoreAgainstTitle: 'Sets / Games Lost',
      scoreDiffTitle: 'Set Difference (SD = SF - SA)',
      scoreUnit: 'Sets',
      scoreUnitShort: 'Sets',
      tieBreakerText: 'Tie-breaker: Set Difference (SD) & Point Difference',
      topScorerTitle: 'Tournament MVP • Top Performer',
      topScorerAwardEmoji: '🏸',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
      supportsSetScoring: true,
      setUnitLabel: 'Set',
      defaultNumSets: 3,
      allowedSetCounts: [1, 3, 5],
    };
  }

  // 5. TABLE TENNIS
  if (s.includes('table') || s === 'tt' || s.includes('ping')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'table_tennis',
      scoreForLabel: 'SF',
      scoreAgainstLabel: 'SA',
      scoreDiffLabel: 'SD',
      scoreForTitle: 'Sets / Games Won',
      scoreAgainstTitle: 'Sets / Games Lost',
      scoreDiffTitle: 'Set Difference (SD = SF - SA)',
      scoreUnit: 'Sets',
      scoreUnitShort: 'Sets',
      tieBreakerText: 'Tie-breaker: Set Difference (SD) & Point Difference',
      topScorerTitle: 'Tournament MVP • Top Performer',
      topScorerAwardEmoji: '🏓',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
      supportsSetScoring: true,
      setUnitLabel: 'Set',
      defaultNumSets: 3,
      allowedSetCounts: [1, 3, 5, 7],
    };
  }

  // 5b. TENNIS / SQUASH / PICKLEBALL
  if (s.includes('tennis') || s.includes('squash') || s.includes('pickle')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'tennis',
      scoreForLabel: 'SF',
      scoreAgainstLabel: 'SA',
      scoreDiffLabel: 'SD',
      scoreForTitle: 'Sets Won',
      scoreAgainstTitle: 'Sets Lost',
      scoreDiffTitle: 'Set Difference (SD = SF - SA)',
      scoreUnit: 'Sets',
      scoreUnitShort: 'Sets',
      tieBreakerText: 'Tie-breaker: Set Difference (SD) & Game Difference',
      topScorerTitle: 'Tournament MVP • Top Performer',
      topScorerAwardEmoji: '🎾',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
      supportsSetScoring: true,
      setUnitLabel: 'Set',
      defaultNumSets: 3,
      allowedSetCounts: [1, 3, 5],
    };
  }

  // 6. CHESS
  if (s.includes('chess')) {
    return {
      sportKey: 'chess',
      scoreForLabel: 'GP+',
      scoreAgainstLabel: 'GP-',
      scoreDiffLabel: 'DIFF',
      scoreForTitle: 'Game Points Won',
      scoreAgainstTitle: 'Game Points Conceded',
      scoreDiffTitle: 'Game Point Difference',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Game Points (GP) / Buchholz',
      topScorerTitle: 'Board Master • Top Score',
      topScorerAwardEmoji: '♟️',
      topScorerPlaceholder: 'Game Points',
      showDraws: true,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 6b. CARROM
  if (s.includes('carrom')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'carrom',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For (Board Points Won)',
      scoreAgainstTitle: 'Points Against (Board Points Conceded)',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
      topScorerTitle: 'Carrom Master • Top Scorer',
      topScorerAwardEmoji: '🎯',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
      supportsSetScoring: true,
      setUnitLabel: 'Board',
      defaultNumSets: 3,
      allowedSetCounts: [1, 3, 5],
    };
  }

  // 6c. SWIMMING
  if (s.includes('swim')) {
    return {
      sportKey: 'swimming',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For',
      scoreAgainstTitle: 'Points Against',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Points & Event Margin',
      topScorerTitle: 'Fastest Swimmer • MVP',
      topScorerAwardEmoji: '🏊',
      topScorerPlaceholder: 'Points',
      showDraws: false,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 6d. FRISBEE
  if (s.includes('frisbee')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'frisbee',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For (Scores)',
      scoreAgainstTitle: 'Points Against (Conceded)',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
      topScorerTitle: 'Ultimate MVP • Top Scorer',
      topScorerAwardEmoji: '🥏',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 7. FOOTBALL / FUTSAL / SOCCER (Default if football/futsal)
  if (s.includes('foot') || s.includes('futsal') || s.includes('soccer')) {
    return {
      sportKey: 'football',
      scoreForLabel: 'GF',
      scoreAgainstLabel: 'GA',
      scoreDiffLabel: 'GD',
      scoreForTitle: 'Goals For (Goals Scored)',
      scoreAgainstTitle: 'Goals Against (Goals Conceded)',
      scoreDiffTitle: 'Goal Difference (GD = GF - GA)',
      scoreUnit: 'Goals',
      scoreUnitShort: 'G',
      tieBreakerText: 'Tie-breaker: Goal Difference (GD = GF - GA)',
      topScorerTitle: 'Golden Boot • Top Scorer',
      topScorerAwardEmoji: '⚽',
      topScorerPlaceholder: 'Goals',
      showDraws: true,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 8. GENERAL / DEFAULT FALLBACK
  const showDraws = allowsDrawPoints || hasRecordedDraws;
  return {
    sportKey: 'general',
    scoreForLabel: 'PF',
    scoreAgainstLabel: 'PA',
    scoreDiffLabel: 'PD',
    scoreForTitle: 'Points For (Scored)',
    scoreAgainstTitle: 'Points Against (Conceded)',
    scoreDiffTitle: 'Point Difference (PD = PF - PA)',
    scoreUnit: 'Points',
    scoreUnitShort: 'Pts',
    tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
    topScorerTitle: 'Top Scorer',
    topScorerAwardEmoji: '🏆',
    topScorerPlaceholder: 'Points',
    showDraws,
    drawLabel: 'D',
    playedLabel: 'P',
    wonLabel: 'W',
    lostLabel: 'L',
  };
}
