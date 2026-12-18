// G1049: Marimba Periscope
// Single-screen 2D HTML5 Canvas Resource Management / Rotate-Driven Periscope Stealth Game

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const W = canvas.width;
const H = canvas.height;
const GAME_VERSION = '1.0';

// --- PROCEDURAL MARIMBA & ACOUSTIC WEB AUDIO ---
class MarimbaAudio {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.muted = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
  }

  playMarimbaNote(freq, duration = 0.35, vol = 0.16) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Marimba 4th harmonic overtone
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 4, now);

    const overGain = this.ctx.createGain();
    overGain.gain.setValueAtTime(vol * 0.25, now);
    overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration);
    overtone.stop(now + duration);
  }

  playRotate(pitchIndex) {
    const scale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
    this.playMarimbaNote(scale[pitchIndex % scale.length], 0.28, 0.14);
  }

  playStep() {
    this.playMarimbaNote(196.0, 0.16, 0.11);
  }

  playCrumble() {
    this.playMarimbaNote(110.0, 0.4, 0.18);
  }

  playDampenerPulse() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.25);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playStageClear() {
    const notes = [329.63, 392.00, 523.25, 659.25];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playMarimbaNote(f, 0.42, 0.15), idx * 110);
    });
  }

  playLose() {
    const notes = [220.0, 185.0, 146.83];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playMarimbaNote(f, 0.45, 0.18), idx * 140);
    });
  }
}

const sfx = new MarimbaAudio();

// --- GAME CONSTANTS & STATE ---
const STATE = {
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  LEVEL_CLEAR: 'LEVEL_CLEAR',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY'
};

let gameState = STATE.MENU;
let currentLevel = 1;
let loseReason = '';
let globalTime = 0;
let shakeTimer = 0;

// Grid layout for the Percussion Amphitheater stage
const COLS = 12;
const ROWS = 7;
const TILE_SIZE = 74;
const GRID_X = 215;
const GRID_Y = 125;
const CRUMBLE_DELAY_SECONDS = 2.0;
const DAMPENER_ACTIVE_THRESHOLD = 0.64;

// 8 cardinal/diagonal directions for mallet-pitch periscope beams
const DIRS = [
  { dx: 1, dy: 0, label: 'E (C4)' },
  { dx: 1, dy: 1, label: 'SE (D4)' },
  { dx: 0, dy: 1, label: 'S (E4)' },
  { dx: -1, dy: 1, label: 'SW (G4)' },
  { dx: -1, dy: 0, label: 'W (A4)' },
  { dx: -1, dy: -1, label: 'NW (C5)' },
  { dx: 0, dy: -1, label: 'N (D5)' },
  { dx: 1, dy: -1, label: 'NE (E5)' }
];

