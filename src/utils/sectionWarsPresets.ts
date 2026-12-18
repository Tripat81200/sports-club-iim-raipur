import { SubEventGame } from '../types';

export const SECTION_WARS_DEFAULT_SECTIONS = [
  { name: 'Section A', shortCode: 'SEC-A', color: '#10b981' },
  { name: 'Section B', shortCode: 'SEC-B', color: '#3b82f6' },
  { name: 'Section C', shortCode: 'SEC-C', color: '#f59e0b' },
  { name: 'Section D', shortCode: 'SEC-D', color: '#ec4899' },
  { name: 'Section E', shortCode: 'SEC-E', color: '#8b5cf6' },
];

export const SECTION_WARS_PRESET_GAMES: Omit<SubEventGame, 'id' | 'status' | 'winnerTeamId' | 'winnerTeamName' | 'runnerUpTeamId' | 'runnerUpTeamName'>[] = [
  { name: 'Futsal', sport: 'Football', category: 'Open', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Cricket', sport: 'Cricket', category: 'Open', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Basketball', sport: 'Basketball', category: 'Open', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Volleyball', sport: 'Volleyball', category: 'Open', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Throwball (W)', sport: 'Throwball', category: 'Women', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Frisbee', sport: 'Frisbee', category: 'Open', scoringType: 'bracket', winnerPoints: 100, runnerUpPoints: 60 },
  { name: 'Tug of War (M)', sport: 'Tug of War', category: 'Men', scoringType: 'bracket', winnerPoints: 60, runnerUpPoints: 35 },
  { name: 'Tug of War (W)', sport: 'Tug of War', category: 'Women', scoringType: 'bracket', winnerPoints: 60, runnerUpPoints: 35 },
  { name: 'Badminton (MS)', sport: 'Badminton', category: 'Men Singles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Badminton (WS)', sport: 'Badminton', category: 'Women Singles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Badminton (MD)', sport: 'Badminton', category: 'Men Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Badminton (WD)', sport: 'Badminton', category: 'Women Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Badminton (MixD)', sport: 'Badminton', category: 'Mixed Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Table Tennis (MS)', sport: 'Table Tennis', category: 'Men Singles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Table Tennis (WS)', sport: 'Table Tennis', category: 'Women Singles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Table Tennis (MenD)', sport: 'Table Tennis', category: 'Men Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Table Tennis (WomenD)', sport: 'Table Tennis', category: 'Women Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Table Tennis (MixD)', sport: 'Table Tennis', category: 'Mixed Doubles', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Squash', sport: 'Squash', category: 'Open', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Carrom', sport: 'Carrom', category: 'Open', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Chess', sport: 'Chess', category: 'Open', scoringType: 'bracket', winnerPoints: 50, runnerUpPoints: 30 },
  { name: 'Swimming', sport: 'Swimming', category: 'Open', scoringType: 'direct', winnerPoints: 60, runnerUpPoints: 35 },
  { name: 'Weightlifting (M<80)', sport: 'Weightlifting', category: 'Men <80kg', scoringType: 'direct', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Weightlifting (M>80)', sport: 'Weightlifting', category: 'Men >80kg', scoringType: 'direct', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Weightlifting (W<60)', sport: 'Weightlifting', category: 'Women <60kg', scoringType: 'direct', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Weightlifting (W>60)', sport: 'Weightlifting', category: 'Women >60kg', scoringType: 'direct', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Arm Wrestling (M<80)', sport: 'Arm Wrestling', category: 'Men <80kg', scoringType: 'bracket', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Arm Wrestling (M>80)', sport: 'Arm Wrestling', category: 'Men >80kg', scoringType: 'bracket', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Arm Wrestling (W<60)', sport: 'Arm Wrestling', category: 'Women <60kg', scoringType: 'bracket', winnerPoints: 40, runnerUpPoints: 25 },
  { name: 'Arm Wrestling (W>60)', sport: 'Arm Wrestling', category: 'Women >60kg', scoringType: 'bracket', winnerPoints: 40, runnerUpPoints: 25 },
];

export function buildPresetSubEvents(): SubEventGame[] {
  const base = Date.now();
  return SECTION_WARS_PRESET_GAMES.map((g, idx) => ({
    ...g,
    id: `game_${base}_${idx}`,
    status: 'upcoming',
    winnerTeamId: null,
    winnerTeamName: null,
    runnerUpTeamId: null,
    runnerUpTeamName: null,
  }));
}
