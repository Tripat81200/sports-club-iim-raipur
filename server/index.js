import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';
import {
  generateRoundRobin,
  generateKnockout,
  generateLeagueWithPlayoffs,
  generateDoubleElimination,
} from './algorithms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, 'data', 'store.json');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health check endpoint (responds immediately for Render readiness/liveness probes)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', mongoConnected: isMongoConnected });
});

// Briefly wait (up to 2.5s) for initial MongoDB sync on cold start before falling back to local store
app.use('/api', async (req, res, next) => {
  if (req.path !== '/storage-status' && mongoInitialSyncPromise) {
    await Promise.race([
      mongoInitialSyncPromise,
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  }
  next();
});

// In-memory cache for ultra-fast sync reads & writes
let memoryDb = null;
let mongoClient = null;
let mongoCollection = null;
let isMongoConnected = false;
let mongoInitialSyncPromise = null;

function initLocalDb() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    memoryDb = JSON.parse(raw);
  } catch (err) {
    console.error('Error reading local DB:', err);
    memoryDb = { events: [], teams: [], fixtures: [] };
  }
}
initLocalDb();

async function initMongoDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('[Storage] MONGODB_URI environment variable not set. Running with local store.json.');
    return;
  }

  try {
    console.log('[Storage] Connecting to MongoDB Atlas...');
    mongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 10000,
    });
    await mongoClient.connect();
    const db = mongoClient.db('iimr_sports');
    mongoCollection = db.collection('tournament_state');
    isMongoConnected = true;
    console.log('----------------------------------------------------');
    console.log('>>> [Storage] CONNECTED TO MONGODB ATLAS 24/7 CLOUD DB!');
    console.log('----------------------------------------------------');

    // Fetch existing state from MongoDB Atlas
    const cloudState = await mongoCollection.findOne({ id: 'main_state' });
    if (cloudState && Array.isArray(cloudState.events) && Array.isArray(cloudState.teams) && cloudState.teams.length > 0) {
      memoryDb = {
        events: cloudState.events,
        teams: cloudState.teams,
        fixtures: cloudState.fixtures || [],
        lastSyncedAt: cloudState.lastSyncedAt || new Date().toISOString(),
      };
      console.log(`[Storage] Loaded data from MongoDB Atlas: ${memoryDb.events.length} events, ${memoryDb.teams.length} teams, ${memoryDb.fixtures.length} fixtures.`);
      try {
        fs.writeFileSync(DB_FILE, JSON.stringify(memoryDb, null, 2), 'utf-8');
      } catch (e) {}
    } else {
      // First time on MongoDB Atlas or empty state: Seed with current store.json data
      console.log('[Storage] Initializing MongoDB Atlas with tournament state...');
      await mongoCollection.updateOne(
        { id: 'main_state' },
        {
          $set: {
            id: 'main_state',
            events: memoryDb.events,
            teams: memoryDb.teams,
            fixtures: memoryDb.fixtures,
            lastSyncedAt: new Date().toISOString(),
          },
        },
        { upsert: true }
      );
      console.log('[Storage] MongoDB Atlas seeded successfully!');
    }
  } catch (err) {
    isMongoConnected = false;
    console.error('[Storage Error] Failed to connect to MongoDB Atlas:', err.message);
    console.log('[Storage Fallback] Continuing with local storage (store.json). Will retry connecting in 10s...');
    setTimeout(initMongoDB, 10000);
  }
}

// Helper to read database
function readDb() {
  if (!memoryDb) {
    initLocalDb();
  }
  return memoryDb;
}

// Helper to write database
function writeDb(data) {
  memoryDb = data;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing local DB:', err);
  }

  if (isMongoConnected && mongoCollection) {
    mongoCollection
      .updateOne(
        { id: 'main_state' },
        {
          $set: {
            id: 'main_state',
            events: data.events,
            teams: data.teams,
            fixtures: data.fixtures,
            lastSyncedAt: new Date().toISOString(),
          },
        },
        { upsert: true }
      )
      .catch((err) => {
        console.error('[Storage Error] Failed to sync to MongoDB Atlas:', err.message);
      });
  }
}

// ========================
// EVENTS API
// ========================
app.get('/api/events', (req, res) => {
  const db = readDb();
  res.json(db.events || []);
});

app.post('/api/events', (req, res) => {
  const db = readDb();
  const newEvent = {
    id: `evt_${Date.now()}`,
    name: req.body.name || 'New Tournament',
    sport: req.body.sport || 'Football',
    tournamentMode: req.body.tournamentMode || (req.body.format === 'section_wars' ? 'section_wars' : 'standard'),
    subEvents: Array.isArray(req.body.subEvents) ? req.body.subEvents : [],
    startDate: req.body.startDate || new Date().toISOString().split('T')[0],
    endDate: req.body.endDate || new Date().toISOString().split('T')[0],
    venue: req.body.venue || 'IIM Raipur Sports Complex',
    format: req.body.format || 'round_robin', // round_robin, knockout, league_playoffs, double_elimination, exhibition
    scoringRules: {
      pointsWin: Number(req.body.scoringRules?.pointsWin ?? 3),
      pointsDraw: Number(req.body.scoringRules?.pointsDraw ?? 1),
      pointsLoss: Number(req.body.scoringRules?.pointsLoss ?? 0),
      bonusThreshold: Number(req.body.scoringRules?.bonusThreshold ?? 3),
      bonusPoints: Number(req.body.scoringRules?.bonusPoints ?? 0),
      penaltyPoints: Number(req.body.scoringRules?.penaltyPoints ?? 0),
    },
    teamCapacity: {
      min: Number(req.body.teamCapacity?.min ?? 5),
      max: Number(req.body.teamCapacity?.max ?? 15),
    },
  };
  db.events.push(newEvent);
  writeDb(db);
  res.status(201).json(newEvent);
});