// Tile types:
// 0 = Dark unlit floor (unsafe to traverse until revealed by periscope beam!)
// 1 = Rosewood pillar (blocks beams and movement)
// 2 = Unstable resonant plank (crumbles 2.0s after stepped on!)
// 3 = Exit Resonance Arch
const LEVELS = {
  1: {
    name: 'STAGE 01 // TWO-NODE RESONANCE HALL',
    subtitle: 'Intro: Rotate the 2-node periscope stalks to illuminate a safe corridor past patrolling sentries.',
    startResonance: 16,
    dampenerPeriod: 0,  // No active off-beat dampeners in Level 1
    playerStart: { c: 0, r: 3 },
    exitPos: { c: 11, r: 3 },
    nodes: [
      { id: 0, c: 2, r: 1, dirIdx: 1, isSource: true, label: 'NODE A' },
      { id: 1, c: 6, r: 5, dirIdx: 7, isSource: false, label: 'NODE B' }
    ],
    pillars: [
      { c: 4, r: 1 }, { c: 4, r: 2 },
      { c: 8, r: 4 }, { c: 8, r: 5 }
    ],
    unstableTiles: [],
    sentries: [
      { c1: 5, r1: 1, c2: 5, r2: 6, speed: 1.55, visionRange: 2.1, phase: 0.0 },
      { c1: 9, r1: 6, c2: 9, r2: 1, speed: 1.45, visionRange: 2.1, phase: 0.5 }
    ],
    dampeners: []
  },
  2: {
    name: 'STAGE 02 // OFF-BEAT AMPHITHEATER FINALE',
    subtitle: 'Finale: 3-node periscope, 2.0s crumbling unstable planks, and off-beat acoustic dampeners!',
    startResonance: 20,
    dampenerPeriod: 3.4, // Off-beat acoustic pulse cycle (seconds)
    playerStart: { c: 0, r: 5 },
    exitPos: { c: 11, r: 1 },
    nodes: [
      { id: 0, c: 1, r: 1, dirIdx: 0, isSource: true, label: 'NODE A' },
      { id: 1, c: 5, r: 1, dirIdx: 2, isSource: false, label: 'NODE B' },
      { id: 2, c: 5, r: 5, dirIdx: 7, isSource: false, label: 'NODE C' }
    ],
    pillars: [
      { c: 3, r: 3 }, { c: 3, r: 4 },
      { c: 7, r: 2 }, { c: 7, r: 3 },
      { c: 9, r: 5 }
    ],
    unstableTiles: [
      { c: 4, r: 5 }, { c: 6, r: 4 }, { c: 8, r: 3 }, { c: 9, r: 2 }, { c: 10, r: 1 }
    ],
    sentries: [
      { c1: 4, r1: 0, c2: 4, r2: 6, speed: 1.85, visionRange: 2.2, phase: 0.1 },
      { c1: 8, r1: 6, c2: 8, r2: 0, speed: 1.95, visionRange: 2.2, phase: 0.6 },
      { c1: 10, r1: 2, c2: 10, r2: 6, speed: 1.65, visionRange: 2.0, phase: 0.3 }
    ],
    dampeners: [
      { c: 5, r: 1, radius: 1.45 }, // Pulses off-beat to mute Node B if misaligned
      { c: 8, r: 3, radius: 1.55 }  // Pulses off-beat in central corridor
    ]
  }
};

let levelState = null;

function gridToScreen(c, r) {
  return {
    x: GRID_X + c * TILE_SIZE + TILE_SIZE / 2,
    y: GRID_Y + r * TILE_SIZE + TILE_SIZE / 2
  };
}

function formatElapsedTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function initLevel(lvlNum) {
  currentLevel = lvlNum;
  const cfg = LEVELS[lvlNum];

  const grid = [];
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) {
      row.push({
        c,
        r,
        type: 0,
        lit: false,
        dampened: false,
        unstableTimer: -1,
        crumbled: false
      });
    }
    grid.push(row);
  }

  for (const p of cfg.pillars) {
    grid[p.r][p.c].type = 1;
  }
  for (const u of cfg.unstableTiles) {
    grid[u.r][u.c].type = 2;
  }
  grid[cfg.exitPos.r][cfg.exitPos.c].type = 3;

  const nodes = cfg.nodes.map((n) => ({
    ...n,
    powered: n.isSource,
    muted: false
  }));

  const sentries = cfg.sentries.map((s) => ({
    ...s,
    c: s.c1,
    r: s.r1,
    t: s.phase,
    dir: 1
  }));

  levelState = {
    cfg,
    grid,
    nodes,
    sentries,
    selectedNodeIdx: 0,
    resonance: cfg.startResonance,
    maxResonance: cfg.startResonance,
    player: {
      c: cfg.playerStart.c,
      r: cfg.playerStart.r,
      visualX: gridToScreen(cfg.playerStart.c, cfg.playerStart.r).x,
      visualY: gridToScreen(cfg.playerStart.c, cfg.playerStart.r).y
    },
    beamSegments: [],
    beatTimer: 0,
    offBeatActive: false,
    offBeatProgress: 0,
    elapsedTime: 0,
    rotations: 0,
    moves: 0
  };

  recomputePeriscopeNetwork();
}

