const crypto = require('crypto');
const { getEligiblePlayers, buildAuctionPool } = require('../data/players');

const FRANCHISE_PRESETS = [
  { name: 'Mumbai Mavericks', short: 'MM', color: '#0066FF', accent: '#60A5FA' },
  { name: 'Chennai Challengers', short: 'CC', color: '#F59E0B', accent: '#FDE047' },
  { name: 'Bengaluru Blasters', short: 'BB', color: '#EF4444', accent: '#FCA5A5' },
  { name: 'Kolkata Knights', short: 'KK', color: '#8B5CF6', accent: '#C4B5FD' },
  { name: 'Rajasthan Royals XI', short: 'RR', color: '#EC4899', accent: '#F9A8D4' },
  { name: 'Delhi Dynamos', short: 'DD', color: '#06B6D4', accent: '#67E8F9' },
  { name: 'Hyderabad Hawks', short: 'HH', color: '#F97316', accent: '#FDBA74' },
  { name: 'Punjab Panthers', short: 'PP', color: '#10B981', accent: '#6EE7B7' },
  { name: 'Gujarat Giants', short: 'GG', color: '#14B8A6', accent: '#5EEAD4' },
  { name: 'Lucknow Lions', short: 'LL', color: '#6366F1', accent: '#A5B4FC' }
];

const AI_PERSONALITIES = [
  { id: 'AGGRESSIVE', label: 'Aggressive Buyer', aggression: 1.25, roleBias: { BAT: 1.15, AR: 1.2, WK: 1.1, BOWL: 1.0 } },
  { id: 'VALUE_HUNTER', label: 'Value Hunter', aggression: 0.85, roleBias: { BAT: 1.0, AR: 1.15, WK: 1.0, BOWL: 1.05 } },
  { id: 'SPECIALIST_HUNTER', label: 'Specialist Hunter', aggression: 1.08, roleBias: { BAT: 0.95, AR: 1.1, WK: 1.15, BOWL: 1.3 } },
  { id: 'BUDGET_MANAGER', label: 'Budget Manager', aggression: 0.88, roleBias: { BAT: 1.05, AR: 1.05, WK: 1.1, BOWL: 1.05 } },
  { id: 'BALANCED', label: 'Balanced Strategist', aggression: 1.02, roleBias: { BAT: 1.08, AR: 1.12, WK: 1.15, BOWL: 1.08 } }
];

function sanitizeHexColor(color, fallback = '#10B981') {
  return /^#[0-9A-Fa-f]{6}$/.test(String(color || '').trim()) ? String(color).trim() : fallback;
}

function roundCr(val) {
  return Math.round(val * 100) / 100;
}

function getBidIncrement(currentBid, incrementMode = 'STANDARD') {
  const mult = incrementMode === 'FAST' ? 2 : incrementMode === 'HIGH' ? 2.5 : 1;
  if (currentBid < 2) return roundCr(0.25 * mult);
  if (currentBid < 5) return roundCr(0.5 * mult);
  if (currentBid < 10) return roundCr(1.0 * mult);
  return roundCr(2.0 * mult);
}

function getNextBidAmount(currentBid, basePrice, hasBidder, incrementMode = 'STANDARD') {
  if (!hasBidder) return roundCr(basePrice);
  return roundCr(currentBid + getBidIncrement(currentBid, incrementMode));
}

function validateSettings(raw = {}) {
  const format = ['STANDARD', 'MEGA'].includes(raw.format) ? raw.format : 'STANDARD';
  const purse = Math.min(200, Math.max(40, Number(raw.purse) || 100));
  let maxSquad = Math.min(25, Math.max(11, Math.floor(Number(raw.maxSquad) || 15)));
  let minSquad = Math.min(maxSquad, Math.max(6, Math.floor(Number(raw.minSquad) || 11)));
  const maxOverseas = Math.min(maxSquad, Math.max(2, Math.floor(Number(raw.maxOverseas) || 4)));
  const bidTimerSeconds = Math.min(30, Math.max(8, Math.floor(Number(raw.bidTimerSeconds) || 15)));
  let poolSize = Math.min(60, Math.max(15, Math.floor(Number(raw.poolSize) || 40)));
  const incrementMode = ['STANDARD', 'FAST', 'HIGH'].includes(raw.incrementMode) ? raw.incrementMode : 'STANDARD';
  const categoryFilter = ['ALL', 'ELITE', 'DOMESTIC_ONLY'].includes(raw.categoryFilter) ? raw.categoryFilter : 'ALL';
  const roleFilter = ['ALL', 'BAT_AR', 'BOWL_AR'].includes(raw.roleFilter) ? raw.roleFilter : 'ALL';
  const aiDifficulty = ['EASY', 'MEDIUM', 'HARD', 'EXPERT'].includes(raw.aiDifficulty) ? raw.aiDifficulty : 'MEDIUM';
  const defaultRtm = format === 'MEGA' ? 2 : 0;
  const rtmCount = raw.rtmCount !== undefined
    ? Math.min(3, Math.max(0, Math.floor(Number(raw.rtmCount))))
    : defaultRtm;

  // Format-specific rules: Mega Auction enforces deeper squads (>=12 min, >=15 max, >=40 pool)
  if (format === 'MEGA') {
    maxSquad = Math.max(15, maxSquad);
    minSquad = Math.min(maxSquad, Math.max(12, minSquad));
    poolSize = Math.max(40, poolSize);
  }

  // Ensure purse can cover minSquad * 0.5 Cr base reserve
  if (purse < minSquad * 0.5) {
    return { ok: false, reason: `Purse (₹${purse} Cr) is too low for min squad of ${minSquad} players.` };
  }

  const eligible = getEligiblePlayers({ categoryFilter, roleFilter });
  const minRequiredPool = Math.max(12, minSquad);
  if (eligible.length < minRequiredPool) {
    return {
      ok: false,
      reason: `Selected filters only match ${eligible.length} eligible players (need at least ${minRequiredPool}). Expand category or role filters.`
    };
  }

  return {
    ok: true,
    eligibleCount: eligible.length,
    settings: {
      purse,
      maxSquad,
      minSquad,
      maxOverseas,
      bidTimerSeconds,
      poolSize: Math.min(poolSize, eligible.length),
      incrementMode,
      format,
      categoryFilter,
      roleFilter,
      aiDifficulty,
      rtmCount
    }
  };
}

function isPaceBowler(player) {
  return /fast|medium|sling/i.test(player.bowlingStyle || '');
}

function isSpinBowler(player) {
  return /spin|break|orth|chinaman|googly/i.test(player.bowlingStyle || '');
}

