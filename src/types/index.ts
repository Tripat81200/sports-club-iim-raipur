export interface ScoringRules {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  bonusThreshold: number;
  bonusPoints: number;
  penaltyPoints: number;
}

export interface TeamCapacity {
  min: number;
  max: number;
}

export type TournamentFormat = 'round_robin' | 'knockout' | 'league_playoffs' | 'double_elimination' | 'exhibition' | 'section_wars';

export interface SubEventGame {
  id: string;
  name: string;
  sport: string;
  category?: string;
  scoringType: 'bracket' | 'direct';
  winnerPoints: number;
  runnerUpPoints: number;
  status: 'upcoming' | 'ongoing' | 'completed';
  winnerTeamId?: string | null;
  winnerTeamName?: string | null;
  runnerUpTeamId?: string | null;
  runnerUpTeamName?: string | null;
  scheduledDate?: string;
  scheduledTime?: string;
  venueLocation?: string;
}

export interface TournamentEvent {
  id: string;
  name: string;
  sport: string;
  tournamentMode?: 'standard' | 'section_wars';
  subEvents?: SubEventGame[];
  startDate: string;
  endDate: string;
  venue: string;
  format: TournamentFormat;
  scoringRules: ScoringRules;
  teamCapacity: TeamCapacity;
  // Tournament Conclusion & Champions
  status?: 'upcoming' | 'ongoing' | 'completed';
  winnerTeamId?: string | null;
  winnerTeamName?: string | null;
  winnerColor?: string | null;
  winnerLogoUrl?: string | null;
  runnerUpTeamId?: string | null;
  runnerUpTeamName?: string | null;
  runnerUpColor?: string | null;
  secondRunnerUpTeamId?: string | null;
  secondRunnerUpTeamName?: string | null;
  secondRunnerUpColor?: string | null;
  topScorerPlayerId?: string | null;
  topScorerPlayerName?: string | null;
  topScorerTeamName?: string | null;
  topScorerGoals?: number | null;
  mvpPlayerId?: string | null;
  mvpPlayerName?: string | null;
  mvpTeamName?: string | null;
  mvpPerformance?: string | null;
  customAwards?: Array<{ id: string; title: string; recipient: string; team?: string; notes?: string }>;
  completedAt?: string | null;
  concludingNotes?: string | null;
}

export interface Player {
  id: string;
  name: string;
  jerseyNumber: number;
  role: string;
  isCaptain?: boolean;
}

export interface Team {
  id: string;
  eventId: string;
  name: string;
  shortCode?: string;
  color?: string;
  logoUrl?: string;
  owner: string;
  coOwner: string;
  contactNumber?: string;
  players: Player[];
}

export interface PlayerOfTheMatch {
  playerId: string;
  playerName: string;
  teamId: string;
  performance?: string;
}

export interface MatchPlayerStat {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName?: string;
  // Sport-specific performance stats (all optional)
  goals?: number;      // Football
  assists?: number;    // Football / Basketball
  runs?: number;       // Cricket
  wickets?: number;    // Cricket
  overs?: number;      // Cricket
  baskets?: number;    // Basketball (or points)
  rebounds?: number;   // Basketball
  points?: number;     // Badminton / TT / Volleyball / General
}

export interface SetScore {
  setNumber: number;
  homeScore: number | null;
  awayScore: number | null;
  completed?: boolean;
}

export interface Fixture {
  id: string;
  eventId: string;
  subEventId?: string;
  subEventName?: string;
  roundNumber: number;
  roundName: string;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
  scheduledDate: string;
  scheduledTime: string;
  venueLocation: string;
  status: 'scheduled' | 'live' | 'completed';
  homeScore: number | null;
  awayScore: number | null;
  winnerTeamId?: string | null;
  isDraw?: boolean;
  totalSets?: number;
  currentSet?: number;
  setScores?: SetScore[];
  playerOfTheMatch: PlayerOfTheMatch | null;
  playerStats?: MatchPlayerStat[];
  notes?: string;
}

export interface StandingsRow {
  rank: number;
  teamId: string;
  teamName: string;
  shortCode?: string;
  color?: string;
  logoUrl?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  scoreFor?: number;
  scoreAgainst?: number;
  scoreDifference?: number;
  bonusPoints: number;
  penaltyPoints: number;
  points: number;
  eventsWon?: number;
  runnerUpCount?: number;
  form: ('W' | 'D' | 'L')[];
  recentForm: ('W' | 'D' | 'L')[];
}

export interface StandingsResponse {
  eventId: string;
  eventName: string;
  scoringRules: ScoringRules;
  standings: StandingsRow[];
}

export interface BroadcastPreview {
  type: 'pre-match' | 'post-match';
  fixtureId: string;
  message: string;
  charCount: number;
  whatsappUrl: string;
}