// --- PERISCOPE RAYCAST & NETWORK PROPAGATION ---
function recomputePeriscopeNetwork() {
  const { grid, nodes, offBeatActive, cfg } = levelState;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r][c].lit = false;
      grid[r][c].dampened = false;
    }
  }

  if (offBeatActive && cfg.dampeners.length > 0) {
    for (const d of cfg.dampeners) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (Math.hypot(c - d.c, r - d.r) <= d.radius) {
            grid[r][c].dampened = true;
          }
        }
      }
    }
  }

  for (const n of nodes) {
    n.powered = n.isSource;
    n.muted = grid[n.r][n.c].dampened;
  }

  levelState.beamSegments = [];

  const visited = new Set();
  const queue = nodes.filter((n) => n.powered && !n.muted);

  while (queue.length > 0) {
    const node = queue.shift();
    if (visited.has(node.id)) continue;
    visited.add(node.id);

    const dir = DIRS[node.dirIdx];
    let curC = node.c;
    let curR = node.r;

    grid[curR][curC].lit = true;

    const startPt = gridToScreen(curC, curR);
    let endPt = { ...startPt };

    for (let step = 0; step < 12; step++) {
      const nextC = curC + dir.dx;
      const nextR = curR + dir.dy;

      if (nextC < 0 || nextC >= COLS || nextR < 0 || nextR >= ROWS) {
        endPt = {
          x: startPt.x + dir.dx * step * TILE_SIZE + dir.dx * 28,
          y: startPt.y + dir.dy * step * TILE_SIZE + dir.dy * 28
        };
        break;
      }

      const cell = grid[nextR][nextC];
      if (cell.type === 1) {
        endPt = {
          x: gridToScreen(curC, curR).x + dir.dx * 34,
          y: gridToScreen(curC, curR).y + dir.dy * 34
        };
        break;
      }

      curC = nextC;
      curR = nextR;
      endPt = gridToScreen(curC, curR);

      if (cell.dampened) {
        break;
      }

      cell.lit = true;

      const hitNode = nodes.find((other) => other.id !== node.id && other.c === curC && other.r === curR);
      if (hitNode) {
        hitNode.powered = true;
        if (!hitNode.muted && !visited.has(hitNode.id)) {
          queue.push(hitNode);
        }
        break;
      }
    }

    levelState.beamSegments.push({
      x1: startPt.x,
      y1: startPt.y,
      x2: endPt.x,
      y2: endPt.y,
      nodeId: node.id
    });
  }

  grid[cfg.playerStart.r][cfg.playerStart.c].lit = true;
  grid[cfg.exitPos.r][cfg.exitPos.c].lit = true;
}

// --- PLAYER ACTIONS (ROTATE STALK & STEP THROUGH CORRIDORS) ---
function rotatePeriscopeNode(nodeIdx, delta) {
  if (gameState !== STATE.PLAYING || !levelState) return;
  const node = levelState.nodes[nodeIdx];
  if (!node) return;

  if (levelState.resonance <= 0) {
    triggerLose('RESONANCE DEPLETED: Out of mallet-pitch adjustments before reaching the arch!');
    return;
  }

  levelState.selectedNodeIdx = nodeIdx;
  node.dirIdx = (node.dirIdx + delta + DIRS.length) % DIRS.length;
  levelState.resonance -= 1;
  levelState.rotations += 1;
  sfx.playRotate(node.dirIdx);
  recomputePeriscopeNetwork();
}