function computeTeamAnalysis(team, settings) {
  const squad = team.squad || [];
  const roleCounts = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  let overseasCount = 0;
  let totalRating = 0;
  let topBuy = null;

  for (const p of squad) {
    roleCounts[p.role] = (roleCounts[p.role] || 0) + 1;
    if (p.isOverseas) overseasCount++;
    totalRating += p.rating;
    if (!topBuy || p.soldPrice > topBuy.soldPrice) {
      topBuy = { name: p.name, role: p.role, soldPrice: p.soldPrice, rating: p.rating };
    }
  }

  // Cricket-aware Best XI selection (exactly up to 11, respecting maxOverseas)
  const sorted = [...squad].sort((a, b) => b.rating - a.rating);
  const bestXI = [];
  const pickedIds = new Set();
  let xiOverseas = 0;

  const tryPick = (predicate) => {
    const candidate = sorted.find(p =>
      !pickedIds.has(p.id) &&
      (!p.isOverseas || xiOverseas < settings.maxOverseas) &&
      predicate(p)
    );
    if (!candidate) return false;
    bestXI.push(candidate);
    pickedIds.add(candidate.id);
    if (candidate.isOverseas) xiOverseas++;
    return true;
  };

  // 1. At least 1 Wicketkeeper
  tryPick(p => p.role === 'WK');
  // 2. At least 3 Batsmen
  for (let i = 0; i < 3; i++) tryPick(p => p.role === 'BAT');
  // 3. At least 2 All-Rounders
  for (let i = 0; i < 2; i++) tryPick(p => p.role === 'AR');
  // 4. Pace + Spin coverage among Bowlers (at least 1 pace, 1 spin, then 3rd bowler)
  tryPick(p => p.role === 'BOWL' && isPaceBowler(p));
  tryPick(p => p.role === 'BOWL' && isSpinBowler(p));
  tryPick(p => p.role === 'BOWL');
  // 5. Fill remaining slots up to 11 with highest-rated eligible players
  while (bestXI.length < 11) {
    if (!tryPick(() => true)) break;
  }

  const xiAvgRating = bestXI.length
    ? bestXI.reduce((sum, p) => sum + p.rating, 0) / bestXI.length
    : 0;

  const batters = bestXI.filter(p => p.role === 'BAT' || p.role === 'WK' || p.role === 'AR');
  const bowlers = bestXI.filter(p => p.role === 'BOWL' || p.role === 'AR');
  const paceBowlers = bowlers.filter(isPaceBowler);
  const spinBowlers = bowlers.filter(isSpinBowler);
  const allRounders = bestXI.filter(p => p.role === 'AR');

  const avgOf = (arr) => arr.length ? arr.reduce((s, p) => s + p.rating, 0) / arr.length : 0;

  const battingScore = Math.min(100, Math.round(
    (avgOf(batters) * 0.72) + (Math.min(batters.length, 6) / 6) * 28
  ));
  const bowlingScore = Math.min(100, Math.round(
    (avgOf(bowlers) * 0.72) + (Math.min(bowlers.length, 5) / 5) * 28
  ));
  const paceScore = Math.min(100, Math.round(
    (avgOf(paceBowlers) * 0.7) + (Math.min(paceBowlers.length, 3) / 3) * 30
  ));
  const spinScore = Math.min(100, Math.round(
    (avgOf(spinBowlers) * 0.7) + (Math.min(spinBowlers.length, 2) / 2) * 30
  ));
  const allRoundScore = Math.min(100, Math.round(
    (avgOf(allRounders) * 0.65) + (Math.min(allRounders.length, 3) / 3) * 35
  ));
  const hasWK = roleCounts.WK >= 1;
  const wkScore = hasWK ? Math.round(avgOf(bestXI.filter(p => p.role === 'WK'))) : 0;
  const overseasBalanceScore = overseasCount <= settings.maxOverseas
    ? (xiOverseas >= Math.min(2, settings.maxOverseas) ? 100 : 80)
    : 50;

  // Balance score checks: WK, 3+ BAT, 3+ BOWL, 2+ AR, pace+spin, minSquad
  let balancePts = 0;
  if (hasWK) balancePts += 20;
  if (roleCounts.BAT >= 3) balancePts += 18;
  if (roleCounts.BOWL >= 3) balancePts += 18;
  if (roleCounts.AR >= 2) balancePts += 16;
  if (paceBowlers.length >= 1 && spinBowlers.length >= 1) balancePts += 12;
  if (squad.length >= Math.min(11, settings.minSquad)) balancePts += 16;
  else balancePts += Math.round((squad.length / Math.max(1, settings.minSquad)) * 16);

  const overallScore = squad.length === 0
    ? 0
    : Math.round(
        xiAvgRating * 0.45 +
        battingScore * 0.18 +
        bowlingScore * 0.18 +
        allRoundScore * 0.10 +
        balancePts * 0.09
      );

  const purseSpent = roundCr(settings.purse - team.purseRemaining);
  const bench = squad.filter(p => !pickedIds.has(p.id));
  const benchStrength = bench.length
    ? roundCr(bench.reduce((s, p) => s + p.rating, 0) / bench.length)
    : 0;
  const budgetEfficiency = purseSpent > 0
    ? roundCr((overallScore / purseSpent) * 10)
    : 0;

  let strongestDept = 'None yet';
  if (squad.length > 0) {
    const depts = [
      { name: 'Batting', score: battingScore },
      { name: 'Bowling', score: bowlingScore },
      { name: 'All-Rounders', score: allRoundScore }
    ].sort((a, b) => b.score - a.score);
    strongestDept = depts[0].name;
  }

  const weaknesses = [];
  const recommendations = [];
  if (squad.length > 0) {
    if (!hasWK) {
      weaknesses.push('No Wicketkeeper');
      recommendations.push('Your franchise needs a wicketkeeper.');
    }
    if (roleCounts.BAT < 3) {
      weaknesses.push('Thin Batting (<3)');
      recommendations.push('Your batting lineup needs more depth (target 3+ batters).');
    }
    if (roleCounts.BOWL < 3) {
      weaknesses.push('Thin Bowling (<3)');
      recommendations.push('Your bowling attack needs more options (target 3+ bowlers).');
    }
    if (paceBowlers.length === 0) {
      weaknesses.push('No Pace Bowler');
      recommendations.push('Your franchise needs a specialist pace bowler.');
    }
    if (spinBowlers.length === 0) {
      weaknesses.push('No Spin Bowler');
      recommendations.push('Your franchise needs a specialist spinner.');
    }
    if (roleCounts.AR < 2) {
      weaknesses.push('Low All-Round Depth');
      recommendations.push('Add all-rounders to strengthen middle-order balance.');
    }
    if (squad.length < settings.minSquad) {
      const need = settings.minSquad - squad.length;
      weaknesses.push(`Needs ${need} more for Min Squad`);
      recommendations.push(`Draft ${need} more player(s) to meet minimum squad size.`);
    }
    if (overseasCount >= settings.maxOverseas) {
      recommendations.push('Overseas cap reached — target domestic players only.');
    } else if (overseasCount === settings.maxOverseas - 1) {
      recommendations.push('Only 1 overseas slot remaining — use it strategically.');
    }
    if (squad.length >= 11 && bench.length === 0) {
      weaknesses.push('No Bench Depth');
    }
  } else {
    recommendations.push('Start drafting marquee stars and a core wicketkeeper.');
  }

  return {
    roleCounts,
    overseasCount,
    xiOverseas,
    hasWK,
    wkScore,
    xiCount: bestXI.length,
    avgRating: squad.length ? roundCr(totalRating / squad.length) : 0,
    xiAvgRating: roundCr(xiAvgRating),
    benchStrength,
    budgetEfficiency,
    battingScore,
    bowlingScore,
    paceScore,
    spinScore,
    allRoundScore,
    overseasBalanceScore,
    balanceScore: balancePts,
    overallScore,
    purseSpent,
    topBuy,
    strongestDept,
    weaknesses,
    recommendations,
    bestXIIds: bestXI.map(p => p.id),
    benchIds: bench.map(p => p.id),
    // Explicitly separated scorecards: Best XI vs Full Squad
    bestXI: {
      count: bestXI.length,
      avgRating: roundCr(xiAvgRating),
      battingScore,
      bowlingScore,
      paceScore,
      spinScore,
      allRoundScore,
      wkScore,
      overseasCount: xiOverseas
    },
    fullSquad: {
      count: squad.length,
      avgRating: squad.length ? roundCr(totalRating / squad.length) : 0,
      benchCount: bench.length,
      benchStrength,
      roleCounts,
      overseasCount,
      overseasBalanceScore,
      budgetEfficiency,
      purseSpent
    }
  };
}