app.put('/api/events/:id', (req, res) => {
  const db = readDb();
  const idx = db.events.findIndex((e) => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Event not found' });

  db.events[idx] = {
    ...db.events[idx],
    ...req.body,
    scoringRules: {
      ...db.events[idx].scoringRules,
      ...(req.body.scoringRules || {}),
    },
    teamCapacity: {
      ...db.events[idx].teamCapacity,
      ...(req.body.teamCapacity || {}),
    },
  };
  writeDb(db);
  res.json(db.events[idx]);
});

app.delete('/api/events/:id', (req, res) => {
  const db = readDb();
  db.events = db.events.filter((e) => e.id !== req.params.id);
  db.teams = db.teams.filter((t) => t.eventId !== req.params.id);
  db.fixtures = db.fixtures.filter((f) => f.eventId !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

// ========================
// TEAMS API
// ========================
app.get('/api/teams', (req, res) => {
  const db = readDb();
  const { eventId } = req.query;
  if (eventId) {
    return res.json(db.teams.filter((t) => t.eventId === eventId));
  }
  res.json(db.teams || []);
});

app.post('/api/teams', (req, res) => {
  const db = readDb();
  const newTeam = {
    id: `team_${Date.now()}`,
    eventId: req.body.eventId,
    name: req.body.name,
    shortCode: req.body.shortCode || req.body.name.substring(0, 3).toUpperCase(),
    color: req.body.color || '#10b981',
    logoUrl: req.body.logoUrl || null,
    owner: req.body.owner || 'N/A',
    coOwner: req.body.coOwner || 'N/A',
    contactNumber: req.body.contactNumber || '',
    players: req.body.players || [],
  };
  db.teams.push(newTeam);
  writeDb(db);
  res.status(201).json(newTeam);
});

// Bulk import teams (from Excel/CSV parser)
app.post('/api/teams/bulk', (req, res) => {
  const db = readDb();
  const { eventId, teams } = req.body;
  if (!eventId || !Array.isArray(teams)) {
    return res.status(400).json({ error: 'Invalid payload' });
  }

  const added = [];
  for (const t of teams) {
    const newTeam = {
      id: `team_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      eventId,
      name: t.name,
      shortCode: t.shortCode || t.name.substring(0, 3).toUpperCase(),
      color: t.color || '#10b981',
      logoUrl: t.logoUrl || null,
      owner: t.owner || 'N/A',
      coOwner: t.coOwner || 'N/A',
      contactNumber: t.contactNumber || '',
      players: t.players || [],
    };
    db.teams.push(newTeam);
    added.push(newTeam);
  }
  writeDb(db);
  res.status(201).json({ count: added.length, teams: added });
});

app.put('/api/teams/:id', (req, res) => {
  const db = readDb();
  const idx = db.teams.findIndex((t) => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Team not found' });

  db.teams[idx] = { ...db.teams[idx], ...req.body };
  writeDb(db);
  res.json(db.teams[idx]);
});

app.delete('/api/teams/:id', (req, res) => {
  const db = readDb();
  db.teams = db.teams.filter((t) => t.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

// ========================
// ADMIN SECURITY & PIN API
// ========================
let ADMIN_PIN = 'iimr2026';

app.post('/api/admin/verify-pin', (req, res) => {
  const { pin } = req.body;
  if (pin === ADMIN_PIN) {
    return res.json({ success: true, token: 'iimr_admin_session_token' });
  }
  return res.status(401).json({ success: false, error: 'Incorrect Committee PIN' });
});

app.post('/api/admin/update-pin', (req, res) => {
  const { currentPin, newPin } = req.body;
  if (currentPin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Current PIN is invalid' });
  }
  if (!newPin || newPin.length < 4) {
    return res.status(400).json({ error: 'PIN must be at least 4 characters' });
  }
  ADMIN_PIN = newPin;
  res.json({ success: true, message: 'PIN updated successfully' });
});

// ========================
// FIXTURES API
// ========================
app.get('/api/fixtures', (req, res) => {
  const db = readDb();
  const { eventId } = req.query;
  if (eventId) {
    return res.json(db.fixtures.filter((f) => f.eventId === eventId));
  }
  res.json(db.fixtures || []);
});

// Create Manual Fixture
app.post('/api/fixtures', (req, res) => {
  const db = readDb();
  const homeTeam = db.teams.find((t) => t.id === req.body.homeTeamId);
  const awayTeam = db.teams.find((t) => t.id === req.body.awayTeamId);

  const newFixture = {
    id: `fix_${Date.now()}`,
    eventId: req.body.eventId,
    ...(req.body.subEventId ? { subEventId: req.body.subEventId } : {}),
    ...(req.body.subEventName ? { subEventName: req.body.subEventName } : {}),
    roundNumber: Number(req.body.roundNumber || 1),
    roundName: req.body.roundName || 'Special Match',
    homeTeamId: req.body.homeTeamId,
    awayTeamId: req.body.awayTeamId,
    homeTeamName: homeTeam ? homeTeam.name : req.body.homeTeamName || 'Team 1',
    awayTeamName: awayTeam ? awayTeam.name : req.body.awayTeamName || 'Team 2',
    scheduledDate: req.body.scheduledDate || new Date().toISOString().split('T')[0],
    scheduledTime: req.body.scheduledTime || '17:00',
    venueLocation: req.body.venueLocation || 'Main Sports Complex',
    status: req.body.status || 'scheduled',
    homeScore: req.body.homeScore !== undefined && req.body.homeScore !== '' ? Number(req.body.homeScore) : null,
    awayScore: req.body.awayScore !== undefined && req.body.awayScore !== '' ? Number(req.body.awayScore) : null,
    winnerTeamId: req.body.winnerTeamId || null,
    isDraw: Boolean(req.body.isDraw),
    ...(req.body.totalSets !== undefined ? { totalSets: Number(req.body.totalSets) } : {}),
    ...(req.body.currentSet !== undefined ? { currentSet: Number(req.body.currentSet) } : {}),
    ...(Array.isArray(req.body.setScores) ? { setScores: req.body.setScores } : {}),
    playerOfTheMatch: req.body.playerOfTheMatch || null,
    playerStats: req.body.playerStats || [],
    notes: req.body.notes || '',
  };
  db.fixtures.push(newFixture);
  writeDb(db);
  res.status(201).json(newFixture);
});

// Bulk Import Fixtures (from Excel/CSV parser)
app.post('/api/fixtures/bulk', (req, res) => {
  const db = readDb();
  const { eventId, fixtures, replaceExisting } = req.body;
  if (!eventId || !Array.isArray(fixtures)) {
    return res.status(400).json({ error: 'Invalid payload: eventId and fixtures array required' });
  }

  const eventTeams = db.teams.filter((t) => t.eventId === eventId);
  const targetEvent = db.events.find((e) => e.id === eventId);
  const eventSubEvents = Array.isArray(targetEvent?.subEvents) ? targetEvent.subEvents : [];

  if (replaceExisting) {
    db.fixtures = db.fixtures.filter((f) => f.eventId !== eventId);
  }

  const added = [];
  const baseTime = Date.now();

  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    const hRaw = String(f.homeTeamName || f.homeTeam || f['Home Team'] || f['Team 1'] || '').trim();
    const aRaw = String(f.awayTeamName || f.awayTeam || f['Away Team'] || f['Team 2'] || '').trim();

    // Match home & away teams
    const homeTeam = eventTeams.find(
      (t) =>
        t.id === f.homeTeamId ||
        t.name.trim().toLowerCase() === hRaw.toLowerCase() ||
        (t.shortCode && t.shortCode.trim().toLowerCase() === hRaw.toLowerCase())
    );
    const awayTeam = eventTeams.find(
      (t) =>
        t.id === f.awayTeamId ||
        t.name.trim().toLowerCase() === aRaw.toLowerCase() ||
        (t.shortCode && t.shortCode.trim().toLowerCase() === aRaw.toLowerCase())
    );

    const hasHomeScore = f.homeScore !== undefined && f.homeScore !== '' && f.homeScore !== null;
    const hasAwayScore = f.awayScore !== undefined && f.awayScore !== '' && f.awayScore !== null;
    const isCompleted = f.status === 'completed' || (hasHomeScore && hasAwayScore);

    const rawGameName = String(f.subEventName || f.game || f['Game'] || f['Game / Category'] || f['Category'] || '').trim();
    const matchedSubEvent = f.subEventId
      ? eventSubEvents.find((g) => g.id === f.subEventId)
      : rawGameName
      ? eventSubEvents.find((g) => g.name.trim().toLowerCase() === rawGameName.toLowerCase())
      : null;

    const newFixture = {
      id: `fix_${baseTime}_${i}_${Math.random().toString(36).substr(2, 4)}`,
      eventId,
      ...(matchedSubEvent
        ? { subEventId: matchedSubEvent.id, subEventName: matchedSubEvent.name }
        : f.subEventId
        ? { subEventId: f.subEventId, subEventName: f.subEventName || rawGameName }
        : rawGameName
        ? { subEventName: rawGameName }
        : {}),
      roundNumber: Number(f.roundNumber || i + 1),
      roundName: f.roundName || f['Round'] || f['Stage'] || `Match ${i + 1}`,
      homeTeamId: homeTeam ? homeTeam.id : (f.homeTeamId || `custom_${baseTime}_h${i}`),
      awayTeamId: awayTeam ? awayTeam.id : (f.awayTeamId || `custom_${baseTime}_a${i}`),
      homeTeamName: homeTeam ? homeTeam.name : (hRaw || 'Team 1'),
      awayTeamName: awayTeam ? awayTeam.name : (aRaw || 'Team 2'),
      scheduledDate: f.scheduledDate !== undefined ? String(f.scheduledDate).trim() : String(f.date || f['Date'] || new Date().toISOString().split('T')[0]).trim(),
      scheduledTime: f.scheduledTime !== undefined ? String(f.scheduledTime).trim() : String(f.time || f['Time'] || '17:00').trim(),
      venueLocation: f.venueLocation !== undefined ? String(f.venueLocation).trim() : String(f.venue || f['Venue'] || 'Main Sports Complex').trim(),
      status: isCompleted ? 'completed' : (f.status || 'scheduled'),
      homeScore: hasHomeScore ? Number(f.homeScore) : null,
      awayScore: hasAwayScore ? Number(f.awayScore) : null,
      notes: f.notes || f['Notes'] || '',
      playerOfTheMatch: null,
      playerStats: [],
    };

    db.fixtures.push(newFixture);
    added.push(newFixture);
  }

  writeDb(db);
  res.status(201).json({ count: added.length, fixtures: added });
});

// Automated Fixture Generator
app.post('/api/fixtures/generate', (req, res) => {
  const db = readDb();
  const { eventId, format } = req.body;
  const event = db.events.find((e) => e.id === eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  const teams = db.teams.filter((t) => t.eventId === eventId);
  if (teams.length < 2) {
    return res.status(400).json({ error: 'At least 2 teams required to generate fixtures' });
  }

  const selectedFormat = format || event.format || 'round_robin';
  let generated = [];
  const opts = { startDate: event.startDate };

  if (selectedFormat === 'knockout') {
    generated = generateKnockout(teams, eventId, opts);
  } else if (selectedFormat === 'league_playoffs') {
    generated = generateLeagueWithPlayoffs(teams, eventId, opts);
  } else if (selectedFormat === 'double_elimination') {
    generated = generateDoubleElimination(teams, eventId, opts);
  } else {
    generated = generateRoundRobin(teams, eventId, opts);
  }

  // Replace existing fixtures for this event
  db.fixtures = db.fixtures.filter((f) => f.eventId !== eventId);
  db.fixtures.push(...generated);
  writeDb(db);

  res.status(201).json({ count: generated.length, fixtures: generated });
});

// Update Any Fixture (manual modification of teams, timings, status, scores)
app.put('/api/fixtures/:id', (req, res) => {
  const db = readDb();
  const idx = db.fixtures.findIndex((f) => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Fixture not found' });

  // If team IDs changed, auto-update team names
  let hName = req.body.homeTeamName || db.fixtures[idx].homeTeamName;
  let aName = req.body.awayTeamName || db.fixtures[idx].awayTeamName;

  if (req.body.homeTeamId && req.body.homeTeamId !== db.fixtures[idx].homeTeamId) {
    const t = db.teams.find((x) => x.id === req.body.homeTeamId);
    if (t) hName = t.name;
  }
  if (req.body.awayTeamId && req.body.awayTeamId !== db.fixtures[idx].awayTeamId) {
    const t = db.teams.find((x) => x.id === req.body.awayTeamId);
    if (t) aName = t.name;
  }

  db.fixtures[idx] = {
    ...db.fixtures[idx],
    ...req.body,
    homeTeamName: hName,
    awayTeamName: aName,
  };

  // Auto-conclude a Section Wars sub-event game when its Final match is completed with a winner
  const updatedFix = db.fixtures[idx];
  const parentEventIdx = db.events.findIndex((e) => e.id === updatedFix.eventId);
  if (parentEventIdx !== -1 && updatedFix.subEventId && updatedFix.status === 'completed') {
    const parentEvent = db.events[parentEventIdx];
    const rLower = String(updatedFix.roundName || '').toLowerCase();
    const isFinalMatch = rLower.includes('final') && !rLower.includes('semi') && !rLower.includes('quarter');

    if (isFinalMatch && Array.isArray(parentEvent.subEvents)) {
      const subIdx = parentEvent.subEvents.findIndex((g) => g.id === updatedFix.subEventId);
      if (subIdx !== -1) {
        let winId = null;
        let runId = null;
        if (updatedFix.homeScore !== null && updatedFix.awayScore !== null) {
          if (Number(updatedFix.homeScore) > Number(updatedFix.awayScore)) {
            winId = updatedFix.homeTeamId;
            runId = updatedFix.awayTeamId;
          } else if (Number(updatedFix.awayScore) > Number(updatedFix.homeScore)) {
            winId = updatedFix.awayTeamId;
            runId = updatedFix.homeTeamId;
          }
        } else if (!updatedFix.isDraw && updatedFix.winnerTeamId) {
          winId = updatedFix.winnerTeamId;
          runId = winId === updatedFix.homeTeamId ? updatedFix.awayTeamId : updatedFix.homeTeamId;
        }

        if (winId && runId) {
          const winName = winId === updatedFix.homeTeamId ? updatedFix.homeTeamName : updatedFix.awayTeamName;
          const runName = runId === updatedFix.homeTeamId ? updatedFix.homeTeamName : updatedFix.awayTeamName;
          parentEvent.subEvents[subIdx] = {
            ...parentEvent.subEvents[subIdx],
            status: 'completed',
            winnerTeamId: winId,
            winnerTeamName: winName,
            runnerUpTeamId: runId,
            runnerUpTeamName: runName,
          };
        }
      }
    }
  }

  writeDb(db);
  res.json(db.fixtures[idx]);
});

app.delete('/api/fixtures/:id', (req, res) => {
  const db = readDb();
  db.fixtures = db.fixtures.filter((f) => f.id !== req.params.id);
  writeDb(db);
  res.json({ success: true });
});

app.delete('/api/fixtures/event/:eventId', (req, res) => {
  const db = readDb();
  db.fixtures = db.fixtures.filter((f) => f.eventId !== req.params.eventId);
  writeDb(db);
  res.json({ success: true });
});

// ========================
// STANDINGS / LEADERBOARD API
// ========================
// Helper to compute leaderboard standings
function computeStandings(event, teams, fixtures) {
  // SECTION WARS MULTI-GAME CUMULATIVE STANDINGS
  if (event?.tournamentMode === 'section_wars' || event?.format === 'section_wars') {
    const table = {};
    for (const t of teams) {
      table[t.id] = {
        teamId: t.id,
        teamName: t.name,
        shortCode: t.shortCode,
        color: t.color,
        logoUrl: t.logoUrl || null,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        bonusPoints: 0,
        penaltyPoints: 0,
        points: 0,
        eventsWon: 0,
        runnerUpCount: 0,
        form: [],
        recentForm: [],
      };
    }

    const subEvents = Array.isArray(event.subEvents) ? event.subEvents : [];
    for (const game of subEvents) {
      if (game.status !== 'completed') continue;

      if (game.winnerTeamId && table[game.winnerTeamId]) {
        const wRow = table[game.winnerTeamId];
        wRow.points += Number(game.winnerPoints || 0);
        wRow.eventsWon += 1;
        wRow.won += 1;
        wRow.played += 1;
        wRow.form.push('W');
      }
      if (game.runnerUpTeamId && table[game.runnerUpTeamId]) {
        const rRow = table[game.runnerUpTeamId];
        rRow.points += Number(game.runnerUpPoints || 0);
        rRow.runnerUpCount += 1;
        rRow.lost += 1;
        rRow.played += 1;
        rRow.form.push('L');
      }
    }

    const leaderboard = Object.values(table).map((row) => {
      row.recentForm = row.form.slice(-5);
      return row;
    });

    leaderboard.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.eventsWon !== a.eventsWon) return b.eventsWon - a.eventsWon;
      if (b.runnerUpCount !== a.runnerUpCount) return b.runnerUpCount - a.runnerUpCount;
      return a.teamName.localeCompare(b.teamName);
    });

    leaderboard.forEach((item, index) => {
      item.rank = index + 1;
    });

    return leaderboard;
  }

  const rules = event?.scoringRules || { pointsWin: 3, pointsDraw: 1, pointsLoss: 0, bonusThreshold: 3, bonusPoints: 0, penaltyPoints: 0 };
  const completedFixtures = fixtures.filter(
    (f) =>
      f.status === 'completed' &&
      !f.isPlayoff &&
      !String(f.roundName || '').toLowerCase().includes('final')
  );

  const table = {};
  for (const t of teams) {
    table[t.id] = {
      teamId: t.id,
      teamName: t.name,
      shortCode: t.shortCode,
      color: t.color,
      logoUrl: t.logoUrl || null,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      setPointsFor: 0,
      setPointsAgainst: 0,
      bonusPoints: 0,
      penaltyPoints: 0,
      points: 0,
      form: [],
    };
  }

  const sortedFixtures = [...completedFixtures].sort((a, b) => {
    const dtA = `${a.scheduledDate} ${a.scheduledTime || '00:00'}`;
    const dtB = `${b.scheduledDate} ${b.scheduledTime || '00:00'}`;
    return dtA.localeCompare(dtB);
  });

  for (const f of sortedFixtures) {
    const home = table[f.homeTeamId];
    const away = table[f.awayTeamId];

    if (!home || !away) continue;

    // Handle winner-only completed matches (when scores were not recorded)
    if (f.homeScore === null || f.awayScore === null) {
      if (!f.winnerTeamId && !f.isDraw) continue;

      home.played += 1;
      away.played += 1;

      if (f.isDraw) {
        home.drawn += 1;
        home.points += rules.pointsDraw;
        home.form.push('D');
        away.drawn += 1;
        away.points += rules.pointsDraw;
        away.form.push('D');
      } else if (f.winnerTeamId === f.homeTeamId) {
        home.won += 1;
        home.points += rules.pointsWin;
        home.form.push('W');
        away.lost += 1;
        away.points += rules.pointsLoss;
        away.form.push('L');
      } else if (f.winnerTeamId === f.awayTeamId) {
        away.won += 1;
        away.points += rules.pointsWin;
        away.form.push('W');
        home.lost += 1;
        home.points += rules.pointsLoss;
        home.form.push('L');
      }
      continue;
    }

    const hs = Number(f.homeScore);
    const as = Number(f.awayScore);

    home.played += 1;
    away.played += 1;
    home.goalsFor += hs;
    home.goalsAgainst += as;
    away.goalsFor += as;
    away.goalsAgainst += hs;

    if (Array.isArray(f.setScores)) {
      for (const s of f.setScores) {
        if (s.homeScore !== null && s.homeScore !== undefined && s.awayScore !== null && s.awayScore !== undefined) {
          home.setPointsFor += Number(s.homeScore);
          home.setPointsAgainst += Number(s.awayScore);
          away.setPointsFor += Number(s.awayScore);
          away.setPointsAgainst += Number(s.homeScore);
        }
      }
    }

    if (hs > as) {
      home.won += 1;
      home.points += rules.pointsWin;
      home.form.push('W');
      away.lost += 1;
      away.points += rules.pointsLoss;
      away.form.push('L');

      if (rules.bonusThreshold > 0 && hs - as >= rules.bonusThreshold) {
        home.bonusPoints += rules.bonusPoints;
        home.points += rules.bonusPoints;
      }
    } else if (hs < as) {
      away.won += 1;
      away.points += rules.pointsWin;
      away.form.push('W');
      home.lost += 1;
      home.points += rules.pointsLoss;
      home.form.push('L');

      if (rules.bonusThreshold > 0 && as - hs >= rules.bonusThreshold) {
        away.bonusPoints += rules.bonusPoints;
        away.points += rules.bonusPoints;
      }
    } else {
      home.drawn += 1;
      home.points += rules.pointsDraw;
      home.form.push('D');
      away.drawn += 1;
      away.points += rules.pointsDraw;
      away.form.push('D');
    }
  }

  const leaderboard = Object.values(table).map((row) => {
    row.goalDifference = row.goalsFor - row.goalsAgainst;
    row.scoreFor = row.goalsFor;
    row.scoreAgainst = row.goalsAgainst;
    row.scoreDifference = row.goalDifference;
    row.recentForm = row.form.slice(-5);
    return row;
  });

  leaderboard.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    const bSetPtDiff = (b.setPointsFor || 0) - (b.setPointsAgainst || 0);
    const aSetPtDiff = (a.setPointsFor || 0) - (a.setPointsAgainst || 0);
    if (bSetPtDiff !== aSetPtDiff) return bSetPtDiff - aSetPtDiff;
    return a.teamName.localeCompare(b.teamName);
  });

  leaderboard.forEach((item, index) => {
    item.rank = index + 1;
  });

  return leaderboard;
}

app.get('/api/standings/:eventId', (req, res) => {
  const db = readDb();
  const { eventId } = req.params;
  const event = db.events.find((e) => e.id === eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  const rules = event.scoringRules || { pointsWin: 3, pointsDraw: 1, pointsLoss: 0, bonusThreshold: 3, bonusPoints: 0 };
  const teams = db.teams.filter((t) => t.eventId === eventId);
  const fixtures = db.fixtures.filter((f) => f.eventId === eventId);
  const leaderboard = computeStandings(event, teams, fixtures);

  res.json({
    eventId,
    eventName: event.name,
    scoringRules: rules,
    standings: leaderboard,
  });
});

// ========================
// CHAMPIONSHIP & GRAND FINALE BROADCAST
// ========================
app.get('/api/broadcasts/day-schedule/:eventId', (req, res) => {
  const db = readDb();
  const { eventId } = req.params;
  const targetDate = String(req.query.date || new Date(Date.now() + 86400000).toISOString().split('T')[0]).trim();
  const event = db.events.find((e) => e.id === eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  const dayFixtures = db.fixtures
    .filter((f) => f.eventId === eventId && f.scheduledDate === targetDate)
    .map((f) => ({
      time: f.scheduledTime || 'TBD',
      label: `${f.subEventName ? `[${f.subEventName}] ` : ''}*${f.homeTeamName}* vs *${f.awayTeamName}*`,
      detail: `${f.roundName || 'Match'} • 📍 ${f.venueLocation || event.venue}`,
    }));

  const dayDirectGames = (Array.isArray(event.subEvents) ? event.subEvents : [])
    .filter((g) => g.scoringType === 'direct' && g.scheduledDate === targetDate)
    .map((g) => ({
      time: g.scheduledTime || 'TBD',
      label: `[${g.name}] *All Sections (A–E)*`,
      detail: `Direct Event (${g.winnerPoints}/${g.runnerUpPoints} pts) • 📍 ${g.venueLocation || event.venue}`,
    }));

  const combinedSchedule = [...dayFixtures, ...dayDirectGames].sort((a, b) =>
    String(a.time).localeCompare(String(b.time))
  );

  let text = `📅 *${event.name.toUpperCase()} — SCHEDULE FOR ${targetDate}*\n`;
  text += `🏆 *SPORTS CLUB IIM RAIPUR*\n\n`;

  if (combinedSchedule.length === 0) {
    text += `No matches or events scheduled for ${targetDate} yet.\n`;
  } else {
    combinedSchedule.forEach((item, idx) => {
      text += `${idx + 1}. ⏰ *${item.time}* | ${item.label}\n`;
      text += `   📌 ${item.detail}\n`;
    });
  }

  text += `\n🔗 *Live Points Table & Fixtures:* https://sports-club-iim-raipur.onrender.com/?mode=fan\n\n_Regards,_\n*Sports Club IIM Raipur*`;
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  res.json({ date: targetDate, count: combinedSchedule.length, text, whatsappUrl });
});

app.get('/api/broadcasts/championship/:eventId', (req, res) => {
  const db = readDb();
  const event = db.events.find((e) => e.id === req.params.eventId);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  const eventTeams = db.teams.filter((t) => t.eventId === req.params.eventId);
  const eventFixtures = db.fixtures.filter((f) => f.eventId === req.params.eventId);
  const standings = computeStandings(event, eventTeams, eventFixtures);

  const winner = event.winnerTeamName || (standings[0] ? standings[0].teamName : 'TBD');
  const runnerUp = event.runnerUpTeamName || (standings[1] ? standings[1].teamName : 'TBD');
  const secondRunnerUp = event.secondRunnerUpTeamName || (standings[2] ? standings[2].teamName : 'TBD');

  const isBball = /basket/i.test(event.sport || '');
  const isCricket = /cricket/i.test(event.sport || '');
  const isFoot = /foot|futsal|soccer/i.test(event.sport || '');

  const scoreUnit = isCricket ? 'Runs' : isBball ? 'Points' : isFoot ? 'Goals' : 'Points';
  const diffLabel = isCricket ? 'RD' : isBball ? 'PD' : isFoot ? 'GD' : 'PD';
  const topScorerAwardName = isCricket ? 'ORANGE CAP (TOP SCORER)' : isBball ? 'SCORING CHAMPION (TOP SCORER)' : isFoot ? 'GOLDEN BOOT (TOP SCORER)' : 'TOP SCORER';
  const topScorerEmoji = isCricket ? '🏏' : isBball ? '🏀' : isFoot ? '⚽' : '🏆';

  // Top Scorer Calculation across all fixtures
  let topScorer = event.topScorerPlayerName || '';
  let topScorerGoals = event.topScorerGoals || 0;
  let topScorerTeam = event.topScorerTeamName || '';

  if (!topScorer) {
    const goalsMap = {};
    for (const f of eventFixtures.filter((x) => x.status === 'completed')) {
      for (const ps of (f.playerStats || [])) {
        const val = isCricket ? Number(ps.runs || 0) : isBball ? Number(ps.baskets || ps.points || ps.goals || 0) : Number(ps.goals || ps.points || 0);
        if (val > 0) {
          const key = ps.playerId || ps.playerName;
          if (!goalsMap[key]) {
            goalsMap[key] = { name: ps.playerName, team: ps.teamName, score: 0 };
          }
          goalsMap[key].score += val;
        }
      }
    }
    const sorted = Object.values(goalsMap).sort((a, b) => b.score - a.score);
    if (sorted[0]) {
      topScorer = sorted[0].name;
      topScorerGoals = sorted[0].score;
      topScorerTeam = sorted[0].team;
    }
  }

  let text = `🏆 *SPORTS CLUB IIM RAIPUR* 🏆\n`;
  text += `*${event.name.toUpperCase()} - GRAND FINALE & WINNERS ANNOUNCEMENT* 🎊\n\n`;
  text += `After thrilling and fiercely contested matches, Sports Club is thrilled to officially announce the Champions of *${event.name}*!\n\n`;
  text += `🥇 *CHAMPIONS:* *${winner.toUpperCase()}* 👑\n`;
  if (runnerUp && runnerUp !== 'TBD') {
    text += `🥈 *RUNNERS-UP:* *${runnerUp}*\n`;
  }
  if (secondRunnerUp && secondRunnerUp !== 'TBD') {
    text += `🥉 *SECOND RUNNERS-UP:* *${secondRunnerUp}*\n`;
  }
  text += `\n`;

  if (topScorer) {
    text += `${topScorerEmoji} *${topScorerAwardName}:* ${topScorer} ${topScorerTeam ? `(${topScorerTeam})` : ''} - ${topScorerGoals} ${scoreUnit} 🔥\n`;
  }
  if (event.mvpPlayerName) {
    text += `⭐ *TOURNAMENT MVP:* ${event.mvpPlayerName} ${event.mvpTeamName ? `(${event.mvpTeamName})` : ''} 🌟\n`;
  }
  if (Array.isArray(event.customAwards) && event.customAwards.length > 0) {
    text += `\n🎖️ *SPECIAL HONOURS:*\n`;
    for (const a of event.customAwards) {
      text += `• *${a.title}:* ${a.recipient} ${a.team ? `(${a.team})` : ''}\n`;
    }
  }

  text += `\n📊 *FINAL POINTS TABLE & STANDINGS:*\n`;
  standings.forEach((s, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
    const drawPart = (s.drawn > 0 || (event.scoringRules && event.scoringRules.pointsDraw > 0)) ? `, D:${s.drawn}` : '';
    text += `${medal} *${s.teamName}*: ${s.points} PTS (P:${s.played}, W:${s.won}${drawPart}, L:${s.lost}, ${diffLabel}:${s.goalDifference > 0 ? '+' : ''}${s.goalDifference})\n`;
  });

  text += `\n${event.concludingNotes || 'Heartiest congratulations to the champions, participants, owners, and coordinators for a fantastic tournament!'}\n\n`;
  text += `👉 *View complete tournament archives & rosters:* https://sports-club-iim-raipur.onrender.com/?mode=fan\n\n`;
  text += `_Regards,_\n*Sports Club IIM Raipur*`;

  const shareUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  res.json({ text, shareUrl });
});

// ========================
// BROADCAST & WHATSAPP GENERATOR API
// Fully Context-Aware: Computes Prior Match Results, Streaks, Comebacks & Debuts
// Dynamic Varied Copy across Every Single Fixture and Stage, NO POTM, strictly NO em-dashes (—)
// Optimized length (340-440 chars) to prevent triggering WhatsApp's "Read More" truncation
// ========================
app.get('/api/broadcasts/:type/:fixtureId', (req, res) => {
  const db = readDb();
  const { type, fixtureId } = req.params;
  const fixture = db.fixtures.find((f) => f.id === fixtureId);
  if (!fixture) return res.status(404).json({ error: 'Fixture not found' });

  const event = db.events.find((e) => e.id === fixture.eventId) || { name: 'Campus Tournament', venue: 'Sports Ground', sport: 'Match' };
  const homeTeam = db.teams.find((t) => t.id === fixture.homeTeamId) || { name: fixture.homeTeamName || 'Team A', players: [] };
  const awayTeam = db.teams.find((t) => t.id === fixture.awayTeamId) || { name: fixture.awayTeamName || 'Team B', players: [] };

  const allEventFixtures = db.fixtures.filter((f) => f.eventId === fixture.eventId);

  // Chronological comparator based on date, time, and round
  const getFixtureDateTime = (f) => {
    const d = String(f.scheduledDate || '1970-01-01').trim();
    let t = String(f.scheduledTime || '00:00').trim();
    if (t.length === 4 && t.indexOf(':') === 1) t = '0' + t;
    return `${d} ${t}`;
  };

  const compareFixturesChronological = (a, b) => {
    const dtA = getFixtureDateTime(a);
    const dtB = getFixtureDateTime(b);
    if (dtA !== dtB) return dtA.localeCompare(dtB);
    const rA = Number(a.roundNumber || 0);
    const rB = Number(b.roundNumber || 0);
    if (rA !== rB) return rA - rB;
    return String(a.id).localeCompare(String(b.id));
  };

  // Robust team matcher across IDs, team names, and short codes
  const isTeamInFixture = (f, team) => {
    if (!team) return false;
    const tId = String(team.id || '').trim().toLowerCase();
    const tName = String(team.name || '').trim().toLowerCase();
    const tCode = String(team.shortCode || '').trim().toLowerCase();

    const fHomeId = String(f.homeTeamId || '').trim().toLowerCase();
    const fAwayId = String(f.awayTeamId || '').trim().toLowerCase();
    const fHomeName = String(f.homeTeamName || '').trim().toLowerCase();
    const fAwayName = String(f.awayTeamName || '').trim().toLowerCase();

    const isHome = (tId && fHomeId === tId) || (tName && fHomeName === tName) || (tCode && fHomeName === tCode);
    const isAway = (tId && fAwayId === tId) || (tName && fAwayName === tName) || (tCode && fAwayName === tCode);

    if (isHome) return 'home';
    if (isAway) return 'away';
    return null;
  };

  // Only matches that were scheduled and completed STRICTLY BEFORE this fixture in date and time
  const priorCompletedFixtures = allEventFixtures.filter((f) => {
    if (f.id === fixture.id) return false;
    if (f.status !== 'completed') return false;
    const hasScores = f.homeScore !== null && f.awayScore !== null;
    const hasWinnerOnly = Boolean(f.winnerTeamId || f.isDraw);
    if (!hasScores && !hasWinnerOnly) return false;
    return compareFixturesChronological(f, fixture) < 0;
  });

  // Calculate team previous history, streaks, and form strictly before this match
  const getTeamHistory = (team) => {
    if (!team) return { played: 0, lastResult: null, streakType: null, streakCount: 0 };

    const matches = priorCompletedFixtures
      .map((f) => {
        const side = isTeamInFixture(f, team);
        return side ? { fixture: f, side } : null;
      })
      .filter(Boolean);

    matches.sort((a, b) => compareFixturesChronological(a.fixture, b.fixture));

    let streakType = null; // 'W', 'L', 'D'
    let streakCount = 0;
    let lastResult = null; // 'W', 'L', 'D'

    for (const item of matches) {
      const { fixture: m, side } = item;
      const isHome = side === 'home';
      let res = 'D';
      if (m.homeScore !== null && m.awayScore !== null) {
        const tScore = Number(isHome ? m.homeScore : m.awayScore);
        const oScore = Number(isHome ? m.awayScore : m.homeScore);
        if (tScore > oScore) res = 'W';
        else if (tScore < oScore) res = 'L';
      } else if (!m.isDraw && m.winnerTeamId) {
        const teamId = isHome ? m.homeTeamId : m.awayTeamId;
        res = m.winnerTeamId === teamId ? 'W' : 'L';
      }

      if (res === streakType) {
        streakCount++;
      } else {
        streakType = res;
        streakCount = 1;
      }
      lastResult = res;
    }

    return {
      played: matches.length,
      lastResult,
      streakType,
      streakCount,
    };
  };

  const homeHist = getTeamHistory(homeTeam);
  const awayHist = getTeamHistory(awayTeam);

  // Chronological match index (0, 1, 2, ...) so consecutive matches in a tournament never pick the same template
  const sortedEventFixtures = [...allEventFixtures].sort(compareFixturesChronological);
  const matchIdx = Math.max(0, sortedEventFixtures.findIndex((f) => f.id === fixture.id));

  // Polynomial hash combined with matchIdx for deterministic, non-repeating variety
  const rawSeed = `${fixture.id}|${fixture.roundName}|${homeTeam.name}|${awayTeam.name}`;
  let polyHash = 0;
  for (let i = 0; i < rawSeed.length; i++) {
    polyHash = (polyHash * 31 + rawSeed.charCodeAt(i)) >>> 0;
  }
  const pick = (arr, offset = 0) => arr[(matchIdx + polyHash + offset) % arr.length];

  // Sport-specific emoji & arena terminology
  const sportLower = String(event.sport || '').toLowerCase();
  const sportEmoji = sportLower.includes('volley') || sportLower.includes('throw')
    ? '🏐'
    : sportLower.includes('basket')
    ? '🏀'
    : sportLower.includes('cricket')
    ? '🏏'
    : sportLower.includes('badminton')
    ? '🏸'
    : sportLower.includes('table') || sportLower === 'tt'
    ? '🏓'
    : sportLower.includes('tennis') || sportLower.includes('squash')
    ? '🎾'
    : sportLower.includes('carrom')
    ? '🎯'
    : sportLower.includes('swim')
    ? '🏊'
    : sportLower.includes('frisbee')
    ? '🥏'
    : sportLower.includes('chess')
    ? '♟️'
    : '⚽';

  const arenaWord = sportLower.includes('volley') || sportLower.includes('throw') || sportLower.includes('basket') || sportLower.includes('badminton') || sportLower.includes('tennis') || sportLower.includes('squash')
    ? 'court'
    : sportLower.includes('table') || sportLower === 'tt' || sportLower.includes('carrom') || sportLower.includes('chess')
    ? 'board'
    : sportLower.includes('swim')
    ? 'pool'
    : 'pitch';

  const homeCaptain = Array.isArray(homeTeam.players) ? homeTeam.players.find((p) => p.isCaptain)?.name : null;
  const awayCaptain = Array.isArray(awayTeam.players) ? awayTeam.players.find((p) => p.isCaptain)?.name : null;
  const formatRecord = (hist) => {
    if (!hist || hist.played === 0) return 'Tournament Debut';
    return `${hist.played} played${hist.streakType ? `, ${hist.streakCount}${hist.streakType} streak` : ''}`;
  };

  const roundLower = (fixture.roundName || '').toLowerCase();
  const isFinal = roundLower.includes('final') && !roundLower.includes('semi') && !roundLower.includes('quarter');
  const isSemi = roundLower.includes('semi');
  const isQuarter = roundLower.includes('quarter') || roundLower.includes('eliminator');

  // Next match strictly AFTER this fixture in chronological schedule
  const upcomingMatches = sortedEventFixtures.filter((f) => {
    if (f.id === fixture.id) return false;
    if (f.status !== 'scheduled' && f.status !== 'live') return false;
    return compareFixturesChronological(f, fixture) > 0;
  });
  const nextMatch = upcomingMatches[0] || null;

  let message = '';

  if (type === 'post-match') {
    const hasNumericScores = fixture.homeScore !== null && fixture.awayScore !== null;
    const hs = hasNumericScores ? Number(fixture.homeScore) : 0;
    const as = hasNumericScores ? Number(fixture.awayScore) : 0;
    const diff = Math.abs(hs - as);
    const homeWon = hasNumericScores ? hs > as : (!fixture.isDraw && fixture.winnerTeamId === fixture.homeTeamId);
    const awayWon = hasNumericScores ? as > hs : (!fixture.isDraw && fixture.winnerTeamId === fixture.awayTeamId);
    const sTag = hasNumericScores ? ` (${hs}:${as})` : '';
    const rTag = hasNumericScores ? ` (${as}:${hs})` : '';

    const scoredSets = Array.isArray(fixture.setScores)
      ? fixture.setScores.filter((s) => s.homeScore !== null && s.awayScore !== null)
      : [];
    const setsBreakdown = scoredSets.length > 0
      ? `\n📊 Set Scores: ${scoredSets.map((s) => `S${s.setNumber}: ${s.homeScore}-${s.awayScore}`).join(' | ')}`
      : '';

    const resultSummaryLine = hasNumericScores
      ? `${sportEmoji} *${homeTeam.name} ${hs} : ${as} ${awayTeam.name}*${setsBreakdown}`
      : homeWon
      ? `🏆 *WINNER: ${homeTeam.name}* (defeated ${awayTeam.name})`
      : awayWon
      ? `🏆 *WINNER: ${awayTeam.name}* (defeated ${homeTeam.name})`
      : `🤝 *MATCH DRAWN:* ${homeTeam.name} vs ${awayTeam.name}`;

    let dramaHeadline = '';
    let narrativeDetail = '';

    if (homeWon) {
      if (isFinal) {
        dramaHeadline = pick([
          `🏆 CHAMPIONS CROWNED! ${homeTeam.name} defeat ${awayTeam.name}${sTag} to conquer ${event.name}!`,
          `👑 ULTIMATE GLORY! ${homeTeam.name} topple ${awayTeam.name}${sTag} to lift the championship trophy!`,
        ]);
        narrativeDetail = `A historic victory etched into IIM Raipur sports legacy after an unforgettable finale!`;
      } else if (isSemi) {
        dramaHeadline = pick([
          `🔥 TICKET TO THE FINAL! ${homeTeam.name} triumph${sTag} over ${awayTeam.name}!`,
          `⚡ GRAND FINALE BOUND! ${homeTeam.name} outclass ${awayTeam.name}${sTag} in the semifinal!`,
        ]);
        narrativeDetail = `They advance to the Championship Final after a high-stakes semifinal battle!`;
      } else if (isQuarter) {
        dramaHeadline = pick([
          `⚡ SEMIFINAL BOUND! ${homeTeam.name} hold nerve for a gritty${sTag} knockout win over ${awayTeam.name}!`,
          `🔥 KNOCKOUT STATEMENT! ${homeTeam.name} eliminate ${awayTeam.name}${sTag} to reach the Final Four!`,
        ]);
        narrativeDetail = `Elimination pressure conquered in style to punch their semifinal ticket.`;
      } else {
        if (homeHist.played === 0) {
          dramaHeadline = pick([
            `🔥 DREAM OPENER! ${homeTeam.name} kick off their campaign with a victory over ${awayTeam.name}${sTag}!`,
            `⚡ FLYING START! ${homeTeam.name} open their account in style against ${awayTeam.name}${sTag}!`,
            `💥 STATEMENT DEBUT! ${homeTeam.name} announce their arrival by defeating ${awayTeam.name}${sTag}!`,
          ], 1);
          narrativeDetail = `First outing on the ${arenaWord} and an immediate statement with crucial points on the board.`;
        } else if (homeHist.streakType === 'W' && homeHist.streakCount >= 1) {
          dramaHeadline = pick([
            `🔥 STREAK EXTENDED! ${homeTeam.name} power past ${awayTeam.name}${sTag} for ${homeHist.streakCount + 1} in a row!`,
            `🚀 UNSTOPPABLE RUN! ${homeTeam.name} make it ${homeHist.streakCount + 1} straight wins by beating ${awayTeam.name}${sTag}!`,
            `👑 DOMINANT FORM! ${homeTeam.name} stay red-hot with another win over ${awayTeam.name}${sTag}!`,
          ], 2);
          narrativeDetail = `Unstoppable momentum! Their winning streak climbs to ${homeHist.streakCount + 1} consecutive victories.`;
        } else if (homeHist.lastResult === 'L') {
          dramaHeadline = pick([
            `⚡ RESILIENT COMEBACK! ${homeTeam.name} bounce back with a gritty win over ${awayTeam.name}${sTag}!`,
            `🔥 FIERCE REDEMPTION! ${homeTeam.name} answer back in style against ${awayTeam.name}${sTag}!`,
            `💪 BACK IN THE WIN COLUMN! ${homeTeam.name} turn the tide by defeating ${awayTeam.name}${sTag}!`,
          ], 3);
          narrativeDetail = `After a setback in their previous outing, they responded with pure grit and composure.`;
        } else if (hasNumericScores && diff <= 1) {
          dramaHeadline = pick([
            `🔥 NAIL-BITING THRILLER! ${homeTeam.name} edge out ${awayTeam.name}${sTag}!`,
            `⚡ HEART-STOPPING FINISH! ${homeTeam.name} hold on for a razor-thin win over ${awayTeam.name}${sTag}!`,
            `💥 DOWN TO THE WIRE! ${homeTeam.name} prevail in a cliffhanger against ${awayTeam.name}${sTag}!`,
          ], 4);
          narrativeDetail = `Down to the decisive moments, they kept their nerve under intense pressure.`;
        } else {
          dramaHeadline = pick([
            `🔥 COMMANDING DISPLAY! ${homeTeam.name} defeat ${awayTeam.name}${sTag}!`,
            `⚡ STATEMENT VICTORY! ${homeTeam.name} secure full points against ${awayTeam.name}${sTag}!`,
            `💥 CLINICAL EXECUTION! ${homeTeam.name} outplay ${awayTeam.name}${sTag} from start to finish!`,
            `🌟 ALL-ROUND MASTERCLASS! ${homeTeam.name} take a decisive win over ${awayTeam.name}${sTag}!`,
          ], 5);
          narrativeDetail = `Sharp teamwork and disciplined play on the ${arenaWord} to boost their leaderboard standing.`;
        }
      }
    } else if (awayWon) {
      if (isFinal) {
        dramaHeadline = pick([
          `🏆 CHAMPIONS CROWNED! ${awayTeam.name} triumph${rTag} over ${homeTeam.name} to lift the trophy!`,
          `👑 KINGS OF THE ${arenaWord.toUpperCase()}! ${awayTeam.name} conquer ${homeTeam.name}${rTag} in the Grand Finale!`,
        ]);
        narrativeDetail = `A masterclass on the biggest stage to claim ultimate campus glory!`;
      } else if (isSemi) {
        dramaHeadline = pick([
          `🔥 TICKET TO THE FINAL! ${awayTeam.name} topple ${homeTeam.name}${rTag}!`,
          `⚡ FINALISTS LOCKED IN! ${awayTeam.name} power past ${homeTeam.name}${rTag} in the semifinal!`,
        ]);
        narrativeDetail = `A high-voltage clash punches their ticket into the Championship Final!`;
      } else if (isQuarter) {
        dramaHeadline = pick([
          `⚡ SEMIFINAL BOUND! ${awayTeam.name} seal a clutch${rTag} knockout win over ${homeTeam.name}!`,
          `🔥 CLUTCH UNDER PRESSURE! ${awayTeam.name} knock out ${homeTeam.name}${rTag} to advance!`,
        ]);
        narrativeDetail = `Steel nerves in elimination territory send them into the Final Four.`;
      } else {
        if (awayHist.played === 0) {
          dramaHeadline = pick([
            `🔥 SENSATIONAL OPENER! ${awayTeam.name} start their campaign with a win over ${homeTeam.name}${rTag}!`,
            `⚡ DREAM DEBUT! ${awayTeam.name} claim an opening-day victory against ${homeTeam.name}${rTag}!`,
            `💥 IMMEDIATE IMPACT! ${awayTeam.name} kick off with a big triumph over ${homeTeam.name}${rTag}!`,
          ], 1);
          narrativeDetail = `First appearance of the tournament and an immediate statement on the points table.`;
        } else if (awayHist.streakType === 'W' && awayHist.streakCount >= 1) {
          dramaHeadline = pick([
            `🔥 STREAK EXTENDED! ${awayTeam.name} march on with a win over ${homeTeam.name}${rTag}!`,
            `🚀 RED-HOT MOMENTUM! ${awayTeam.name} make it ${awayHist.streakCount + 1} straight by beating ${homeTeam.name}${rTag}!`,
            `👑 UNBEATEN CHARGE! ${awayTeam.name} overpower ${homeTeam.name}${rTag} for win #${awayHist.streakCount + 1}!`,
          ], 2);
          narrativeDetail = `Sensational form! Now ${awayHist.streakCount + 1} wins on the trot as they eye the top spot.`;
        } else if (awayHist.lastResult === 'L') {
          dramaHeadline = pick([
            `⚡ BOUNCE-BACK REDEMPTION! ${awayTeam.name} strike back to defeat ${homeTeam.name}${rTag}!`,
            `🔥 RESURGENT DISPLAY! ${awayTeam.name} rebound in style against ${homeTeam.name}${rTag}!`,
            `💪 DETERMINED RESPONSE! ${awayTeam.name} shake off their last loss to beat ${homeTeam.name}${rTag}!`,
          ], 3);
          narrativeDetail = `Rebounding in emphatic style after their previous defeat with sheer determination.`;
        } else if (hasNumericScores && diff <= 1) {
          dramaHeadline = pick([
            `🔥 BREATHTAKING FINISH! ${awayTeam.name} snatch victory over ${homeTeam.name}${rTag}!`,
            `⚡ NAIL-BITER TO THE END! ${awayTeam.name} conquer ${homeTeam.name}${rTag}!`,
            `💥 THRILLER UNDER LIGHTS! ${awayTeam.name} edge ${homeTeam.name}${rTag} in a tight battle!`,
          ], 4);
          narrativeDetail = `Nerves of steel down to the final moments to take full points!`;
        } else {
          dramaHeadline = pick([
            `🔥 CLINICAL MASTERCLASS! ${awayTeam.name} overpower ${homeTeam.name}${rTag}!`,
            `⚡ EMPHATIC STATEMENT! ${awayTeam.name} cruise to a win over ${homeTeam.name}${rTag}!`,
            `💥 TOTAL CONTROL! ${awayTeam.name} outshine ${homeTeam.name}${rTag} with a composed performance!`,
            `🌟 VICTORY SEALED! ${awayTeam.name} take down ${homeTeam.name}${rTag} to climb the table!`,
          ], 5);
          narrativeDetail = `Flawless execution on the ${arenaWord} to bag vital points for the standings.`;
        }
      }
    } else {
      if (homeHist.played === 0 && awayHist.played === 0) {
        dramaHeadline = `⚡ STALEMATE ON DEBUT! ${homeTeam.name} vs ${awayTeam.name} finishes level${hasNumericScores ? ` at ${hs}:${as}` : ''}!`;
        narrativeDetail = `Both teams open their tournament account with a hard-earned point on the board.`;
      } else {
        dramaHeadline = pick([
          `⚡ RELENTLESS DEADLOCK! ${homeTeam.name} and ${awayTeam.name} battle to a draw${sTag}!`,
          `🔥 PULSATING STALEMATE! ${homeTeam.name} vs ${awayTeam.name} finishes all square${sTag}!`,
          `🤝 HONOURS EVEN! Neither ${homeTeam.name} nor ${awayTeam.name} could be separated${sTag}!`,
        ]);
        narrativeDetail = `Neither squad gave an inch! Both sides share the spoils in a breathless encounter.`;
      }
    }

    const potmLine = fixture.playerOfTheMatch
      ? `\n⭐ *Player of the Match:* ${fixture.playerOfTheMatch.playerName}${fixture.playerOfTheMatch.performance ? ` (${fixture.playerOfTheMatch.performance})` : ''}`
      : '';

    const standingsImpactLine = isFinal
      ? `🎉 Congratulations to all players, managers, and supporters on an unforgettable tournament!`
      : pick([
          `📈 Every result reshapes the race for the playoffs — check the live points table on the Fan Portal!`,
          `📊 The standings race just got even tighter! Follow updated rankings and form live online.`,
          `⚔️ Both squads left everything on the ${arenaWord} tonight as the tournament heats up!`,
          `🔥 With playoff spots on the line, every single match from here carries huge weight.`,
        ], 7);

    const crowdLines = [
      `Electric atmosphere under the lights tonight! Big gratitude to the fans for non-stop cheers.`,
      `Incredible sportsmanship and deafening chants courtside! Thanks to everyone who turned up.`,
      `Campus sports at its finest! Massive appreciation to the crowd for bringing unmatched energy.`,
      `What a battle under the floodlights! Thank you to the IIM Raipur crowd for backing your squads.`,
      `Roaring support from start to finish! Hats off to both teams for a spirited contest.`,
      `The energy from the sidelines made this clash unforgettable. Keep showing up for your batch!`,
      `Pure passion, relentless hustle, and great camaraderie on display tonight at IIM Raipur!`,
      `Another thrilling chapter in ${event.name}! Thank you fans for keeping the stadium buzzing.`,
    ];
    const crowdAppreciation = pick(crowdLines, 3);

    let nextMatchLine = 'Action wraps up for this round. Stay tuned to the Fan Portal for upcoming fixtures!';
    if (nextMatch) {
      const nHome = nextMatch.homeTeamName || 'TBD';
      const nAway = nextMatch.awayTeamName || 'TBD';
      const nGame = nextMatch.subEventName ? `[${nextMatch.subEventName}] ` : '';
      nextMatchLine = `Up Next: ${nGame}${nHome} vs ${nAway} (${nextMatch.roundName || 'Next Match'}) • ${nextMatch.venueLocation || 'Sports Complex'}.`;
    }

    message = `🏆 *SPORTS CLUB IIM RAIPUR*\n📢 *MATCH RESULT • ${event.name.toUpperCase()}*\n_${fixture.roundName || 'Tournament Match'}_\n\n${resultSummaryLine}${potmLine}\n\n${dramaHeadline}\n${narrativeDetail}\n${standingsImpactLine}\n\n${crowdAppreciation}\n\n📅 ${nextMatchLine}\n🔗 Live Standings: https://sports-club-iim-raipur.onrender.com/?mode=fan\n\nRegards,\nSports Club IIM Raipur`;
  } else {
    // PRE-MATCH ANNOUNCEMENT
    const time = fixture.scheduledTime ? `${fixture.scheduledTime} hrs` : 'Today';
    const dateStr = fixture.scheduledDate ? `${fixture.scheduledDate} • ` : '';
    const venue = fixture.venueLocation || event.venue || 'Sports Complex';

    let headerLine = '';
    let contextStory = '';

    const gameTag = fixture.subEventName ? `${fixture.subEventName} • ` : '';

    if (isFinal) {
      headerLine = `🏆 *THE GRAND FINALE IS HERE!*\n*SPORTS CLUB IIM RAIPUR*\n\n${sportEmoji} *${homeTeam.name} vs ${awayTeam.name}*\n🏟️ ${event.name} • ${gameTag}Championship Final`;
      contextStory = `The ultimate pinnacle! Blood, sweat, and campus pride culminate tonight under the lights. Only one squad walks away with the coveted trophy!`;
    } else if (isSemi) {
      headerLine = `🔥 *HIGH-VOLTAGE SEMIFINAL SHOWDOWN!*\n*SPORTS CLUB IIM RAIPUR*\n\n${sportEmoji} *${homeTeam.name} vs ${awayTeam.name}*\n🏆 ${event.name} • ${gameTag}${fixture.roundName}`;
      contextStory = `Just one win away from the Grand Final! Expect ferocious intensity, sharp tactics, and nerves of pure steel on the ${arenaWord}.`;
    } else if (isQuarter) {
      headerLine = `⚡ *DO-OR-DIE KNOCKOUT THRILLER!*\n*SPORTS CLUB IIM RAIPUR*\n\n${sportEmoji} *${homeTeam.name} vs ${awayTeam.name}*\n🏆 ${event.name} • ${gameTag}${fixture.roundName}`;
      contextStory = `Win or pack up! Pure elimination pressure is on the line tonight, where every single point decides tournament survival.`;
    } else {
      const leagueHeaders = [
        `🔥 *COLOSSAL MATCHDAY AT IIM RAIPUR!*`,
        `⚡ *HIGH-STAKES CLASH UNDER FLOODLIGHTS!*`,
        `${sportEmoji} *INTENSE TOURNAMENT ACTION TODAY!*`,
        `🔥 *BATTLE FOR TABLE SUPREMACY!*`,
        `🏆 *MATCHDAY SHOWDOWN AT IIM RAIPUR!*`,
        `💥 *PRIMETIME CAMPUS CLASH TONIGHT!*`,
        `🚀 *THE RACE FOR PLAYOFFS CONTINUES!*`,
        `🌟 *ALL EYES ON THE ${arenaWord.toUpperCase()} TONIGHT!*`,
      ];
      headerLine = `${pick(leagueHeaders)}\n*SPORTS CLUB IIM RAIPUR*\n\n${sportEmoji} *${homeTeam.name} vs ${awayTeam.name}*\n🏆 ${event.name} • ${gameTag}${fixture.roundName || 'League Match'}`;

      if (homeHist.played === 0 && awayHist.played === 0) {
        contextStory = pick([
          `Both squads make their tournament debut today! Zero matches behind them and everything to prove as their campaign kicks off.`,
          `Campaign opener for both contenders! High adrenaline and clean slates as they battle for an immediate statement win.`,
          `Tournament debut for both sides! Fresh legs, fierce ambitions, and the entire campus watching to see who strikes first.`,
          `A brand-new chapter begins! Neither ${homeTeam.name} nor ${awayTeam.name} has stepped onto the ${arenaWord} yet — expect fireworks from the very first whistle.`,
        ], 1);
      } else if (homeHist.played === 0 && awayHist.played > 0) {
        if (awayHist.lastResult === 'W') {
          contextStory = `${homeTeam.name} kick off their campaign today against an in-form ${awayTeam.name} squad riding high on winning momentum!`;
        } else if (awayHist.lastResult === 'L') {
          contextStory = `${homeTeam.name} step up for their tournament debut, while ${awayTeam.name} look to rebound strongly after a tough previous match!`;
        } else {
          contextStory = `Tournament debut for ${homeTeam.name} as they face a battle-tested ${awayTeam.name} side in a high-intensity duel!`;
        }
      } else if (homeHist.played > 0 && awayHist.played === 0) {
        if (homeHist.lastResult === 'W') {
          contextStory = `${homeTeam.name} enter carrying winning momentum, but debutants ${awayTeam.name} will be hungry to make an immediate impact!`;
        } else if (homeHist.lastResult === 'L') {
          contextStory = `${homeTeam.name} are determined to bounce back after a previous setback, while ${awayTeam.name} begin their campaign with fresh energy!`;
        } else {
          contextStory = `${homeTeam.name} look to build on their previous outing as ${awayTeam.name} step onto the ${arenaWord} for their tournament debut!`;
        }
      } else {
        if (homeHist.streakType === 'W' && homeHist.streakCount >= 2 && awayHist.streakType === 'W' && awayHist.streakCount >= 2) {
          contextStory = `Battle of the unbeatens! ${homeTeam.name} (${homeHist.streakCount} straight wins) clash with ${awayTeam.name} (${awayHist.streakCount} straight wins). Whose streak survives?`;
        } else if (homeHist.lastResult === 'W' && awayHist.lastResult === 'W') {
          contextStory = pick([
            `Both contenders enter on a high with winning momentum! Who keeps their victorious rhythm alive tonight?`,
            `Two in-form squads meet head-on. Expect maximum intensity with neither side willing to surrender an inch.`,
            `Winning streaks collide! Both ${homeTeam.name} and ${awayTeam.name} come off victories and are eyeing top spot.`,
          ], 2);
        } else if (homeHist.lastResult === 'W' && awayHist.lastResult === 'L') {
          contextStory = pick([
            `${homeTeam.name} enter riding winning form, while ${awayTeam.name} are determined to bounce back stronger and claim redemption!`,
            `Can ${homeTeam.name} extend their winning run, or will ${awayTeam.name} mount a fierce comeback tonight?`,
            `Momentum meets hunger: ${homeTeam.name} aim to keep rolling while ${awayTeam.name} fight to flip the script.`,
          ], 3);
        } else if (homeHist.lastResult === 'L' && awayHist.lastResult === 'W') {
          contextStory = pick([
            `${awayTeam.name} arrive with winning momentum, but a hungry ${homeTeam.name} will fight tooth and nail for redemption!`,
            `Huge test of resilience: ${homeTeam.name} battle to get back in the win column against an in-form ${awayTeam.name}.`,
            `${homeTeam.name} have a point to prove after their last outing, standing directly in the path of a confident ${awayTeam.name} side.`,
          ], 4);
        } else if (homeHist.lastResult === 'L' && awayHist.lastResult === 'L') {
          contextStory = pick([
            `Redemption is the only mission! Both teams are hungry to rebound with fury after previous setbacks.`,
            `A pivotal bounce-back duel! Neither squad can afford another slip on the points table.`,
            `Everything to fight for: ${homeTeam.name} and ${awayTeam.name} both seek a crucial turnaround win tonight.`,
          ], 5);
        } else {
          contextStory = pick([
            `Crucial league points and table position on the line! Every rally and challenge carries massive weight.`,
            `Tactical showdown awaits as both squads bring their absolute best to the ${arenaWord} for campus bragging rights.`,
            `The race for the playoffs intensifies with this heavyweight clash under the lights!`,
          ], 6);
        }
      }
    }

    const describeMomentum = (teamName, hist) => {
      if (!hist || hist.played === 0) return `${teamName} steps in for their tournament debut`;
      if (hist.streakType === 'W' && hist.streakCount >= 2) return `${teamName} rides a ${hist.streakCount}-match winning streak`;
      if (hist.lastResult === 'W') return `${teamName} comes in off a victory`;
      if (hist.lastResult === 'L') return `${teamName} looks to bounce back after a previous loss`;
      return `${teamName} comes off a hard-fought draw`;
    };

    let momentumLine = '';
    if ((!homeHist || homeHist.played === 0) && (!awayHist || awayHist.played === 0)) {
      momentumLine = pick([
        `⚔️ *Matchup Pulse:* Both ${homeTeam.name} and ${awayTeam.name} step onto the ${arenaWord} for their tournament debut!`,
        `⚔️ *Matchup Pulse:* Clean slates on both sides as ${homeTeam.name} and ${awayTeam.name} kick off their campaigns!`,
        `⚔️ *Matchup Pulse:* First outing for both ${homeTeam.name} and ${awayTeam.name} — everything is up for grabs!`,
      ], 4);
    } else if (homeHist?.lastResult === 'W' && awayHist?.lastResult === 'W') {
      momentumLine = pick([
        `⚔️ *Matchup Pulse:* Both ${homeTeam.name} and ${awayTeam.name} enter riding winning momentum!`,
        `⚔️ *Matchup Pulse:* Two in-form squads collide as both ${homeTeam.name} and ${awayTeam.name} come off victories!`,
      ], 4);
    } else if (homeHist?.lastResult === 'L' && awayHist?.lastResult === 'L') {
      momentumLine = pick([
        `⚔️ *Matchup Pulse:* Both ${homeTeam.name} and ${awayTeam.name} are hungry to bounce back after previous setbacks!`,
        `⚔️ *Matchup Pulse:* Redemption on the line for both ${homeTeam.name} and ${awayTeam.name} tonight!`,
      ], 4);
    } else {
      momentumLine = `⚔️ *Matchup Pulse:* ${describeMomentum(homeTeam.name, homeHist)}, while ${describeMomentum(awayTeam.name, awayHist)}.`;
    }
    const matchupSpotlight = (homeCaptain && awayCaptain)
      ? `👑 *Captains' Duel:* ${homeCaptain} (${homeTeam.name}) vs ${awayCaptain} (${awayTeam.name})\n${momentumLine}`
      : momentumLine;

    const hypeClosers = [
      `Pack the sidelines, bring your batch banners, and cheer your hearts out!`,
      `Ditch the dorms, fill the stands, and ignite the arena with deafening chants!`,
      `The ${arenaWord} is primed and floodlights are on. Rally your batch and turn up the volume!`,
      `Expect fierce rallies, electric pace, and unyielding drama right to the final point!`,
      `Bragging rights are on the line. Make sure your batch chant echoes across campus!`,
      `Nothing beats campus sports under lights. Be there to fuel your squad to victory!`,
      `Grab your friends, head to ${venue}, and witness the action unfold live!`,
      `Every cheer counts when the pressure peaks — show up and back your team!`,
    ];
    const hypeCloser = pick(hypeClosers, 2);

    const dateLabel = fixture.scheduledDate ? `📅 Date: ${fixture.scheduledDate} | ` : '';
    message = `${headerLine}\n${dateLabel}📍 Venue: ${venue}\n\n${contextStory}\n\n${matchupSpotlight}\n\n${hypeCloser}\n🔗 Follow Live: https://sports-club-iim-raipur.onrender.com/?mode=fan\n\nRegards,\nSports Club IIM Raipur`;
  }

  const encodedText = encodeURIComponent(message);
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodedText}`;

  res.json({
    type,
    fixtureId,
    message,
    charCount: message.length,
    whatsappUrl,
  });
});

// ========================
// OCR / TEXT PARSER HELPER
// ========================
app.post('/api/ocr/parse', (req, res) => {
  const { rawText } = req.body;
  if (!rawText) return res.status(400).json({ error: 'rawText is required' });

  // Intelligent regex extraction of team names, owner, co-owner, and players
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let parsedTeamName = 'Imported Squad';
  let owner = 'N/A';
  let coOwner = 'N/A';
  let contactNumber = '';
  const players = [];

  const coOwnerRegex = /(?:co[\s\-\_\.]*owner|joint[\s\-\_\.]*owner|co[\s\-\_\.]*manager|co[\s\-\_\.]*head)\s*[:\-\=]?\s*(.*)/i;
  const ownerRegex = /(?:(?<!co[\s\-\_\.]*)owner|manager|team[\s\-\_\.]*manager|head[\s\-\_\.]*coach|mentor)\s*[:\-\=]?\s*(.*)/i;
  const teamRegex = /(?:team[\s\-\_\.]*name|club[\s\-\_\.]*name|franchise|squad[\s\-\_\.]*name)\s*[:\-\=]?\s*(.*)/i;
  const contactRegex = /(?:contact|phone|mobile|call|whatsapp|tel)\s*[:\-\=]?\s*([0-9\+\-\s]{8,15})/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check contact number
    const contactMatch = line.match(contactRegex);
    if (contactMatch && !contactNumber) {
      contactNumber = contactMatch[1].trim();
    }

    // Check if line contains BOTH owner and co-owner (e.g. "Owner: Aarav | Co-Owner: Rohan")
    if (/(?:co[\s\-\_\.]*owner|joint[\s\-\_\.]*owner)/i.test(line) && /(?<!co[\s\-\_\.]*)owner/i.test(line)) {
      const parts = line.split(/[|,\/•;]/);
      for (const part of parts) {
        const coMatch = part.match(coOwnerRegex);
        if (coMatch && coMatch[1]?.trim()) {
          coOwner = coMatch[1].replace(/[:\-]/g, '').trim();
        }
        const oMatch = part.match(ownerRegex);
        if (oMatch && oMatch[1]?.trim() && !/(?:co[\s\-\_\.]*owner|joint[\s\-\_\.]*owner)/i.test(part)) {
          owner = oMatch[1].replace(/[:\-]/g, '').trim();
        }
      }
      continue;
    }

    // Check Co-Owner FIRST to eliminate collision with "owner" substring
    if (coOwnerRegex.test(line)) {
      const match = line.match(coOwnerRegex);
      let val = match && match[1] ? match[1].replace(/[:\-]/g, '').trim() : '';
      if (!val && i + 1 < lines.length && !/(team|owner|roster|squad|player|\d+)/i.test(lines[i + 1])) {
        // Multi-line: label on this line, value on next line
        val = lines[i + 1].trim();
        i++;
      }
      if (val) coOwner = val;
      continue;
    }

    // Check Owner SECOND (ensuring line does NOT contain co-owner)
    if (ownerRegex.test(line) && !/(?:co[\s\-\_\.]*owner|joint[\s\-\_\.]*owner)/i.test(line)) {
      const match = line.match(ownerRegex);
      let val = match && match[1] ? match[1].replace(/[:\-]/g, '').trim() : '';
      if (!val && i + 1 < lines.length && !/(team|owner|roster|squad|player|\d+)/i.test(lines[i + 1])) {
        // Multi-line: label on this line, value on next line
        val = lines[i + 1].trim();
        i++;
      }
      if (val) owner = val;
      continue;
    }

    // Check Team Name
    if (teamRegex.test(line) || /^team\s*[:\-]/i.test(line)) {
      const match = line.match(teamRegex) || line.match(/^team\s*[:\-]?\s*(.*)/i);
      let val = match && match[1] ? match[1].replace(/[:\-]/g, '').trim() : '';
      if (!val && i + 1 < lines.length && !/(owner|roster|player|\d+)/i.test(lines[i + 1])) {
        val = lines[i + 1].trim();
        i++;
      }
      if (val) parsedTeamName = val;
      continue;
    }

    // Ignore section headers like "PLAYERS:", "SQUAD:", "ROSTER:"
    if (/^(players|squad|roster|lineup|team members)\s*[:\-]?$/i.test(line)) {
      continue;
    }

    // Player with jersey number or role:
    // e.g. "10. Aarav Sharma (Forward) (C)", "7 - Kabir Malhotra - Striker", "#18 Virat Kohli (Captain)"
    const playerWithNumber = line.match(/^(?:#|\b)?(\d+)[\.\s\-\:\)\/\|]+([A-Za-z\s\.\'\-]+?)(?:\s*[\-\|\(]([^\)]+)[\)]?)?$/);
    if (playerWithNumber) {
      const num = parseInt(playerWithNumber[1], 10);
      const rawName = playerWithNumber[2].trim();
      const rawRole = playerWithNumber[3] ? playerWithNumber[3].trim() : 'Player';
      const isCaptain = /captain|\(c\)|\[c\]|\bcpt\b/i.test(line);

      players.push({
        id: `p_${Date.now()}_${players.length + 1}`,
        jerseyNumber: !isNaN(num) ? num : players.length + 1,
        name: rawName.replace(/\s*\((c|captain)\)/i, '').trim(),
        role: rawRole.replace(/\s*\((c|captain)\)/i, '').trim() || 'Player',
        isCaptain,
      });
    } else if (line.length >= 2 && !/roster|squad|tournament|players|contact|venue|schedule|date|iim\s*raipur/i.test(line)) {
      // Clean standalone player name
      const isCaptain = /captain|\(c\)|\[c\]/i.test(line);
      const cleanName = line.replace(/\s*\((c|captain|cpt)\)/i, '').replace(/^[•\-\*]\s*/, '').trim();
      if (cleanName.length > 1) {
        players.push({
          id: `p_${Date.now()}_${players.length + 1}`,
          jerseyNumber: players.length + 1,
          name: cleanName,
          role: 'Player',
          isCaptain,
        });
      }
    }
  }

  // Fallback for team name: if still 'Imported Squad', check if the first line is a title
  if (parsedTeamName === 'Imported Squad' && lines.length > 0) {
    const firstLine = lines[0];
    if (!/owner|player|\d+|roster|squad|contact|date/i.test(firstLine) && firstLine.length <= 40) {
      parsedTeamName = firstLine.replace(/[:\-]/g, '').trim();
    }
  }

  res.json({
    teamName: parsedTeamName,
    owner,
    coOwner,
    contactNumber,
    players,
  });
});

// ========================
// TOURNAMENT FULL STATE SYNC & BACKUP
// ========================
app.get('/api/export-state', (req, res) => {
  const db = readDb();
  res.json({
    exportedAt: new Date().toISOString(),
    version: '1.0',
    data: db,
  });
});

app.post('/api/sync-state', (req, res) => {
  const { events, teams, fixtures, replaceAll } = req.body;
  if (!events || !teams || !fixtures) {
    return res.status(400).json({ error: 'Payload must contain events, teams, and fixtures' });
  }

  let db;
  if (replaceAll === true) {
    db = {
      events,
      teams,
      fixtures,
      lastSyncedAt: new Date().toISOString(),
    };
  } else {
    // Safe merge mode: only replace teams/fixtures for eventIds actually present in the payload,
    // preserving all other tournaments' teams and fixtures!
    const existing = readDb();

    const eventMap = new Map((existing.events || []).map((e) => [e.id, e]));
    for (const ev of events) {
      if (ev && ev.id) eventMap.set(ev.id, ev);
    }

    const syncedEventIds = new Set([
      ...teams.map((t) => t.eventId).filter(Boolean),
      ...fixtures.map((f) => f.eventId).filter(Boolean),
    ]);

    const preservedTeams = (existing.teams || []).filter((t) => !syncedEventIds.has(t.eventId));
    const preservedFixtures = (existing.fixtures || []).filter((f) => !syncedEventIds.has(f.eventId));

    db = {
      events: Array.from(eventMap.values()),
      teams: [...preservedTeams, ...teams],
      fixtures: [...preservedFixtures, ...fixtures],
      lastSyncedAt: new Date().toISOString(),
    };
  }

  writeDb(db);
  console.log(`[STATE SYNC] (${replaceAll ? 'REPLACE' : 'MERGE'}) ${db.events.length} events, ${db.teams.length} teams, ${db.fixtures.length} fixtures`);
  res.json({ success: true, message: 'Tournament state synced successfully', syncedAt: db.lastSyncedAt });
});

app.get('/api/storage-status', (req, res) => {
  res.json({
    connected: isMongoConnected,
    storageType: isMongoConnected ? 'mongodb_atlas' : 'local_file',
    message: isMongoConnected
      ? 'Connected to MongoDB Atlas 24/7 Cloud Database'
      : 'Using local temporary storage. Set MONGODB_URI on Render for 24/7 cloud sync.',
    eventsCount: memoryDb?.events?.length || 0,
    teamsCount: memoryDb?.teams?.length || 0,
    fixturesCount: memoryDb?.fixtures?.length || 0,
  });
});

// Serve static files from the frontend build if available
const DIST_DIR = path.join(__dirname, '..', 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

function startServer() {
  // Bind HTTP port immediately so Render never stalls on the loading screen
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sports Club IIM Raipur API & Web running on http://0.0.0.0:${PORT}`);
  });

  // Connect and sync MongoDB Atlas asynchronously in the background
  mongoInitialSyncPromise = initMongoDB().finally(() => {
    mongoInitialSyncPromise = null;
  });
}
startServer();
