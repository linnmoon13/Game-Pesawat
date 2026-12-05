(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

  const W = canvas.width;
  const H = canvas.height;
  const STORAGE_KEY = 'sky_vanguard_highscore_v1';

  // Cached background gradients to avoid per-frame allocations
  const bgGradEarly = ctx.createLinearGradient(0, 0, 0, H);
  bgGradEarly.addColorStop(0, '#18181b');
  bgGradEarly.addColorStop(1, '#09090b');

  const bgGradDeep = ctx.createLinearGradient(0, 0, 0, H);
  bgGradDeep.addColorStop(0, '#09090b');
  bgGradDeep.addColorStop(1, '#050507');

  // DOM Elements
  const hud = document.getElementById('hud');
  const statusBar = document.getElementById('statusBar');
  const bossHud = document.getElementById('bossHud');
  const bossNameEl = document.getElementById('bossName');
  const bossHpFill = document.getElementById('bossHpFill');

  const startScreen = document.getElementById('startScreen');
  const pauseScreen = document.getElementById('pauseScreen');
  const gameOverScreen = document.getElementById('gameOverScreen');

  const scoreVal = document.getElementById('scoreVal');
  const waveVal = document.getElementById('waveVal');
  const comboPill = document.getElementById('comboPill');
  const comboVal = document.getElementById('comboVal');
  const hpFill = document.getElementById('hpFill');
  const weaponLvVal = document.getElementById('weaponLvVal');
  const bombVal = document.getElementById('bombVal');

  const startHighScore = document.getElementById('startHighScore');
  const finalScore = document.getElementById('finalScore');
  const finalHighScore = document.getElementById('finalHighScore');
  const finalWave = document.getElementById('finalWave');
  const finalKills = document.getElementById('finalKills');
  const newRecordBadge = document.getElementById('newRecordBadge');

  const autoFireBtn = document.getElementById('autoFireBtn');
  const autoFireIcon = document.getElementById('autoFireIcon');
  const soundBtn = document.getElementById('soundBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const bombBtn = document.getElementById('bombBtn');

  // Plane configurations
  const PLANES = {
    falcon: {
      name: 'F-22 Falcon',
      speed: 350,
      maxHp: 100,
      fireDelay: 0.14,
      primary: '#60a5fa',
      secondary: '#1d4ed8',
      cockpit: '#dbeafe',
      thruster: '#93c5fd',
    },
    viper: {
      name: 'X-9 Viper',
      speed: 420,
      maxHp: 80,
      fireDelay: 0.1,
      primary: '#fbbf24',
      secondary: '#dc2626',
      cockpit: '#fef3c7',
      thruster: '#f59e0b',
    },
    titan: {
      name: 'A-10 Titan',
      speed: 290,
      maxHp: 140,
      fireDelay: 0.17,
      primary: '#34d399',
      secondary: '#047857',
      cockpit: '#d1fae5',
      thruster: '#6ee7b7',
    },
  };

  // Procedural Web Audio Synthesizer
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    playTone(freq, endFreq, duration, type = 'sine', volume = 0.08) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    shoot() {
      this.playTone(760, 220, 0.08, 'triangle', 0.05);
    }

    hit() {
      this.playTone(180, 70, 0.09, 'sawtooth', 0.07);
    }

    explosion(big = false) {
      this.playTone(big ? 140 : 210, 30, big ? 0.45 : 0.22, 'sawtooth', big ? 0.14 : 0.09);
    }

    powerup() {
      this.playTone(520, 980, 0.18, 'sine', 0.09);
    }

    bomb() {
      this.playTone(110, 28, 0.65, 'sawtooth', 0.18);
    }

    bossWarn() {
      this.playTone(320, 180, 0.35, 'square', 0.07);
    }
  }

  const sfx = new SoundFX();

  // Game State
  let selectedPlane = 'falcon';
  let highScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  startHighScore.textContent = highScore.toLocaleString('id-ID');

  const state = {
    mode: 'menu', // menu | playing | paused | gameover
    score: 0,
    wave: 1,
    kills: 0,
    combo: 1,
    comboTimer: 0,
    autoFire: true,
    shakeTime: 0,
    shakeMag: 0,
    waveTimer: 0,
    waveKillsNeeded: 10,
    waveKills: 0,
    spawnTimer: 0,
    bannerText: '',
    bannerTimer: 0,
    shockwave: null,
  };

  const keys = {};
  const pointer = { active: false, isTouch: false, x: W / 2, y: H - 120, lastX: 0, lastY: 0 };

  let player = null;
  let bullets = [];
  let enemyBullets = [];
  let enemies = [];
  let powerups = [];
  let particles = [];
  let floatingTexts = [];
  let boss = null;

  // Parallax stars & clouds
  const stars = Array.from({ length: 75 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.8 + 0.5,
    speed: Math.random() * 55 + 25,
    alpha: Math.random() * 0.65 + 0.25,
  }));

  const clouds = Array.from({ length: 12 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 55 + 35,
    speed: Math.random() * 30 + 20,
    alpha: Math.random() * 0.06 + 0.03,
  }));

  function createPlayer() {
    const cfg = PLANES[selectedPlane];
    return {
      x: W / 2,
      y: H - 110,
      vx: 0,
      w: 44,
      h: 48,
      speed: cfg.speed,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      weaponLv: 1,
      bombs: 2,
      shieldTimer: 0,
      invulnTimer: 0,
      fireTimer: 0,
      fireDelay: cfg.fireDelay,
      tilt: 0,
      cfg,
    };
  }

  function resetGame() {
    sfx.init();
    player = createPlayer();
    bullets = [];
    enemyBullets = [];
    enemies = [];
    powerups = [];
    particles = [];
    floatingTexts = [];
    boss = null;

    state.mode = 'playing';
    state.score = 0;
    state.wave = 1;
    state.kills = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.shakeTime = 0;
    state.waveKills = 0;
    state.waveKillsNeeded = 10;
    state.spawnTimer = 0.6;
    state.shockwave = null;
    showBanner('WAVE 1 — MULAI!', 2.0);

    startScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    bossHud.classList.add('hidden');
    hud.classList.remove('hidden');
    statusBar.classList.remove('hidden');
    updateHud();
  }

  function showBanner(text, duration = 2.0) {
    state.bannerText = text;
    state.bannerTimer = duration;
  }

  function addShake(mag, time = 0.2) {
    state.shakeMag = Math.max(state.shakeMag, mag);
    state.shakeTime = Math.max(state.shakeTime, time);
  }

  function spawnParticles(x, y, color, count = 14, speed = 170, size = 3.5) {
    const room = 150 - particles.length;
    if (room <= 0) return;
    const total = Math.min(count, room);
    for (let i = 0; i < total; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color,
        size: size * (0.6 + Math.random() * 0.8),
      });
    }
  }

  function addFloatingText(x, y, text, color = '#fff') {
    floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function updateHud() {
    if (!player) return;
    scoreVal.textContent = state.score.toLocaleString('id-ID');
    waveVal.textContent = state.wave;
    weaponLvVal.textContent = player.weaponLv;
    bombVal.textContent = player.bombs;

    const hpPct = Math.max(0, (player.hp / player.maxHp) * 100);
    hpFill.style.width = `${hpPct}%`;
    if (hpPct > 50) {
      hpFill.style.background = 'linear-gradient(90deg, #a1a1aa, #ffffff)';
    } else if (hpPct > 25) {
      hpFill.style.background = 'linear-gradient(90deg, #71717a, #d4d4d8)';
    } else {
      hpFill.style.background = 'linear-gradient(90deg, #3f3f46, #a1a1aa)';
    }

    if (state.combo > 1) {
      comboPill.classList.remove('hidden');
      comboVal.textContent = `x${state.combo}`;
    } else {
      comboPill.classList.add('hidden');
    }

    if (boss) {
      bossHud.classList.remove('hidden');
      bossNameEl.textContent = boss.name;
      bossHpFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      bossHud.classList.add('hidden');
    }
  }

  function firePlayerWeapons() {
    const p = player;
    const lv = p.weaponLv;
    const color = p.cfg.primary;
    sfx.shoot();

    const addBullet = (ox, oy, vx, vy, dmg = 18, r = 4.5, col = color) => {
      bullets.push({ x: p.x + ox, y: p.y + oy, vx, vy, dmg, r, color: col });
    };

    if (lv === 1) {
      addBullet(0, -24, 0, -680, 20, 4.5);
    } else if (lv === 2) {
      addBullet(-12, -18, 0, -700, 17, 4.5);
      addBullet(12, -18, 0, -700, 17, 4.5);
    } else if (lv === 3) {
      addBullet(0, -24, 0, -720, 18, 5);
      addBullet(-14, -14, -90, -680, 15, 4);
      addBullet(14, -14, 90, -680, 15, 4);
    } else {
      addBullet(-8, -24, 0, -750, 18, 5);
      addBullet(8, -24, 0, -750, 18, 5);
      addBullet(-20, -10, -140, -660, 14, 4, '#d4d4d8');
      addBullet(20, -10, 140, -660, 14, 4, '#d4d4d8');
    }
  }

  function triggerBomb() {
    if (state.mode !== 'playing' || !player || player.bombs <= 0) return;
    player.bombs -= 1;
    sfx.bomb();
    addShake(12, 0.45);
    enemyBullets = [];
    state.shockwave = { x: player.x, y: player.y, r: 10, maxR: Math.max(W, H) * 0.95 };

    enemies.forEach((e) => {
      e.hp -= 120;
      spawnParticles(e.x, e.y, '#e4e4e7', 10, 180);
    });
    if (boss) {
      boss.hp -= 160;
      spawnParticles(boss.x, boss.y, '#e4e4e7', 18, 220);
    }
    addFloatingText(player.x, player.y - 40, 'NOVA BOMB!', '#ffffff');
    updateHud();
  }

  function spawnEnemy() {
    const roll = Math.random();
    const waveScale = 1 + (state.wave - 1) * 0.14;
    let type = 'scout';
    if (state.wave >= 2 && roll > 0.55 && roll <= 0.8) type = 'shooter';
    else if (state.wave >= 3 && roll > 0.8 && roll <= 0.93) type = 'charger';
    else if (state.wave >= 4 && roll > 0.93) type = 'bomber';

    const specs = {
      scout: { w: 34, h: 34, hp: 28 * waveScale, speed: 155 + state.wave * 6, score: 60, color: '#f43f5e' },
      shooter: { w: 38, h: 38, hp: 46 * waveScale, speed: 110 + state.wave * 4, score: 110, color: '#f97316' },
      charger: { w: 32, h: 40, hp: 36 * waveScale, speed: 220 + state.wave * 7, score: 130, color: '#a855f7' },
      bomber: { w: 54, h: 48, hp: 110 * waveScale, speed: 75 + state.wave * 3, score: 220, color: '#dc2626' },
    };

    const s = specs[type];
    enemies.push({
      type,
      x: 40 + Math.random() * (W - 80),
      y: -45,
      w: s.w,
      h: s.h,
      hp: s.hp,
      maxHp: s.hp,
      speed: s.speed,
      score: s.score,
      color: s.color,
      phase: Math.random() * Math.PI * 2,
      fireTimer: 0.7 + Math.random() * 1.1,
    });
  }

  function spawnBoss() {
    sfx.bossWarn();
    const level = Math.floor(state.wave / 5);
    const maxHp = 850 + level * 450;
    boss = {
      name: `SKY DREADNOUGHT MK-${level}`,
      x: W / 2,
      y: -90,
      targetY: 115,
      w: 150,
      h: 90,
      hp: maxHp,
      maxHp,
      dir: 1,
      speed: 95 + level * 15,
      fireTimer: 1.0,
      pattern: 0,
      score: 1200 * level,
    };
    showBanner(`PERINGATAN: ${boss.name}!`, 2.6);
    updateHud();
  }

  function maybeDropPowerup(x, y, force = false) {
    if (!force && Math.random() > 0.18) return;
    const roll = Math.random();
    let kind = 'weapon';
    if (roll < 0.36) kind = 'weapon';
    else if (roll < 0.64) kind = 'heal';
    else if (roll < 0.85) kind = 'shield';
    else kind = 'bomb';

    powerups.push({
      x,
      y,
      kind,
      vy: 105,
      r: 15,
      bob: Math.random() * Math.PI * 2,
    });
  }

  function applyPowerup(pu) {
    sfx.powerup();
    if (pu.kind === 'weapon') {
      if (player.weaponLv < 4) {
        player.weaponLv += 1;
        addFloatingText(player.x, player.y - 30, `SENJATA LV.${player.weaponLv}!`, '#ffffff');
      } else {
        state.score += 300;
        addFloatingText(player.x, player.y - 30, '+300 MAX WEAPON', '#d4d4d8');
      }
    } else if (pu.kind === 'heal') {
      player.hp = Math.min(player.maxHp, player.hp + 30);
      addFloatingText(player.x, player.y - 30, '+30 HP', '#e4e4e7');
    } else if (pu.kind === 'shield') {
      player.shieldTimer = 7.0;
      addFloatingText(player.x, player.y - 30, 'PERISAI AKTIF!', '#ffffff');
    } else if (pu.kind === 'bomb') {
      player.bombs = Math.min(5, player.bombs + 1);
      addFloatingText(player.x, player.y - 30, '+1 NOVA BOMB', '#ffffff');
    }
    updateHud();
  }

  function damagePlayer(amount) {
    if (!player || player.invulnTimer > 0) return;
    if (player.shieldTimer > 0) {
      player.shieldTimer = 0;
      player.invulnTimer = 0.8;
      sfx.hit();
      addShake(6, 0.2);
      spawnParticles(player.x, player.y, '#ffffff', 18, 200);
      addFloatingText(player.x, player.y - 25, 'PERISAI PECAH!', '#e4e4e7');
      return;
    }

    player.hp -= amount;
    player.invulnTimer = 0.9;
    state.combo = 1;
    state.comboTimer = 0;
    sfx.hit();
    addShake(9, 0.25);
    spawnParticles(player.x, player.y, '#d4d4d8', 16, 180);

    if (player.hp <= 0) {
      player.hp = 0;
      endGame();
    }
    updateHud();
  }

  function endGame() {
    state.mode = 'gameover';
    sfx.explosion(true);
    spawnParticles(player.x, player.y, '#ffffff', 36, 260, 5);
    hud.classList.add('hidden');
    statusBar.classList.add('hidden');
    bossHud.classList.add('hidden');

    const isNewRecord = state.score > highScore;
    if (isNewRecord) {
      highScore = state.score;
      localStorage.setItem(STORAGE_KEY, String(highScore));
      startHighScore.textContent = highScore.toLocaleString('id-ID');
    }

    finalScore.textContent = state.score.toLocaleString('id-ID');
    finalHighScore.textContent = highScore.toLocaleString('id-ID');
    finalWave.textContent = state.wave;
    finalKills.textContent = state.kills;
    newRecordBadge.classList.toggle('hidden', !isNewRecord);
    gameOverScreen.classList.remove('hidden');
  }

  function registerKill(x, y, baseScore, color, isBoss = false) {
    state.kills += 1;
    state.waveKills += 1;
    state.combo = Math.min(8, state.combo + 1);
    state.comboTimer = 2.6;

    const gained = baseScore * state.combo;
    state.score += gained;
    sfx.explosion(isBoss);
    spawnParticles(x, y, color, isBoss ? 48 : 16, isBoss ? 270 : 170, isBoss ? 5 : 3.5);
    addFloatingText(x, y, `+${gained}`, state.combo >= 4 ? '#ffffff' : '#d4d4d8');

    if (isBoss) {
      addShake(14, 0.5);
      maybeDropPowerup(x - 20, y, true);
      maybeDropPowerup(x + 20, y, true);
      boss = null;
      advanceWave();
    } else {
      maybeDropPowerup(x, y, false);
      if (!boss && state.waveKills >= state.waveKillsNeeded) {
        advanceWave();
      }
    }
    updateHud();
  }

  function advanceWave() {
    state.wave += 1;
    state.waveKills = 0;
    state.waveKillsNeeded = 10 + state.wave * 3;

    if (state.wave % 5 === 0) {
      spawnBoss();
    } else {
      showBanner(`WAVE ${state.wave}`, 1.8);
    }
  }

  // Update Loop
  function update(dt) {
    // Always animate background stars/clouds
    stars.forEach((s) => {
      s.y += s.speed * dt;
      if (s.y > H) {
        s.y = -4;
        s.x = Math.random() * W;
      }
    });
    clouds.forEach((c) => {
      c.y += c.speed * dt;
      if (c.y - c.r > H) {
        c.y = -c.r;
        c.x = Math.random() * W;
      }
    });

    if (state.mode !== 'playing') return;

    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 1;
        updateHud();
      }
    }

    // Shockwave expansion
    if (state.shockwave) {
      state.shockwave.r += 950 * dt;
      if (state.shockwave.r >= state.shockwave.maxR) {
        state.shockwave = null;
      }
    }

    // Player movement
    let dx = 0;
    let dy = 0;
    if (keys['ArrowLeft'] || keys['KeyA']) dx -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) dx += 1;
    if (keys['ArrowUp'] || keys['KeyW']) dy -= 1;
    if (keys['ArrowDown'] || keys['KeyS']) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
      player.x += dx * player.speed * dt;
      player.y += dy * player.speed * dt;
      player.tilt += (dx * 0.25 - player.tilt) * Math.min(1, dt * 12);
    } else if (pointer.active && !pointer.isTouch) {
      const diffX = pointer.x - player.x;
      const diffY = pointer.y - player.y;
      player.x += diffX * Math.min(1, dt * 14);
      player.y += diffY * Math.min(1, dt * 14);
      player.tilt += (Math.max(-0.25, Math.min(0.25, diffX * 0.01)) - player.tilt) * Math.min(1, dt * 12);
    } else {
      player.tilt += (0 - player.tilt) * Math.min(1, dt * 10);
    }

    player.x = Math.max(26, Math.min(W - 26, player.x));
    player.y = Math.max(40, Math.min(H - 50, player.y));

    if (player.shieldTimer > 0) player.shieldTimer = Math.max(0, player.shieldTimer - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

    // Thruster exhaust particles
    if (particles.length < 150 && Math.random() < 0.75) {
      particles.push({
        x: player.x + (Math.random() - 0.5) * 8,
        y: player.y + 22,
        vx: (Math.random() - 0.5) * 24,
        vy: 130 + Math.random() * 60,
        life: 0.22,
        maxLife: 0.22,
        color: player.cfg.thruster,
        size: 3.2,
      });
    }

    // Firing
    player.fireTimer -= dt;
    if ((state.autoFire || keys['Space'] || pointer.active) && player.fireTimer <= 0) {
      firePlayerWeapons();
      player.fireTimer = player.fireDelay;
    }

    // Spawning enemies (only when no boss)
    if (!boss) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnEnemy();
        const minDelay = Math.max(0.32, 1.05 - state.wave * 0.06);
        state.spawnTimer = minDelay + Math.random() * 0.45;
      }
    }

    // Update Player Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -20 || b.x < -20 || b.x > W + 20) {
        bullets.splice(i, 1);
      }
    }

    // Update Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.phase += dt * 3;
      if (e.type === 'scout') {
        e.y += e.speed * dt;
        e.x += Math.sin(e.phase) * 75 * dt;
      } else if (e.type === 'charger') {
        e.y += e.speed * dt;
        const steer = Math.sign(player.x - e.x);
        e.x += steer * 85 * dt;
      } else {
        e.y += e.speed * dt;
      }

      e.x = Math.max(24, Math.min(W - 24, e.x));

      // Enemy shooting
      if (e.type === 'shooter' || e.type === 'bomber') {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && e.y > 20 && e.y < H - 180) {
          if (e.type === 'shooter') {
            const ang = Math.atan2(player.y - e.y, player.x - e.x);
            enemyBullets.push({
              x: e.x,
              y: e.y + 14,
              vx: Math.cos(ang) * 260,
              vy: Math.sin(ang) * 260,
              r: 5,
              color: '#e4e4e7',
            });
            e.fireTimer = 1.45;
          } else {
            for (const spread of [-0.28, 0, 0.28]) {
              const ang = Math.PI / 2 + spread;
              enemyBullets.push({
                x: e.x,
                y: e.y + 18,
                vx: Math.cos(ang) * 230,
                vy: Math.sin(ang) * 230,
                r: 6,
                color: '#d4d4d8',
              });
            }
            e.fireTimer = 1.75;
          }
        }
      }

      // Bullet collision
      let destroyed = false;
      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.abs(b.x - e.x) < e.w * 0.55 && Math.abs(b.y - e.y) < e.h * 0.55) {
          e.hp -= b.dmg;
          bullets.splice(j, 1);
          spawnParticles(b.x, b.y, '#ffffff', 3, 90, 2);
          if (e.hp <= 0) {
            registerKill(e.x, e.y, e.score, e.color, false);
            enemies.splice(i, 1);
            destroyed = true;
            break;
          }
        }
      }
      if (destroyed) continue;

      // Player collision
      if (Math.hypot(e.x - player.x, e.y - player.y) < (e.w + player.w) * 0.36) {
        damagePlayer(25);
        enemies.splice(i, 1);
        spawnParticles(e.x, e.y, e.color, 12, 160);
        continue;
      }

      if (e.y > H + 50) {
        enemies.splice(i, 1);
      }
    }

    // Update Boss
    if (boss) {
      if (boss.y < boss.targetY) {
        boss.y += 90 * dt;
      } else {
        boss.x += boss.dir * boss.speed * dt;
        if (boss.x > W - 95) boss.dir = -1;
        if (boss.x < 95) boss.dir = 1;

        boss.fireTimer -= dt;
        if (boss.fireTimer <= 0) {
          boss.pattern = (boss.pattern + 1) % 3;
          if (boss.pattern === 0) {
            // 5-way fan
            for (let k = -2; k <= 2; k++) {
              const ang = Math.PI / 2 + k * 0.22;
              enemyBullets.push({
                x: boss.x,
                y: boss.y + 32,
                vx: Math.cos(ang) * 260,
                vy: Math.sin(ang) * 260,
                r: 6,
                color: '#ffffff',
              });
            }
          } else if (boss.pattern === 1) {
            // Twin aimed burst
            for (const ox of [-42, 42]) {
              const ang = Math.atan2(player.y - boss.y, player.x - (boss.x + ox));
              enemyBullets.push({
                x: boss.x + ox,
                y: boss.y + 24,
                vx: Math.cos(ang) * 310,
                vy: Math.sin(ang) * 310,
                r: 6,
                color: '#e4e4e7',
              });
            }
          } else {
            // Wide curtain
            for (let k = -3; k <= 3; k++) {
              enemyBullets.push({
                x: boss.x + k * 18,
                y: boss.y + 30,
                vx: k * 24,
                vy: 230,
                r: 5.5,
                color: '#a1a1aa',
              });
            }
          }
          boss.fireTimer = 0.95;
        }
      }

      // Bullets vs Boss
      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.abs(b.x - boss.x) < boss.w * 0.5 && Math.abs(b.y - boss.y) < boss.h * 0.5) {
          boss.hp -= b.dmg;
          bullets.splice(j, 1);
          spawnParticles(b.x, b.y, '#e4e4e7', 4, 110, 2.2);
          updateHud();
          if (boss.hp <= 0) {
            registerKill(boss.x, boss.y, boss.score, '#ffffff', true);
            break;
          }
        }
      }
    }

    // Update Enemy Bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (Math.hypot(eb.x - player.x, eb.y - player.y) < eb.r + 14) {
        enemyBullets.splice(i, 1);
        damagePlayer(16);
        continue;
      }
      if (eb.y > H + 20 || eb.y < -20 || eb.x < -20 || eb.x > W + 20) {
        enemyBullets.splice(i, 1);
      }
    }

    // Update Powerups
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      pu.y += pu.vy * dt;
      pu.bob += dt * 5;
      if (Math.hypot(pu.x - player.x, pu.y - player.y) < pu.r + 22) {
        applyPowerup(pu);
        powerups.splice(i, 1);
        continue;
      }
      if (pu.y > H + 30) powerups.splice(i, 1);
    }

    // Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    // Update Floating Texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  // Drawing Helpers
  function drawBackground() {
    const waveDim = Math.min(1, (state.wave - 1) * 0.1);
    ctx.fillStyle = waveDim > 0.5 ? bgGradDeep : bgGradEarly;
    ctx.fillRect(0, 0, W, H);

    // Subtle atmospheric clouds
    clouds.forEach((c) => {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${c.alpha * 0.7})`;
      ctx.fill();
    });

    // Stars
    stars.forEach((s) => {
      ctx.fillStyle = `rgba(255, 255, 255, ${s.alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawPlayer() {
    if (!player) return;
    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0) return;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);

    const { primary, secondary, cockpit } = player.cfg;

    // Main fuselage & wings
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(0, -25);
    ctx.lineTo(22, 14);
    ctx.lineTo(8, 12);
    ctx.lineTo(5, 22);
    ctx.lineTo(-5, 22);
    ctx.lineTo(-8, 12);
    ctx.lineTo(-22, 14);
    ctx.closePath();
    ctx.fill();

    // Inner hull highlight
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, -25);
    ctx.lineTo(10, 6);
    ctx.lineTo(0, 16);
    ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.fill();

    // Cockpit
    ctx.fillStyle = cockpit;
    ctx.beginPath();
    ctx.ellipse(0, -5, 4, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shield bubble
    if (player.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;

    if (e.type === 'bomber') {
      ctx.beginPath();
      ctx.moveTo(0, 24);
      ctx.lineTo(27, -8);
      ctx.lineTo(12, -20);
      ctx.lineTo(-12, -20);
      ctx.lineTo(-27, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, e.h * 0.5);
      ctx.lineTo(e.w * 0.5, -e.h * 0.35);
      ctx.lineTo(0, -e.h * 0.15);
      ctx.lineTo(-e.w * 0.5, -e.h * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(0, 2, e.type === 'bomber' ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBoss() {
    if (!boss) return;
    ctx.save();
    ctx.translate(boss.x, boss.y);

    ctx.fillStyle = '#991b1b';
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(74, 4);
    ctx.lineTo(54, -36);
    ctx.lineTo(18, -26);
    ctx.lineTo(0, -44);
    ctx.lineTo(-18, -26);
    ctx.lineTo(-54, -36);
    ctx.lineTo(-74, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.lineTo(26, -12);
    ctx.lineTo(-26, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, 4, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawPowerup(pu) {
    const colors = {
      weapon: '#ffffff',
      heal: '#e4e4e7',
      shield: '#d4d4d8',
      bomb: '#ffffff',
    };
    const labels = {
      weapon: 'W',
      heal: '+',
      shield: 'S',
      bomb: 'B',
    };
    const col = colors[pu.kind];
    const y = pu.y + Math.sin(pu.bob) * 4;

    ctx.save();
    ctx.translate(pu.x, y);
    ctx.fillStyle = 'rgba(18, 18, 22, 0.92)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, pu.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = 'bold 14px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[pu.kind], 0, 1);
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.shakeTime > 0) {
      const sx = (Math.random() - 0.5) * state.shakeMag;
      const sy = (Math.random() - 0.5) * state.shakeMag;
      ctx.translate(sx, sy);
    }

    drawBackground();

    if (state.mode === 'playing' || state.mode === 'paused') {
      // Powerups
      powerups.forEach(drawPowerup);

      // Player Bullets
      for (let i = 0; i < bullets.length; i++) {
        const b = bullets[i];
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.roundRect(b.x - b.r * 0.6, b.y - b.r * 1.8, b.r * 1.2, b.r * 3.6, 4);
        ctx.fill();
      }

      // Enemy Bullets
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < enemyBullets.length; i++) {
        const eb = enemyBullets[i];
        ctx.fillStyle = eb.color;
        ctx.beginPath();
        ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Enemies & Boss
      enemies.forEach(drawEnemy);
      drawBoss();
      drawPlayer();

      // Shockwave
      if (state.shockwave) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(state.shockwave.x, state.shockwave.y, state.shockwave.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Particles
    particles.forEach((pt) => {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Floating Texts
    floatingTexts.forEach((ft) => {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 13px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    // Wave Banner
    if (state.bannerTimer > 0 && state.mode === 'playing') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.bannerTimer);
      ctx.font = '900 22px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeText(state.bannerText, W / 2, H * 0.38);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(state.bannerText, W / 2, H * 0.38);
      ctx.restore();
    }

    ctx.restore();
  }

  // Main Animation Loop (90 FPS fixed-timestep physics + frame pacing)
  const FIXED_STEP = 1 / 90;
  const MIN_FRAME_MS = 1000 / 98; // Paces 120Hz/144Hz near 90 FPS without skipping 90Hz vsync
  let lastTime = performance.now();
  let lastRenderTime = lastTime;
  let accumulator = 0;

  function loop(now) {
    requestAnimationFrame(loop);

    const elapsedMs = now - lastRenderTime;
    if (elapsedMs < MIN_FRAME_MS) return;
    lastRenderTime = now;

    const frameDt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += frameDt;

    while (accumulator >= FIXED_STEP) {
      update(FIXED_STEP);
      accumulator -= FIXED_STEP;
    }

    render();
  }
  requestAnimationFrame(loop);

  // Input Listeners
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'KeyP' || e.code === 'Escape') {
      togglePause();
    } else if ((e.code === 'KeyB' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && state.mode === 'playing') {
      triggerBomb();
    } else if (e.code === 'KeyF') {
      toggleAutoFire();
    } else if (e.code === 'KeyM') {
      toggleSound();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    sfx.init();
    const pos = getCanvasCoords(e.clientX, e.clientY);
    pointer.active = true;
    pointer.isTouch = e.pointerType === 'touch';
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.lastX = pos.x;
    pointer.lastY = pos.y;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointer.active) return;
    const pos = getCanvasCoords(e.clientX, e.clientY);
    if (pointer.isTouch && player && state.mode === 'playing') {
      const dx = pos.x - pointer.lastX;
      const dy = pos.y - pointer.lastY;
      player.x = Math.max(26, Math.min(W - 26, player.x + dx));
      player.y = Math.max(40, Math.min(H - 50, player.y + dy));
      player.tilt = Math.max(-0.25, Math.min(0.25, dx * 0.03));
    }
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.lastX = pos.x;
    pointer.lastY = pos.y;
  });

  window.addEventListener('pointerup', () => {
    pointer.active = false;
  });

  window.addEventListener('pointercancel', () => {
    pointer.active = false;
  });

  // UI Controls
  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      pauseScreen.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      pauseScreen.classList.add('hidden');
    }
  }

  function toggleAutoFire() {
    state.autoFire = !state.autoFire;
    autoFireIcon.textContent = state.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
  }

  function toggleSound() {
    sfx.init();
    sfx.muted = !sfx.muted;
    soundBtn.textContent = sfx.muted ? '🔇' : '🔊';
  }

  document.querySelectorAll('.plane-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.plane-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      selectedPlane = card.dataset.plane;
    });
  });

  document.getElementById('startBtn').addEventListener('click', resetGame);
  document.getElementById('restartBtn').addEventListener('click', resetGame);
  document.getElementById('restartFromPauseBtn').addEventListener('click', resetGame);
  document.getElementById('resumeBtn').addEventListener('click', togglePause);
  document.getElementById('menuBtn').addEventListener('click', () => {
    state.mode = 'menu';
    gameOverScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
  });

  pauseBtn.addEventListener('click', togglePause);
  autoFireBtn.addEventListener('click', toggleAutoFire);
  soundBtn.addEventListener('click', toggleSound);
  bombBtn.addEventListener('click', triggerBomb);
})();