function tryMovePlayer(dc, dr) {
  if (gameState !== STATE.PLAYING || !levelState) return;
  const { player, grid, cfg } = levelState;
  const nc = player.c + dc;
  const nr = player.r + dr;

  if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return;
  const targetCell = grid[nr][nc];

  if (targetCell.type === 1 || targetCell.crumbled) return;

  if (!targetCell.lit && targetCell.type !== 3) {
    shakeTimer = 0.25;
    sfx.playDampenerPulse();
    return;
  }

  player.c = nc;
  player.r = nr;
  levelState.moves += 1;
  sfx.playStep();

  if (targetCell.type === 2 && targetCell.unstableTimer < 0) {
    targetCell.unstableTimer = 0;
  }

  if (nc === cfg.exitPos.c && nr === cfg.exitPos.r) {
    sfx.playStageClear();
    if (currentLevel < 2) {
      gameState = STATE.LEVEL_CLEAR;
    } else {
      gameState = STATE.VICTORY;
    }
  }
}

function triggerLose(reason) {
  loseReason = reason;
  gameState = STATE.GAME_OVER;
  sfx.playLose();
}

// --- UPDATE LOOP ---
function update(dt) {
  globalTime += dt;
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

  if (gameState !== STATE.PLAYING || !levelState) return;
  levelState.elapsedTime += dt;

  const { cfg, grid, player, sentries } = levelState;

  const targetScreen = gridToScreen(player.c, player.r);
  player.visualX += (targetScreen.x - player.visualX) * Math.min(1, dt * 16);
  player.visualY += (targetScreen.y - player.visualY) * Math.min(1, dt * 16);

  // 1. Update Off-Beat Acoustic Dampeners (Level 2)
  if (cfg.dampenerPeriod > 0) {
    levelState.beatTimer = (levelState.beatTimer + dt) % cfg.dampenerPeriod;
    levelState.offBeatProgress = levelState.beatTimer / cfg.dampenerPeriod;
    const wasActive = levelState.offBeatActive;
    levelState.offBeatActive = levelState.offBeatProgress >= DAMPENER_ACTIVE_THRESHOLD;

    if (levelState.offBeatActive && !wasActive) {
      sfx.playDampenerPulse();
      recomputePeriscopeNetwork();
    } else if (!levelState.offBeatActive && wasActive) {
      recomputePeriscopeNetwork();
    }
  }

  // 2. Update Unstable Floor Tiles (crumble 2.0 seconds after being stepped on)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (cell.type === 2 && cell.unstableTimer >= 0 && !cell.crumbled) {
        cell.unstableTimer += dt;
        if (cell.unstableTimer >= CRUMBLE_DELAY_SECONDS) {
          cell.crumbled = true;
          shakeTimer = 0.35;
          sfx.playCrumble();
          if (player.c === c && player.r === r) {
            triggerLose(`FLOOR COLLAPSE: Unstable resonant plank crumbled ${CRUMBLE_DELAY_SECONDS.toFixed(1)}s after step!`);
            return;
          }
        }
      }
    }
  }

  // 3. Update Patrolling Sentries & Line-of-Sight Collisions
  for (const s of sentries) {
    const distTiles = Math.hypot(s.c2 - s.c1, s.r2 - s.r1) || 1;
    s.t += (s.dir * s.speed * dt) / distTiles;
    if (s.t >= 1) {
      s.t = 1;
      s.dir = -1;
    } else if (s.t <= 0) {
      s.t = 0;
      s.dir = 1;
    }

    s.c = s.c1 + (s.c2 - s.c1) * s.t;
    s.r = s.r1 + (s.r2 - s.r1) * s.t;

    const playerCell = grid[player.r][player.c];
    const distToPlayer = Math.hypot(s.c - player.c, s.r - player.r);

    if (distToPlayer <= 0.72) {
      triggerLose('SPOTTED BY SENTRY: Collided with a patrolling amphitheater sentinel!');
      return;
    }
    if (distToPlayer <= s.visionRange && (!playerCell.lit || playerCell.dampened)) {
      triggerLose('DETECTED IN SHADOW: Off-beat dampener or unlit tile exposed you to a sentry!');
      return;
    }
  }
}

