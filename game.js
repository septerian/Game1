// ============================================================
//  Idle Space Shooter  — game.js
// ============================================================

(function () {
  'use strict';

  // ----------------------------------------------------------
  //  Canvas setup
  // ----------------------------------------------------------
  const canvas  = document.getElementById('gameCanvas');
  const ctx     = canvas.getContext('2d');
  const wrapper = document.getElementById('canvas-wrapper');

  let W = 0, H = 0;

  function resizeCanvas() {
    W = wrapper.clientWidth;
    H = wrapper.clientHeight;
    canvas.width  = W;
    canvas.height = H;
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // ----------------------------------------------------------
  //  Game state
  // ----------------------------------------------------------
  const state = {
    coins   : 0,
    score   : 0,
    wave    : 1,
    kills   : 0,         // kills this wave
    killsNeeded: 10,     // enemies to clear to advance wave
    waveSpawning: true,
    waveDelay: 0,        // countdown ms before next wave
  };

  // Upgrade definitions
  const UPGRADES = [
    {
      id       : 'fireRate',
      name     : 'Fire Rate',
      desc     : 'Auto-fire faster',
      icon     : '🔫',
      maxLevel : 20,
      baseCost : 10,
      costMult : 1.5,
      effect   : (lvl) => { player.fireInterval = Math.max(120, 800 - lvl * 35); },
    },
    {
      id       : 'damage',
      name     : 'Damage',
      desc     : 'Bullets hit harder',
      icon     : '💥',
      maxLevel : 20,
      baseCost : 15,
      costMult : 1.5,
      effect   : (lvl) => { player.damage = 1 + lvl; },
    },
    {
      id       : 'multiShot',
      name     : 'Multi-Shot',
      desc     : 'Fire extra bullets',
      icon     : '✨',
      maxLevel : 5,
      baseCost : 50,
      costMult : 3,
      effect   : (lvl) => { player.bulletCount = 1 + lvl; },
    },
    {
      id       : 'bulletSpeed',
      name     : 'Bullet Speed',
      desc     : 'Faster projectiles',
      icon     : '⚡',
      maxLevel : 10,
      baseCost : 20,
      costMult : 1.6,
      effect   : (lvl) => { player.bulletSpeed = 5 + lvl * 0.5; },
    },
    {
      id       : 'autoCoin',
      name     : 'Auto Coin',
      desc     : 'Passive coin income',
      icon     : '⭐',
      maxLevel : 15,
      baseCost : 25,
      costMult : 2,
      effect   : (lvl) => { player.cps = lvl * 0.5; },
    },
    {
      id       : 'clickPower',
      name     : 'Click Power',
      desc     : 'More bullets per tap',
      icon     : '👆',
      maxLevel : 10,
      baseCost : 30,
      costMult : 1.8,
      effect   : (lvl) => { player.clickBullets = 1 + lvl; },
    },
    {
      id       : 'shield',
      name     : 'Shield',
      desc     : 'Absorbs enemy hits',
      icon     : '🛡️',
      maxLevel : 10,
      baseCost : 40,
      costMult : 2,
      effect   : (lvl) => { player.maxShield = lvl * 2; if (player.shield > player.maxShield) player.shield = player.maxShield; },
    },
    {
      id       : 'shieldRegen',
      name     : 'Shield Regen',
      desc     : 'Shields recharge faster',
      icon     : '🔄',
      maxLevel : 10,
      baseCost : 60,
      costMult : 2,
      effect   : (lvl) => { player.shieldRegen = lvl * 0.01; },
    },
  ];

  // Upgrade levels (persisted in localStorage)
  const upgradeLevels = {};
  UPGRADES.forEach(u => { upgradeLevels[u.id] = 0; });

  // ----------------------------------------------------------
  //  Player
  // ----------------------------------------------------------
  const player = {
    x           : 0,
    y           : 0,
    w           : 40,
    h           : 30,
    fireInterval: 800,    // ms between auto-shots
    fireCooldown: 0,
    damage      : 1,
    bulletCount : 1,
    bulletSpeed : 5,
    cps         : 0,      // coins per second (idle)
    clickBullets: 1,
    maxShield   : 0,
    shield      : 0,
    shieldRegen : 0,
    hp          : 10,
    maxHp       : 10,
    invincible  : 0,      // ms of invincibility after hit
    alive       : true,
    flashTimer  : 0,
  };

  function resetPlayer() {
    player.x = W / 2;
    player.y = H - 60;
    player.hp = player.maxHp;
    player.alive = true;
    player.invincible = 0;
  }

  // ----------------------------------------------------------
  //  Bullets & Enemies & Particles
  // ----------------------------------------------------------
  let bullets    = [];
  let enemies    = [];
  let particles  = [];
  let stars      = [];

  // ----------------------------------------------------------
  //  Stars (background)
  // ----------------------------------------------------------
  function initStars() {
    stars = [];
    for (let i = 0; i < 80; i++) {
      stars.push({
        x    : Math.random() * W,
        y    : Math.random() * H,
        r    : Math.random() * 1.5 + 0.3,
        speed: Math.random() * 0.4 + 0.1,
        alpha: Math.random() * 0.6 + 0.2,
      });
    }
  }

  // ----------------------------------------------------------
  //  Enemy configs per wave tier
  // ----------------------------------------------------------
  function enemyConfig(wave) {
    const tier = Math.floor((wave - 1) / 5);
    return {
      hp      : 1 + tier * 2 + Math.floor(wave * 0.5),
      speed   : 0.4 + wave * 0.04,
      reward  : 1 + tier,
      scoreVal: 10 + wave * 2,
      size    : 16 + Math.min(tier * 2, 10),
      type    : ['basic', 'zigzag', 'bomber', 'swarm'][Math.min(tier, 3)],
    };
  }

  function spawnEnemy() {
    const cfg = enemyConfig(state.wave);
    const x   = Math.random() * (W - 40) + 20;
    const e   = {
      x, y: -20,
      w    : cfg.size,
      h    : cfg.size,
      hp   : cfg.hp,
      maxHp: cfg.hp,
      speed: cfg.speed,
      reward: cfg.reward,
      scoreVal: cfg.scoreVal,
      type : cfg.type,
      angle: 0,
      vx   : (Math.random() - 0.5) * 1.5,
      alive: true,
    };
    enemies.push(e);
  }

  // ----------------------------------------------------------
  //  Spawn scheduling
  // ----------------------------------------------------------
  let spawnTimer  = 0;
  let spawnInterval = 1200; // ms between spawns

  function calcSpawnInterval() {
    return Math.max(300, 1200 - state.wave * 30);
  }

  function calcKillsNeeded() {
    return 10 + state.wave * 3;
  }

  // ----------------------------------------------------------
  //  Particles
  // ----------------------------------------------------------
  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 2 + 0.5;
      particles.push({
        x, y,
        vx   : Math.cos(angle) * speed,
        vy   : Math.sin(angle) * speed,
        alpha: 1,
        color,
        r    : Math.random() * 3 + 1,
        life : 0.6 + Math.random() * 0.4,
        maxLife: 0,
      });
      particles[particles.length - 1].maxLife = particles[particles.length - 1].life;
    }
  }

  // ----------------------------------------------------------
  //  Shoot helper
  // ----------------------------------------------------------
  function fireBullets(fromX, fromY, count, speedMult) {
    const spread = (count - 1) * 6;
    for (let i = 0; i < count; i++) {
      const offsetX = count > 1 ? -spread / 2 + i * (spread / (count - 1)) : 0;
      bullets.push({
        x     : fromX + offsetX,
        y     : fromY,
        vx    : offsetX * 0.04,
        vy    : -(player.bulletSpeed * (speedMult || 1)),
        damage: player.damage,
        alive : true,
        r     : 4,
      });
    }
  }

  // ----------------------------------------------------------
  //  Input
  // ----------------------------------------------------------
  let clickX = 0, clickY = 0;

  function handlePointer(x, y) {
    if (!player.alive) return;
    clickX = x;
    clickY = y;
    fireBullets(player.x, player.y - player.h / 2, player.clickBullets, 1.4);
    showFloatText(x, y - 20, '+' + player.clickBullets + ' shot', '#88aaff');
  }

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    handlePointer(e.clientX - rect.left, e.clientY - rect.top);
  });

  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      handlePointer(t.clientX - rect.left, t.clientY - rect.top);
    }
  }, { passive: false });

  // ----------------------------------------------------------
  //  Floating text
  // ----------------------------------------------------------
  const floatTexts = [];

  function showFloatText(x, y, text, color) {
    floatTexts.push({ x, y, text, color, alpha: 1, vy: -1, life: 0.8 });
  }

  // ----------------------------------------------------------
  //  HUD update
  // ----------------------------------------------------------
  function updateHUD() {
    document.getElementById('coin-count').textContent = Math.floor(state.coins);
    document.getElementById('cps-count').textContent  = player.cps.toFixed(1);
    document.getElementById('wave-num').textContent   = state.wave;
    document.getElementById('score-num').textContent  = state.score;
  }

  // ----------------------------------------------------------
  //  Shop rendering
  // ----------------------------------------------------------
  function getCost(upg) {
    const lvl = upgradeLevels[upg.id];
    if (lvl >= upg.maxLevel) return Infinity;
    return Math.floor(upg.baseCost * Math.pow(upg.costMult, lvl));
  }

  function renderShop() {
    const container = document.getElementById('shop-items');
    container.innerHTML = '';

    UPGRADES.forEach(upg => {
      const lvl     = upgradeLevels[upg.id];
      const maxed   = lvl >= upg.maxLevel;
      const cost    = getCost(upg);
      const canAfford = state.coins >= cost;

      const el = document.createElement('div');
      el.className = 'shop-item' + (maxed ? ' maxed' : (canAfford ? ' affordable' : ''));
      el.innerHTML = `
        <div class="item-header">
          <span class="item-name">${upg.icon} ${upg.name}</span>
          <span class="item-level">Lv ${lvl}/${upg.maxLevel}</span>
        </div>
        <div class="item-desc">${upg.desc}</div>
        <div class="item-cost ${(!canAfford && !maxed) ? 'cannot-afford' : ''}">
          ${maxed ? 'MAX' : '⭐ ' + cost}
        </div>`;

      if (!maxed) {
        el.addEventListener('click', () => buyUpgrade(upg));
        el.addEventListener('touchend', (e) => { e.preventDefault(); buyUpgrade(upg); });
      }

      container.appendChild(el);
    });
  }

  function buyUpgrade(upg) {
    const cost = getCost(upg);
    if (state.coins < cost) return;
    state.coins -= cost;
    upgradeLevels[upg.id]++;
    upg.effect(upgradeLevels[upg.id]);
    saveProgress();
    renderShop();
    updateHUD();
    showFloatText(player.x, player.y - 40, upg.name + ' UP!', '#ffd700');
  }

  // ----------------------------------------------------------
  //  Save / Load
  // ----------------------------------------------------------
  function saveProgress() {
    try {
      localStorage.setItem('idleShooter_upgrades', JSON.stringify(upgradeLevels));
      localStorage.setItem('idleShooter_coins',    state.coins.toString());
      localStorage.setItem('idleShooter_score',    state.score.toString());
      localStorage.setItem('idleShooter_wave',     state.wave.toString());
    } catch(e) {}
  }

  function loadProgress() {
    try {
      const saved = localStorage.getItem('idleShooter_upgrades');
      if (saved) {
        const parsed = JSON.parse(saved);
        UPGRADES.forEach(u => {
          if (parsed[u.id] !== undefined) {
            upgradeLevels[u.id] = parsed[u.id];
            u.effect(upgradeLevels[u.id]);
          }
        });
      }
      const coins = localStorage.getItem('idleShooter_coins');
      if (coins) state.coins = parseFloat(coins);

      const score = localStorage.getItem('idleShooter_score');
      if (score) state.score = parseInt(score);

      const wave = localStorage.getItem('idleShooter_wave');
      if (wave) state.wave = Math.max(1, parseInt(wave));
    } catch(e) {}
  }

  // ----------------------------------------------------------
  //  Wave management
  // ----------------------------------------------------------
  function startWave() {
    state.kills        = 0;
    state.killsNeeded  = calcKillsNeeded();
    state.waveSpawning = true;
    spawnInterval      = calcSpawnInterval();
    spawnTimer         = 0;
    enemies            = [];
  }

  function checkWaveEnd() {
    if (!state.waveSpawning) return;
    if (state.kills >= state.killsNeeded && enemies.length === 0) {
      state.waveSpawning = false;
      state.waveDelay    = 2000;
      showFloatText(W / 2, H / 2, 'Wave ' + state.wave + ' Clear!', '#ffd700');
    }
  }

  // ----------------------------------------------------------
  //  Draw helpers
  // ----------------------------------------------------------
  function drawPlayer(dt) {
    if (!player.alive) return;

    // Flash when hit
    if (player.flashTimer > 0) {
      player.flashTimer -= dt;
      if (Math.floor(player.flashTimer / 80) % 2 === 0) return;
    }

    const px = player.x;
    const py = player.y;
    const hw = player.w / 2;
    const hh = player.h / 2;

    // Thruster glow
    ctx.save();
    const grad = ctx.createRadialGradient(px, py + hh + 5, 0, px, py + hh + 5, 18);
    grad.addColorStop(0, 'rgba(100,200,255,0.7)');
    grad.addColorStop(1, 'rgba(100,200,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(px, py + hh + 5, 10, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ship body
    ctx.save();
    ctx.translate(px, py);

    // Main body
    ctx.fillStyle = '#3399ff';
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw * 0.4, 0);
    ctx.lineTo(hw * 0.6, hh);
    ctx.lineTo(-hw * 0.6, hh);
    ctx.lineTo(-hw * 0.4, 0);
    ctx.closePath();
    ctx.fill();

    // Wings
    ctx.fillStyle = '#1166cc';
    ctx.beginPath();
    ctx.moveTo(hw * 0.4, 0);
    ctx.lineTo(hw, hh * 0.5);
    ctx.lineTo(hw * 0.6, hh);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-hw * 0.4, 0);
    ctx.lineTo(-hw, hh * 0.5);
    ctx.lineTo(-hw * 0.6, hh);
    ctx.closePath();
    ctx.fill();

    // Cockpit
    ctx.fillStyle = '#aaddff';
    ctx.beginPath();
    ctx.ellipse(0, -hh * 0.2, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Shield bar
    if (player.maxShield > 0) {
      const sbW = player.w + 10;
      const sbH = 4;
      const sbX = px - sbW / 2;
      const sbY = py - player.h / 2 - 10;
      ctx.fillStyle = '#113355';
      ctx.fillRect(sbX, sbY, sbW, sbH);
      ctx.fillStyle = '#44aaff';
      ctx.fillRect(sbX, sbY, sbW * (player.shield / player.maxShield), sbH);
    }

    // HP bar
    const hbW = player.w + 10;
    const hbH = 4;
    const hbX = px - hbW / 2;
    const hbY = py - player.h / 2 - (player.maxShield > 0 ? 17 : 10);
    ctx.fillStyle = '#330011';
    ctx.fillRect(hbX, hbY, hbW, hbH);
    ctx.fillStyle = '#ff4466';
    ctx.fillRect(hbX, hbY, hbW * (player.hp / player.maxHp), hbH);
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    e.angle += 0.02;

    const s = e.w / 2;

    switch (e.type) {
      case 'zigzag':
        ctx.fillStyle = '#ff6644';
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.7, s * 0.3);
        ctx.lineTo(0, s * 0.6);
        ctx.lineTo(-s * 0.7, s * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffaa88';
        ctx.lineWidth = 1;
        ctx.stroke();
        break;

      case 'bomber':
        ctx.rotate(e.angle);
        ctx.fillStyle = '#cc4488';
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          const r = i % 2 === 0 ? s : s * 0.5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ff88cc';
        ctx.lineWidth = 1;
        ctx.stroke();
        break;

      case 'swarm':
        ctx.fillStyle = '#88ff44';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#aaffaa';
        ctx.lineWidth = 2;
        ctx.stroke();
        break;

      default: // basic
        ctx.fillStyle = '#ff3333';
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.lineTo(s * 0.6, -s * 0.4);
        ctx.lineTo(0, -s * 0.2);
        ctx.lineTo(-s * 0.6, -s * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ff8888';
        ctx.lineWidth = 1;
        ctx.stroke();
        break;
    }

    ctx.restore();

    // HP bar for tougher enemies
    if (e.maxHp > 1) {
      const bw = e.w + 4;
      const bx = e.x - bw / 2;
      const by = e.y + e.h / 2 + 3;
      ctx.fillStyle = '#330000';
      ctx.fillRect(bx, by, bw, 3);
      ctx.fillStyle = '#ff5500';
      ctx.fillRect(bx, by, bw * (e.hp / e.maxHp), 3);
    }
  }

  function drawBullet(b) {
    ctx.save();
    ctx.shadowBlur  = 8;
    ctx.shadowColor = '#88aaff';
    ctx.fillStyle   = '#aaccff';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.r * 0.6, b.r * 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles(dt) {
    const dtS = dt / 1000;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dtS;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      p.alpha = p.life / p.maxLife;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle   = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawStars(dt) {
    for (const s of stars) {
      s.y += s.speed;
      if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatTexts(dt) {
    const dtS = dt / 1000;
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const f = floatTexts[i];
      f.life -= dtS;
      if (f.life <= 0) { floatTexts.splice(i, 1); continue; }
      f.y += f.vy;
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle   = f.color;
      ctx.font        = 'bold 14px Arial';
      ctx.textAlign   = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign   = 'left';
  }

  function drawWaveTransition() {
    if (state.waveDelay > 0) {
      const progress = state.waveDelay / 2000;
      ctx.globalAlpha = Math.min(progress * 2, 1);
      ctx.fillStyle   = '#ffd700';
      ctx.font        = 'bold 28px Arial';
      ctx.textAlign   = 'center';
      ctx.fillText('Wave ' + (state.wave + 1) + ' incoming!', W / 2, H / 2 - 10);
      ctx.font        = '16px Arial';
      ctx.fillStyle   = '#aaaaaa';
      ctx.fillText('Wave ' + state.wave + ' cleared!', W / 2, H / 2 + 20);
      ctx.globalAlpha = 1;
      ctx.textAlign   = 'left';
    }
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle   = '#ff4466';
    ctx.font        = 'bold 36px Arial';
    ctx.textAlign   = 'center';
    ctx.fillText('GAME OVER', W / 2, H / 2 - 20);
    ctx.fillStyle   = '#aaaaaa';
    ctx.font        = '18px Arial';
    ctx.fillText('Tap to respawn', W / 2, H / 2 + 20);
    ctx.textAlign   = 'left';
  }

  let gameOverTap = false;
  canvas.addEventListener('click', () => { if (!player.alive) respawn(); });
  canvas.addEventListener('touchend', (e) => { e.preventDefault(); if (!player.alive) respawn(); });

  function respawn() {
    player.hp = player.maxHp;
    player.shield = player.maxShield;
    player.alive = true;
    enemies = [];
    startWave();
  }

  // ----------------------------------------------------------
  //  Progress bar (wave)
  // ----------------------------------------------------------
  function drawWaveProgress() {
    const pct  = Math.min(state.kills / state.killsNeeded, 1);
    const barW = W - 40;
    const barH = 6;
    const barX = 20;
    const barY = H - 12;

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(barX, barY, barW, barH);

    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#3366ff');
    grad.addColorStop(1, '#66ffcc');
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, barW * pct, barH);

    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.font      = '10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`${state.kills}/${state.killsNeeded} kills`, W / 2, barY - 2);
    ctx.textAlign = 'left';
  }

  // ----------------------------------------------------------
  //  Main update loop
  // ----------------------------------------------------------
  let lastTime = 0;
  let saveTimer = 0;
  let shopTimer = 0;

  function update(dt) {
    if (!player.alive) return;

    // Idle coin income
    if (player.cps > 0) {
      state.coins += player.cps * (dt / 1000);
    }

    // Auto-fire
    player.fireCooldown -= dt;
    if (player.fireCooldown <= 0) {
      fireBullets(player.x, player.y - player.h / 2, player.bulletCount, 1);
      player.fireCooldown = player.fireInterval;
    }

    // Shield regen
    if (player.shield < player.maxShield) {
      player.shield = Math.min(player.maxShield, player.shield + player.shieldRegen);
    }

    // Invincibility countdown
    if (player.invincible > 0) player.invincible -= dt;

    // Wave spawning
    if (state.waveSpawning && state.kills < state.killsNeeded) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnEnemy();
        spawnTimer = spawnInterval;
      }
    }

    // Wave transition
    if (state.waveDelay > 0) {
      state.waveDelay -= dt;
      if (state.waveDelay <= 0) {
        state.wave++;
        startWave();
        saveProgress();
      }
      return; // pause game logic during transition
    }

    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e.alive) { enemies.splice(i, 1); continue; }

      // Movement
      if (e.type === 'zigzag') {
        e.x += Math.sin(e.y * 0.05) * 2;
      } else {
        e.x += e.vx;
      }
      e.y += e.speed;

      // Bounce off walls
      if (e.x < e.w / 2 || e.x > W - e.w / 2) e.vx *= -1;

      // Reached bottom — damages player
      if (e.y > H + e.h) {
        e.alive = false;
        damagePlayer(1);
        continue;
      }

      // Enemy vs player collision
      if (player.invincible <= 0) {
        const dx = Math.abs(e.x - player.x);
        const dy = Math.abs(e.y - player.y);
        if (dx < (e.w + player.w) / 2 && dy < (e.h + player.h) / 2) {
          spawnParticles(e.x, e.y, '#ff8844', 8);
          e.alive = false;
          damagePlayer(2);
        }
      }
    }

    // Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      if (!b.alive) { bullets.splice(i, 1); continue; }
      b.x += b.vx;
      b.y += b.vy;
      if (b.y < -20 || b.y > H + 20 || b.x < -20 || b.x > W + 20) {
        b.alive = false;
        continue;
      }

      // Bullet vs enemy collision
      for (const e of enemies) {
        if (!e.alive) continue;
        const dx = Math.abs(b.x - e.x);
        const dy = Math.abs(b.y - e.y);
        if (dx < e.w / 2 + b.r && dy < e.h / 2 + b.r) {
          e.hp -= b.damage;
          b.alive = false;
          spawnParticles(b.x, b.y, '#ffaa44', 3);
          if (e.hp <= 0) {
            e.alive = false;
            state.coins += e.reward;
            state.score += e.scoreVal;
            state.kills++;
            spawnParticles(e.x, e.y, '#ff6600', 10);
            showFloatText(e.x, e.y, '+' + e.reward, '#ffd700');
          }
          break;
        }
      }
    }

    checkWaveEnd();
  }

  function damagePlayer(amount) {
    if (!player.alive) return;
    if (player.shield > 0) {
      const absorbed = Math.min(player.shield, amount);
      player.shield -= absorbed;
      amount -= absorbed;
      showFloatText(player.x, player.y - 20, 'Shield!', '#44aaff');
    }
    if (amount > 0) {
      player.hp -= amount;
      player.flashTimer  = 600;
      player.invincible  = 1000;
      showFloatText(player.x, player.y - 20, '-' + amount, '#ff4466');
      if (player.hp <= 0) {
        player.hp    = 0;
        player.alive = false;
        spawnParticles(player.x, player.y, '#3399ff', 20);
      }
    }
  }

  // ----------------------------------------------------------
  //  Render
  // ----------------------------------------------------------
  function render(dt) {
    ctx.clearRect(0, 0, W, H);

    // Deep space background
    ctx.fillStyle = '#050510';
    ctx.fillRect(0, 0, W, H);

    drawStars(dt);

    // Grid lines (subtle)
    ctx.strokeStyle = 'rgba(50,50,100,0.15)';
    ctx.lineWidth   = 1;
    const gridSize  = 60;
    for (let x = 0; x < W; x += gridSize) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += gridSize) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    for (const e of enemies) drawEnemy(e);
    for (const b of bullets) drawBullet(b);
    drawParticles(dt);
    drawPlayer(dt);
    drawWaveProgress();
    drawWaveTransition();
    drawFloatTexts(dt);

    if (!player.alive) drawGameOver();
  }

  // ----------------------------------------------------------
  //  Game loop
  // ----------------------------------------------------------
  function loop(ts) {
    const dt = Math.min(ts - lastTime, 50); // cap at 50ms to prevent spiral of death
    lastTime = ts;

    update(dt);
    render(dt);

    // HUD and shop update (throttled)
    saveTimer += dt;
    shopTimer += dt;

    if (saveTimer > 5000) {
      saveProgress();
      saveTimer = 0;
    }
    if (shopTimer > 500) {
      updateHUD();
      renderShop();
      shopTimer = 0;
    }

    requestAnimationFrame(loop);
  }

  // ----------------------------------------------------------
  //  Init
  // ----------------------------------------------------------
  function init() {
    loadProgress();
    resizeCanvas();
    initStars();

    // Apply all loaded upgrades
    UPGRADES.forEach(u => {
      if (upgradeLevels[u.id] > 0) u.effect(upgradeLevels[u.id]);
    });

    resetPlayer();
    startWave();
    renderShop();
    updateHUD();

    // Hide tap hint after 5 seconds
    setTimeout(() => {
      const hint = document.getElementById('tap-hint');
      if (hint) hint.style.opacity = '0';
    }, 5000);

    requestAnimationFrame((ts) => { lastTime = ts; requestAnimationFrame(loop); });
  }

  window.addEventListener('load', init);

  // Handle resize: re-init stars, reposition player
  window.addEventListener('resize', () => {
    resizeCanvas();
    initStars();
    player.x = W / 2;
    player.y = H - 60;
  });

})();
