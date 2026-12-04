(() => {
  "use strict";

  const DURATION = 30;
  const WET_MAX = 100;
  const HIT_WET = 18;
  const WET_LABELS = [
    { max: 24, text: "ほぼ乾き" },
    { max: 55, text: "少しぬれ" },
    { max: 84, text: "かなりぬれ" },
    { max: Infinity, text: "ずぶ濡れ寸前" },
  ];

  const app = document.getElementById("app");
  const stage = document.getElementById("stage");
  const playerEl = document.getElementById("player");
  const eaveEl = document.getElementById("eave");
  const hud = document.getElementById("hud");
  const timerEl = document.getElementById("timer");
  const dryScoreEl = document.getElementById("dryScore");
  const wetFill = document.getElementById("wetFill");
  const wetLabel = document.getElementById("wetLabel");
  const touchControls = document.getElementById("touchControls");
  const titlePanel = document.getElementById("titlePanel");
  const resultPanel = document.getElementById("resultPanel");
  const btnStart = document.getElementById("btnStart");
  const btnRetry = document.getElementById("btnRetry");
  const btnTitle = document.getElementById("btnTitle");
  const btnLeft = document.getElementById("btnLeft");
  const btnRight = document.getElementById("btnRight");
  const resultKicker = document.getElementById("resultKicker");
  const resultTitle = document.getElementById("resultTitle");
  const resultLine = document.getElementById("resultLine");
  const statTime = document.getElementById("statTime");
  const statDry = document.getElementById("statDry");

  const state = {
    playing: false,
    playerX: 0.5,
    keys: { left: false, right: false },
    touch: { left: false, right: false },
    drops: [],
    wet: 0,
    elapsed: 0,
    nextSpawn: 0,
    eave: null,
    nextEave: 0,
    eaveCooldown: 0,
    raf: 0,
    lastTs: 0,
  };

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function stageSize() {
    return {
      w: stage.clientWidth || app.clientWidth,
      h: stage.clientHeight || app.clientHeight,
    };
  }

  function dryness() {
    return Math.max(0, Math.round(100 - state.wet));
  }

  function wetStage() {
    if (state.wet >= 70) return 3;
    if (state.wet >= 40) return 2;
    return 1;
  }

  function syncWetUI() {
    const pct = clamp((state.wet / WET_MAX) * 100, 0, 100);
    wetFill.style.width = `${pct}%`;
    wetFill.classList.toggle("stage-2", wetStage() === 2);
    wetFill.classList.toggle("stage-3", wetStage() >= 3);
    const label = WET_LABELS.find((w) => state.wet <= w.max);
    wetLabel.textContent = label ? label.text : "ずぶ濡れ寸前";
    dryScoreEl.textContent = String(dryness());
    playerEl.classList.toggle("wetting", state.wet >= 30);
  }

  function placePlayer() {
    const { w } = stageSize();
    const px = clamp(state.playerX, 0.08, 0.92) * w;
    playerEl.style.left = `${px}px`;
  }

  function clearDrops() {
    for (const d of state.drops) d.el.remove();
    state.drops = [];
  }

  function hideEave() {
    state.eave = null;
    eaveEl.hidden = true;
    playerEl.classList.remove("safe");
  }

  function spawnEave() {
    const { w } = stageSize();
    const widthRatio = rand(0.24, 0.34);
    const cx = rand(0.2, 0.8);
    state.eave = {
      cx,
      widthRatio,
      life: rand(3.2, 4.6),
    };
    eaveEl.hidden = false;
    eaveEl.style.width = `${widthRatio * 100}%`;
    eaveEl.style.left = `${cx * w}px`;
  }

  function underEave() {
    if (!state.eave) return false;
    const half = state.eave.widthRatio / 2;
    return Math.abs(state.playerX - state.eave.cx) <= half * 0.92;
  }

  function spawnCurve(elapsed) {
    // Early sparse → late denser
    const t = clamp(elapsed / DURATION, 0, 1);
    const spawnMin = 0.28 - t * 0.14;
    const spawnMax = 0.55 - t * 0.22;
    const fallMin = 220 + t * 90;
    const fallMax = 320 + t * 140;
    return {
      spawnMin: Math.max(0.1, spawnMin),
      spawnMax: Math.max(0.18, spawnMax),
      fallMin,
      fallMax,
      burst: t > 0.55 && Math.random() < 0.22 ? 2 : 1,
    };
  }

  function spawnDrop() {
    const curve = spawnCurve(state.elapsed);
    const { w } = stageSize();
    const streak = Math.random() < 0.35;
    const el = document.createElement("div");
    el.className = streak ? "raindrop streak" : "raindrop";
    const x = rand(0.06, 0.94) * w;
    const h = streak ? rand(22, 34) : rand(14, 22);
    const dropW = streak ? 2.5 : 3.5;
    el.style.height = `${h}px`;
    el.style.width = `${dropW}px`;
    el.style.left = `${x}px`;
    el.style.top = `-${h}px`;
    stage.appendChild(el);
    state.drops.push({
      el,
      x,
      y: -h,
      w: dropW + 4,
      h,
      speed: rand(curve.fallMin, curve.fallMax),
      hit: false,
    });
  }

  function playerRect() {
    const { w, h } = stageSize();
    const pw = 28;
    const ph = 44;
    const cx = state.playerX * w;
    const bottom = h * 0.16;
    return {
      left: cx - pw / 2,
      right: cx + pw / 2,
      top: h - bottom - ph,
      bottom: h - bottom,
    };
  }

  function dropRect(d) {
    return {
      left: d.x - d.w / 2,
      right: d.x + d.w / 2,
      top: d.y,
      bottom: d.y + d.h,
    };
  }

  function overlaps(a, b) {
    const pad = 3;
    return !(
      a.right - pad < b.left + pad ||
      a.left + pad > b.right - pad ||
      a.bottom - pad < b.top + pad ||
      a.top + pad > b.bottom - pad
    );
  }

  function showTitle() {
    cancelAnimationFrame(state.raf);
    state.playing = false;
    clearDrops();
    hideEave();
    hud.hidden = true;
    touchControls.hidden = true;
    resultPanel.hidden = true;
    titlePanel.hidden = false;
    playerEl.hidden = true;
    playerEl.classList.remove("soaked", "wetting", "safe");
  }

  function resultCopy(cleared) {
    const dry = dryness();
    if (!cleared) {
      return {
        kicker: "ずぶ濡れ…",
        title: "駅の前で諦めた",
        line: "コンビニ袋、買うしかない夜。",
      };
    }
    if (dry >= 80) {
      return {
        kicker: "駅到着",
        title: "乾いたまま改札へ",
        line: "隙間を縫えた夜。傘はいらない、今日は。",
      };
    }
    if (dry >= 50) {
      return {
        kicker: "駅到着",
        title: "ぎりぎり乾き",
        line: "袖は少しぬれた。でも髪はまだマシ。",
      };
    }
    return {
      kicker: "駅到着",
      title: "ぬれながら到達",
      line: "到着はした。タオルは別途必要。",
    };
  }

  function showResult(cleared) {
    cancelAnimationFrame(state.raf);
    state.playing = false;
    hud.hidden = true;
    touchControls.hidden = true;
    titlePanel.hidden = true;
    resultPanel.hidden = false;
    playerEl.classList.toggle("soaked", !cleared);

    const survived = Math.min(state.elapsed, DURATION);
    const dry = dryness();
    const copy = resultCopy(cleared);
    resultKicker.textContent = copy.kicker;
    resultTitle.textContent = copy.title;
    resultLine.textContent = copy.line;
    statTime.textContent = survived.toFixed(1);
    statDry.textContent = String(dry);
  }

  function applyHit() {
    state.wet = clamp(state.wet + HIT_WET, 0, WET_MAX);
    syncWetUI();
    playerEl.classList.add("soaked");
    window.setTimeout(() => playerEl.classList.remove("soaked"), 280);
    if (state.wet >= WET_MAX) {
      showResult(false);
      return true;
    }
    return false;
  }

  function startGame() {
    clearDrops();
    hideEave();
    state.playing = true;
    state.wet = 0;
    state.elapsed = 0;
    state.nextSpawn = 0.4;
    state.nextEave = 2.2;
    state.eaveCooldown = 0;
    state.playerX = 0.5;
    state.keys.left = false;
    state.keys.right = false;
    state.touch.left = false;
    state.touch.right = false;
    state.lastTs = 0;

    titlePanel.hidden = true;
    resultPanel.hidden = true;
    hud.hidden = false;
    touchControls.hidden = false;
    playerEl.hidden = false;
    playerEl.classList.remove("soaked", "wetting", "safe");
    timerEl.textContent = DURATION.toFixed(1);
    syncWetUI();
    placePlayer();

    state.raf = requestAnimationFrame(loop);
  }

  function loop(ts) {
    if (!state.playing) return;
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;

    const movingLeft = state.keys.left || state.touch.left;
    const movingRight = state.keys.right || state.touch.right;
    const speed = 0.82;
    if (movingLeft && !movingRight) state.playerX -= speed * dt;
    if (movingRight && !movingLeft) state.playerX += speed * dt;
    state.playerX = clamp(state.playerX, 0.08, 0.92);
    placePlayer();

    state.elapsed += dt;
    const remain = Math.max(0, DURATION - state.elapsed);
    timerEl.textContent = remain.toFixed(1);

    // Eave lifecycle
    if (state.eave) {
      state.eave.life -= dt;
      const { w } = stageSize();
      eaveEl.style.left = `${state.eave.cx * w}px`;
      const safe = underEave();
      playerEl.classList.toggle("safe", safe);
      if (state.eave.life <= 0) {
        hideEave();
        state.eaveCooldown = rand(1.4, 2.4);
      }
    } else {
      playerEl.classList.remove("safe");
      state.eaveCooldown = Math.max(0, state.eaveCooldown - dt);
      state.nextEave -= dt;
      if (state.nextEave <= 0 && state.eaveCooldown <= 0) {
        spawnEave();
        state.nextEave = rand(4.5, 7.2);
      }
    }

    // Rain spawn
    const curve = spawnCurve(state.elapsed);
    state.nextSpawn -= dt;
    if (state.nextSpawn <= 0) {
      for (let i = 0; i < curve.burst; i += 1) spawnDrop();
      state.nextSpawn = rand(curve.spawnMin, curve.spawnMax);
    }

    const { h } = stageSize();
    const pRect = playerRect();
    const safeNow = underEave();

    for (let i = state.drops.length - 1; i >= 0; i -= 1) {
      const d = state.drops[i];
      d.y += d.speed * dt;
      d.el.style.top = `${d.y}px`;

      if (!d.hit && !safeNow && overlaps(pRect, dropRect(d))) {
        d.hit = true;
        d.el.style.opacity = "0.2";
        if (applyHit()) return;
      }

      if (d.y > h + 40) {
        d.el.remove();
        state.drops.splice(i, 1);
      }
    }

    if (state.elapsed >= DURATION) {
      showResult(true);
      return;
    }

    state.raf = requestAnimationFrame(loop);
  }

  function bindHold(button, side) {
    const down = (e) => {
      e.preventDefault();
      state.touch[side] = true;
    };
    const up = (e) => {
      e.preventDefault();
      state.touch[side] = false;
    };
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointerleave", up);
    button.addEventListener("pointercancel", up);
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      state.keys.left = true;
      e.preventDefault();
    }
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      state.keys.right = true;
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      state.keys.left = false;
    }
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      state.keys.right = false;
    }
  });

  window.addEventListener("blur", () => {
    state.keys.left = false;
    state.keys.right = false;
    state.touch.left = false;
    state.touch.right = false;
  });

  window.addEventListener("resize", () => {
    if (!state.playing) return;
    placePlayer();
    if (state.eave) {
      const { w } = stageSize();
      eaveEl.style.left = `${state.eave.cx * w}px`;
      eaveEl.style.width = `${state.eave.widthRatio * 100}%`;
    }
  });

  bindHold(btnLeft, "left");
  bindHold(btnRight, "right");

  btnStart.addEventListener("click", startGame);
  btnRetry.addEventListener("click", startGame);
  btnTitle.addEventListener("click", showTitle);

  showTitle();
})();