// --- RENDERING ---
function drawBackground() {
  const grad = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 760);
  grad.addColorStop(0, '#2a1b10');
  grad.addColorStop(1, '#120b06');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(218, 155, 78, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 5; i++) {
    ctx.beginPath();
    ctx.arc(W / 2, H + 180, 420 + i * 95, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  }
}

function drawGrid() {
  const { grid, cfg, offBeatActive } = levelState;

  ctx.fillStyle = '#191009';
  ctx.fillRect(GRID_X - 10, GRID_Y - 10, COLS * TILE_SIZE + 20, ROWS * TILE_SIZE + 20);
  ctx.strokeStyle = '#7d5029';
  ctx.lineWidth = 3;
  ctx.strokeRect(GRID_X - 10, GRID_Y - 10, COLS * TILE_SIZE + 20, ROWS * TILE_SIZE + 20);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      const x = GRID_X + c * TILE_SIZE;
      const y = GRID_Y + r * TILE_SIZE;

      if (cell.crumbled) {
        ctx.fillStyle = '#090503';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = '#3a2212';
        ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        continue;
      }

      if (cell.type === 1) {
        ctx.fillStyle = '#472814';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = '#8a542e';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
      } else if (cell.lit && !cell.dampened) {
        ctx.fillStyle = cell.type === 2 ? '#5c4424' : '#3d2c18';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.fillStyle = 'rgba(255, 206, 107, 0.24)';
        ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      } else {
        ctx.fillStyle = '#1f140c';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      }

      if (cell.type === 2 && !cell.crumbled) {
        ctx.strokeStyle = cell.unstableTimer >= 0 ? '#ff6b4a' : '#b8864b';
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        ctx.setLineDash([]);

        if (cell.unstableTimer >= 0) {
          const remain = Math.max(0, CRUMBLE_DELAY_SECONDS - cell.unstableTimer);
          ctx.fillStyle = '#ff5938';
          ctx.font = 'bold 13px Courier New';
          ctx.fillText(`${remain.toFixed(1)}s`, x + 20, y + 42);
        }
      }

      if (cell.type === 3) {
        ctx.fillStyle = 'rgba(104, 240, 178, 0.25)';
        ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.strokeStyle = '#68f0b2';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        ctx.fillStyle = '#68f0b2';
        ctx.font = 'bold 12px Courier New';
        ctx.fillText('EXIT', x + 22, y + 41);
      }

      ctx.strokeStyle = 'rgba(255, 220, 180, 0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    }
  }

  for (const d of cfg.dampeners) {
    const center = gridToScreen(d.c, d.r);
    const radPx = d.radius * TILE_SIZE;

    ctx.beginPath();
    ctx.arc(center.x, center.y, radPx, 0, Math.PI * 2);
    if (offBeatActive) {
      ctx.fillStyle = 'rgba(138, 79, 255, 0.28)';
      ctx.strokeStyle = '#b48aff';
      ctx.lineWidth = 3;
    } else {
      ctx.fillStyle = 'rgba(138, 79, 255, 0.06)';
      ctx.strokeStyle = 'rgba(180, 138, 255, 0.35)';
      ctx.lineWidth = 1.5;
    }
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center.x, center.y, 12, 0, Math.PI * 2);
    ctx.fillStyle = offBeatActive ? '#b48aff' : '#462c7a';
    ctx.fill();
  }
}

