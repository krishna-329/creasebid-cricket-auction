const COUNTRY_FLAGS = {
  IND: '🇮🇳', AUS: '🇦🇺', ENG: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', SA: '🇿🇦', WI: '🌴', NZ: '🇳🇿', AFG: '🇦🇫', SL: '🇱🇰'
};

function countryFlag(code) {
  return COUNTRY_FLAGS[code] || '🏏';
}

function roleClass(role) {
  if (role === 'BAT') return 'role-bat';
  if (role === 'BOWL') return 'role-bowl';
  if (role === 'AR') return 'role-ar';
  if (role === 'WK') return 'role-wk';
  return '';
}

const TEAM_COLORS = [
  '#10B981', '#0066FF', '#F59E0B', '#EF4444', '#8B5CF6',
  '#EC4899', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'
];

const TEAM_LOGOS = ['', '🏏', '🦁', '⚡', '🔥', '👑', '🦅'];

const state = {
  ws: null,
  roomCode: null,
  teamId: null,
  room: null,
  selectedCreateColor: TEAM_COLORS[0],
  selectedJoinColor: TEAM_COLORS[1],
  selectedCreateLogo: '',
  selectedJoinLogo: '',
  activeTab: 'live',
  lastLotPlayerId: null,
  lastHighestBidderId: null
};

// ==================== INIT & COLOR/LOGO PICKERS ====================
function renderColorPicker(containerId, selectedColor, onSelect) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = '';
  TEAM_COLORS.forEach(color => {
    const swatch = document.createElement('div');
    swatch.className = `color-swatch ${color === selectedColor ? 'selected' : ''}`;
    swatch.style.background = color;
    swatch.onclick = () => {
      onSelect(color);
      renderColorPicker(containerId, color, onSelect);
    };
    el.appendChild(swatch);
  });
}

function renderLogoPicker(containerId, selectedLogo, onSelect) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = '';
  TEAM_LOGOS.forEach(logo => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `logo-chip ${logo === selectedLogo ? 'selected' : ''}`;
    chip.textContent = logo || 'AB';
    chip.title = logo ? `Use ${logo}` : 'Use team initials';
    chip.onclick = () => {
      onSelect(logo);
      renderLogoPicker(containerId, logo, onSelect);
    };
    el.appendChild(chip);
  });
}

renderColorPicker('create-colors', state.selectedCreateColor, c => state.selectedCreateColor = c);
renderColorPicker('join-colors', state.selectedJoinColor, c => state.selectedJoinColor = c);
renderLogoPicker('create-logos', state.selectedCreateLogo, l => state.selectedCreateLogo = l);
renderLogoPicker('join-logos', state.selectedJoinLogo, l => state.selectedJoinLogo = l);

// Hero/Nav focus helpers
document.getElementById('hero-create-btn')?.addEventListener('click', () => {
  setTimeout(() => document.getElementById('create-owner')?.focus(), 250);
});
document.getElementById('nav-create-jump')?.addEventListener('click', () => {
  setTimeout(() => document.getElementById('create-owner')?.focus(), 250);
});
document.getElementById('hero-join-btn')?.addEventListener('click', () => {
  setTimeout(() => document.getElementById('join-code')?.focus(), 250);
});
document.getElementById('nav-join-jump')?.addEventListener('click', () => {
  setTimeout(() => document.getElementById('join-code')?.focus(), 250);
});

function readCreateSettings() {
  return {
    purse: Number(document.getElementById('setting-purse').value),
    maxSquad: Number(document.getElementById('setting-squad').value),
    minSquad: Number(document.getElementById('setting-min-squad').value),
    bidTimerSeconds: Number(document.getElementById('setting-timer').value),
    incrementMode: document.getElementById('setting-increment').value,
    format: document.getElementById('setting-format').value,
    aiDifficulty: document.getElementById('setting-ai-difficulty')?.value || 'MEDIUM',
    rtmCount: Number(document.getElementById('setting-rtm')?.value ?? 1),
    poolSize: Number(document.getElementById('setting-pool').value),
    categoryFilter: document.getElementById('setting-category').value,
    roleFilter: document.getElementById('setting-role').value,
    maxOverseas: Number(document.getElementById('setting-overseas').value)
  };
}

function updateConfigSummary() {
  const el = document.getElementById('create-config-summary');
  if (!el) return;
  const s = readCreateSettings();
  el.innerHTML = `
    <span><strong>Purse:</strong> ₹${s.purse} Cr</span>
    <span><strong>Squad:</strong> ${s.minSquad}–${s.maxSquad}</span>
    <span><strong>AI:</strong> ${s.aiDifficulty} • <strong>RTM:</strong> ${s.rtmCount}</span>
    <span><strong>Pool:</strong> ${s.poolSize} players • Max ${s.maxOverseas} OS</span>
  `;
}

['setting-purse', 'setting-squad', 'setting-min-squad', 'setting-timer', 'setting-increment', 'setting-format', 'setting-ai-difficulty', 'setting-rtm', 'setting-pool', 'setting-category', 'setting-role', 'setting-overseas']
  .forEach(id => document.getElementById(id)?.addEventListener('change', updateConfigSummary));
updateConfigSummary();

// Populate Franchise Preset dropdowns
fetch('/api/presets').then(r => r.ok ? r.json() : null).then(data => {
  if (!data?.presets) return;
  const opts = '<option value="">Custom Franchise</option>' +
    data.presets.map((p, idx) => `<option value="${idx}">${escapeHtml(p.name)} (${p.short})</option>`).join('');
  ['create', 'join'].forEach(mode => {
    const sel = document.getElementById(`${mode}-preset`);
    if (!sel) return;
    sel.innerHTML = opts;
    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const preset = data.presets[Number(sel.value)];
      if (!preset) return;
      const input = document.getElementById(`${mode}-team`);
      if (input) input.value = preset.name;
      if (mode === 'create') {
        state.selectedCreateColor = preset.color;
        renderColorPicker('create-colors', preset.color, c => state.selectedCreateColor = c);
      } else {
        state.selectedJoinColor = preset.color;
        renderColorPicker('join-colors', preset.color, c => state.selectedJoinColor = c);
      }
    });
  });
}).catch(() => {});

// Check ?room=CODE in URL
const urlParams = new URLSearchParams(window.location.search);
const urlRoom = urlParams.get('room');
if (urlRoom) {
  document.getElementById('join-code').value = urlRoom.toUpperCase();
}

