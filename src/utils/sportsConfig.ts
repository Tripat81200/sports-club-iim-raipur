import { ScoringRules, StandingsRow } from '../types';

export interface SportTableConfig {
  sportKey: 'football' | 'basketball' | 'cricket' | 'volleyball' | 'badminton' | 'table_tennis' | 'chess' | 'general';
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

  // 3. VOLLEYBALL
  if (s.includes('volley')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'volleyball',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For (Points Scored)',
      scoreAgainstTitle: 'Points Against (Points Conceded)',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Set Ratio & Point Difference',
      topScorerTitle: 'Leading Spiker • Top Scorer',
      topScorerAwardEmoji: '🏐',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 4. BADMINTON
  if (s.includes('badminton')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'badminton',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For',
      scoreAgainstTitle: 'Points Against',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
      topScorerTitle: 'Tournament MVP • Top Performer',
      topScorerAwardEmoji: '🏸',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
    };
  }

  // 5. TABLE TENNIS
  if (s.includes('table') || s.includes('tt')) {
    const showDraws = allowsDrawPoints || hasRecordedDraws;
    return {
      sportKey: 'table_tennis',
      scoreForLabel: 'PF',
      scoreAgainstLabel: 'PA',
      scoreDiffLabel: 'PD',
      scoreForTitle: 'Points For',
      scoreAgainstTitle: 'Points Against',
      scoreDiffTitle: 'Point Difference (PD = PF - PA)',
      scoreUnit: 'Points',
      scoreUnitShort: 'Pts',
      tieBreakerText: 'Tie-breaker: Point Difference (PD = PF - PA)',
      topScorerTitle: 'Tournament MVP • Top Performer',
      topScorerAwardEmoji: '🏓',
      topScorerPlaceholder: 'Points',
      showDraws,
      drawLabel: 'D',
      playedLabel: 'P',
      wonLabel: 'W',
      lostLabel: 'L',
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