function drawPeriscopeBeamsAndNodes() {
  const { beamSegments, nodes, selectedNodeIdx } = levelState;

  for (const seg of beamSegments) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 208, 92, 0.28)';
    ctx.lineWidth = 24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    ctx.strokeStyle = '#ffd56b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
    ctx.restore();
  }

  nodes.forEach((n, idx) => {
    const pos = gridToScreen(n.c, n.r);
    const dir = DIRS[n.dirIdx];
    const isSelected = idx === selectedNodeIdx;

    if (isSelected) {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 29, 0, Math.PI * 2);
      ctx.strokeStyle = '#68f0b2';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 20, 0, Math.PI * 2);
    ctx.fillStyle = n.muted ? '#4a326e' : n.powered ? '#d98a2b' : '#4f3722';
    ctx.fill();
    ctx.strokeStyle = '#ffe2a8';
    ctx.lineWidth = 2;
    ctx.stroke();

    const angle = Math.atan2(dir.dy, dir.dx);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(angle);
    ctx.fillStyle = n.muted ? '#b48aff' : '#fff2cc';
    ctx.fillRect(0, -4, 24, 8);
    ctx.restore();

    ctx.fillStyle = '#fff5e4';
    ctx.font = 'bold 11px Courier New';
    ctx.fillText(n.label, pos.x - 20, pos.y - 25);
  });
}

function drawSentriesAndPlayer() {
  const { sentries, player } = levelState;

  for (const s of sentries) {
    const sx = GRID_X + s.c * TILE_SIZE + TILE_SIZE / 2;
    const sy = GRID_Y + s.r * TILE_SIZE + TILE_SIZE / 2;

    ctx.beginPath();
    ctx.arc(sx, sy, s.visionRange * TILE_SIZE * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 72, 72, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 95, 95, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#d93838';
    ctx.fill();
    ctx.strokeStyle = '#ffb3b3';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Courier New';
    ctx.fillText('SENTRY', sx - 20, sy + 4);
  }

  ctx.beginPath();
  ctx.arc(player.visualX, player.visualY, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#4ad9ff';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#092230';
  ctx.font = 'bold 11px Courier New';
  ctx.fillText('YOU', player.visualX - 10, player.visualY + 4);
}

function drawHUD() {
  ctx.fillStyle = 'rgba(18, 11, 6, 0.92)';
  ctx.fillRect(0, 0, W, 62);
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(W, 62);
  ctx.stroke();

  ctx.fillStyle = '#ffd56b';
  ctx.font = 'bold 17px Courier New';
  const title = levelState ? levelState.cfg.name : 'G1049: MARIMBA PERISCOPE';
  ctx.fillText(title, 24, 26);

  ctx.fillStyle = '#cbb092';
  ctx.font = '12px Courier New';
  ctx.fillText(
    'Click Node / [1-3] Select | [Q/E] or Click Stalk: Rotate | [WASD/Arrows]: Move | [R]: Restart | [M]: Mute',
    24,
    47
  );

  if (levelState) {
    const resRatio = levelState.resonance / levelState.maxResonance;
    ctx.fillStyle = '#ffd56b';
    ctx.font = 'bold 13px Courier New';
    ctx.fillText(`MALLET RESONANCE: ${levelState.resonance}/${levelState.maxResonance}`, 760, 25);

    ctx.fillStyle = '#2b1b0e';
    ctx.fillRect(760, 33, 220, 15);
    ctx.fillStyle = resRatio > 0.35 ? '#68f0b2' : '#ff5938';
    ctx.fillRect(760, 33, 220 * resRatio, 15);
    ctx.strokeStyle = '#8a5a32';
    ctx.strokeRect(760, 33, 220, 15);

    ctx.fillStyle = levelState.offBeatActive ? '#b48aff' : '#cbb092';
    ctx.font = 'bold 13px Courier New';
    const beatLabel =
      levelState.cfg.dampenerPeriod > 0
        ? levelState.offBeatActive
          ? 'DAMPENER: ACTIVE!'
          : 'DAMPENER: OFF-BEAT'
        : 'DAMPENER: INACTIVE';
    ctx.fillText(beatLabel, 1020, 25);

    ctx.fillStyle = '#2b1b0e';
    ctx.fillRect(1020, 33, 220, 15);
    if (levelState.cfg.dampenerPeriod > 0) {
      ctx.fillStyle = levelState.offBeatActive ? '#b48aff' : '#e09f3e';
      ctx.fillRect(1020, 33, 220 * levelState.offBeatProgress, 15);
    }
    ctx.strokeStyle = '#8a5a32';
    ctx.strokeRect(1020, 33, 220, 15);

    ctx.fillStyle = '#cbb092';
    ctx.font = '12px Courier New';
    ctx.fillText(
      `TIME ${formatElapsedTime(levelState.elapsedTime)}  MOVES ${levelState.moves}  ROTATIONS ${levelState.rotations}`,
      520,
      47
    );
  }

  ctx.fillStyle = 'rgba(18, 11, 6, 0.88)';
  ctx.fillRect(0, H - 44, W, 44);
  ctx.fillStyle = '#d9bfa3';
  ctx.font = '13px Courier New';
  ctx.fillText(
    'GOAL: Align periscope beams to light a safe path to EXIT. Dashed tiles crumble 2.0s after stepping on them!',
    215,
    H - 17
  );
  ctx.fillStyle = '#7f6a55';
  ctx.fillText(`v${GAME_VERSION}`, W - 55, H - 17);
}

function drawModal(title, lines, prompt, accent = '#ffd56b') {
  ctx.fillStyle = 'rgba(10, 6, 3, 0.84)';
  ctx.fillRect(0, 0, W, H);

  const bw = 760;
  const bh = 340;
  const bx = (W - bw) / 2;
  const by = (H - bh) / 2;

  ctx.fillStyle = '#1f140c';
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(bx, by, bw, bh);

  ctx.fillStyle = accent;
  ctx.font = 'bold 28px Courier New';
  ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, by + 56);

  ctx.fillStyle = '#f2e2ce';
  ctx.font = '15px Courier New';
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, by + 110 + i * 28);
  });

  const pulse = 0.55 + 0.45 * Math.sin(globalTime * 5);
  ctx.fillStyle = `rgba(104, 240, 178, ${pulse.toFixed(2)})`;
  ctx.font = 'bold 18px Courier New';
  ctx.fillText(prompt, W / 2, by + bh - 40);
  ctx.textAlign = 'left';
}