// ==================== TOASTS & VIEWS ====================
function showToast(message, isError = false) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${isError ? 'error' : ''}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function showView(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

function formatCr(val) {
  return `₹${Number(val || 0).toFixed(2)} Cr`;
}

// ==================== WEBSOCKET ====================
let pingInterval = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 8;
const lastChatKeys = {};
let lastCompareSelectKey = '';

let runtimeWsUrl = null;

function getWebSocketUrl() {
  const wsOverride = urlParams.get('ws') || window.__CREASEBID_WS_URL__ || runtimeWsUrl;
  if (wsOverride) return wsOverride;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

let isLeavingRoom = false;
let leaveAckTimer = null;

function clearSavedSession() {
  sessionStorage.removeItem('creasebid_room');
  sessionStorage.removeItem('creasebid_team');
  sessionStorage.removeItem('creasebid_token');
  state.roomCode = null;
  state.teamId = null;
  state.reconnectToken = null;
  state.room = null;
  state.lastLotPlayerId = null;
  state.lastHighestBidderId = null;
  state.activeTab = 'live';
  lastCompareSelectKey = '';
  Object.keys(lastChatKeys).forEach(k => delete lastChatKeys[k]);
}

function resetUIToHome() {
  clearInterval(pingInterval);
  clearTimeout(reconnectTimer);
  clearTimeout(leaveAckTimer);
  leaveAckTimer = null;
  reconnectAttempts = 0;

  if (state.ws) {
    const oldWs = state.ws;
    state.ws = null;
    oldWs.onopen = null;
    oldWs.onmessage = null;
    oldWs.onclose = null;
    oldWs.onerror = null;
    if (oldWs.readyState === WebSocket.OPEN || oldWs.readyState === WebSocket.CONNECTING) {
      oldWs.close(1000, 'Left room');
    }
  }

  clearSavedSession();

  // Reset active tab UI back to live for next room
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === 'live'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-live'));

  showView('view-home');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  isLeavingRoom = false;
}

function leaveRoomAndGoHome() {
  if (isLeavingRoom) return;
  isLeavingRoom = true;
  if (state.ws && state.ws.readyState === WebSocket.OPEN && state.roomCode) {
    state.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    clearTimeout(leaveAckTimer);
    leaveAckTimer = setTimeout(() => {
      if (isLeavingRoom) resetUIToHome();
    }, 1500);
  } else {
    resetUIToHome();
  }
}

function connectWS(onOpenCallback) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    onOpenCallback?.();
    return;
  }
  if (state.ws && state.ws.readyState === WebSocket.CONNECTING) {
    state.ws.addEventListener('open', () => onOpenCallback?.(), { once: true });
    return;
  }

  const ws = new WebSocket(getWebSocketUrl());
  state.ws = ws;

  let lastPongAt = Date.now();

  ws.onopen = () => {
    reconnectAttempts = 0;
    lastPongAt = Date.now();
    const statusPill = document.getElementById('ws-status-pill');
    if (statusPill) {
      statusPill.textContent = 'Connected';
      statusPill.className = 'pill pill-accent';
    }
    const reconnectBtn = document.getElementById('btn-ws-reconnect');
    if (reconnectBtn) reconnectBtn.style.display = 'none';
    clearInterval(pingInterval);
    pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        if (Date.now() - lastPongAt > 36000) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'PING' }));
      }
    }, 25000);
    onOpenCallback?.();
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'PONG') {
      lastPongAt = Date.now();
      return;
    }

    if (msg.type === 'PASS_ACK') {
      showToast('Passed on current lot.');
      return;
    }

    if (msg.type === 'PASS_REJECTED') {
      showToast(msg.reason || 'Cannot pass on this lot.', true);
      return;
    }

    if (msg.type === 'LEFT_ROOM') {
      resetUIToHome();
      return;
    }

    if (msg.type === 'ERROR') {
      showToast(msg.message, true);
      if (/Room ".*" not found|Unauthorized|Franchise not found|another tab/i.test(msg.message)) {
        clearSavedSession();
        showView('view-home');
      }
      const errEl = document.getElementById('bid-error-inline');
      if (errEl) {
        errEl.textContent = msg.message;
        setTimeout(() => { errEl.textContent = ''; }, 3000);
      }
      return;
    }

    if (msg.type === 'JOINED_ROOM') {
      state.roomCode = msg.code;
      state.teamId = msg.teamId;
      if (msg.reconnectToken) state.reconnectToken = msg.reconnectToken;
      state.room = msg.state;
      sessionStorage.setItem('creasebid_room', msg.code);
      sessionStorage.setItem('creasebid_team', msg.teamId);
      if (state.reconnectToken) sessionStorage.setItem('creasebid_token', state.reconnectToken);
      renderRoom();
      return;
    }

    if (msg.type === 'ROOM_STATE') {
      const prevLotId = state.lastLotPlayerId;
      const prevLeader = state.lastHighestBidderId;
      const newLot = msg.state?.lot;

      if (
        newLot &&
        prevLotId === newLot.player.id &&
        prevLeader === state.teamId &&
        newLot.highestBidderId &&
        newLot.highestBidderId !== state.teamId &&
        !['SOLD', 'UNSOLD'].includes(newLot.phase)
      ) {
        const outbidder = msg.state.teams.find(t => t.id === newLot.highestBidderId);
        showToast(`Outbid on ${newLot.player.name}! ${outbidder ? outbidder.teamName : 'Rival'} bid ${formatCr(newLot.currentBid)}`, true);
      }

      state.lastLotPlayerId = newLot ? newLot.player.id : null;
      state.lastHighestBidderId = newLot ? newLot.highestBidderId : null;
      state.room = msg.state;
      if (msg.yourTeamId) state.teamId = msg.yourTeamId;
      renderRoom();
    }
  };

  ws.onclose = (ev) => {
    clearInterval(pingInterval);
    if (ev.code === 4001) return; // Replaced by another tab
    const statusPill = document.getElementById('ws-status-pill');
    if (statusPill) {
      statusPill.textContent = 'Reconnecting...';
      statusPill.className = 'pill weakness-pill';
    }
    if (state.roomCode && state.teamId && state.reconnectToken) {
      if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        const reconnectBtn = document.getElementById('btn-ws-reconnect');
        if (reconnectBtn) reconnectBtn.style.display = 'inline-flex';
        showToast('Connection lost. Click Reconnect to retry.', true);
        return;
      }
      const jitter = Math.floor(Math.random() * 600);
      const delay = Math.min(15000, 1000 * Math.pow(2, reconnectAttempts)) + jitter;
      reconnectAttempts++;
      showToast(`Connection lost. Reconnecting in ${Math.max(1, Math.round(delay / 1000))}s...`, true);
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        connectWS(() => {
          sendAction('JOIN_ROOM', {
            code: state.roomCode,
            teamId: state.teamId,
            reconnectToken: state.reconnectToken
          });
        });
      }, delay);
    }
  };
}

function sendAction(type, payload = {}) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    connectWS(() => state.ws.send(JSON.stringify({ type, ...payload })));
    return;
  }
  state.ws.send(JSON.stringify({ type, ...payload }));
}

// Auto-reconnect on refresh if session exists & load runtime /api/config
window.addEventListener('DOMContentLoaded', async () => {
  if (!urlParams.get('ws') && !window.__CREASEBID_WS_URL__) {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.wsUrl) runtimeWsUrl = cfg.wsUrl;
      }
    } catch {
      // Same-origin fallback applies if /api/config is unavailable
    }
  }

  const savedRoom = sessionStorage.getItem('creasebid_room');
  const savedTeam = sessionStorage.getItem('creasebid_team');
  const savedToken = sessionStorage.getItem('creasebid_token');
  if (savedRoom && savedTeam && savedToken && !urlRoom) {
    state.reconnectToken = savedToken;
    connectWS(() => {
      sendAction('JOIN_ROOM', { code: savedRoom, teamId: savedTeam, reconnectToken: savedToken });
    });
  }
});

// ==================== HOME FORMS ====================
document.getElementById('create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const ownerName = document.getElementById('create-owner').value.trim();
  const teamName = document.getElementById('create-team').value.trim();
  const settings = readCreateSettings();

  connectWS(() => {
    sendAction('CREATE_ROOM', {
      ownerName,
      teamName,
      color: state.selectedCreateColor,
      logo: state.selectedCreateLogo,
      settings
    });
  });
});

document.getElementById('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = document.getElementById('join-code').value.trim().toUpperCase();
  const ownerName = document.getElementById('join-owner').value.trim();
  const teamName = document.getElementById('join-team').value.trim();

  connectWS(() => {
    sendAction('JOIN_ROOM', {
      code,
      ownerName,
      teamName,
      color: state.selectedJoinColor,
      logo: state.selectedJoinLogo
    });
  });
});

// ==================== LOBBY CONTROLS ====================
document.getElementById('btn-copy-invite').addEventListener('click', () => {
  const wsParam = urlParams.get('ws') || runtimeWsUrl;
  const inviteUrl = new URL(location.origin);
  inviteUrl.searchParams.set('room', state.roomCode);
  if (wsParam) inviteUrl.searchParams.set('ws', wsParam);
  navigator.clipboard?.writeText(inviteUrl.toString());
  showToast('Invite link copied to clipboard!');
});

document.getElementById('btn-add-ai').addEventListener('click', () => sendAction('ADD_AI_TEAM'));
document.getElementById('btn-start-auction').addEventListener('click', () => sendAction('START_AUCTION'));

document.getElementById('lobby-chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('lobby-chat-input');
  if (input.value.trim()) {
    sendAction('SEND_CHAT', { text: input.value });
    input.value = '';
  }
});

// ==================== ARENA CONTROLS ====================
document.querySelectorAll('.nav-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.dataset.tab;
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(`tab-${state.activeTab}`).classList.add('active');
    renderRoom();
  });
});

document.getElementById('btn-go-compare').addEventListener('click', () => {
  document.querySelector('.nav-tab[data-tab="compare"]').click();
});