function computePlayerFit(team, player, settings) {
  if (!team || !player) return { score: 0, reason: 'Unavailable' };
  const squad = team.squad || [];
  if (squad.length >= settings.maxSquad) {
    return { score: 0, reason: 'Squad is already full.' };
  }
  const overseasCount = squad.filter(p => p.isOverseas).length;
  if (player.isOverseas && overseasCount >= settings.maxOverseas) {
    return { score: 0, reason: `Overseas limit (${settings.maxOverseas}) reached.` };
  }

  const sameRoleCount = squad.filter(p => p.role === player.role).length;
  const hasWK = squad.some(p => p.role === 'WK');
  const hasPace = squad.some(isPaceBowler);
  const hasSpin = squad.some(isSpinBowler);

  let score = Math.round(player.rating * 0.68);
  const reasons = [];

  if (player.role === 'WK' && !hasWK) {
    score += 24;
    reasons.push('fills your missing wicketkeeper slot');
  } else if (player.role === 'BOWL' && isSpinBowler(player) && !hasSpin) {
    score += 22;
    reasons.push('adds a specialist spinner your attack lacks');
  } else if (player.role === 'BOWL' && isPaceBowler(player) && !hasPace) {
    score += 22;
    reasons.push('adds a specialist pace option your attack lacks');
  } else if (player.role === 'AR' && sameRoleCount < 2) {
    score += 18;
    reasons.push('boosts all-rounder balance');
  } else if (sameRoleCount < 3) {
    score += 12;
    reasons.push(`strengthens ${player.role} depth`);
  } else {
    score -= 8;
    reasons.push(`you already carry ${sameRoleCount} ${player.role} players`);
  }

  if (!player.isOverseas && overseasCount >= settings.maxOverseas - 1) {
    score += 8;
    reasons.push('preserves scarce overseas slots');
  }

  const clamped = Math.max(15, Math.min(99, score));
  const summary = reasons.length ? `Strong tactical fit: ${reasons.join(' & ')}.` : 'Solid squad addition.';
  return { score: clamped, reason: summary };
}

function explainAIPurchase(winner, player, settings) {
  const persLabel = winner.aiPersonality?.label || 'AI GM';
  const fit = computePlayerFit(winner, player, settings);
  return `${persLabel} signed ${player.name} — ${fit.reason}`;
}

function computeStrategyAdvice(team, player, nextBid, maxSafeBid, upcomingPool, settings) {
  const fit = computePlayerFit(team, player, settings);
  const fairBase = Math.max(player.basePrice, (player.rating - 77) * 0.72);
  const fitMult = fit.score >= 85 ? 1.25 : fit.score >= 70 ? 1.0 : 0.75;
  const suggestedMin = roundCr(Math.min(maxSafeBid, player.basePrice));
  const suggestedMax = roundCr(Math.min(maxSafeBid, Math.max(suggestedMin, fairBase * fitMult)));

  const analysis = computeTeamAnalysis(team, settings);
  const recommendedTargets = [];
  for (const cand of upcomingPool) {
    if (recommendedTargets.length >= 3) break;
    const cFit = computePlayerFit(team, cand, settings);
    if (cFit.score >= 72) {
      recommendedTargets.push({
        id: cand.id,
        name: cand.name,
        role: cand.role,
        rating: cand.rating,
        basePrice: cand.basePrice,
        fitScore: cFit.score,
        reason: cFit.reason
      });
    }
  }

  return {
    suggestedMin,
    suggestedMax,
    maxSafeBid,
    purseAfterBid: roundCr(Math.max(0, team.purseRemaining - nextBid)),
    fitScore: fit.score,
    fitReason: fit.reason,
    primaryNeed: analysis.recommendations[0] || 'Squad well balanced.',
    recommendedTargets
  };
}

class AuctionRoom {
  constructor(code, hostName, hostTeamName, settings = {}, onBroadcast) {
    this.code = code;
    this.onBroadcast = onBroadcast;
    const validated = validateSettings(settings);
    this.settings = validated.ok ? validated.settings : validateSettings({}).settings;

    this.status = 'LOBBY'; // LOBBY | LIVE | PAUSED | COMPLETED
    this.teams = new Map(); // teamId -> team object
    this.teamSecrets = new Map(); // private teamId -> sha256(reconnectToken), never serialized
    this.pool = [];
    this.currentIndex = -1;
    this.unsoldQueue = [];
    this.soldHistory = [];
    this.chatMessages = [];
    this.isUnsoldRound = false;
    this.pendingTransition = false;
    this.lastActivityAt = Date.now();

    // Live lot state
    this.lot = null; // { player, currentBid, highestBidderId, bidHistory, timeLeft, phase: 'BIDDING'|'GOING_ONCE'|'GOING_TWICE'|'SOLD'|'UNSOLD' }
    this.timerInterval = null;
    this.aiTimeout = null;
    this.nextLotTimeout = null;

    this.hostTeamId = null;
  }