function render() {
  ctx.save();
  if (shakeTimer > 0) {
    ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  }

  drawBackground();
  drawGrid();
  drawPeriscopeBeamsAndNodes();
  drawSentriesAndPlayer();
  drawHUD();

  if (gameState === STATE.MENU) {
    drawModal(
      'G1049: MARIMBA PERISCOPE',
      [
        'Rotate mallet-pitch periscope networks inside percussion amphitheaters.',
        'Illuminate safe corridors past patrolling sentries using limited resonance.',
        'Stage 1: Two-Node Intro  |  Stage 2: 2.0s Crumbling Tiles & Off-Beat Dampeners',
        'Click any Periscope Node (or press Q/E) to rotate; WASD/Arrows to walk.'
      ],
      '[ CLICK OR PRESS SPACE TO START STAGE 1 ]',
      '#ffd56b'
    );
  } else if (gameState === STATE.LEVEL_CLEAR) {
    drawModal(
      'STAGE 01 HARMONIZED',
      [
        'You navigated the two-node periscope corridor safely to the Resonance Arch!',
        'Stage 02 introduces a 3-node periscope network, unstable floor planks',
        '(which crumble 2.0 seconds after step), and off-beat acoustic dampeners.',
        `Stage result: ${levelState.moves} moves, ${levelState.rotations} rotations`
      ],
      '[ CLICK OR PRESS SPACE FOR STAGE 02 FINALE ]',
      '#68f0b2'
    );
  } else if (gameState === STATE.GAME_OVER) {
    drawModal(
      'PERFORMANCE INTERRUPTED',
      [
        loseReason,
        'Time your periscope rotations between off-beat dampener pulses and keep moving!'
      ],
      '[ CLICK OR PRESS R / SPACE FOR INSTANT RESTART ]',
      '#ff5938'
    );
  } else if (gameState === STATE.VICTORY) {
    drawModal(
      'ENCORE COMPLETE // AMPHITHEATER MASTERED',
      [
        'Both percussion amphitheater stages cleared!',
        'Your mallet-pitch periscope timing outmaneuvered every sentry and dampener.',
        `Final stage: ${formatElapsedTime(levelState.elapsedTime)}, ${levelState.moves} moves, ${levelState.rotations} rotations`
      ],
      '[ CLICK OR PRESS R / SPACE TO PLAY AGAIN ]',
      '#68f0b2'
    );
  }

  ctx.restore();
}