document.getElementById('btn-pause').addEventListener('click', () => sendAction('TOGGLE_PAUSE'));
document.getElementById('btn-hammer').addEventListener('click', () => sendAction('FORCE_HAMMER'));
document.getElementById('btn-next-lot')?.addEventListener('click', () => sendAction('NEXT_LOT'));
document.getElementById('btn-end').addEventListener('click', () => {
  if (confirm('Are you sure you want to end the auction for all franchises?')) {
    sendAction('END_AUCTION');
  }
});
document.getElementById('btn-unsold-round')?.addEventListener('click', () => sendAction('START_UNSOLD_ROUND'));
document.getElementById('btn-lobby-claim-host')?.addEventListener('click', () => sendAction('CLAIM_HOST'));
document.getElementById('btn-arena-claim-host')?.addEventListener('click', () => sendAction('CLAIM_HOST'));
document.getElementById('btn-nav-home')?.addEventListener('click', leaveRoomAndGoHome);
document.getElementById('btn-back-home-empty')?.addEventListener('click', leaveRoomAndGoHome);
document.getElementById('btn-back-home-compare')?.addEventListener('click', leaveRoomAndGoHome);
document.getElementById('btn-ws-reconnect')?.addEventListener('click', () => {
  reconnectAttempts = 0;
  connectWS(() => {
    if (state.roomCode && state.teamId && state.reconnectToken) {
      sendAction('JOIN_ROOM', {
        code: state.roomCode,
        teamId: state.teamId,
        reconnectToken: state.reconnectToken
      });
    }
  });
});

document.getElementById('btn-bid-custom')?.addEventListener('click', () => {
  const lot = state.room?.lot;
  const input = document.getElementById('custom-bid-input');
  if (!lot || !input) return;
  const val = Number(input.value);
  if (!Number.isFinite(val) || val < lot.nextBidAmount) {
    showToast(`Minimum bid is ${formatCr(lot.nextBidAmount)}`, true);
    return;
  }
  sendAction('PLACE_BID', { amount: Math.round(val * 100) / 100, playerId: lot.player.id });
  input.value = '';
});

document.getElementById('btn-bid-next').addEventListener('click', () => {
  const lot = state.room?.lot;
  if (!lot) return;
  sendAction('PLACE_BID', { amount: lot.nextBidAmount, playerId: lot.player.id });
});
document.getElementById('btn-bid-x2').addEventListener('click', () => {
  const lot = state.room?.lot;
  if (!lot) return;
  const amt = lot.highestBidderId
    ? lot.currentBid + lot.increment * 2
    : lot.player.basePrice + lot.increment;
  sendAction('PLACE_BID', { amount: Math.round(amt * 100) / 100, playerId: lot.player.id });
});
document.getElementById('btn-bid-x5').addEventListener('click', () => {
  const lot = state.room?.lot;
  if (!lot) return;
  const amt = lot.highestBidderId
    ? lot.currentBid + lot.increment * 5
    : lot.player.basePrice + lot.increment * 4;
  sendAction('PLACE_BID', { amount: Math.round(amt * 100) / 100, playerId: lot.player.id });
});
document.getElementById('btn-pass').addEventListener('click', () => sendAction('PASS_LOT'));

document.getElementById('arena-chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('arena-chat-input');
  if (input.value.trim()) {
    sendAction('SEND_CHAT', { text: input.value });
    input.value = '';
  }
});

['scout-search', 'scout-role-filter', 'scout-status-filter', 'scout-compare-a', 'scout-compare-b']
  .forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(id === 'scout-search' ? 'input' : 'change', () => state.room && renderScoutingTab(state.room));
  });

function getShortlist() {
  try {
    const raw = localStorage.getItem(`creasebid_shortlist_${state.roomCode || 'default'}`);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

window.toggleShortlist = (playerId) => {
  const set = getShortlist();
  if (set.has(playerId)) set.delete(playerId);
  else set.add(playerId);
  try {
    localStorage.setItem(`creasebid_shortlist_${state.roomCode || 'default'}`, JSON.stringify([...set]));
  } catch {}
  if (state.room) renderRoom();
};

document.getElementById('compare-team-a').addEventListener('change', () => renderCompareTab());
document.getElementById('compare-team-b').addEventListener('change', () => renderCompareTab());
document.getElementById('squad-franchise-select')?.addEventListener('change', () => state.room && renderSquadTab(state.room));
document.getElementById('squad-role-filter')?.addEventListener('change', () => state.room && renderSquadTab(state.room));
document.querySelectorAll('#squad-view-tabs .nav-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#squad-view-tabs .nav-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.squadView = btn.dataset.squadView || 'roles';
    if (state.room) renderSquadTab(state.room);
  });
});
['history-search', 'history-status-filter', 'history-role-filter', 'history-team-filter', 'history-sort']
  .forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(id === 'history-search' ? 'input' : 'change', () => renderCompareTab());
  });

// ==================== RENDERING ====================
function renderRoom() {
  const room = state.room;
  if (!room) return;

  if (room.status === 'LOBBY') {
    showView('view-lobby');
    renderLobby(room);
  } else {
    showView('view-arena');
    renderArenaHeader(room);
    if (state.activeTab === 'live') renderLiveTab(room);
    if (state.activeTab === 'scouting') renderScoutingTab(room);
    if (state.activeTab === 'squad') renderSquadTab(room);
    if (state.activeTab === 'compare') renderCompareTab();
  }
}

function renderLobby(room) {
  const isHost = room.hostTeamId === state.teamId;
  document.getElementById('lobby-room-code').textContent = room.code;
  document.getElementById('lobby-team-count').textContent = room.teams.length;
  document.getElementById('lobby-settings-summary').textContent =
    `Purse: ₹${room.settings.purse} Cr • Squad: ${room.settings.minSquad}–${room.settings.maxSquad} • Max Overseas: ${room.settings.maxOverseas} • Pool: ${room.settings.poolSize} Players (${room.settings.format})`;

  const hostTeam = room.teams.find(t => t.id === room.hostTeamId);
  const hostOffline = hostTeam && !hostTeam.connected && !isHost;

  document.getElementById('host-lobby-controls').style.display = isHost ? 'flex' : 'none';
  document.getElementById('guest-waiting-msg').style.display = isHost ? 'none' : 'block';
  const lobbyClaimBtn = document.getElementById('btn-lobby-claim-host');
  if (lobbyClaimBtn) lobbyClaimBtn.style.display = hostOffline ? 'inline-flex' : 'none';

  const list = document.getElementById('lobby-teams-list');
  list.innerHTML = room.teams.map(t => {
    const crest = t.logo ? escapeHtml(t.logo) : escapeHtml(t.short);
    const isOnline = t.isAI || t.connected;
    return `
      <div class="lobby-franchise-card">
        <div class="lobby-franchise-top">
          <div class="team-crest" style="background:${t.color}">${crest}</div>
          <div style="min-width:0;flex:1;">
            <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.teamName)}</strong>
            <div class="muted small">${escapeHtml(t.ownerName)}</div>
          </div>
          ${t.id === state.teamId ? '<span class="pill pill-accent">You</span>' : ''}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${t.id === room.hostTeamId ? '<span class="pill pill-gold">Host</span>' : ''}
          ${t.isAI ? '<span class="pill">AI Rival</span>' : ''}
          <span class="pill">${formatCr(t.purseRemaining)}</span>
        </div>
        <div class="lobby-franchise-meta">
          <span><span class="status-dot ${isOnline ? 'online' : 'offline'}"></span>${t.isAI ? 'AI Ready' : (t.connected ? 'Online' : 'Offline')}</span>
          ${isHost && t.id !== room.hostTeamId
            ? `<button class="btn btn-danger btn-xs" onclick="removeTeam('${t.id}')">Remove</button>`
            : '<span class="muted">Ready</span>'}
        </div>
      </div>
    `;
  }).join('');

  renderChat('lobby-chat-messages', room.chatMessages);
}

window.removeTeam = (targetTeamId) => {
  sendAction('REMOVE_TEAM', { targetTeamId });
};