  touchActivity() {
    this.lastActivityAt = Date.now();
  }

  issueReconnectToken(teamId) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    this.teamSecrets.set(teamId, hash);
    return rawToken;
  }

  verifyReconnectToken(teamId, rawToken) {
    if (!teamId || typeof rawToken !== 'string' || rawToken.length < 16) return false;
    const storedHash = this.teamSecrets.get(teamId);
    if (!storedHash) return false;
    const providedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const a = Buffer.from(storedHash, 'hex');
    const b = Buffer.from(providedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  revokeReconnectToken(teamId) {
    this.teamSecrets.delete(teamId);
  }

  addTeam({ teamId, ownerName, teamName, color, logo = '', isAI = false, aiPersonality = null }) {
    const preset = FRANCHISE_PRESETS[this.teams.size % FRANCHISE_PRESETS.length];
    const cleanTeamName = (teamName || preset.name).trim().slice(0, 28);
    const short = cleanTeamName
      .split(/\s+/)
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 3) || preset.short;

    const cleanLogo = String(logo || '').trim().slice(0, 4);

    const team = {
      id: teamId,
      ownerName: (ownerName || 'Player').trim().slice(0, 20),
      teamName: cleanTeamName,
      short,
      logo: cleanLogo,
      color: sanitizeHexColor(color, preset.color),
      isAI,
      aiPersonality,
      connected: !isAI,
      purseRemaining: this.settings.purse,
      rtmRemaining: this.settings.rtmCount,
      squad: []
    };

    this.teams.set(teamId, team);
    this.touchActivity();
    if (!this.hostTeamId && !isAI) {
      this.hostTeamId = teamId;
    }
    return team;
  }

  addAITeam() {
    if (this.teams.size >= 10) return null;
    const usedNames = new Set([...this.teams.values()].map(t => t.teamName));
    const preset = FRANCHISE_PRESETS.find(p => !usedNames.has(p.name)) || FRANCHISE_PRESETS[this.teams.size % FRANCHISE_PRESETS.length];
    const personality = AI_PERSONALITIES[this.teams.size % AI_PERSONALITIES.length];
    const aiId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return this.addTeam({
      teamId: aiId,
      ownerName: personality.label,
      teamName: preset.name,
      color: preset.color,
      isAI: true,
      aiPersonality: personality
    });
  }

  claimHost(teamId) {
    const requester = this.teams.get(teamId);
    const currentHost = this.teams.get(this.hostTeamId);
    if (!requester || requester.isAI || !requester.connected) return false;
    if (currentHost && currentHost.connected) return false;
    this.hostTeamId = teamId;
    this.pushSystemChat(`${requester.ownerName} (${requester.teamName}) is now the room host.`);
    this.broadcastState();
    return true;
  }

  removeTeam(teamId) {
    if (this.status !== 'LOBBY') return false;
    if (teamId === this.hostTeamId) return false;
    this.revokeReconnectToken(teamId);
    this.touchActivity();
    return this.teams.delete(teamId);
  }

  getMaxBidAllowed(team) {
    const slotsLeft = this.settings.maxSquad - team.squad.length;
    if (slotsLeft <= 0) return 0;
    const minSlotsNeededAfterThis = Math.max(0, (this.settings.minSquad - 1) - team.squad.length);
    if (minSlotsNeededAfterThis === 0) return Math.max(0, roundCr(team.purseRemaining));

    // Calculate reserve from cheapest eligible remaining players in pool (respecting overseas limit)
    const currentIsOverseas = Boolean(this.lot?.player?.isOverseas);
    const currentOS = team.squad.filter(p => p.isOverseas).length + (currentIsOverseas ? 1 : 0);
    let osSlotsLeft = Math.max(0, this.settings.maxOverseas - currentOS);

    const remainingPool = this.pool
      .slice(Math.max(0, this.currentIndex + 1))
      .sort((a, b) => a.basePrice - b.basePrice);

    let reserve = 0;
    let counted = 0;
    for (const p of remainingPool) {
      if (counted >= minSlotsNeededAfterThis) break;
      if (p.isOverseas) {
        if (osSlotsLeft <= 0) continue;
        osSlotsLeft--;
      }
      reserve += p.basePrice;
      counted++;
    }

    // Fallback for any remaining mandatory slots if pool is smaller than minSlotsNeededAfterThis
    if (counted < minSlotsNeededAfterThis) {
      reserve += (minSlotsNeededAfterThis - counted) * 0.5;
    }

    return Math.max(0, roundCr(team.purseRemaining - reserve));
  }

  canTeamBid(team, player, amount) {
    if (!team || !player) return { ok: false, reason: 'Invalid team or player' };
    if (this.status !== 'LIVE' || !this.lot) return { ok: false, reason: 'Auction is not live' };
    if (['SOLD', 'UNSOLD', 'RTM_PENDING'].includes(this.lot.phase)) return { ok: false, reason: 'Lot is not open for bidding' };
    if (this.lot.passedTeamIds.includes(team.id)) return { ok: false, reason: 'You have passed on this lot and cannot re-enter.' };
    if (this.lot.highestBidderId === team.id) return { ok: false, reason: 'You already hold the highest bid' };
    if (team.squad.length >= this.settings.maxSquad) return { ok: false, reason: 'Squad is full' };

    const overseasCount = team.squad.filter(p => p.isOverseas).length;
    if (player.isOverseas && overseasCount >= this.settings.maxOverseas) {
      return { ok: false, reason: `Overseas limit (${this.settings.maxOverseas}) reached` };
    }

    const maxBid = this.getMaxBidAllowed(team);
    if (amount > maxBid) {
      return { ok: false, reason: `Exceeds max allowed bid (₹${maxBid} Cr)` };
    }
    return { ok: true };
  }

  startAuction() {
    if (this.status !== 'LOBBY') return false;
    if (this.teams.size < 2) return false;

    const teamIds = [...this.teams.keys()];
    this.pool = buildAuctionPool(this.settings.poolSize, {
      categoryFilter: this.settings.categoryFilter,
      roleFilter: this.settings.roleFilter
    }).map((p, idx) => ({
      ...p,
      // Assign deterministic RTM eligibility to ~40% of players when rtmCount > 0
      previousTeamId: this.settings.rtmCount > 0 && idx % 5 < 2 ? teamIds[idx % teamIds.length] : null
    }));
    this.currentIndex = -1;
    this.unsoldQueue = [];
    this.soldHistory = [];
    this.status = 'LIVE';
    this.pushSystemChat('Auction started! Marquee set is up first.');
    this.nextLot();
    return true;
  }

  nextLot() {
    this.clearTimers();
    this.pendingTransition = false;
    this.touchActivity();
    this.currentIndex++;

    if (this.currentIndex >= this.pool.length) {
      this.endAuction();
      return;
    }

    const player = this.pool[this.currentIndex];
    const lotId = `lot_${this.currentIndex}_${player.id}_${Date.now()}`;
    this.lot = {
      lotId,
      player,
      currentBid: player.basePrice,
      highestBidderId: null,
      bidHistory: [],
      passedTeamIds: [],
      timeLeft: this.settings.bidTimerSeconds,
      phase: 'BIDDING'
    };

    this.startLotTimer();
    this.scheduleAIBid();
    this.broadcastState();
  }

  startLotTimer() {
    clearInterval(this.timerInterval);
    if (!this.lot) return;
    const targetLotId = this.lot.lotId;
    this.timerInterval = setInterval(() => {
      if (this.status !== 'LIVE' || !this.lot || this.lot.lotId !== targetLotId) return;
      if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return;

      this.lot.timeLeft = Math.max(0, this.lot.timeLeft - 1);

      if (this.lot.phase === 'RTM_PENDING') {
        if (this.lot.timeLeft === 0) {
          this.resolveRTM(this.lot.rtmTeamId, false);
          return;
        }
        this.broadcastState();
        return;
      }

      if (this.lot.timeLeft <= 4 && this.lot.timeLeft > 2) {
        this.lot.phase = 'GOING_ONCE';
      } else if (this.lot.timeLeft <= 2 && this.lot.timeLeft > 0) {
        this.lot.phase = 'GOING_TWICE';
      } else if (this.lot.timeLeft === 0) {
        this.closeCurrentLot(targetLotId);
        return;
      }

      this.broadcastState();
    }, 1000);
  }

  placeBid(teamId, customAmount = null, expectedPlayerId = null) {
    if (this.status !== 'LIVE' || !this.lot) return { ok: false, reason: 'Auction not live' };
    if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return { ok: false, reason: 'Lot already closed' };
    if (expectedPlayerId && this.lot.player.id !== expectedPlayerId) {
      return { ok: false, reason: 'Lot has already moved to the next player' };
    }

    const team = this.teams.get(teamId);
    const minRequired = getNextBidAmount(
      this.lot.currentBid,
      this.lot.player.basePrice,
      Boolean(this.lot.highestBidderId),
      this.settings.incrementMode
    );

    const bidAmount = customAmount !== null ? roundCr(Number(customAmount)) : minRequired;
    if (!Number.isFinite(bidAmount) || bidAmount <= 0 || bidAmount < minRequired) {
      return { ok: false, reason: `Bid too low — minimum bid is ₹${minRequired} Cr` };
    }

    const check = this.canTeamBid(team, this.lot.player, bidAmount);
    if (!check.ok) return check;

    this.lot.currentBid = bidAmount;
    this.lot.highestBidderId = team.id;
    this.lot.phase = 'BIDDING';
    // Reset timer to at least 8s on late bid so friends have a fair chance to respond
    this.lot.timeLeft = Math.max(this.lot.timeLeft, Math.min(8, this.settings.bidTimerSeconds));
    this.lot.bidHistory.unshift({
      teamId: team.id,
      teamName: team.teamName,
      short: team.short,
      color: team.color,
      amount: bidAmount,
      at: Date.now()
    });
    this.lot.bidHistory = this.lot.bidHistory.slice(0, 12);

    // Passed teams remain withdrawn from the current lot
    this.touchActivity();

    this.scheduleAIBid();
    this.broadcastState();
    return { ok: true };
  }

  getEligibleAICandidates() {
    if (this.status !== 'LIVE' || !this.lot) return [];
    if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return [];

    const aiTeams = [...this.teams.values()].filter(t => t.isAI);
    if (aiTeams.length === 0) return [];

    const player = this.lot.player;
    const nextBid = getNextBidAmount(
      this.lot.currentBid,
      player.basePrice,
      Boolean(this.lot.highestBidderId),
      this.settings.incrementMode
    );

    const ratingFactor = Math.max(1.2, (player.rating - 77) * 0.78);
    const lotsRemaining = Math.max(1, this.pool.length - this.currentIndex);

    return aiTeams.filter(ai => {
      const check = this.canTeamBid(ai, player, nextBid);
      if (!check.ok) return false;

      const diff = this.settings.aiDifficulty || 'MEDIUM';
      const pers = ai.aiPersonality || AI_PERSONALITIES[4];
      const fit = computePlayerFit(ai, player, this.settings);
      const roleTargets = { BAT: 4, BOWL: 4, AR: 3, WK: 2 };
      const sameRoleCount = ai.squad.filter(p => p.role === player.role).length;
      const target = roleTargets[player.role] || 3;
      const needBoost = sameRoleCount === 0 ? 1.3 : sameRoleCount < target ? 1.05 : 0.6;

      const slotsNeededForMin = Math.max(0, this.settings.minSquad - ai.squad.length);
      const urgencyBoost = slotsNeededForMin > 0 && lotsRemaining <= slotsNeededForMin + 4 ? 1.35 : 1.0;

      const purseScale = ai.purseRemaining / this.settings.purse;
      const roleBias = (pers.roleBias && pers.roleBias[player.role]) || 1.0;

      let diffMult = 1.0;
      if (diff === 'EASY') {
        diffMult = 0.72 + Math.random() * 0.25; // Suboptimal ceiling & noisy
      } else if (diff === 'HARD') {
        diffMult = fit.score >= 80 ? 1.18 : 0.92;
      } else if (diff === 'EXPERT') {
        const scarcity = lotsRemaining <= 8 ? 1.15 : 1.0;
        diffMult = (fit.score >= 82 ? 1.25 : fit.score >= 65 ? 0.95 : 0.65) * scarcity;
      }

      const maxWilling = Math.min(
        this.getMaxBidAllowed(ai),
        Math.max(player.basePrice, ratingFactor * pers.aggression * roleBias * needBoost * urgencyBoost * diffMult * (0.6 + purseScale * 0.7))
      );
      return nextBid <= maxWilling;
    });
  }

  passLot(teamId) {
    if (this.status !== 'LIVE' || !this.lot) {
      return { ok: false, reason: 'Auction is not live.' };
    }
    if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) {
      return { ok: false, reason: 'Lot is already closed.' };
    }
    const team = this.teams.get(teamId);
    if (!team || team.isAI) {
      return { ok: false, reason: 'Invalid franchise.' };
    }
    if (this.lot.highestBidderId === teamId) {
      return { ok: false, reason: 'Highest bidder cannot pass.' };
    }
    if (this.lot.passedTeamIds.includes(teamId)) {
      return { ok: false, reason: 'You already passed on this lot.' };
    }

    this.lot.passedTeamIds.push(teamId);
    this.touchActivity();

    const targetLotId = this.lot.lotId;
    const activeHumans = [...this.teams.values()].filter(
      t => !t.isAI && t.connected && t.id !== this.lot.highestBidderId
    );
    const allHumansPassed = activeHumans.every(t => this.lot.passedTeamIds.includes(t.id));
    const eligibleAIs = this.getEligibleAICandidates();

    if (allHumansPassed && eligibleAIs.length === 0) {
      this.closeCurrentLot(targetLotId);
      return { ok: true, lotId: targetLotId, closed: true };
    }

    this.broadcastState();
    return { ok: true, lotId: targetLotId, closed: false };
  }

  scheduleAIBid() {
    clearTimeout(this.aiTimeout);
    if (this.status !== 'LIVE' || !this.lot) return;
    if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return;

    const targetLotId = this.lot.lotId;
    const aiTeams = [...this.teams.values()].filter(t => t.isAI);
    if (aiTeams.length === 0) return;

    const delay = 1100 + Math.floor(Math.random() * 1400);
    this.aiTimeout = setTimeout(() => {
      if (this.status !== 'LIVE' || !this.lot || this.lot.lotId !== targetLotId) return;
      if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return;

      const player = this.lot.player;
      const nextBid = getNextBidAmount(
        this.lot.currentBid,
        player.basePrice,
        Boolean(this.lot.highestBidderId),
        this.settings.incrementMode
      );
      const candidates = this.getEligibleAICandidates();
      if (candidates.length > 0) {
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        this.placeBid(chosen.id, nextBid);
      } else {
        // If AI had no valid bid and all connected humans passed, close lot cleanly
        const activeHumans = [...this.teams.values()].filter(
          t => !t.isAI && t.connected && t.id !== this.lot.highestBidderId
        );
        if (activeHumans.every(t => this.lot.passedTeamIds.includes(t.id))) {
          this.closeCurrentLot(targetLotId);
        }
      }
    }, delay);
  }

  canTeamUseRTM(team, player, price) {
    if (!team || !player || team.rtmRemaining <= 0) return false;
    if (team.squad.length >= this.settings.maxSquad) return false;
    const osCount = team.squad.filter(p => p.isOverseas).length;
    if (player.isOverseas && osCount >= this.settings.maxOverseas) return false;
    return this.getMaxBidAllowed(team) >= price;
  }

  finalizeLotSale(winner, soldPrice, viaRTM = false) {
    const player = this.lot.player;
    const targetLotId = this.lot.lotId;

    // Prevent duplicate purchase
    if (winner.squad.some(p => p.id === player.id)) return;

    winner.purseRemaining = roundCr(winner.purseRemaining - soldPrice);
    const boughtPlayer = { ...player, soldPrice, boughtBy: winner.teamName, viaRTM };
    winner.squad.push(boughtPlayer);

    this.lot.highestBidderId = winner.id;
    this.lot.phase = 'SOLD';
    const aiReason = winner.isAI ? explainAIPurchase(winner, player, this.settings) : null;
    this.soldHistory.unshift({
      lotNumber: this.currentIndex + 1,
      player: boughtPlayer,
      teamId: winner.id,
      teamName: winner.teamName,
      short: winner.short,
      color: winner.color,
      soldPrice,
      viaRTM,
      bidCount: this.lot.bidHistory.length,
      bidLog: [...this.lot.bidHistory],
      aiReason
    });
    const rtmTag = viaRTM ? ' via RTM Card!' : '';
    this.pushSystemChat(
      aiReason
        ? `HAMMER DOWN! ${player.name} sold to ${winner.teamName} for ₹${soldPrice} Cr${rtmTag} (${aiReason})`
        : `HAMMER DOWN! ${player.name} sold to ${winner.teamName} for ₹${soldPrice} Cr${rtmTag}`
    );

    this.pendingTransition = true;
    this.touchActivity();
    this.broadcastState();

    this.nextLotTimeout = setTimeout(() => {
      if (this.status === 'LIVE' && this.pendingTransition && this.lot?.lotId === targetLotId) {
        this.nextLot();
      }
    }, 3000);
  }

  resolveRTM(teamId, accept) {
    if (this.status !== 'LIVE' || !this.lot || this.lot.phase !== 'RTM_PENDING') {
      return { ok: false, reason: 'No active RTM decision.' };
    }
    if (this.lot.rtmTeamId !== teamId) {
      return { ok: false, reason: 'Only the eligible franchise can exercise RTM.' };
    }
    this.clearTimers();

    const rtmTeam = this.teams.get(teamId);
    const originalWinner = this.teams.get(this.lot.rtmOriginalWinnerId);
    const soldPrice = this.lot.currentBid;
    const player = this.lot.player;

    if (accept && this.canTeamUseRTM(rtmTeam, player, soldPrice)) {
      rtmTeam.rtmRemaining = Math.max(0, rtmTeam.rtmRemaining - 1);
      this.finalizeLotSale(rtmTeam, soldPrice, true);
      return { ok: true, accepted: true };
    }

    if (accept) {
      this.pushSystemChat(`${rtmTeam?.teamName || 'Franchise'} could not match ₹${soldPrice} Cr — sold to ${originalWinner.teamName}.`);
    } else {
      this.pushSystemChat(`${rtmTeam?.teamName || 'Franchise'} declined RTM for ${player.name}.`);
    }
    this.finalizeLotSale(originalWinner, soldPrice, false);
    return { ok: true, accepted: false };
  }

  closeCurrentLot(expectedLotId = null) {
    if (!this.lot || ['SOLD', 'UNSOLD', 'RTM_PENDING'].includes(this.lot.phase)) return;
    if (expectedLotId && this.lot.lotId !== expectedLotId) return;
    this.clearTimers();

    const targetLotId = this.lot.lotId;
    const player = this.lot.player;

    if (this.lot.highestBidderId) {
      const winner = this.teams.get(this.lot.highestBidderId);
      const soldPrice = this.lot.currentBid;
      const rtmTeam = player.previousTeamId ? this.teams.get(player.previousTeamId) : null;

      if (rtmTeam && rtmTeam.id !== winner.id && this.canTeamUseRTM(rtmTeam, player, soldPrice)) {
        this.lot.phase = 'RTM_PENDING';
        this.lot.rtmTeamId = rtmTeam.id;
        this.lot.rtmOriginalWinnerId = winner.id;
        this.lot.timeLeft = 10;
        this.pushSystemChat(`RTM OPPORTUNITY! ${rtmTeam.teamName} can match ₹${soldPrice} Cr for ${player.name}.`);
        this.startLotTimer();
        this.broadcastState();

        if (rtmTeam.isAI) {
          this.aiTimeout = setTimeout(() => {
            if (this.status === 'LIVE' && this.lot?.lotId === targetLotId && this.lot.phase === 'RTM_PENDING') {
              const fit = computePlayerFit(rtmTeam, player, this.settings);
              const accept = fit.score >= 70 && soldPrice <= Math.max(player.basePrice, (player.rating - 76) * 0.85);
              this.resolveRTM(rtmTeam.id, accept);
            }
          }, 1200);
        }
        return;
      }

      this.finalizeLotSale(winner, soldPrice, false);
      return;
    }

    this.lot.phase = 'UNSOLD';
    this.unsoldQueue.push(player);
    this.pushSystemChat(`${player.name} goes UNSOLD.`);
    this.pendingTransition = true;
    this.touchActivity();
    this.broadcastState();

    this.nextLotTimeout = setTimeout(() => {
      if (this.status === 'LIVE' && this.pendingTransition && this.lot?.lotId === targetLotId) {
        this.nextLot();
      }
    }, 3000);
  }

  forceHammer() {
    if (this.status !== 'LIVE' || !this.lot) return;
    if (['SOLD', 'UNSOLD'].includes(this.lot.phase)) return;
    this.closeCurrentLot();
  }

  advanceFromClosedLot() {
    if (this.status !== 'LIVE' || !this.lot) return false;
    if (!['SOLD', 'UNSOLD'].includes(this.lot.phase)) return false;
    this.nextLot();
    return true;
  }

  togglePause() {
    this.touchActivity();
    if (this.status === 'LIVE') {
      this.status = 'PAUSED';
      // Preserve pendingTransition if paused immediately after SOLD/UNSOLD
      const wasPending = this.pendingTransition || (this.lot && ['SOLD', 'UNSOLD'].includes(this.lot.phase));
      this.clearTimers();
      this.pendingTransition = Boolean(wasPending);
      this.pushSystemChat('Host paused the auction.');
      this.broadcastState();
    } else if (this.status === 'PAUSED') {
      this.status = 'LIVE';
      this.pushSystemChat('Host resumed the auction.');
      if (this.pendingTransition || (this.lot && ['SOLD', 'UNSOLD'].includes(this.lot.phase))) {
        this.pendingTransition = true;
        this.broadcastState();
        this.nextLotTimeout = setTimeout(() => {
          if (this.status === 'LIVE' && this.pendingTransition) {
            this.nextLot();
          }
        }, 800);
      } else {
        this.startLotTimer();
        this.scheduleAIBid();
        this.broadcastState();
      }
    }
  }

  startUnsoldRound() {
    if (this.status !== 'COMPLETED') return false;
    if (this.unsoldQueue.length === 0) return false;

    const alreadyBoughtIds = new Set();
    for (const t of this.teams.values()) {
      for (const p of t.squad) alreadyBoughtIds.add(p.id);
    }

    const seen = new Set();
    const eligibleUnsold = this.unsoldQueue.filter(p => {
      if (alreadyBoughtIds.has(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });

    if (eligibleUnsold.length === 0) {
      this.unsoldQueue = [];
      return false;
    }

    this.clearTimers();
    this.pendingTransition = false;
    this.isUnsoldRound = true;
    this.pool = eligibleUnsold;
    this.unsoldQueue = [];
    this.currentIndex = -1;
    this.status = 'LIVE';
    this.touchActivity();
    this.pushSystemChat(`Accelerated Unsold Round started with ${this.pool.length} players!`);
    this.nextLot();
    return true;
  }

  endAuction() {
    this.clearTimers();
    this.pendingTransition = false;
    this.status = 'COMPLETED';
    this.lot = null;
    this.touchActivity();
    this.pushSystemChat('Auction completed! Compare your squads and Best XI.');
    this.broadcastState();
  }

  pushSystemChat(text) {
    this.chatMessages.push({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      system: true,
      text,
      at: Date.now()
    });
    this.chatMessages = this.chatMessages.slice(-60);
  }

  pushChat(teamId, text) {
    const team = this.teams.get(teamId);
    if (!team) return;
    const clean = String(text || '').trim().slice(0, 220);
    if (!clean) return;
    this.chatMessages.push({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      system: false,
      teamId: team.id,
      ownerName: team.ownerName,
      teamName: team.teamName,
      short: team.short,
      color: team.color,
      text: clean,
      at: Date.now()
    });
    this.chatMessages = this.chatMessages.slice(-60);
    this.broadcastState();
  }

  clearTimers() {
    clearInterval(this.timerInterval);
    clearTimeout(this.aiTimeout);
    clearTimeout(this.nextLotTimeout);
  }

  getAuctionAnalytics() {
    const totalSold = this.soldHistory.length;
    const totalUnsold = this.unsoldQueue.length;
    const totalPoolPlayers = this.pool.length;
    const totalSpending = roundCr(this.soldHistory.reduce((s, item) => s + item.soldPrice, 0));
    const avgPurchasePrice = totalSold > 0 ? roundCr(totalSpending / totalSold) : 0;

    let highestPurchase = null;
    let biggestBargain = null;
    let highestBiddingWar = null;

    for (const s of this.soldHistory) {
      if (!highestPurchase || s.soldPrice > highestPurchase.soldPrice) {
        highestPurchase = { name: s.player.name, teamName: s.teamName, soldPrice: s.soldPrice, rating: s.player.rating };
      }
      const valueRatio = s.player.rating / Math.max(0.5, s.soldPrice);
      if (!biggestBargain || valueRatio > biggestBargain.valueRatio) {
        biggestBargain = { name: s.player.name, teamName: s.teamName, soldPrice: s.soldPrice, rating: s.player.rating, valueRatio: roundCr(valueRatio) };
      }
      const bids = s.bidCount || 1;
      if (!highestBiddingWar || bids > highestBiddingWar.bidCount) {
        highestBiddingWar = { name: s.player.name, teamName: s.teamName, soldPrice: s.soldPrice, bidCount: bids };
      }
    }

    const teamsArr = [...this.teams.values()];
    const analyzedTeams = teamsArr.map(t => ({ team: t, analysis: computeTeamAnalysis(t, this.settings) }));

    const mostPurchasesTeam = teamsArr.length
      ? [...teamsArr].sort((a, b) => b.squad.length - a.squad.length)[0]
      : null;
    const mostPurseRemainingTeam = teamsArr.length
      ? [...teamsArr].sort((a, b) => b.purseRemaining - a.purseRemaining)[0]
      : null;
    const lowestPurseTeam = teamsArr.length
      ? [...teamsArr].sort((a, b) => a.purseRemaining - b.purseRemaining)[0]
      : null;
    const highestSpendingTeam = analyzedTeams.length
      ? [...analyzedTeams].sort((a, b) => b.analysis.purseSpent - a.analysis.purseSpent)[0]
      : null;
    const mostBalancedTeam = analyzedTeams.length
      ? [...analyzedTeams].sort((a, b) => b.analysis.balanceScore - a.analysis.balanceScore)[0]
      : null;

    return {
      totalPoolPlayers,
      totalSold,
      totalUnsold,
      totalSpending,
      avgPurchasePrice,
      highestPurchase,
      biggestBargain,
      bestValuePurchase: biggestBargain,
      highestBiddingWar,
      mostPurchasesTeam: mostPurchasesTeam ? { teamName: mostPurchasesTeam.teamName, count: mostPurchasesTeam.squad.length } : null,
      mostPurseRemainingTeam: mostPurseRemainingTeam ? { teamName: mostPurseRemainingTeam.teamName, purseRemaining: mostPurseRemainingTeam.purseRemaining } : null,
      lowestPurseTeam: lowestPurseTeam ? { teamName: lowestPurseTeam.teamName, purseRemaining: lowestPurseTeam.purseRemaining } : null,
      highestSpendingTeam: highestSpendingTeam ? { teamName: highestSpendingTeam.team.teamName, purseSpent: highestSpendingTeam.analysis.purseSpent } : null,
      mostBalancedTeam: mostBalancedTeam ? { teamName: mostBalancedTeam.team.teamName, balanceScore: mostBalancedTeam.analysis.balanceScore } : null
    };
  }

  toSnapshot() {
    return {
      code: this.code,
      status: this.status,
      hostTeamId: this.hostTeamId,
      settings: this.settings,
      pool: this.pool,
      currentIndex: this.currentIndex,
      unsoldQueue: this.unsoldQueue,
      soldHistory: this.soldHistory,
      chatMessages: this.chatMessages,
      isUnsoldRound: this.isUnsoldRound,
      pendingTransition: this.pendingTransition,
      lastActivityAt: this.lastActivityAt,
      lot: this.lot,
      teams: [...this.teams.values()],
      teamSecrets: [...this.teamSecrets.entries()]
    };
  }

  static fromSnapshot(snap, onBroadcast) {
    if (!snap || !snap.code) return null;
    const room = new AuctionRoom(snap.code, 'Host', 'Team', snap.settings, onBroadcast);
    room.status = snap.status === 'LIVE' ? 'PAUSED' : (snap.status || 'LOBBY');
    room.hostTeamId = snap.hostTeamId || null;
    room.pool = Array.isArray(snap.pool) ? snap.pool : [];
    room.currentIndex = typeof snap.currentIndex === 'number' ? snap.currentIndex : -1;
    room.unsoldQueue = Array.isArray(snap.unsoldQueue) ? snap.unsoldQueue : [];
    room.soldHistory = Array.isArray(snap.soldHistory) ? snap.soldHistory : [];
    room.chatMessages = Array.isArray(snap.chatMessages) ? snap.chatMessages : [];
    room.isUnsoldRound = Boolean(snap.isUnsoldRound);
    room.pendingTransition = Boolean(snap.pendingTransition);
    room.lastActivityAt = snap.lastActivityAt || Date.now();
    room.lot = snap.lot || null;

    if (Array.isArray(snap.teams)) {
      for (const t of snap.teams) {
        room.teams.set(t.id, { ...t, connected: false });
      }
    }
    if (Array.isArray(snap.teamSecrets)) {
      for (const [k, v] of snap.teamSecrets) {
        room.teamSecrets.set(k, v);
      }
    }
    if (snap.status === 'LIVE') {
      room.pushSystemChat('Server restarted — auction paused. Host can resume when ready.');
    }
    return room;
  }

  getPublicState() {
    const upcomingPool = this.pool.slice(Math.max(0, this.currentIndex + 1));
    const nextBidAmt = this.lot
      ? getNextBidAmount(this.lot.currentBid, this.lot.player.basePrice, Boolean(this.lot.highestBidderId), this.settings.incrementMode)
      : 0;

    const teamsList = [...this.teams.values()].map(team => {
      const maxSafe = this.getMaxBidAllowed(team);
      return {
        ...team,
        maxBidAllowed: maxSafe,
        analysis: computeTeamAnalysis(team, this.settings),
        lotFit: this.lot ? computePlayerFit(team, this.lot.player, this.settings) : null,
        strategyAdvice: this.lot ? computeStrategyAdvice(team, this.lot.player, nextBidAmt, maxSafe, upcomingPool, this.settings) : null
      };
    });

    const soldIds = new Set(this.soldHistory.map(s => s.player.id));
    const unsoldIds = new Set(this.unsoldQueue.map(u => u.id));
    const liveId = this.lot?.player?.id || null;
    const poolCatalog = this.pool.map(p => ({
      id: p.id,
      name: p.name,
      country: p.country,
      role: p.role,
      isOverseas: p.isOverseas,
      rating: p.rating,
      basePrice: p.basePrice,
      tier: p.tier,
      battingStyle: p.battingStyle,
      bowlingStyle: p.bowlingStyle,
      stats: p.stats,
      status: p.id === liveId ? 'LIVE' : (soldIds.has(p.id) ? 'SOLD' : (unsoldIds.has(p.id) ? 'UNSOLD' : 'UPCOMING'))
    }));

    return {
      code: this.code,
      status: this.status,
      hostTeamId: this.hostTeamId,
      settings: this.settings,
      progress: {
        current: Math.max(0, this.currentIndex + 1),
        total: this.pool.length
      },
      lot: this.lot ? {
        ...this.lot,
        nextBidAmount: getNextBidAmount(
          this.lot.currentBid,
          this.lot.player.basePrice,
          Boolean(this.lot.highestBidderId),
          this.settings.incrementMode
        ),
        increment: getBidIncrement(this.lot.currentBid, this.settings.incrementMode)
      } : null,
      teams: teamsList,
      poolCatalog,
      upcomingPlayers: this.pool
        .slice(Math.max(0, this.currentIndex + 1), Math.max(0, this.currentIndex + 6))
        .map(p => ({ id: p.id, name: p.name, role: p.role, country: p.country, rating: p.rating, basePrice: p.basePrice, isOverseas: p.isOverseas })),
      soldHistory: this.soldHistory,
      unsoldPlayers: this.unsoldQueue.map(p => ({ id: p.id, name: p.name, role: p.role, country: p.country, rating: p.rating, basePrice: p.basePrice })),
      unsoldCount: this.unsoldQueue.length,
      analytics: this.getAuctionAnalytics(),
      chatMessages: this.chatMessages
    };
  }

  broadcastState() {
    if (this.onBroadcast) {
      this.onBroadcast(this);
    }
  }
}

module.exports = {
  AuctionRoom,
  FRANCHISE_PRESETS,
  getNextBidAmount,
  getBidIncrement,
  validateSettings,
  computePlayerFit
};