// --- MAIN LOOP ---
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    lastTime = performance.now();
  }
});

// --- INPUT HANDLING ---
window.addEventListener('keydown', (e) => {
  sfx.init();

  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }

  if (e.code === 'KeyM') {
    sfx.toggleMute();
  }

  if (e.code === 'KeyR') {
    initLevel(currentLevel);
    gameState = STATE.PLAYING;
    return;
  }

  if (e.code === 'Space' || e.code === 'Enter') {
    if (gameState === STATE.MENU) {
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      initLevel(1);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.LEVEL_CLEAR) {
      initLevel(2);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.GAME_OVER) {
      initLevel(currentLevel);
      gameState = STATE.PLAYING;
      return;
    } else if (gameState === STATE.VICTORY) {
      initLevel(1);
      gameState = STATE.PLAYING;
      return;
    }
  }

  if (gameState !== STATE.PLAYING || !levelState) return;

  if (e.code === 'Digit1') levelState.selectedNodeIdx = 0;
  if (e.code === 'Digit2' && levelState.nodes.length > 1) levelState.selectedNodeIdx = 1;
  if (e.code === 'Digit3' && levelState.nodes.length > 2) levelState.selectedNodeIdx = 2;

  if (e.code === 'KeyQ') rotatePeriscopeNode(levelState.selectedNodeIdx, -1);
  if (e.code === 'KeyE') rotatePeriscopeNode(levelState.selectedNodeIdx, 1);

  if (e.code === 'ArrowUp' || e.code === 'KeyW') tryMovePlayer(0, -1);
  if (e.code === 'ArrowDown' || e.code === 'KeyS') tryMovePlayer(0, 1);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') tryMovePlayer(-1, 0);
  if (e.code === 'ArrowRight' || e.code === 'KeyD') tryMovePlayer(1, 0);
});

canvas.addEventListener('mousedown', (e) => {
  sfx.init();

  if (gameState === STATE.MENU) {
    initLevel(1);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.LEVEL_CLEAR) {
    initLevel(2);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.GAME_OVER) {
    initLevel(currentLevel);
    gameState = STATE.PLAYING;
    return;
  } else if (gameState === STATE.VICTORY) {
    initLevel(1);
    gameState = STATE.PLAYING;
    return;
  }

  if (gameState !== STATE.PLAYING || !levelState) return;

  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);

  for (let i = 0; i < levelState.nodes.length; i++) {
    const n = levelState.nodes[i];
    const pos = gridToScreen(n.c, n.r);
    if (Math.hypot(mx - pos.x, my - pos.y) <= 34) {
      rotatePeriscopeNode(i, 1);
      return;
    }
  }

  const clickedC = Math.floor((mx - GRID_X) / TILE_SIZE);
  const clickedR = Math.floor((my - GRID_Y) / TILE_SIZE);
  const dc = clickedC - levelState.player.c;
  const dr = clickedR - levelState.player.r;
  if (Math.abs(dc) + Math.abs(dr) === 1) {
    tryMovePlayer(dc, dr);
  }
});

initLevel(1);
requestAnimationFrame(loop);