function renderArenaHeader(room) {
  const isHost = room.hostTeamId === state.teamId;
  const myTeam = room.teams.find(t => t.id === state.teamId);

  document.getElementById('arena-room-code').textContent = room.code;
  document.getElementById('arena-progress').textContent =
    room.status === 'COMPLETED' ? 'Completed' : `Lot ${room.progress.current} / ${room.progress.total}`;

  if (myTeam) {
    document.getElementById('my-team-dot').style.background = myTeam.color;
    document.getElementById('my-team-short').textContent = myTeam.short;
    document.getElementById('my-purse-val').textContent = formatCr(myTeam.purseRemaining);
  }

  const hostTeam = room.teams.find(t => t.id === room.hostTeamId);
  const hostOffline = hostTeam && !hostTeam.connected && !isHost;
  document.getElementById('host-arena-controls').style.display = isHost ? 'flex' : 'none';
  const arenaClaimBtn = document.getElementById('btn-arena-claim-host');
  if (arenaClaimBtn) arenaClaimBtn.style.display = hostOffline ? 'inline-flex' : 'none';
  const navHomeBtn = document.getElementById('btn-nav-home');
  if (navHomeBtn) navHomeBtn.style.display = room.status === 'COMPLETED' ? 'inline-flex' : 'none';
  const compareHomeBtn = document.getElementById('btn-back-home-compare');
  if (compareHomeBtn) compareHomeBtn.style.display = room.status === 'COMPLETED' ? 'inline-flex' : 'none';
  document.getElementById('btn-pause').textContent = room.status === 'PAUSED' ? 'Resume' : 'Pause';

  const lotClosed = !room.lot || ['SOLD', 'UNSOLD'].includes(room.lot.phase);
  const hammerBtn = document.getElementById('btn-hammer');
  const nextLotBtn = document.getElementById('btn-next-lot');
  if (hammerBtn) hammerBtn.disabled = room.status !== 'LIVE' || lotClosed;
  if (nextLotBtn) nextLotBtn.disabled = room.status !== 'LIVE' || !room.lot || !lotClosed;
}

function renderLiveTab(room) {
  const myTeam = room.teams.find(t => t.id === state.teamId);
  const lot = room.lot;

  // Franchises list
  const teamsEl = document.getElementById('arena-teams-list');
  teamsEl.innerHTML = room.teams.map(t => {
    const isLeading = lot && lot.highestBidderId === t.id;
    const isYou = t.id === state.teamId;
    return `
      <div class="franchise-card ${isLeading ? 'leading' : ''} ${isYou ? 'is-you' : ''}">
        <div class="franchise-top">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="team-crest" style="width:26px;height:26px;font-size:0.75rem;border-radius:7px;background:${t.color}">${t.short}</span>
            <strong style="font-size:0.9rem;">${escapeHtml(t.teamName)}</strong>
            ${!t.isAI && !t.connected ? '<span class="pill" style="background:rgba(239,68,68,0.2);color:#fca5a5;font-size:0.62rem;padding:2px 6px;">Offline</span>' : ''}
          </div>
          <span class="franchise-purse">${formatCr(t.purseRemaining)}</span>
        </div>
        <div class="franchise-meta">
          <span>Squad: ${t.squad.length}/${room.settings.maxSquad}</span>
          <span>OS: ${t.analysis.overseasCount}/${room.settings.maxOverseas}</span>
          <span>OVR: ${t.analysis.overallScore}</span>
        </div>
      </div>
    `;
  }).join('');

  // Lot stage
  if (!lot || room.status === 'COMPLETED') {
    document.getElementById('lot-active-stage').style.display = 'none';
    document.getElementById('lot-empty-state').style.display = 'flex';
    const isHost = room.hostTeamId === state.teamId;
    const unsoldBtn = document.getElementById('btn-unsold-round');
    if (unsoldBtn) {
      unsoldBtn.style.display = isHost && room.unsoldCount > 0 ? 'inline-flex' : 'none';
      unsoldBtn.textContent = `Run Unsold Round (${room.unsoldCount})`;
    }
    const desc = document.getElementById('empty-lot-desc');
    if (desc) {
      desc.textContent = room.unsoldCount > 0
        ? `Main pool completed (${room.unsoldCount} unsold players). Host can run an accelerated Unsold Round or compare squads now.`
        : 'All lots have been processed. Head over to Compare Teams to see who built the strongest XI.';
    }
  } else {
    document.getElementById('lot-active-stage').style.display = 'flex';
    document.getElementById('lot-empty-state').style.display = 'none';

    const p = lot.player;
    document.getElementById('lot-tier').textContent = p.tier;
    const lotRoleEl = document.getElementById('lot-role');
    lotRoleEl.textContent = p.role;
    lotRoleEl.className = `pill role-pill ${roleClass(p.role)}`;
    document.getElementById('lot-overseas').style.display = p.isOverseas ? 'inline-flex' : 'none';
    document.getElementById('lot-rating').textContent = p.rating;
    document.getElementById('lot-avatar').textContent = p.name.split(' ').map(w => w[0]).join('').slice(0, 2);
    document.getElementById('lot-name').textContent = p.name;
    document.getElementById('lot-meta').textContent = `${countryFlag(p.country)} ${p.country} • ${p.battingStyle} • ${p.bowlingStyle}`;
    document.getElementById('lot-base').textContent = formatCr(p.basePrice);

    const s = p.stats;
    document.getElementById('lot-stats').innerHTML = [
      ['Matches', s.matches],
      ['Runs', s.runs],
      ['Strike Rate', s.strikeRate || '-'],
      ['Average', s.average || '-'],
      ['Wickets', s.wickets],
      ['Economy', s.economy || '-']
    ].map(([lbl, val]) => `
      <div class="stat-cell">
        <div class="stat-val">${val}</div>
        <div class="stat-lbl">${lbl}</div>
      </div>
    `).join('');

    const fitBox = document.getElementById('lot-fit-box');
    if (fitBox && myTeam?.lotFit) {
      const isShortlisted = getShortlist().has(p.id);
      fitBox.style.display = 'flex';
      fitBox.innerHTML = `
        <div>
          <strong style="color:#6ee7b7;">${escapeHtml(myTeam.teamName)} — Player Fit: ${myTeam.lotFit.score}/100</strong>
          <div class="muted small">${escapeHtml(myTeam.lotFit.reason)}</div>
        </div>
        <button type="button" class="shortlist-btn ${isShortlisted ? 'active' : ''}" onclick="toggleShortlist('${p.id}')">
          ${isShortlisted ? '★ Shortlisted' : '☆ Shortlist'}
        </button>
      `;
    } else if (fitBox) {
      fitBox.style.display = 'none';
    }

    const bidAmountEl = document.getElementById('lot-current-bid');
    const nextBidText = formatCr(lot.currentBid);
    if (bidAmountEl.textContent !== nextBidText) {
      bidAmountEl.textContent = nextBidText;
      bidAmountEl.classList.remove('bid-flash');
      void bidAmountEl.offsetWidth;
      bidAmountEl.classList.add('bid-flash');
    }

    const consoleEl = document.getElementById('bidding-console');
    if (consoleEl) {
      consoleEl.classList.toggle('is-sold', lot.phase === 'SOLD');
      consoleEl.classList.toggle('is-unsold', lot.phase === 'UNSOLD');
    }

    const leader = room.teams.find(t => t.id === lot.highestBidderId);
    const isSold = lot.phase === 'SOLD';
    document.getElementById('bid-label').textContent = isSold
      ? 'FINAL HAMMER PRICE'
      : (lot.highestBidderId ? 'CURRENT HIGHEST BID' : 'OPENING BASE PRICE');

    const leaderEl = document.getElementById('lot-highest-bidder');
    if (leader) {
      const isYou = leader.id === state.teamId;
      leaderEl.innerHTML = `
        <div class="leader-banner" style="border-color:${leader.color}; background:rgba(16,185,129,0.12);">
          <span class="team-crest" style="width:28px;height:28px;font-size:0.78rem;border-radius:7px;background:${leader.color}">${leader.short}</span>
          <div>
            <strong>${escapeHtml(leader.teamName)}</strong>
            <span class="muted small"> (${escapeHtml(leader.ownerName)})</span>
          </div>
          <span class="pill ${isSold ? 'pill-green' : 'pill-accent'}" style="margin-left:auto;">
            ${isSold ? 'SOLD' : (isYou ? 'YOUR BID' : 'LEADING')}
          </span>
        </div>
      `;
    } else {
      leaderEl.innerHTML = '<div class="leader-banner muted">No bids placed yet</div>';
    }

    document.getElementById('lot-timer').textContent = lot.timeLeft;
    const ring = document.getElementById('timer-ring');
    ring.className = `timer-ring ${lot.timeLeft <= 4 && lot.phase !== 'SOLD' && lot.phase !== 'UNSOLD' ? 'urgent' : ''}`;

    const phaseEl = document.getElementById('lot-phase');
    phaseEl.textContent = lot.phase.replace('_', ' ');
    phaseEl.className = `lot-phase-badge ${lot.phase === 'SOLD' ? 'sold' : lot.phase === 'UNSOLD' ? 'unsold' : ''}`;

    // Bid Buttons
    const btnMain = document.getElementById('btn-bid-next');
    const btnX2 = document.getElementById('btn-bid-x2');
    const btnX5 = document.getElementById('btn-bid-x5');
    const btnPass = document.getElementById('btn-pass');

    const closed = ['SOLD', 'UNSOLD', 'RTM_PENDING'].includes(lot.phase) || room.status === 'PAUSED';
    const isLeader = lot.highestBidderId === state.teamId;
    const hasPassed = Array.isArray(lot.passedTeamIds) && lot.passedTeamIds.includes(state.teamId);
    const maxBid = myTeam ? myTeam.maxBidAllowed : 0;
    const canAffordNext = maxBid >= lot.nextBidAmount;
    const bidDisabled = closed || isLeader || hasPassed || !canAffordNext;

    btnMain.textContent = lot.phase === 'RTM_PENDING'
      ? 'RTM DECISION'
      : (isLeader ? 'HIGHEST BIDDER' : (hasPassed ? 'PASSED LOT' : `BID ${formatCr(lot.nextBidAmount)}`));
    btnMain.disabled = bidDisabled;
    btnX2.disabled = closed || isLeader || hasPassed || maxBid < (lot.highestBidderId ? lot.currentBid + lot.increment * 2 : p.basePrice + lot.increment);
    btnX5.disabled = closed || isLeader || hasPassed || maxBid < (lot.highestBidderId ? lot.currentBid + lot.increment * 5 : p.basePrice + lot.increment * 4);
    btnPass.textContent = hasPassed ? 'Passed' : 'Pass';
    btnPass.disabled = closed || isLeader || hasPassed;
    const customBtn = document.getElementById('btn-bid-custom');
    const customInput = document.getElementById('custom-bid-input');
    if (customBtn) customBtn.disabled = bidDisabled;
    if (customInput) {
      customInput.disabled = bidDisabled;
      customInput.min = lot.nextBidAmount;
      customInput.max = maxBid;
    }

    // RTM Decision Box
    const rtmBox = document.getElementById('rtm-decision-box');
    if (rtmBox) {
      if (lot.phase === 'RTM_PENDING') {
        const rtmTeam = room.teams.find(t => t.id === lot.rtmTeamId);
        const isMyRtm = lot.rtmTeamId === state.teamId;
        rtmBox.style.display = 'flex';
        rtmBox.innerHTML = isMyRtm
          ? `<div><strong style="color:#fcd34d;">RTM Opportunity!</strong><div class="muted small">Match ${formatCr(lot.currentBid)} to sign ${escapeHtml(p.name)}? (${myTeam.rtmRemaining} RTM left)</div></div>
             <div style="display:flex;gap:8px;">
               <button type="button" class="btn btn-primary btn-sm" onclick="sendAction('USE_RTM', { accept: true })">Accept RTM</button>
               <button type="button" class="btn btn-outline btn-sm" onclick="sendAction('USE_RTM', { accept: false })">Decline</button>
             </div>`
          : `<div><strong style="color:#fcd34d;">RTM Pending</strong><div class="muted small">Waiting for ${escapeHtml(rtmTeam?.teamName || 'franchise')} to decide on ${formatCr(lot.currentBid)}...</div></div>`;
      } else {
        rtmBox.style.display = 'none';
      }
    }

    // Advisory Strategy Assistant Box
    const stratBox = document.getElementById('strategy-assistant-box');
    if (stratBox && myTeam?.strategyAdvice && !['SOLD', 'UNSOLD'].includes(lot.phase)) {
      const sa = myTeam.strategyAdvice;
      stratBox.style.display = 'block';
      stratBox.innerHTML = `
        <div class="panel-header" style="margin-bottom:8px;">
          <h3 style="font-size:0.92rem;">Auction Strategy Assistant (Advisory)</h3>
          <span class="pill pill-accent">RTM Left: ${myTeam.rtmRemaining ?? 0}</span>
        </div>
        <div class="muted small">
          <strong>Suggested Spend:</strong> ${formatCr(sa.suggestedMin)} – ${formatCr(sa.suggestedMax)} •
          <strong>Max Safe Bid:</strong> ${formatCr(sa.maxSafeBid)} •
          <strong>Purse After Bid:</strong> ${formatCr(sa.purseAfterBid)}
        </div>
        <div class="muted small" style="margin-top:4px;"><strong>Priority Need:</strong> ${escapeHtml(sa.primaryNeed)}</div>
        ${sa.recommendedTargets?.length ? `
          <div class="rec-list" style="margin-top:8px;">
            ${sa.recommendedTargets.map(rt => `<span class="pill" title="${escapeHtml(rt.reason)}">Target: ${escapeHtml(rt.name)} (${rt.role}, Fit ${rt.fitScore})</span>`).join('')}
          </div>
        ` : ''}
      `;
    } else if (stratBox) {
      stratBox.style.display = 'none';
    }

    document.getElementById('my-max-bid-info').textContent = myTeam
      ? (hasPassed
        ? 'You passed on this player (withdrawn until next lot)'
        : `Max allowed bid: ${formatCr(myTeam.maxBidAllowed)} • Squad: ${myTeam.squad.length}/${room.settings.maxSquad}`)
      : '';

    // Upcoming Players Carousel & Live Ticker
    const upcomingCard = document.getElementById('upcoming-card');
    const upcomingStrip = document.getElementById('upcoming-players-strip');
    const tickerEl = document.getElementById('live-ticker-text');
    if (upcomingCard && upcomingStrip) {
      const up = room.upcomingPlayers || [];
      upcomingCard.style.display = up.length ? 'block' : 'none';
      upcomingStrip.innerHTML = up.map(u => `
        <div class="upcoming-chip">
          <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(u.name)}</strong>
          <span class="muted">${u.role} • OVR ${u.rating} • ${formatCr(u.basePrice)}</span>
        </div>
      `).join('');
      if (tickerEl) {
        const lastSold = room.soldHistory?.[0];
        tickerEl.textContent = lastSold
          ? `Last Sold: ${lastSold.player.name} -> ${lastSold.short} (${formatCr(lastSold.soldPrice)})`
          : 'Main Auction Live';
      }
    }

    // Bid History
    const histEl = document.getElementById('bid-history-list');
    histEl.innerHTML = lot.bidHistory.length
      ? lot.bidHistory.map(b => `
        <div class="bid-log-item">
          <span><strong style="color:${b.color}">${escapeHtml(b.short)}</strong> ${escapeHtml(b.teamName)}</span>
          <strong>${formatCr(b.amount)}</strong>
        </div>
      `).join('')
      : '<div class="muted small">No bids placed yet for this player.</div>';
  }

  renderChat('arena-chat-messages', room.chatMessages);
}

