(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startScreen = document.getElementById("start-screen");
  const hud = document.getElementById("hud");
  const startBtn = document.getElementById("start-btn");
  const soundBtn = document.getElementById("sound-btn");
  const scoreValueEl = document.getElementById("score-value");

  // Colors matched to reference artwork
  const COLORS = {
    sky: "#2789D2",
    sun: "#FDC424",
    cloud: "#F7F4E4",
    beeYellow: "#FFC41E",
    beeHeadYellow: "#FFC724",
    beeShade: "#EA9F12",
    beeDark: "#222426",
    stem: "#55993B",
    leaf: "#5DA13E",
    leafVein: "#3A6E23",
    petalFront: "#FFC61A",
    petalBack: "#EA9E12",
    centerOuter: "#6E4015",
    centerInner: "#4C2A0A",
    pollen: "#FFE566"
  };

  // Gentle Web Audio sounds (optional & muteable)
  let audioCtx = null;
  let soundEnabled = true;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playSoftTone(freqStart, freqEnd, duration, type = "sine", gainPeak = 0.04) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  function sfxFlutter() {
    playSoftTone(310, 390, 0.1, "sine", 0.028);
  }

  function sfxPollen() {
    playSoftTone(540, 780, 0.18, "sine", 0.045);
  }

  function sfxFlowerBounce() {
    // Soft, friendly marimba-like boop when brushing a flower
    playSoftTone(380, 480, 0.14, "sine", 0.035);
  }

  soundBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    soundEnabled = !soundEnabled;
    soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
  });

  // Viewport & HiDPI sizing
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resizeCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // Game state: "START" | "PLAYING" (Endless! No game over.)
  let state = "START";
  let sparklesCollected = 0;
  let gameTime = 0;
  let scrollSpeed = 140;
  let spawnTimer = 0;

  // Input flags
  const input = {
    upHeld: false,
    downHeld: false
  };

  // Bee entity
  const bee = {
    x: 0,
    y: 0,
    vy: 0,
    scale: 1,
    angle: -0.12,
    wingPhase: 0,
    legPhase: 0,
    bounceSoundCooldown: 0
  };

  let clouds = [];
  let sunflowers = [];
  let pollens = [];
  let particles = [];

  function initClouds() {
    clouds = [
      { x: viewW * 0.05, y: viewH * 0.36, scale: 1.15, speed: 12, variant: 0 },
      { x: viewW * 0.16, y: viewH * 0.15, scale: 0.72, speed: 8, variant: 1 },
      { x: viewW * 0.42, y: viewH * 0.25, scale: 0.48, speed: 6, variant: 2 },
      { x: viewW * 0.90, y: viewH * 0.40, scale: 1.05, speed: 10, variant: 3 }
    ];
  }

  function createSunflower({
    x,
    height,
    headRadius = 46,
    swayOffset = Math.random() * Math.PI * 2
  }) {
    return {
      x,
      height,
      headRadius,
      petalCount: 14,
      swayOffset,
      extraSwayVel: 0,
      extraSway: 0,
      stemCurve: (Math.random() - 0.5) * 14,
      touchedSparkleDone: false
    };
  }

  // Decorative start-screen scene matching reference artwork
  function setupStartScene() {
    state = "START";
    gameTime = 0;
    bee.scale = Math.max(0.78, Math.min(1.05, Math.min(viewW, viewH) / 760));
    bee.x = Math.max(95, viewW * 0.20);
    bee.y = Math.max(85, Math.min(viewH * 0.22, viewH * 0.5 - 240));
    bee.vy = 0;
    bee.angle = -0.14;

    initClouds();
    pollens = [];
    particles = [];

    const baseR = Math.max(36, Math.min(54, viewH * 0.068));
    sunflowers = [
      createSunflower({
        x: viewW * 0.17,
        height: viewH * 0.27,
        headRadius: baseR * 0.92
      }),
      createSunflower({
        x: viewW * 0.50,
        height: Math.min(viewH * 0.26, Math.max(140, viewH * 0.5 - 235)),
        headRadius: baseR * 1.06
      }),
      createSunflower({
        x: viewW * 0.83,
        height: viewH * 0.26,
        headRadius: baseR * 0.9
      })
    ];
  }

  function startGame() {
    ensureAudio();
    state = "PLAYING";
    sparklesCollected = 0;
    scoreValueEl.textContent = "0";

    bee.scale = Math.max(0.78, Math.min(1.02, Math.min(viewW, viewH) / 780));
    bee.x = Math.max(115, Math.min(240, viewW * 0.24));
    bee.y = viewH * 0.40;
    bee.vy = -40;
    bee.angle = -0.1;

    // Calm, steady, relaxing meadow drift speed
    scrollSpeed = Math.max(130, Math.min(165, viewW * 0.13));
    spawnTimer = 1.2;

    pollens = [
      {
        x: viewW * 0.65,
        y: viewH * 0.44,
        r: 13,
        phase: 0
      }
    ];
    particles = [];

    startScreen.classList.add("hidden");
    hud.classList.remove("hidden");
    sfxFlutter();
  }

  // Spawn gentle, relaxed, wide-spaced sunflowers along the bottom
  function spawnGentleSunflowers() {
    const baseR = Math.max(36, Math.min(54, viewH * 0.066));
    const startX = viewW + 90;
    const roll = Math.random();

    if (roll < 0.55) {
      // Single friendly sunflower (low to medium height, always plenty of sky above)
      const h = viewH * (0.20 + Math.random() * 0.26);
      sunflowers.push(
        createSunflower({
          x: startX,
          height: h,
          headRadius: baseR * (0.9 + Math.random() * 0.2)
        })
      );

      // Floating golden pollen orb above or beside the flower
      if (Math.random() < 0.75) {
        pollens.push({
          x: startX + (Math.random() < 0.5 ? 0 : 140),
          y: viewH - h - 95 - Math.random() * 80,
          r: 13,
          phase: Math.random() * Math.PI * 2
        });
      }

      spawnTimer = (260 + Math.random() * 140) / scrollSpeed;
    } else {
      // Pleasant pair or trio of gentle meadow sunflowers with wide spacing
      const count = Math.random() < 0.55 ? 2 : 3;
      const gap = 175 + Math.random() * 55;

      for (let i = 0; i < count; i++) {
        const isMiddle = count === 3 && i === 1;
        const h = isMiddle
          ? viewH * (0.32 + Math.random() * 0.16)
          : viewH * (0.20 + Math.random() * 0.18);

        sunflowers.push(
          createSunflower({
            x: startX + i * gap,
            height: h,
            headRadius: baseR * (isMiddle ? 1.06 : 0.92)
          })
        );
      }

      pollens.push({
        x: startX + gap * ((count - 1) * 0.5),
        y: viewH * (0.36 + Math.random() * 0.14),
        r: 13,
        phase: Math.random() * Math.PI * 2
      });

      spawnTimer = (gap * (count - 1) + 290 + Math.random() * 120) / scrollSpeed;
    }
  }

  // Controls: Keyboard + Mouse/Touch
  function triggerGentleLift() {
    if (state !== "PLAYING") return;
    bee.vy = Math.max(-210, Math.min(bee.vy, -85) - 65);
    sfxFlutter();
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      if (state === "START") {
        startGame();
        return;
      }
      if (!e.repeat) {
        triggerGentleLift();
      }
      input.upHeld = true;
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      input.downHeld = true;
    } else if (e.code === "Enter" && state === "START") {
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      input.upHeld = false;
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      input.downHeld = false;
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "PLAYING") return;
    e.preventDefault();
    input.upHeld = true;
    triggerGentleLift();
  });

  window.addEventListener("pointerup", () => {
    input.upHeld = false;
  });

  window.addEventListener("pointercancel", () => {
    input.upHeld = false;
  });

  startBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    startGame();
  });

  function getSunflowerHeadPos(sf) {
    const naturalSway = Math.sin(gameTime * 1.4 + sf.swayOffset) * (5 + sf.height * 0.02);
    return {
      headX: sf.x + naturalSway + sf.extraSway,
      headY: viewH - sf.height,
      baseX: sf.x,
      baseY: viewH + 4
    };
  }

  // Soft, no-punishment interaction with sunflowers:
  // If the bee brushes a flower or stem, it gently cushions/floats up over the blossom with happy pollen sparkles!
  function handleFriendlyFlowerInteraction(dt) {
    if (bee.bounceSoundCooldown > 0) {
      bee.bounceSoundCooldown = Math.max(0, bee.bounceSoundCooldown - dt);
    }

    const beeR = 26 * bee.scale;

    for (let i = 0; i < sunflowers.length; i++) {
      const sf = sunflowers[i];
      if (Math.abs(sf.x - bee.x) > sf.headRadius + 90) continue;

      const { headX, headY } = getSunflowerHeadPos(sf);
      const blossomR = sf.headRadius * 1.02;

      // 1. Check blossom head cushion
      const dx = bee.x + 6 - headX;
      const dy = bee.y - headY;
      const dist = Math.hypot(dx, dy) || 0.001;
      const minDist = beeR + blossomR;

      if (dist < minDist) {
        // Gently push bee radially outward & slightly upward so it glides smoothly over the flower
        const overlap = minDist - dist;
        const nx = dx / dist;
        const ny = dy / dist;
        bee.y += Math.min(-overlap * 0.65, ny * overlap);
        bee.vy = Math.min(bee.vy, -135);

        // Give the sunflower a cute gentle sway wobble
        sf.extraSwayVel += 42 * dt * 60 * 0.04;

        triggerFriendlyPetalSparkle(sf, headX, headY);
        continue;
      }

      // 2. Check stem cushion (if flying low into a stem, gently lift over the flower!)
      const stemHalfWidth = 14 + beeR;
      if (Math.abs(bee.x + 8 - headX) < stemHalfWidth && bee.y > headY) {
        bee.vy = Math.min(bee.vy, -155);
        bee.y -= 140 * dt;
        sf.extraSwayVel += 1.6;
        triggerFriendlyPetalSparkle(sf, headX, headY);
      }
    }
  }

  function triggerFriendlyPetalSparkle(sf, headX, headY) {
    if (bee.bounceSoundCooldown <= 0) {
      sfxFlowerBounce();
      bee.bounceSoundCooldown = 0.35;
    }

    if (!sf.touchedSparkleDone) {
      sf.touchedSparkleDone = true;
      for (let k = 0; k < 6; k++) {
        const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
        const spd = 40 + Math.random() * 65;
        particles.push({
          x: headX + (Math.random() - 0.5) * 24,
          y: headY - 8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 3.5 + Math.random() * 2.5,
          color: k % 2 === 0 ? COLORS.pollen : COLORS.petalFront,
          life: 0.7 + Math.random() * 0.3,
          maxLife: 1.0
        });
      }
    }
  }

  function update(dt) {
    gameTime += dt;

    // Drift clouds peacefully
    for (const c of clouds) {
      const mult = state === "PLAYING" ? 1.15 : 0.75;
      c.x -= c.speed * mult * dt;
      if (c.x < -220 * c.scale) {
        c.x = viewW + 180 * c.scale;
        c.y = viewH * (0.11 + Math.random() * 0.34);
      }
    }

    // Floating pollen/petal sparkles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 55 * dt; // Feather-light drift
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state === "START") {
      const baseHoverY = Math.max(85, Math.min(viewH * 0.22, viewH * 0.5 - 240));
      bee.x = Math.max(95, viewW * 0.20);
      bee.y = baseHoverY + Math.sin(gameTime * 2.2) * 11;
      bee.angle = -0.14 + Math.cos(gameTime * 2.2) * 0.05;
      bee.wingPhase += dt * 32;
      bee.legPhase += dt * 5;
      return;
    }

    // --- ENDLESS RELAXING FLIGHT ---
    if (input.upHeld) {
      // Soft, cushioned upward float
      bee.vy -= 540 * dt;
      bee.vy = Math.max(-220, bee.vy);
      bee.wingPhase += dt * 44;
    } else if (input.downHeld) {
      // Gentle intentional dip
      bee.vy += 520 * dt;
      bee.vy = Math.min(210, bee.vy);
      bee.wingPhase += dt * 26;
    } else {
      // Feather-soft drift with subtle mid-meadow hover tendency so you never plummet
      const gentleGravity = 220;
      bee.vy += gentleGravity * dt;
      bee.vy *= Math.pow(0.55, dt); // Smooth air damping
      bee.vy = Math.min(135, bee.vy);
      bee.wingPhase += dt * 30;
    }

    bee.legPhase += dt * 6;
    bee.y += bee.vy * dt;

    // Soft upper sky cushion (below HUD pill)
    const minY = Math.max(92, 56 * bee.scale);
    if (bee.y < minY) {
      bee.y = minY;
      if (bee.vy < 0) bee.vy = 0;
    }

    // Comfortable lower meadow hover height (complete safety—bee floats gently above the grass)
    const comfyFloorY = viewH * 0.72;
    if (bee.y > comfyFloorY) {
      // Soft springy hover cushion at meadow height
      const depth = bee.y - comfyFloorY;
      bee.vy -= depth * 10 * dt;
      if (bee.y > viewH - 70 * bee.scale) {
        bee.y = viewH - 70 * bee.scale;
        if (bee.vy > 0) bee.vy = 0;
      }
    }

    // Subtle happy flight bobbing
    bee.y += Math.sin(gameTime * 3.2) * 14 * dt;

    // Smooth gentle tilt
    const targetAngle = Math.max(-0.28, Math.min(0.2, -0.1 + bee.vy * 0.0009));
    bee.angle += (targetAngle - bee.angle) * Math.min(1, dt * 8);

    // Spawn & scroll sunflowers at a calm, steady pace
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnGentleSunflowers();
    }

    for (let i = sunflowers.length - 1; i >= 0; i--) {
      const sf = sunflowers[i];
      sf.x -= scrollSpeed * dt;

      // Spring-damper for extra sway when gently brushed by the bee
      sf.extraSway += sf.extraSwayVel;
      sf.extraSwayVel += (-sf.extraSway * 0.14 - sf.extraSwayVel * 0.16);

      if (sf.x < -140) {
        sunflowers.splice(i, 1);
      }
    }

    // Scroll & collect glowing pollen orbs
    for (let i = pollens.length - 1; i >= 0; i--) {
      const pol = pollens[i];
      pol.x -= scrollSpeed * dt;
      const bobY = pol.y + Math.sin(gameTime * 3 + pol.phase) * 10;

      const dx = pol.x - (bee.x + 8);
      const dy = bobY - bee.y;
      const pickupR = pol.r + 36 * bee.scale;
      if (dx * dx + dy * dy < pickupR * pickupR) {
        sparklesCollected += 1;
        scoreValueEl.textContent = String(sparklesCollected);
        sfxPollen();

        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8;
          particles.push({
            x: pol.x,
            y: bobY,
            vx: Math.cos(a) * 65,
            vy: Math.sin(a) * 65 - 15,
            size: 4,
            color: COLORS.pollen,
            life: 0.55,
            maxLife: 0.55
          });
        }

        pollens.splice(i, 1);
        continue;
      }

      if (pol.x < -60) {
        pollens.splice(i, 1);
      }
    }

    // Gentle cushion if brushing against sunflowers (no punishment!)
    handleFriendlyFlowerInteraction(dt);
  }

  // --- DRAWING ROUTINES ---

  // Exact sub-pixel traced contour of the sun from the reference image
  const SUN_CONTOUR = [
    [-0.302, -0.9768], [-0.3381, -0.9654], [-0.6221, -0.8203], [-0.6399, -0.8059],
    [-0.6485, -0.7891], [-0.6486, -0.7733], [-0.6368, -0.7352], [-0.4985, -0.3558],
    [-0.4967, -0.305], [-0.5137, -0.2666], [-0.5523, -0.2325], [-0.5951, -0.2245],
    [-0.6888, -0.2308], [-0.9514, -0.2656], [-0.9886, -0.2561], [-0.9967, -0.2389],
    [-1.0052, -0.1822], [-1.0154, 0.085], [-1.0103, 0.1397], [-0.9868, 0.1567],
    [-0.9533, 0.1581], [-0.668, 0.1297], [-0.6194, 0.129], [-0.5808, 0.1393],
    [-0.5443, 0.1678], [-0.5254, 0.2146], [-0.5233, 0.247], [-0.5289, 0.2775],
    [-0.7142, 0.6824], [-0.7182, 0.7151], [-0.7059, 0.7344], [-0.6794, 0.7563],
    [-0.4157, 0.9218], [-0.3771, 0.9311], [-0.3527, 0.9148], [-0.2491, 0.5078],
    [-0.2163, 0.4601], [-0.178, 0.4418], [-0.1579, 0.4382], [-0.1136, 0.4419],
    [-0.0822, 0.4589], [-0.062, 0.4789], [0.2398, 0.9465], [0.2594, 0.9669],
    [0.2794, 0.9711], [0.3002, 0.9678], [0.5939, 0.817], [0.6145, 0.8047],
    [0.6252, 0.7909], [0.629, 0.7733], [0.623, 0.7499], [0.2709, 0.3485],
    [0.2511, 0.3115], [0.2487, 0.2713], [0.2561, 0.2355], [0.2806, 0.2037],
    [0.3084, 0.1831], [0.3603, 0.1732], [0.8629, 0.2404], [0.9514, 0.25],
    [0.9775, 0.2448], [0.9908, 0.2339], [0.9975, 0.2065], [1.0115, -0.085],
    [1.0111, -0.1417], [1.0062, -0.1605], [0.9894, -0.1752], [0.9595, -0.1794],
    [0.3684, -0.1793], [0.3321, -0.1905], [0.2962, -0.2196], [0.2844, -0.2399],
    [0.2738, -0.2794], [0.2839, -0.3273], [0.3027, -0.3572], [0.6827, -0.6977],
    [0.7002, -0.7271], [0.6957, -0.7476], [0.6752, -0.7686], [0.4201, -0.9341],
    [0.3763, -0.9559], [0.3527, -0.9556], [0.3366, -0.9468], [-0.0118, -0.5262],
    [-0.0607, -0.4934], [-0.1012, -0.4874], [-0.1272, -0.4923], [-0.1544, -0.5054],
    [-0.1804, -0.528], [-0.1978, -0.5589], [-0.2611, -0.934], [-0.2745, -0.9685]
  ];

  function drawAsteriskSun() {
    const sunX = viewW * 0.76;
    const sunY = viewH * 0.195;
    const radius = Math.max(64, Math.min(126, Math.min(viewW, viewH) * 0.155));

    ctx.save();
    ctx.translate(sunX, sunY);
    ctx.scale(radius, radius);
    ctx.fillStyle = COLORS.sun;

    ctx.beginPath();
    ctx.moveTo(SUN_CONTOUR[0][0], SUN_CONTOUR[0][1]);
    for (let i = 1; i < SUN_CONTOUR.length; i++) {
      ctx.lineTo(SUN_CONTOUR[i][0], SUN_CONTOUR[i][1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCloud(cloud) {
    ctx.save();
    ctx.translate(cloud.x, cloud.y);
    ctx.scale(cloud.scale, cloud.scale);

    ctx.beginPath();
    ctx.rect(-180, -140, 360, 140);
    ctx.clip();

    ctx.fillStyle = COLORS.cloud;
    ctx.beginPath();

    if (cloud.variant === 0) {
      ctx.arc(-52, -16, 48, 0, Math.PI * 2);
      ctx.arc(4, -6, 34, 0, Math.PI * 2);
      ctx.arc(44, 2, 22, 0, Math.PI * 2);
    } else if (cloud.variant === 1) {
      ctx.arc(-42, 2, 22, 0, Math.PI * 2);
      ctx.arc(0, -8, 34, 0, Math.PI * 2);
      ctx.arc(40, 4, 20, 0, Math.PI * 2);
    } else if (cloud.variant === 2) {
      ctx.arc(-28, 3, 18, 0, Math.PI * 2);
      ctx.arc(0, -6, 28, 0, Math.PI * 2);
      ctx.arc(28, 5, 16, 0, Math.PI * 2);
    } else {
      ctx.arc(-52, 4, 18, 0, Math.PI * 2);
      ctx.arc(-18, -4, 30, 0, Math.PI * 2);
      ctx.arc(32, -14, 44, 0, Math.PI * 2);
    }

    ctx.fill();
    ctx.restore();
  }

  function drawLeaf(x, y, angle, length, flip) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1, flip ? -1 : 1);

    ctx.fillStyle = COLORS.leaf;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(length * 0.45, -length * 0.36, length, 0);
    ctx.quadraticCurveTo(length * 0.45, length * 0.36, 0, 0);
    ctx.fill();

    ctx.strokeStyle = COLORS.leafVein;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(length * 0.88, 0);

    for (const t of [0.32, 0.56, 0.75]) {
      const vx = length * t;
      const spread = length * 0.16 * (1 - t * 0.45);
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + spread * 0.65, -spread);
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + spread * 0.65, spread);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawSunflower(sf) {
    const { headX, headY, baseX, baseY } = getSunflowerHeadPos(sf);
    const ctrlX = (baseX + headX) * 0.5 + sf.stemCurve;
    const ctrlY = (baseY + headY) * 0.5;

    ctx.save();
    ctx.strokeStyle = COLORS.stem;
    ctx.lineWidth = Math.max(7, sf.headRadius * 0.17);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, headX, headY + sf.headRadius * 0.35);
    ctx.stroke();

    function pointOnStem(t) {
      const inv = 1 - t;
      return {
        x: inv * inv * baseX + 2 * inv * t * ctrlX + t * t * headX,
        y: inv * inv * baseY + 2 * inv * t * ctrlY + t * t * (headY + sf.headRadius * 0.35)
      };
    }

    const leafLen = sf.headRadius * 1.05;
    if (sf.height > 100) {
      const leftPt = pointOnStem(0.46);
      const rightPt = pointOnStem(0.56);
      drawLeaf(leftPt.x - 2, leftPt.y, -2.52, leafLen, true);
      drawLeaf(rightPt.x + 2, rightPt.y, -0.62, leafLen, false);
    }

    ctx.translate(headX, headY);
    const r = sf.headRadius;
    const count = sf.petalCount;
    const step = (Math.PI * 2) / count;

    ctx.fillStyle = COLORS.petalBack;
    for (let i = 0; i < count; i++) {
      ctx.save();
      ctx.rotate(i * step + step * 0.5);
      ctx.beginPath();
      ctx.moveTo(r * 0.32, -r * 0.18);
      ctx.quadraticCurveTo(r * 0.88, -r * 0.25, r * 1.18, 0);
      ctx.quadraticCurveTo(r * 0.88, r * 0.25, r * 0.32, r * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = COLORS.petalFront;
    for (let i = 0; i < count; i++) {
      ctx.save();
      ctx.rotate(i * step);
      ctx.beginPath();
      ctx.moveTo(r * 0.30, -r * 0.20);
      ctx.quadraticCurveTo(r * 0.92, -r * 0.28, r * 1.25, 0);
      ctx.quadraticCurveTo(r * 0.92, r * 0.28, r * 0.30, r * 0.20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = COLORS.centerOuter;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.43, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.centerInner;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawPollen(pol) {
    const bobY = pol.y + Math.sin(gameTime * 3 + pol.phase) * 10;
    const pulse = 1 + Math.sin(gameTime * 4.5 + pol.phase) * 0.1;

    ctx.save();
    ctx.translate(pol.x, bobY);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = "rgba(255, 232, 102, 0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, pol.r * 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.pollen;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, pol.r * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawSingleWing(x, y, baseAngle, length, width) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(baseAngle);

    ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 1.8;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-width * 0.85, -length * 0.45, -width * 0.95, -length, 0, -length);
    ctx.bezierCurveTo(width * 0.95, -length, width * 0.85, -length * 0.45, 0, 0);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(-width * 0.1, -length * 0.52, -width * 0.06, -length * 0.9);
    ctx.moveTo(-width * 0.05, -length * 0.42);
    ctx.lineTo(-width * 0.42, -length * 0.64);
    ctx.moveTo(-width * 0.04, -length * 0.55);
    ctx.lineTo(width * 0.38, -length * 0.72);
    ctx.stroke();

    ctx.restore();
  }

  function drawBee() {
    ctx.save();
    ctx.translate(bee.x, bee.y);
    ctx.rotate(bee.angle);
    ctx.scale(bee.scale, bee.scale);

    const flutter = Math.sin(bee.wingPhase) * 0.26;

    drawSingleWing(2, -16, -0.18 + flutter * 0.85, 42, 18);

    ctx.strokeStyle = COLORS.beeDark;
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    const legAnchors = [
      { x: -16, y: 20, dx: -8, dy: 13 },
      { x: -9, y: 22, dx: -6, dy: 14 },
      { x: -1, y: 22, dx: -4, dy: 14 },
      { x: 7, y: 21, dx: -2, dy: 13 },
      { x: 14, y: 18, dx: 0, dy: 13 },
      { x: 20, y: 15, dx: 2, dy: 12 }
    ];
    legAnchors.forEach((leg, idx) => {
      const swing = Math.sin(bee.legPhase + idx * 0.9) * 2.0;
      ctx.beginPath();
      ctx.moveTo(leg.x, leg.y);
      ctx.quadraticCurveTo(leg.x + 2, leg.y + leg.dy * 0.55, leg.x + leg.dx + swing, leg.y + leg.dy);
      ctx.stroke();
    });

    ctx.fillStyle = COLORS.beeDark;
    ctx.beginPath();
    ctx.moveTo(-36, 2);
    ctx.lineTo(-46, 4);
    ctx.lineTo(-35, 9);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(-6, 3, 33, 24, -0.12, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = COLORS.beeYellow;
    ctx.fillRect(-50, -30, 95, 65);

    ctx.fillStyle = COLORS.beeShade;
    ctx.beginPath();
    ctx.ellipse(-4, 24, 34, 14, -0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = COLORS.beeDark;
    ctx.lineWidth = 9.5;
    for (const sx of [-24, -7, 10]) {
      ctx.beginPath();
      ctx.moveTo(sx - 4, -28);
      ctx.quadraticCurveTo(sx + 5, 4, sx - 1, 34);
      ctx.stroke();
    }
    ctx.restore();

    drawSingleWing(-4, -13, -0.58 - flutter, 45, 20);

    ctx.strokeStyle = COLORS.beeDark;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(27, -19);
    ctx.quadraticCurveTo(28, -32, 35, -35);
    ctx.moveTo(35, -17);
    ctx.quadraticCurveTo(40, -29, 48, -30);
    ctx.stroke();

    ctx.fillStyle = COLORS.beeDark;
    ctx.beginPath();
    ctx.arc(35, -35, 2.8, 0, Math.PI * 2);
    ctx.arc(48, -30, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.beeHeadYellow;
    ctx.beginPath();
    ctx.arc(27, -3, 18.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(27, -3, 18.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = COLORS.beeShade;
    ctx.beginPath();
    ctx.ellipse(26, 15, 18, 7, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Always happy eyes & smile
    ctx.fillStyle = COLORS.beeDark;
    ctx.strokeStyle = COLORS.beeDark;
    ctx.beginPath();
    ctx.ellipse(27.5, -4.5, 2.4, 3.4, 0.1, 0, Math.PI * 2);
    ctx.ellipse(39.5, -2.8, 2.3, 3.2, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(33.2, 1.5, 3.6, 0.18 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.restore();
  }

  function render() {
    ctx.fillStyle = COLORS.sky;
    ctx.fillRect(0, 0, viewW, viewH);

    drawAsteriskSun();

    for (const c of clouds) {
      drawCloud(c);
    }

    for (const pol of pollens) {
      drawPollen(pol);
    }

    for (const sf of sunflowers) {
      drawSunflower(sf);
    }

    drawBee();

    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  let lastTimestamp = performance.now();
  function frame(now) {
    const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
    lastTimestamp = now;

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  setupStartScene();
  requestAnimationFrame(frame);
})();
