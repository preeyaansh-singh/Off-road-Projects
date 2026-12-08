(() => {
  "use strict";

  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d");
  const screen = document.querySelector("#screen");
  const screenTitle = document.querySelector("#screen-title");
  const screenCopy = document.querySelector("#screen-copy");
  const startButton = document.querySelector("#start-button");
  const phaseLabel = document.querySelector("#phase-label");
  const phaseDot = document.querySelector("#phase-dot");
  const shardCount = document.querySelector("#shard-count");
  const rewindCount = document.querySelector("#rewind-count");
  const journeyProgress = document.querySelector("#journey-progress");
  const journeyFill = document.querySelector("#journey-fill");
  const pauseButton = document.querySelector("#pause-button");
  const toast = document.querySelector("#toast");

  const WORLD_H = 620;
  const WORLD_W = 2360;
  const GRAVITY = 0.62;
  const PHASES = ["dawn", "dusk"];
  const platforms = [
    { x: 0, y: 500, w: 490, h: 120, phase: "both" },
    { x: 540, y: 458, w: 165, h: 20, phase: "dawn" },
    { x: 750, y: 408, w: 155, h: 20, phase: "dusk" },
    { x: 945, y: 500, w: 375, h: 120, phase: "both" },
    { x: 1040, y: 425, w: 125, h: 18, phase: "dawn" },
    { x: 1360, y: 455, w: 165, h: 20, phase: "dusk" },
    { x: 1570, y: 405, w: 160, h: 20, phase: "dawn" },
    { x: 1775, y: 500, w: 585, h: 120, phase: "both" },
    { x: 1885, y: 435, w: 130, h: 18, phase: "dusk" }
  ];
  const shards = [
    { x: 230, y: 430, phase: "dawn", taken: false },
    { x: 615, y: 414, phase: "dawn", taken: false },
    { x: 815, y: 364, phase: "dusk", taken: false },
    { x: 1110, y: 455, phase: "dawn", taken: false },
    { x: 1435, y: 410, phase: "dusk", taken: false },
    { x: 1635, y: 360, phase: "dawn", taken: false },
    { x: 1985, y: 455, phase: "dusk", taken: false }
  ];
  const stars = Array.from({ length: 95 }, (_, i) => ({
    x: (i * 197 + 31) % WORLD_W,
    y: (i * 83 + 17) % 375,
    size: i % 9 === 0 ? 3 : 1 + (i % 2),
    blink: (i * 13) % 120
  }));
  const input = { left: false, right: false, jump: false };
  const player = {
    x: 72, y: 454, w: 27, h: 42, vx: 0, vy: 0,
    grounded: false, phase: "dawn", facing: 1, hopUsed: false,
    invulnerable: 0, checkpoint: 72
  };
  let running = false;
  let paused = false;
  let finished = false;
  let cameraX = 0;
  let lastTime = 0;
  let jumpQueued = false;
  let shiftQueued = false;
  let rewindQueued = false;
  let history = [];
  let rewindCharges = 0;
  let deaths = 0;
  let tick = 0;
  let lastProgress = -1;
  let toastTimer;
  let particles = [];

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr * (rect.height / WORLD_H), 0, 0, dpr * (rect.height / WORLD_H), 0, 0);
  }
  new ResizeObserver(resize).observe(canvas);

  function active(platform) {
    return platform.phase === "both" || platform.phase === player.phase;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1500);
  }

  function updateHud() {
    phaseLabel.textContent = `${player.phase.toUpperCase()} WORLD`;
    phaseDot.style.background = player.phase === "dawn" ? "#ffc96a" : "#b9a2ff";
    phaseDot.style.boxShadow = player.phase === "dawn" ? "0 0 12px #ffc96a" : "0 0 12px #b9a2ff";
    shardCount.textContent = `${shards.filter(shard => shard.taken).length} / ${shards.length}`;
    rewindCount.textContent = rewindCharges;
    rewindCount.parentElement.setAttribute("aria-label", `${rewindCharges} rewind ${rewindCharges === 1 ? "charge" : "charges"}`);
  }

  function updateJourneyProgress() {
    const progress = Math.round(player.x / (WORLD_W - player.w) * 100);
    if (progress === lastProgress) return;
    lastProgress = progress;
    journeyFill.style.width = `${Math.max(3, progress)}%`;
    journeyProgress.setAttribute("aria-valuenow", progress);
  }

  function startGame() {
    running = true;
    paused = false;
    finished = false;
    screen.classList.add("is-hidden");
    pauseButton.textContent = "Ⅱ";
    pauseButton.setAttribute("aria-label", "Pause game");
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function showScreen(title, copy, buttonText) {
    running = false;
    screenTitle.innerHTML = title;
    screenCopy.innerHTML = copy;
    startButton.innerHTML = `${buttonText} <span aria-hidden="true">→</span>`;
    screen.classList.remove("is-hidden");
  }

  function resetGame() {
    input.left = false;
    input.right = false;
    input.jump = false;
    jumpQueued = false;
    shiftQueued = false;
    rewindQueued = false;
    shards.forEach(shard => { shard.taken = false; });
    player.x = 72;
    player.y = 454;
    player.vx = 0;
    player.vy = 0;
    player.phase = "dawn";
    player.checkpoint = 72;
    player.invulnerable = 0;
    player.hopUsed = false;
    history = [];
    rewindCharges = 0;
    deaths = 0;
    particles = [];
    cameraX = 0;
    finished = false;
    updateHud();
    startGame();
  }

  function respawn() {
    deaths += 1;
    player.x = player.checkpoint;
    player.y = 450;
    player.vx = 0;
    player.vy = 0;
    player.phase = "dawn";
    player.invulnerable = 100;
    player.hopUsed = false;
    history = [];
    showToast(deaths === 1 ? "A NEW MORNING. KEEP GOING." : "THE ECHOES BROUGHT YOU BACK.");
    updateHud();
  }

  function togglePause() {
    if (!running && !paused) return;
    paused = !paused;
    pauseButton.textContent = paused ? "▶" : "Ⅱ";
    pauseButton.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
    if (paused) {
      showScreen("TAKE A<br><span>BREATHER</span>", "The echoes will wait right where you left them.", "KEEP GOING");
    } else {
      running = true;
      screen.classList.add("is-hidden");
      lastTime = performance.now();
      requestAnimationFrame(loop);
    }
  }

  function makeParticles(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 3;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 28 + Math.random() * 18, color });
    }
  }

  function shiftWorld() {
    player.phase = player.phase === "dawn" ? "dusk" : "dawn";
    makeParticles(player.x + player.w / 2, player.y + player.h / 2, player.phase === "dawn" ? "#ffd078" : "#bca4ff", 12);
    if (!player.grounded && !player.hopUsed) {
      player.vy = Math.min(player.vy, -9.3);
      player.hopUsed = true;
      showToast("ECHO-HOP!");
    } else {
      showToast(player.phase === "dawn" ? "THE SUN REMEMBERS." : "THE MOON REMEMBERS.");
    }
    updateHud();
  }

  function rewind() {
    if (rewindCharges < 1) {
      showToast("FIND 2 ECHOES TO CHARGE A REWIND.");
      return;
    }
    if (history.length < 45) {
      showToast("LET YOUR STORY UNFOLD A LITTLE FIRST.");
      return;
    }
    const rewindFrames = Math.min(90, history.length - 1);
    const snapshot = history[history.length - rewindFrames];
    player.x = snapshot.x;
    player.y = snapshot.y;
    player.vx = snapshot.vx;
    player.vy = snapshot.vy;
    player.phase = snapshot.phase;
    player.grounded = false;
    player.hopUsed = false;
    player.invulnerable = 50;
    history.length -= rewindFrames;
    rewindCharges -= 1;
    makeParticles(player.x + player.w / 2, player.y + player.h / 2, "#c8b7ff", 18);
    updateHud();
    showToast("TIME BENDS. YOUR ECHOES STAY.");
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function update(dt) {
    tick += dt;
    const step = Math.min(dt / 16.667, 2);
    if (shiftQueued) {
      shiftWorld();
      shiftQueued = false;
    }
    if (rewindQueued) {
      rewind();
      rewindQueued = false;
    }

    const direction = Number(input.right) - Number(input.left);
    if (direction) {
      player.vx += direction * 0.72 * step;
      player.facing = direction;
    } else {
      player.vx *= Math.pow(0.78, step);
    }
    player.vx = Math.max(-4.7, Math.min(4.7, player.vx));

    if (jumpQueued) {
      if (player.grounded) {
        player.vy = -12.3;
        player.grounded = false;
        player.hopUsed = false;
      }
      jumpQueued = false;
    }

    const previousY = player.y;
    player.x += player.vx * step;
    player.x = Math.max(0, Math.min(WORLD_W - player.w, player.x));
    for (const platform of platforms) {
      if (!active(platform)) continue;
      if (player.x < platform.x + platform.w && player.x + player.w > platform.x &&
          previousY < platform.y + platform.h - 4 && previousY + player.h > platform.y + 2) {
        if (player.vx > 0) player.x = platform.x - player.w;
        else if (player.vx < 0) player.x = platform.x + platform.w;
        player.vx = 0;
      }
    }

    const previousBottom = player.y + player.h;
    player.vy += GRAVITY * step;
    player.vy = Math.min(player.vy, 14);
    player.y += player.vy * step;
    player.grounded = false;
    for (const platform of platforms) {
      if (!active(platform) || player.x + player.w <= platform.x || player.x >= platform.x + platform.w) continue;
      if (player.vy >= 0 && previousBottom <= platform.y && player.y + player.h >= platform.y) {
        player.y = platform.y - player.h;
        player.vy = 0;
        player.grounded = true;
        player.hopUsed = false;
      } else if (player.vy < 0 && player.y <= platform.y + platform.h && player.y + player.h > platform.y + platform.h) {
        player.y = platform.y + platform.h;
        player.vy = 0;
      }
    }

    if (player.x > 1120 && player.checkpoint < 1150) {
      player.checkpoint = 1150;
      showToast("CHECKPOINT LIT. THE LIGHT KNOWS YOUR WAY.");
    }
    if (player.y > WORLD_H + 90) respawn();
    if (player.invulnerable > 0) player.invulnerable -= step;

    const shardCountNow = shards.filter(shard => shard.taken).length;
    rewindCharges = Math.max(rewindCharges, Math.floor(shardCountNow / 2));
    for (const shard of shards) {
      if (shard.taken || shard.phase !== player.phase) continue;
      if (Math.abs(player.x + player.w / 2 - shard.x) < 22 && Math.abs(player.y + player.h / 2 - shard.y) < 23) {
        shard.taken = true;
        makeParticles(shard.x, shard.y, shard.phase === "dawn" ? "#ffd078" : "#c3a9ff", 20);
        const total = shards.filter(item => item.taken).length;
        rewindCharges = Math.max(rewindCharges, Math.floor(total / 2));
        showToast(total % 2 === 0 ? "ECHO FOUND. REWIND CHARGED." : "ECHO FOUND. THE SKY STIRS.");
        updateHud();
      }
    }

    if (player.x > 2190 && player.grounded) {
      if (shards.filter(shard => shard.taken).length >= 5) {
        finished = true;
        showScreen("THE SKY<br><span>REMEMBERS</span>", `You found ${shards.filter(shard => shard.taken).length} echoes and made it home.<br>The world looks good on you.`, "PLAY AGAIN");
        return;
      }
      if (Math.floor(tick / 45) % 2 === 0) showToast("THE GATE NEEDS 5 ECHOES.");
    }

    history.push({ x: player.x, y: player.y, vx: player.vx, vy: player.vy, phase: player.phase });
    if (history.length > 150) history.shift();
    for (const particle of particles) {
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
      particle.vy += 0.08 * step;
      particle.life -= step;
    }
    particles = particles.filter(particle => particle.life > 0);

    const viewWidth = canvas.clientWidth / (canvas.clientHeight / WORLD_H);
    cameraX = Math.max(0, Math.min(WORLD_W - viewWidth, player.x - viewWidth * 0.38));
    updateJourneyProgress();
  }

  function drawBackground(viewWidth) {
    const dusk = player.phase === "dusk";
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, dusk ? "#242149" : "#42406c");
    sky.addColorStop(.58, dusk ? "#65518c" : "#e58d83");
    sky.addColorStop(1, dusk ? "#bc789b" : "#ffd18a");
    ctx.fillStyle = sky;
    ctx.fillRect(cameraX, 0, viewWidth, WORLD_H);

    ctx.save();
    ctx.globalAlpha = dusk ? .72 : .85;
    const orbX = cameraX + viewWidth * .78;
    ctx.fillStyle = dusk ? "#e8d8ff" : "#ffedbb";
    ctx.beginPath();
    ctx.arc(orbX, 126, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = .15;
    ctx.beginPath();
    ctx.arc(orbX, 126, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (const star of stars) {
      const screenX = star.x + cameraX * .6;
      if (screenX < cameraX - 10 || screenX > cameraX + viewWidth + 10) continue;
      ctx.globalAlpha = (dusk ? .55 : .32) + Math.sin((tick + star.blink) / 18) * .18;
      ctx.fillStyle = "#fff8de";
      ctx.fillRect(screenX, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;

    drawHills(cameraX * .28, 395, "#585079", .67, viewWidth);
    drawHills(cameraX * .48, 445, dusk ? "#433c69" : "#66527a", .78, viewWidth);
  }

  function drawHills(offset, baseline, color, parallax, viewWidth) {
    const start = Math.floor(offset / 260) * 260;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cameraX, WORLD_H);
    for (let x = start; x < offset + viewWidth + 300; x += 260) {
      const sx = x - offset + cameraX;
      ctx.lineTo(sx, baseline);
      ctx.lineTo(sx + 125, baseline - 54 - (Math.floor(x / 260) % 2) * 28);
      ctx.lineTo(sx + 260, baseline);
    }
    ctx.lineTo(cameraX + viewWidth, WORLD_H);
    ctx.closePath();
    ctx.fill();
  }

  function drawPlatforms(viewWidth) {
    for (const platform of platforms) {
      if (platform.x + platform.w < cameraX || platform.x > cameraX + viewWidth) continue;
      const solid = active(platform);
      const dawnColor = player.phase === "dawn";
      ctx.globalAlpha = solid ? 1 : .22;
      ctx.fillStyle = platform.phase === "both" ? "#312b51" : dawnColor ? "#744f69" : "#514775";
      ctx.fillRect(platform.x, platform.y, platform.w, platform.h);
      ctx.fillStyle = platform.phase === "both" ? "#ccb18d" : platform.phase === "dawn" ? "#ffd078" : "#c3a9ff";
      ctx.fillRect(platform.x, platform.y, platform.w, 5);
      ctx.fillStyle = "rgba(255,255,255,.12)";
      for (let x = platform.x + 12; x < platform.x + platform.w - 8; x += 34) {
        ctx.fillRect(x, platform.y + 14, 3, 3);
      }
      if (platform.h > 30) {
        ctx.fillStyle = "rgba(15,13,35,.28)";
        for (let x = platform.x + 15; x < platform.x + platform.w; x += 36) {
          ctx.fillRect(x, platform.y + 28, 14, 8);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawShard(shard) {
    if (shard.taken) return;
    const activeShard = shard.phase === player.phase;
    ctx.save();
    ctx.globalAlpha = activeShard ? 1 : .35;
    ctx.translate(shard.x, shard.y + Math.sin(tick / 13 + shard.x) * 4);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = shard.phase === "dawn" ? "#ffe39b" : "#d0baff";
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = "#fff9e8";
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawBeacon() {
    const x = 1190;
    ctx.fillStyle = "#3e345d";
    ctx.fillRect(x - 15, 468, 30, 32);
    ctx.fillStyle = player.checkpoint > 72 ? "#b8ffcf" : "#a48cae";
    ctx.fillRect(x - 4, 444, 8, 24);
    ctx.fillRect(x - 8, 438, 16, 8);
    ctx.globalAlpha = .14 + Math.sin(tick / 12) * .06;
    ctx.beginPath();
    ctx.arc(x, 444, 26, 0, Math.PI * 2);
    ctx.fillStyle = "#b8ffcf";
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawGate() {
    const x = 2240;
    const open = shards.filter(shard => shard.taken).length >= 5;
    ctx.fillStyle = "#33294e";
    ctx.fillRect(x - 25, 410, 50, 90);
    ctx.fillStyle = open ? "#ffc96a" : "#9b85b7";
    ctx.fillRect(x - 17, 420, 34, 80);
    ctx.fillStyle = open ? "#fff0bc" : "#17162b";
    ctx.fillRect(x - 9, 430, 18, 70);
    ctx.fillStyle = "#e3c9ff";
    ctx.fillRect(x - 4, 456, 8, 8);
    if (open) {
      ctx.globalAlpha = .1 + Math.sin(tick / 8) * .05;
      ctx.fillStyle = "#ffd88b";
      ctx.fillRect(x - 38, 400, 76, 100);
      ctx.globalAlpha = 1;
    }
  }

  function drawPlayer() {
    if (player.invulnerable > 0 && Math.floor(tick / 5) % 2 === 0) return;
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    ctx.save();
    if (player.facing < 0) {
      ctx.translate(x + player.w, 0);
      ctx.scale(-1, 1);
      ctx.translate(-x, 0);
    }
    const scarf = player.phase === "dawn" ? "#ff8e72" : "#b8a0ff";
    ctx.fillStyle = "#302b4d";
    ctx.fillRect(x + 5, y + 12, 19, 26);
    ctx.fillStyle = "#f4cba3";
    ctx.fillRect(x + 7, y + 2, 15, 15);
    ctx.fillStyle = "#332943";
    ctx.fillRect(x + 5, y, 18, 6);
    ctx.fillRect(x + 7, y + 7, 4, 3);
    ctx.fillStyle = "#28243e";
    ctx.fillRect(x + 16, y + 8, 3, 3);
    ctx.fillStyle = scarf;
    ctx.fillRect(x + 4, y + 16, 22, 5);
    ctx.fillRect(x + (Math.sin(tick / 5) > 0 ? 1 : 3), y + 18, 5, 12);
    ctx.fillStyle = "#efc96d";
    ctx.fillRect(x + 7, y + 22, 15, 3);
    ctx.fillStyle = "#29243e";
    const stride = player.grounded && Math.abs(player.vx) > .3 ? Math.sin(tick / 3) * 3 : 0;
    ctx.fillRect(x + 7, y + 36, 6, 6 + stride);
    ctx.fillRect(x + 17, y + 36, 6, 6 - stride);
    ctx.restore();
  }

  function draw() {
    const scale = canvas.clientHeight / WORLD_H;
    const viewWidth = canvas.clientWidth / scale;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, viewWidth, WORLD_H);
    ctx.save();
    ctx.translate(-cameraX, 0);
    drawBackground(viewWidth);
    drawPlatforms(viewWidth);
    drawBeacon();
    for (const shard of shards) drawShard(shard);
    drawGate();
    for (const particle of particles) {
      ctx.globalAlpha = Math.min(1, particle.life / 18);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, 4, 4);
    }
    ctx.globalAlpha = 1;
    drawPlayer();
    ctx.restore();
  }

  function loop(now) {
    if (!running || paused || finished) return;
    const dt = Math.min(now - lastTime, 34);
    lastTime = now;
    update(dt);
    draw();
    if (running && !paused) requestAnimationFrame(loop);
  }

  const keyMap = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    Space: "jump", ArrowUp: "jump", KeyW: "jump"
  };
  window.addEventListener("keydown", event => {
    if (event.code in keyMap) {
      event.preventDefault();
      const action = keyMap[event.code];
      if (action === "jump" && !input.jump) jumpQueued = true;
      input[action] = true;
    } else if (event.code === "KeyX" && !event.repeat) {
      shiftQueued = true;
    } else if (event.code === "KeyR" && !event.repeat) {
      rewindQueued = true;
    } else if (event.code === "Escape") {
      togglePause();
    }
  });
  window.addEventListener("keyup", event => {
    if (event.code in keyMap) input[keyMap[event.code]] = false;
  });
  window.addEventListener("blur", () => {
    input.left = false;
    input.right = false;
    input.jump = false;
  });

  document.querySelectorAll("[data-control]").forEach(button => {
    const action = button.dataset.control;
    const press = event => {
      event.preventDefault();
      if (action === "shift") shiftQueued = true;
      else if (action === "rewind") rewindQueued = true;
      else if (action === "jump") {
        if (!input.jump) jumpQueued = true;
        input.jump = true;
      } else input[action] = true;
    };
    const release = event => {
      event.preventDefault();
      if (action === "jump" || action === "left" || action === "right") input[action] = false;
    };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("pointerleave", release);
  });

  startButton.addEventListener("click", () => {
    if (finished) resetGame();
    else if (paused) togglePause();
    else startGame();
  });
  pauseButton.addEventListener("click", togglePause);
  updateHud();
  resize();
  draw();
})();