function renderScoutingTab(room) {
  const catalog = room.poolCatalog || [];
  const shortlist = getShortlist();
  const q = (document.getElementById('scout-search')?.value || '').trim().toLowerCase();
  const roleF = document.getElementById('scout-role-filter')?.value || 'ALL';
  const statusF = document.getElementById('scout-status-filter')?.value || 'ALL';

  const filtered = catalog.filter(p => {
    if (q && !p.name.toLowerCase().includes(q) && !p.country.toLowerCase().includes(q)) return false;
    if (roleF !== 'ALL' && p.role !== roleF) return false;
    if (statusF === 'SHORTLIST' && !shortlist.has(p.id)) return false;
    if (statusF !== 'ALL' && statusF !== 'SHORTLIST' && p.status !== statusF) return false;
    return true;
  });

  const grid = document.getElementById('scouting-catalog-grid');
  if (grid) {
    grid.innerHTML = filtered.length ? filtered.map(p => {
      const starred = shortlist.has(p.id);
      return `
        <div class="ranking-card">
          <div class="ranking-top">
            <span class="pill ${roleClass(p.role)}">${p.role}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <span class="pill ${p.status === 'SOLD' ? 'pill-gold' : (p.status === 'LIVE' ? 'pill-accent' : '')}">${p.status}</span>
              <button type="button" class="shortlist-btn ${starred ? 'active' : ''}" onclick="toggleShortlist('${p.id}')">${starred ? '★' : '☆'}</button>
            </div>
          </div>
          <strong>${countryFlag(p.country)} ${escapeHtml(p.name)}</strong>
          <div class="muted small">${p.country} • OVR ${p.rating} • Base ${formatCr(p.basePrice)}</div>
          <div class="muted" style="font-size:0.74rem;margin-top:4px;">
            Runs ${p.stats.runs} (SR ${p.stats.strikeRate || '-'}) • Wkts ${p.stats.wickets} (Eco ${p.stats.economy || '-'})
          </div>
        </div>
      `;
    }).join('') : '<div class="muted small">No players match your scouting filters.</div>';
  }

  // 2-Player Comparison
  const selA = document.getElementById('scout-compare-a');
  const selB = document.getElementById('scout-compare-b');
  if (selA && selB && catalog.length >= 2) {
    const key = catalog.map(p => p.id).join('|');
    if (selA.dataset.key !== key) {
      selA.dataset.key = key;
      const opts = catalog.map(p => `<option value="${p.id}">${escapeHtml(p.name)} (${p.role})</option>`).join('');
      selA.innerHTML = opts;
      selB.innerHTML = opts;
      selA.value = catalog[0].id;
      selB.value = catalog[1].id;
    }
    const pA = catalog.find(p => p.id === selA.value);
    const pB = catalog.find(p => p.id === selB.value);
    const cmpBody = document.getElementById('scout-compare-body');
    if (cmpBody && pA && pB) {
      const card = (p) => `
        <div class="ranking-card">
          <div class="ranking-top">
            <strong>${countryFlag(p.country)} ${escapeHtml(p.name)}</strong>
            <span class="score-pill">OVR ${p.rating}</span>
          </div>
          <div class="muted small">${p.role} • ${p.battingStyle} • ${p.bowlingStyle} • Base ${formatCr(p.basePrice)}</div>
          <div class="muted small" style="margin-top:6px;">
            Matches: ${p.stats.matches} • Runs: ${p.stats.runs} • Avg: ${p.stats.average || '-'} • SR: ${p.stats.strikeRate || '-'} • Wkts: ${p.stats.wickets} • Econ: ${p.stats.economy || '-'}
          </div>
        </div>
      `;
      cmpBody.innerHTML = `${card(pA)}${card(pB)}`;
    }
  }
}

function renderPitchFormation(team) {
  const xi = team.squad.filter(p => team.analysis.bestXIIds.includes(p.id));
  if (!xi.length) return '<div class="muted small">No players in Best XI yet.</div>';
  const groups = [
    { title: 'Wicketkeeper', players: xi.filter(p => p.role === 'WK') },
    { title: 'Batters', players: xi.filter(p => p.role === 'BAT') },
    { title: 'All-Rounders', players: xi.filter(p => p.role === 'AR') },
    { title: 'Bowlers (Pace & Spin)', players: xi.filter(p => p.role === 'BOWL') }
  ];
  return `
    <div class="pitch-field">
      ${groups.map(g => `
        <div>
          <div class="pitch-row-title">${g.title} (${g.players.length})</div>
          <div class="pitch-row-cards">
            ${g.players.length ? g.players.map(p => `
              <div class="pitch-player-node">
                <span class="pill ${roleClass(p.role)}">${p.role}</span>
                <div style="margin-top:4px;font-weight:700;font-size:0.86rem;">${countryFlag(p.country)} ${escapeHtml(p.name)}</div>
                <div class="muted" style="font-size:0.74rem;">OVR ${p.rating} • ${formatCr(p.soldPrice)}</div>
              </div>
            `).join('') : '<span class="muted small">None</span>'}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderSquadTab(room) {
  const selTeam = document.getElementById('squad-franchise-select');
  if (selTeam) {
    const prev = selTeam.value;
    const key = room.teams.map(t => `${t.id}:${t.teamName}`).join('|');
    if (selTeam.dataset.key !== key) {
      selTeam.dataset.key = key;
      selTeam.innerHTML = room.teams.map(t => `<option value="${t.id}">${escapeHtml(t.teamName)}</option>`).join('');
      selTeam.value = room.teams.some(t => t.id === prev) ? prev : (state.teamId || room.teams[0]?.id);
    }
  }

  const targetId = selTeam?.value || state.teamId;
  const myTeam = room.teams.find(t => t.id === targetId) || room.teams[0];
  if (!myTeam) return;
  const a = myTeam.analysis;
  const avgBuy = myTeam.squad.length ? (a.purseSpent / myTeam.squad.length).toFixed(2) : '0.00';

  document.getElementById('my-squad-summary').innerHTML = `
    <div>
      <h2>${escapeHtml(myTeam.teamName)}</h2>
      <p class="muted small">Owner: ${escapeHtml(myTeam.ownerName)} ${myTeam.isAI ? '• AI GM' : ''} • Best XI players marked with ★</p>
    </div>
    <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;">
      <div><span class="muted small">Spent / Left</span><br><strong>${formatCr(a.purseSpent)} / ${formatCr(myTeam.purseRemaining)}</strong></div>
      <div><span class="muted small">Avg Buy</span><br><strong>₹${avgBuy} Cr</strong></div>
      <div><span class="muted small">Squad</span><br><strong>${myTeam.squad.length} / ${room.settings.maxSquad}</strong></div>
      <div><span class="muted small">Overseas</span><br><strong>${a.overseasCount} / ${room.settings.maxOverseas}</strong></div>
      <div><span class="muted small">Best XI OVR</span><br><strong style="color:#6ee7b7">${a.overallScore}</strong></div>
      <button type="button" class="btn btn-outline btn-sm" onclick="downloadTeamPoster('${myTeam.id}')">Download Poster</button>
    </div>
  `;

  const recBox = document.getElementById('squad-recommendations');
  if (recBox) {
    const recs = a.recommendations || [];
    if (recs.length) {
      recBox.style.display = 'block';
      recBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong>Smart Team Analyzer Recommendations</strong>
          <span class="pill pill-accent">Health Score: ${a.overallScore}/100</span>
        </div>
        <div class="rec-list">
          ${recs.map(r => `<span class="pill">${escapeHtml(r)}</span>`).join('')}
        </div>
      `;
    } else {
      recBox.style.display = 'none';
    }
  }

  const roleFilter = document.getElementById('squad-role-filter')?.value || 'ALL';
  const squadView = state.squadView || 'roles';
  const gridEl = document.getElementById('my-squad-grid');
  const pitchEl = document.getElementById('squad-pitch-view');
  const benchEl = document.getElementById('squad-bench-view');

  gridEl.style.display = squadView === 'roles' ? 'grid' : 'none';
  if (pitchEl) pitchEl.style.display = squadView === 'pitch' ? 'block' : 'none';
  if (benchEl) benchEl.style.display = squadView === 'bench' ? 'block' : 'none';

  if (squadView === 'pitch' && pitchEl) {
    pitchEl.innerHTML = renderPitchFormation(myTeam);
    return;
  }

  if (squadView === 'bench' && benchEl) {
    const bench = myTeam.squad.filter(p => (a.benchIds || []).includes(p.id));
    benchEl.innerHTML = bench.length
      ? `<div class="xi-list">${bench.map(p => `
          <div class="squad-player-card">
            <span>${countryFlag(p.country)} <strong>${escapeHtml(p.name)}</strong> <span class="pill ${roleClass(p.role)}" style="margin-left:6px;">${p.role}</span></span>
            <span>OVR ${p.rating} • ${formatCr(p.soldPrice)}</span>
          </div>
        `).join('')}</div>`
      : '<div class="muted small">No bench players yet (Best XI uses up to 11 players).</div>';
    return;
  }

  const roles = [
    { key: 'BAT', title: 'Batsmen' },
    { key: 'AR', title: 'All-Rounders' },
    { key: 'WK', title: 'Wicket-Keepers' },
    { key: 'BOWL', title: 'Bowlers' }
  ].filter(r => roleFilter === 'ALL' || r.key === roleFilter);

  gridEl.innerHTML = roles.map(r => {
    const players = myTeam.squad.filter(p => p.role === r.key);
    return `
      <div class="card glass-card role-col">
        <div class="card-header" style="margin-bottom:6px;">
          <h3>${r.title}</h3>
          <span class="pill ${roleClass(r.key)}">${players.length}</span>
        </div>
        ${players.length ? players.map(p => {
          const inXI = a.bestXIIds.includes(p.id);
          return `
            <div class="squad-player-card ${inXI ? 'best-xi' : ''}">
              <div>
                <strong>${inXI ? '★ ' : ''}${escapeHtml(p.name)}</strong>
                <div class="muted small">${countryFlag(p.country)} ${p.country} ${p.isOverseas ? '• OS' : ''} • OVR ${p.rating}</div>
              </div>
              <strong>${formatCr(p.soldPrice)}</strong>
            </div>
          `;
        }).join('') : '<div class="muted small">No players drafted yet.</div>'}
      </div>
    `;
  }).join('');
}

function renderCompareTab() {
  const room = state.room;
  if (!room) return;

  // Power Rankings
  const ranked = [...room.teams].sort((a, b) => b.analysis.overallScore - a.analysis.overallScore);
  const winnerBanner = document.getElementById('results-winner-banner');
  if (winnerBanner) {
    const champ = ranked[0];
    if (room.status === 'COMPLETED' && champ) {
      winnerBanner.style.display = 'flex';
      winnerBanner.style.justifyContent = 'space-between';
      winnerBanner.style.alignItems = 'center';
      winnerBanner.style.flexWrap = 'wrap';
      winnerBanner.style.gap = '12px';
      winnerBanner.innerHTML = `
        <div style="display:flex;align-items:center;gap:14px;">
          <div class="team-crest" style="width:46px;height:46px;font-size:1.2rem;background:${champ.color}">${champ.logo ? escapeHtml(champ.logo) : escapeHtml(champ.short)}</div>
          <div>
            <span class="pill pill-gold">AUCTION CHAMPION</span>
            <h2 style="margin-top:4px;">${escapeHtml(champ.teamName)} (${escapeHtml(champ.ownerName)})</h2>
            <p class="muted small">Overall Score: ${champ.analysis.overallScore} • XI Avg: ${champ.analysis.xiAvgRating} • Strongest: ${escapeHtml(champ.analysis.strongestDept)}</p>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" onclick="downloadTeamPoster('${champ.id}')">Download Champion Poster</button>
      `;
    } else {
      winnerBanner.style.display = 'none';
    }
  }
  document.getElementById('power-rankings-list').innerHTML = ranked.map((t, idx) => `
    <div class="ranking-card">
      <div class="ranking-top">
        <span class="rank-num">#${idx + 1}</span>
        <span class="score-pill">${t.analysis.overallScore} OVR</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
        <div class="team-crest" style="width:32px;height:32px;font-size:0.85rem;background:${t.color}">${t.short}</div>
        <div>
          <strong>${escapeHtml(t.teamName)}</strong>
          <div class="muted small">${escapeHtml(t.ownerName)} • ${t.squad.length} Players</div>
        </div>
      </div>
      <div class="muted small">
        BAT ${t.analysis.battingScore} • BOWL ${t.analysis.bowlingScore} • AR ${t.analysis.allRoundScore} • Bench ${t.analysis.benchStrength || '-'}
      </div>
      <div class="muted small" style="margin-top:4px;">
        XI Avg ${t.analysis.xiAvgRating} • WK ${t.analysis.hasWK ? '✓' : '✗'} • OS ${t.analysis.overseasCount}/${room.settings.maxOverseas} • Left ${formatCr(t.purseRemaining)}
      </div>
      <div class="dept-tags">
        <span class="pill pill-accent">Strongest: ${escapeHtml(t.analysis.strongestDept)}</span>
        ${t.analysis.weaknesses.slice(0, 2).map(w => `<span class="pill weakness-pill">${escapeHtml(w)}</span>`).join('')}
      </div>
    </div>
  `).join('');

  // Populate selectors only when teams list changes (prevents dropdown closing during timer ticks)
  const selA = document.getElementById('compare-team-a');
  const selB = document.getElementById('compare-team-b');
  const prevA = selA.value;
  const prevB = selB.value;
  const selectKey = room.teams.map(t => `${t.id}:${t.teamName}`).join('|');

  if (selectKey !== lastCompareSelectKey) {
    lastCompareSelectKey = selectKey;
    const optionsHtml = room.teams.map(t => `<option value="${t.id}">${escapeHtml(t.teamName)}</option>`).join('');
    selA.innerHTML = optionsHtml;
    selB.innerHTML = optionsHtml;
    selA.value = room.teams.some(t => t.id === prevA) ? prevA : (state.teamId || room.teams[0]?.id);
    const defaultB = ranked.find(t => t.id !== selA.value)?.id || room.teams[0]?.id;
    selB.value = room.teams.some(t => t.id === prevB) ? prevB : defaultB;
  }

  const teamA = room.teams.find(t => t.id === selA.value);
  const teamB = room.teams.find(t => t.id === selB.value);
  if (!teamA || !teamB) return;

  const metrics = [
    { label: 'Overall Score', a: teamA.analysis.overallScore, b: teamB.analysis.overallScore, max: 100 },
    { label: 'Batting Power', a: teamA.analysis.battingScore, b: teamB.analysis.battingScore, max: 100 },
    { label: 'Bowling Attack', a: teamA.analysis.bowlingScore, b: teamB.analysis.bowlingScore, max: 100 },
    { label: 'Pace Attack', a: teamA.analysis.paceScore ?? 0, b: teamB.analysis.paceScore ?? 0, max: 100 },
    { label: 'Spin Attack', a: teamA.analysis.spinScore ?? 0, b: teamB.analysis.spinScore ?? 0, max: 100 },
    { label: 'All-Round Depth', a: teamA.analysis.allRoundScore, b: teamB.analysis.allRoundScore, max: 100 },
    { label: 'Squad Balance', a: teamA.analysis.balanceScore, b: teamB.analysis.balanceScore, max: 100 },
    { label: 'Bench Strength', a: teamA.analysis.benchStrength, b: teamB.analysis.benchStrength, max: 100 },
    { label: 'Budget Efficiency', a: teamA.analysis.budgetEfficiency, b: teamB.analysis.budgetEfficiency, max: 30 },
    { label: 'Purse Spent (Cr)', a: teamA.analysis.purseSpent, b: teamB.analysis.purseSpent, max: room.settings.purse }
  ];

  const renderXI = (team) => {
    const xi = team.squad.filter(p => team.analysis.bestXIIds.includes(p.id));
    const bench = team.squad.filter(p => (team.analysis.benchIds || []).includes(p.id));
    const xiRoles = {
      WK: xi.filter(p => p.role === 'WK').length,
      BAT: xi.filter(p => p.role === 'BAT').length,
      AR: xi.filter(p => p.role === 'AR').length,
      BOWL: xi.filter(p => p.role === 'BOWL').length
    };
    return `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="color:${team.color}">${escapeHtml(team.teamName)} — Best XI (${xi.length}/11)</strong>
          <span class="muted small">Avg OVR: ${team.analysis.xiAvgRating}</span>
        </div>
        <div class="formation-bar">
          <span class="pill">WK ${xiRoles.WK}</span>
          <span class="pill">BAT ${xiRoles.BAT}</span>
          <span class="pill">AR ${xiRoles.AR}</span>
          <span class="pill">BOWL ${xiRoles.BOWL}</span>
        </div>
        <div class="xi-list">
          ${xi.length ? xi.map(p => `
            <div class="squad-player-card">
              <span><strong>${escapeHtml(p.name)}</strong> <span class="pill" style="margin-left:6px;">${p.role}</span></span>
              <span>OVR ${p.rating} • ${formatCr(p.soldPrice)}</span>
            </div>
          `).join('') : '<div class="muted small">Your squad is waiting to be built.</div>'}
        </div>
        ${bench.length ? `
          <div style="margin-top:14px;">
            <span class="muted small"><strong>Bench / Alternative (${bench.length})</strong></span>
            <div class="xi-list">
              ${bench.map(p => `
                <div class="squad-player-card" style="opacity:0.85;">
                  <span>${escapeHtml(p.name)} <span class="pill" style="margin-left:6px;">${p.role}</span></span>
                  <span>OVR ${p.rating} • ${formatCr(p.soldPrice)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  };

  document.getElementById('h2h-comparison-body').innerHTML = `
    <div class="h2h-metrics">
      ${metrics.map(m => `
        <div class="metric-row">
          <div class="metric-val left">${m.a}</div>
          <div class="bar-track left"><div class="bar-fill" style="width:${Math.min(100, (m.a / m.max) * 100)}%;background:${teamA.color}"></div></div>
          <div class="metric-label">${m.label}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (m.b / m.max) * 100)}%;background:${teamB.color}"></div></div>
          <div class="metric-val">${m.b}</div>
        </div>
      `).join('')}
    </div>
    <div class="xi-compare-grid">
      ${renderXI(teamA)}
      ${renderXI(teamB)}
    </div>
  `;

  // Render Auction Analytics Summary
  const analyticsEl = document.getElementById('auction-analytics-summary');
  if (analyticsEl && room.analytics) {
    const an = room.analytics;
    analyticsEl.innerHTML = [
      ['Sold / Unsold', `${an.totalSold} / ${an.totalUnsold}`, `of ${an.totalPoolPlayers} in pool`],
      ['Total Spending', formatCr(an.totalSpending), `Avg ${formatCr(an.avgPurchasePrice)}`],
      ['Top Buy', an.highestPurchase ? `${an.highestPurchase.name}` : '—', an.highestPurchase ? `${formatCr(an.highestPurchase.soldPrice)} (${an.highestPurchase.teamName})` : 'No sales yet'],
      ['Biggest Bargain', an.biggestBargain ? `${an.biggestBargain.name}` : '—', an.biggestBargain ? `OVR ${an.biggestBargain.rating} @ ${formatCr(an.biggestBargain.soldPrice)}` : 'No sales yet'],
      ['Bidding War', an.highestBiddingWar ? `${an.highestBiddingWar.name}` : '—', an.highestBiddingWar ? `${an.highestBiddingWar.bidCount} bids • ${formatCr(an.highestBiddingWar.soldPrice)}` : 'No sales yet'],
      ['Most Balanced', an.mostBalancedTeam ? an.mostBalancedTeam.teamName : '—', an.mostBalancedTeam ? `Balance ${an.mostBalancedTeam.balanceScore}/100` : '—'],
      ['Highest Spend', an.highestSpendingTeam ? an.highestSpendingTeam.teamName : '—', an.highestSpendingTeam ? formatCr(an.highestSpendingTeam.purseSpent) : '—'],
      ['Most Purse Left', an.mostPurseRemainingTeam ? an.mostPurseRemainingTeam.teamName : '—', an.mostPurseRemainingTeam ? formatCr(an.mostPurseRemainingTeam.purseRemaining) : '—']
    ].map(([lbl, val, sub]) => `
      <div class="analytic-box">
        <div class="muted small">${lbl}</div>
        <div class="analytic-val" style="font-size:1.15rem;margin:2px 0;">${escapeHtml(String(val))}</div>
        <div class="muted" style="font-size:0.74rem;">${escapeHtml(String(sub))}</div>
      </div>
    `).join('');
  }

  // Render Searchable / Filterable Sold & Unsold Auction History Table
  const teamFilterEl = document.getElementById('history-team-filter');
  if (teamFilterEl) {
    const prevT = teamFilterEl.value;
    const tKey = room.teams.map(t => t.id).join('|');
    if (teamFilterEl.dataset.key !== tKey) {
      teamFilterEl.dataset.key = tKey;
      teamFilterEl.innerHTML = `<option value="ALL">All Franchises</option>` +
        room.teams.map(t => `<option value="${t.id}">${escapeHtml(t.teamName)}</option>`).join('');
      teamFilterEl.value = room.teams.some(t => t.id === prevT) ? prevT : 'ALL';
    }
  }

  const historyEl = document.getElementById('auction-history-table');
  if (historyEl) {
    const q = (document.getElementById('history-search')?.value || '').trim().toLowerCase();
    const stFilter = document.getElementById('history-status-filter')?.value || 'ALL';
    const rFilter = document.getElementById('history-role-filter')?.value || 'ALL';
    const tFilter = document.getElementById('history-team-filter')?.value || 'ALL';
    const sortBy = document.getElementById('history-sort')?.value || 'LOT';

    const items = [
      ...(room.soldHistory || []).map(s => ({
        lotNumber: s.lotNumber || '-',
        name: s.player.name,
        country: s.player.country,
        role: s.player.role,
        rating: s.player.rating,
        status: 'SOLD',
        teamId: s.teamId,
        teamName: s.teamName,
        color: s.color,
        price: s.soldPrice
      })),
      ...(room.unsoldPlayers || []).map(u => ({
        lotNumber: '-',
        name: u.name,
        country: u.country,
        role: u.role,
        rating: u.rating,
        status: 'UNSOLD',
        teamId: '',
        teamName: '—',
        color: '',
        price: u.basePrice
      }))
    ].filter(item => {
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (stFilter !== 'ALL' && item.status !== stFilter) return false;
      if (rFilter !== 'ALL' && item.role !== rFilter) return false;
      if (tFilter !== 'ALL' && item.teamId !== tFilter) return false;
      return true;
    });

    if (sortBy === 'PRICE_DESC') items.sort((a, b) => b.price - a.price);
    else if (sortBy === 'RATING_DESC') items.sort((a, b) => b.rating - a.rating);

    historyEl.innerHTML = items.length
      ? `<table class="history-table">
          <thead><tr><th>Lot</th><th>Player</th><th>Role</th><th>OVR</th><th>Status</th><th>Franchise</th><th>Price</th></tr></thead>
          <tbody>${items.map(it => `
            <tr>
              <td class="muted">${it.lotNumber}</td>
              <td><strong>${countryFlag(it.country)} ${escapeHtml(it.name)}</strong></td>
              <td><span class="pill ${roleClass(it.role)}">${it.role}</span></td>
              <td>${it.rating}</td>
              <td><span class="pill ${it.status === 'SOLD' ? 'pill-gold' : 'weakness-pill'}">${it.status}</span></td>
              <td>${it.status === 'SOLD' ? `<span style="color:${it.color}">●</span> ${escapeHtml(it.teamName)}` : '<span class="muted">—</span>'}</td>
              <td><strong>${it.status === 'SOLD' ? formatCr(it.price) : `Base ${formatCr(it.price)}`}</strong></td>
            </tr>
          `).join('')}</tbody>
        </table>`
      : '<div class="muted small">No matching players in auction history.</div>';
  }
}

function renderChat(containerId, messages) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const lastMsg = messages[messages.length - 1];
  const key = `${messages.length}:${lastMsg ? lastMsg.id : ''}`;
  if (lastChatKeys[containerId] === key) return;
  lastChatKeys[containerId] = key;

  el.innerHTML = messages.map(m => {
    if (m.system) {
      return `<div class="chat-msg system">${escapeHtml(m.text)}</div>`;
    }
    return `<div class="chat-msg"><strong style="color:${m.color}">${escapeHtml(m.short)} (${escapeHtml(m.ownerName)}):</strong> ${escapeHtml(m.text)}</div>`;
  }).join('');
  el.scrollTop = el.scrollHeight;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

window.downloadTeamPoster = (teamId) => {
  const room = state.room;
  const team = room?.teams.find(t => t.id === teamId);
  if (!team) return;

  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#070b13';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Accent top bar
  ctx.fillStyle = team.color || '#10b981';
  ctx.fillRect(0, 0, canvas.width, 10);

  // Header
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 16px Inter, sans-serif';
  ctx.fillText('CREASEBID • OFFICIAL SQUAD POSTER', 36, 46);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px Inter, sans-serif';
  ctx.fillText(team.teamName, 36, 90);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px Inter, sans-serif';
  ctx.fillText(`Owner: ${team.ownerName}   •   Overall Score: ${team.analysis.overallScore}   •   Purse Left: ${formatCr(team.purseRemaining)}`, 36, 122);

  // Best XI List
  const xi = team.squad.filter(p => team.analysis.bestXIIds.includes(p.id));
  ctx.fillStyle = '#fcd34d';
  ctx.font = 'bold 16px Inter, sans-serif';
  ctx.fillText(`BEST XI (${xi.length}/11) — XI Avg OVR ${team.analysis.xiAvgRating}`, 36, 168);

  ctx.font = '16px Inter, sans-serif';
  xi.forEach((p, idx) => {
    const col = idx < 6 ? 0 : 1;
    const row = idx < 6 ? idx : idx - 6;
    const x = 36 + col * 380;
    const y = 205 + row * 44;

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y - 24, 355, 34);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${idx + 1}. ${p.name} (${p.role})`, x + 12, y - 2);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText(`${formatCr(p.soldPrice)}`, x + 260, y - 2);
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '14px Inter, sans-serif';
  const topBuyTxt = team.analysis.topBuy ? `Top Buy: ${team.analysis.topBuy.name} (${formatCr(team.analysis.topBuy.soldPrice)})` : '';
  ctx.fillText(`Room ${room.code}   •   ${topBuyTxt}`, 36, 505);

  const link = document.createElement('a');
  link.download = `${team.short.toLowerCase()}-creasebid-poster.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('Team poster downloaded!');
};
