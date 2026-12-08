(() => {
  const LEVELS = [
    { name: "Silent Harbor", icon: "〰", biome: "harbor", feature: "reef" },
    { name: "Lantern Kelp Forest", icon: "✦", biome: "kelp", feature: "kelp" },
    { name: "Glass Wreck", icon: "◇", biome: "wreck", feature: "wreck" },
    { name: "Echo Trench", icon: "⌁", biome: "trench", feature: "ore" },
    { name: "Last Ascent", icon: "⬡", biome: "ascent", feature: "mixed" }
  ];
  const GLYPHS = ["◈", "✦", "⌘", "△", "≈"];
  const SAVE_KEY = "cobalt-periscope-campaign-v1";
  const MAX_HULL = 3;
  const MAX_AIM = 180;
  const AIM_SPEED = 92;
  const AIM_TAP_STEP = 4;
  const MOVE_SPEED = 23;
  const SCAN_DRAIN = 8;
  const ENERGY_RECHARGE = 7;

  const screens = Array.from(document.querySelectorAll(".screen"));
  const screenById = new Map(screens.map((screen) => [screen.id, screen]));
  const gameplayScreen = document.getElementById("gameplay");
  const gameplayArea = document.getElementById("gameplay-area");
  const playerElement = document.getElementById("player-submarine");
  const objectLayer = document.getElementById("world-objects");
  const safeCorridor = document.getElementById("safe-corridor");
  const levelGrid = document.getElementById("level-grid");
  const heldControls = new Map();
  const scanButtons = document.querySelectorAll(".touch-scan");
  const directionReadout = document.getElementById("periscope-direction");
  const scanStatus = document.getElementById("periscope-status");

  const ui = {
    missionTitle: document.getElementById("mission-title"),
    phase: document.getElementById("phase-readout"),
    energy: document.getElementById("energy-readout"),
    energyMeter: document.getElementById("energy-meter"),
    health: document.getElementById("health-value"),
    actions: document.getElementById("moves-readout"),
    score: document.getElementById("score-readout"),
    objective: document.getElementById("mission-objective"),
    objectiveProgress: document.getElementById("objective-progress-bar"),
    objectiveLabel: document.getElementById("objective-progress-label"),
    puzzleHint: document.getElementById("puzzle-hint"),
    glyphStatus: document.getElementById("glyph-status"),
    symbolConsole: document.getElementById("symbol-console"),
    selectedGlyph: document.getElementById("selected-glyph"),
    radio: document.getElementById("radio-message"),
    radioSource: document.getElementById("radio-source"),
    phaseClearCopy: document.getElementById("phase-clear-copy"),
    phaseClearScore: document.getElementById("phase-clear-score"),
    levelCompleteTitle: document.getElementById("level-complete-title"),
    levelCompleteCopy: document.getElementById("level-complete-copy"),
    finalScore: document.getElementById("final-score")
  };

  function makeDefaultProgress() {
    return { completed: LEVELS.map(() => 0), score: 0 };
  }

  function loadProgress() {
    try {
      const saved = window.localStorage.getItem(SAVE_KEY);
      if (!saved) return makeDefaultProgress();

      const parsed = JSON.parse(saved);
      if (!parsed || !Array.isArray(parsed.completed) || parsed.completed.length !== LEVELS.length) {
        throw new Error("Campaign save has an unsupported shape.");
      }

      const completed = parsed.completed.map((value) => {
        const count = Number(value);
        return Number.isFinite(count) ? Math.max(0, Math.min(5, Math.floor(count))) : 0;
      });
      for (let index = 1; index < completed.length; index += 1) {
        if (completed[index - 1] < 5) completed[index] = 0;
      }

      const score = Number(parsed.score);
      return {
        completed,
        score: Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0
      };
    } catch (error) {
      console.warn("Cobalt Periscope could not read campaign progress; starting a fresh campaign.", error);
      return makeDefaultProgress();
    }
  }

  let progress = loadProgress();
  const game = {
    levelIndex: 0,
    phaseIndex: 0,
    phase: null,
    x: 10,
    y: 50,
    checkpointX: 10,
    checkpointY: 50,
    aim: 0,
    scanning: false,
    energy: 100,
    maxEnergy: 100,
    hull: MAX_HULL,
    actions: 14,
    maxActions: 14,
    score: progress.score,
    signalKnown: false,
    signalCollected: false,
    relayKnown: false,
    selectedGlyph: null,
    corridorKnown: false,
    lastCollisionAt: -Infinity,
    lastUiUpdate: 0,
    phaseFinished: false,
    totalRescues: 0,
    started: false,
    frame: 0,
    previousFrame: 0
  };

  function setRadio(message, source) {
    ui.radio.textContent = `“${message}”`;
    if (source) ui.radioSource.innerHTML = `— ${source} <span>·</span> LIVE`;
  }

  function showScreen(id) {
    const nextScreen = screenById.get(id);
    if (!nextScreen) return;

    if (nextScreen !== gameplayScreen) {
      clearHeldControls();
      setScanMode(false, false);
      game.previousFrame = 0;
    }

    screens.forEach((screen) => {
      screen.hidden = screen !== nextScreen;
    });

    if (id === "level-select") renderLevelCards();
    const heading = nextScreen.querySelector("h1, h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }

    if (nextScreen === gameplayScreen) startGameLoop();
  }

  function setScanMode(active, announce) {
    if (active && game.energy <= 0) {
      if (announce !== false) setRadio("Scanner energy is depleted. Let the capacitor recharge before scanning.", "CONTROL");
      return false;
    }

    game.scanning = active;
    gameplayScreen.classList.toggle("is-scanning", active);
    gameplayArea.classList.toggle("is-scanning", active);
    playerElement.classList.toggle("is-scanning", active);
    scanStatus.textContent = active ? "ACTIVE · THRUST 40%" : "STANDBY";
    scanButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-label", active ? "Deactivate periscope scan" : "Activate periscope scan");
      button.textContent = active ? "STOP SCAN" : "SCAN";
    });

    if (announce !== false && active) setRadio("Periscope online. Sweep slowly; hidden signatures will appear in the beam.", "CONTROL");
    if (announce !== false && !active) setRadio("Periscope offline. Capacitor recharging.", "CONTROL");
    return true;
  }

  function clearHeldControls() {
    heldControls.clear();
    playerElement.classList.remove("is-thrusting");
  }

  function renderLevelCards() {
    levelGrid.replaceChildren();
    LEVELS.forEach((level, index) => {
      const unlocked = index === 0 || progress.completed[index - 1] === 5;
      const completed = progress.completed[index];
      const card = document.createElement("article");
      card.className = `level-card level-card--${level.biome}${unlocked ? " level-card--unlocked" : " level-card--locked"}`;
      const primaryLabel = completed >= 5 ? "REPLAY REGION" : completed > 0 ? `CONTINUE · PHASE ${completed + 1}` : "DIVE IN";
      const status = !unlocked ? "LOCKED · COMPLETE THE PREVIOUS REGION" : completed >= 5 ? "REGION COMPLETE" : `${completed} / 5 PHASES RESTORED`;

      card.innerHTML = `
        <span class="level-card__number">${String(index + 1).padStart(2, "0")}</span>
        <span class="level-card__icon" aria-hidden="true">${level.icon}</span>
        <span class="level-card__name">${level.name}</span>
        <span class="level-card__detail">${status}</span>
        <span class="level-card__progress" aria-label="${completed} of 5 phases complete"><i style="width:${completed * 20}%"></i></span>
        <span class="level-card__actions">
          <button type="button" class="level-card__start" data-level-start="${index}" ${unlocked ? "" : "disabled"}>${unlocked ? primaryLabel : "LOCKED"}</button>
          <button type="button" class="level-card__replay" data-level-replay="${index}" ${unlocked ? "" : "disabled"}>REPLAY FROM PHASE 1</button>
        </span>`;
      levelGrid.append(card);
    });
  }

  function getNextUnfinishedLevel() {
    const index = progress.completed.findIndex((count) => count < 5);
    return index < 0 ? 0 : index;
  }

  function createPhase(levelIndex, phaseIndex) {
    const phaseNumber = phaseIndex + 1;
    const levelNumber = levelIndex + 1;
    const signalY = 50 + (((levelIndex + phaseIndex) % 3) - 1) * 4;
    const relayY = 50 + (((levelIndex * 2 + phaseIndex + 1) % 3) - 1) * 5;
    const hazardCount = Math.min(7, Math.floor((levelIndex + phaseIndex + 1) / 2));
    const hazards = Array.from({ length: hazardCount }, (_, index) => {
      const upperSide = (index + phaseIndex) % 2 === 0;
      const y = upperSide
        ? 25 + ((levelIndex + index) % 2) * 8
        : 75 - ((phaseIndex + index) % 2) * 8;
      return {
        x: 25 + index * 8.5,
        y,
        kind: LEVELS[levelIndex].feature,
        revealed: false,
        element: null
      };
    });

    return {
      name: LEVELS[levelIndex].name,
      phaseNumber,
      levelNumber,
      biome: LEVELS[levelIndex].biome,
      symbol: GLYPHS[(levelIndex * 2 + phaseIndex) % GLYPHS.length],
      signal: { x: 39 + (phaseIndex % 3) * 2, y: signalY, element: null },
      relay: { x: 83, y: relayY, element: null },
      hazards,
      sentry: levelIndex >= 1 ? { x: 58, y: 50, element: null, revealed: false } : null,
      ore: levelIndex >= 3 ? { x: 67, y: 50, element: null, revealed: false, active: false } : null,
      moveBudget: Math.max(10, 16 - levelIndex - phaseIndex),
      scanRange: 465
    };
  }

  function makeEntity(type, label, x, y, glyph) {
    const element = document.createElement("div");
    element.className = `world-object world-object--${type}`;
    element.style.left = `${x}%`;
    element.style.top = `${y}%`;
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", `${label}, hidden`);
    element.setAttribute("aria-hidden", "true");

    const icon = document.createElement("span");
    icon.className = "world-object__icon";
    icon.textContent = glyph || "?";
    const text = document.createElement("span");
    text.className = "world-object__label";
    text.textContent = label;
    element.append(icon, text);
    return element;
  }

  function startGame(levelIndex, phaseIndex) {
    const chosenLevel = Number.isInteger(levelIndex) ? levelIndex : getNextUnfinishedLevel();
    if (chosenLevel < 0 || chosenLevel >= LEVELS.length) return;
    if (chosenLevel > 0 && progress.completed[chosenLevel - 1] < 5) {
      setRadio("Control has not cleared that region yet. Restore all five relays in the previous region first.");
      showScreen("level-select");
      return;
    }

    game.levelIndex = chosenLevel;
    game.phaseIndex = Number.isInteger(phaseIndex)
      ? Math.max(0, Math.min(4, phaseIndex))
      : Math.min(progress.completed[chosenLevel], 4);
    game.score = progress.score;
    startPhase();
    showScreen("gameplay");
  }

  function startPhase() {
    const phase = createPhase(game.levelIndex, game.phaseIndex);
    game.phase = phase;
    game.x = 10;
    game.y = 50;
    game.checkpointX = game.x;
    game.checkpointY = game.y;
    game.aim = 0;
    game.maxEnergy = 100 - game.levelIndex * 4 - game.phaseIndex * 2;
    game.energy = game.maxEnergy;
    game.hull = MAX_HULL;
    game.actions = phase.moveBudget;
    game.maxActions = phase.moveBudget;
    game.signalKnown = false;
    game.signalCollected = false;
    game.relayKnown = false;
    game.selectedGlyph = null;
    game.corridorKnown = false;
    game.phaseFinished = false;
    game.lastCollisionAt = -Infinity;
    game.lastUiUpdate = 0;
    clearHeldControls();
    setScanMode(false, false);

    gameplayArea.dataset.biome = phase.biome;
    gameplayArea.classList.remove("is-scanning");
    safeCorridor.classList.remove("is-revealed");
    objectLayer.replaceChildren();
    phase.signal.element = makeEntity("signal", "SIGNAL ECHO", phase.signal.x, phase.signal.y, "?");
    phase.relay.element = makeEntity("relay", "RESONANCE RELAY", phase.relay.x, phase.relay.y, "?");
    objectLayer.append(phase.signal.element, phase.relay.element);

    phase.hazards.forEach((hazard, index) => {
      hazard.element = makeEntity("hazard", `${phase.name.toUpperCase()} OBSTRUCTION ${index + 1}`, hazard.x, hazard.y, "!");
      hazard.element.classList.add(`world-object--${hazard.kind}`);
      objectLayer.append(hazard.element);
    });

    if (phase.sentry) {
      phase.sentry.element = makeEntity("sentry", "PATROLING DEEP-SEA SENTRY", phase.sentry.x, phase.sentry.y, "◉");
      objectLayer.append(phase.sentry.element);
    }
    if (phase.ore) {
      phase.ore.element = makeEntity("ore", "MAGNETIC ORE TREMOR", phase.ore.x, phase.ore.y, "✹");
      objectLayer.append(phase.ore.element);
    }

    playerElement.style.setProperty("--sub-x", `${game.x}%`);
    playerElement.style.setProperty("--sub-y", `${game.y}%`);
    playerElement.style.setProperty("--periscope-angle", "0deg");
    ui.missionTitle.textContent = phase.name.toUpperCase();
    ui.phase.textContent = `${String(game.phaseIndex + 1).padStart(2, "0")} / 05`;
    ui.objective.textContent = "Scan the water ahead to reveal the hidden signal echo.";
    ui.objectiveProgress.style.width = `${(progress.completed[game.levelIndex] / 5) * 100}%`;
    ui.objectiveLabel.textContent = `PHASE ${game.phaseIndex + 1} OF 5 · ${progress.completed[game.levelIndex]} COMPLETE`;
    ui.puzzleHint.textContent = "Scan the signal echo to reveal its glyph.";
    ui.glyphStatus.textContent = "SIGNAL UNKNOWN";
    ui.selectedGlyph.textContent = "NO GLYPH SELECTED";
    ui.phaseClearCopy.textContent = "";
    renderSymbolChoices();
    updateHud();
    setRadio(`Nautilus, this is Control. The ${phase.name} relay is dark. Sweep for the signal echo and follow its safe corridor.`);
    game.started = true;
    updateMissionMessage();
  }

  function renderSymbolChoices() {
    ui.symbolConsole.replaceChildren();
    GLYPHS.forEach((glyph, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "glyph-choice";
      button.dataset.glyph = glyph;
      button.disabled = !game.signalCollected;
      button.setAttribute("aria-label", `Choose glyph ${glyph}, slot ${index + 1}`);
      button.setAttribute("aria-pressed", String(game.selectedGlyph === glyph));
      button.textContent = glyph;
      ui.symbolConsole.append(button);
    });
  }

  function updateHud() {
    ui.energy.textContent = String(Math.ceil(game.energy));
    ui.energyMeter.style.width = `${Math.max(0, Math.min(100, (game.energy / game.maxEnergy) * 100))}%`;
    ui.health.textContent = `${game.hull} / ${MAX_HULL}`;
    ui.actions.textContent = `${game.actions} / ${game.maxActions}`;
    ui.score.textContent = String(game.score).padStart(4, "0");
    ui.health.parentElement.classList.toggle("hull-status--damaged", game.hull < MAX_HULL);
    gameplayArea.classList.toggle("energy-critical", game.energy < 25);
  }

  function updateMissionMessage() {
    if (!game.signalKnown) {
      ui.objective.textContent = "Scan the water ahead to reveal the hidden signal echo.";
      ui.puzzleHint.textContent = "Sweep the beam over the signal field.";
      ui.glyphStatus.textContent = "SIGNAL UNKNOWN";
      return;
    }
    if (!game.signalCollected) {
      ui.objective.textContent = "Approach the revealed signal and press E to recover its glyph.";
      ui.puzzleHint.textContent = `Signal glyph revealed: ${game.phase.symbol}. Reach the echo and interact.`;
      ui.glyphStatus.textContent = `ECHO ${game.phase.symbol}`;
      return;
    }
    if (!game.relayKnown) {
      ui.objective.textContent = "Signal recovered. Scan farther ahead to locate its matching relay.";
      ui.puzzleHint.textContent = `Choose glyph ${game.phase.symbol}, then find the amber relay.`;
      ui.glyphStatus.textContent = `MATCH ${game.phase.symbol}`;
      return;
    }
    ui.objective.textContent = "Tune the matching glyph, reach the relay, aim at it while scanning, then press E.";
    ui.puzzleHint.textContent = `Match ${game.phase.symbol}, align the periscope, and activate the relay.`;
    ui.glyphStatus.textContent = `RELAY ${game.phase.symbol}`;
  }

  function saveCampaign() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    } catch (error) {
      console.warn("Cobalt Periscope could not save campaign progress.", error);
      setRadio("Control cannot store progress on this device. The current expedition can continue, but it may not persist.");
    }
  }

  function startGameLoop() {
    if (!game.frame && game.started && !gameplayScreen.hidden) {
      game.previousFrame = 0;
      game.frame = window.requestAnimationFrame(updateGame);
    }
  }

  function normalizeAngle(angle) {
    let normalized = angle;
    while (normalized > 180) normalized -= 360;
    while (normalized < -180) normalized += 360;
    return normalized;
  }

  function distanceTo(target) {
    const dx = (target.x - game.x) * 10;
    const dy = (target.y - game.y) * 6;
    return Math.hypot(dx, dy);
  }

  function angleTo(target) {
    const dx = (target.x - game.x) * 10;
    const dy = (target.y - game.y) * 6;
    return Math.atan2(dy, dx) * (180 / Math.PI);
  }

  function isInBeam(target, range, beamWidth) {
    if (!game.scanning || distanceTo(target) > range) return false;
    return Math.abs(normalizeAngle(angleTo(target) - game.aim)) <= beamWidth;
  }

  function revealEntity(entity, glyph, radioText) {
    if (entity.revealed) return;
    entity.revealed = true;
    entity.element.classList.add("is-revealed");
    entity.element.removeAttribute("aria-hidden");
    entity.element.setAttribute("aria-label", `${entity.element.querySelector(".world-object__label").textContent}, revealed`);
    if (glyph) entity.element.querySelector(".world-object__icon").textContent = glyph;
    if (radioText) setRadio(radioText, "CONTROL");
  }

  function scanForThings() {
    const phase = game.phase;
    if (!phase || !game.scanning) return;

    if (!game.signalKnown && isInBeam(phase.signal, phase.scanRange, 18)) {
      game.signalKnown = true;
      revealEntity(phase.signal, phase.symbol, `Signal echo acquired. The glyph is ${phase.symbol}; recover it and match the relay tuner.`);
      updateMissionMessage();
    }
    if (!game.relayKnown && isInBeam(phase.relay, phase.scanRange, 18)) {
      game.relayKnown = true;
      revealEntity(phase.relay, phase.symbol, `Amber relay located. Its resonance mark is ${phase.symbol}.`);
      updateMissionMessage();
    }
    if (!game.corridorKnown && isInBeam({ x: 60, y: 50 }, 420, 10)) {
      game.corridorKnown = true;
      safeCorridor.classList.add("is-revealed");
      setRadio("Safe current charted. Follow the cyan trail between the shadowed hazards.");
    }
    phase.hazards.forEach((hazard) => {
      if (!hazard.revealed && isInBeam(hazard, 340, 20)) {
        hazard.revealed = true;
        revealEntity(hazard, "!", "Obstacle detected. Keep clear of the marked silhouette.");
      }
    });
    if (phase.sentry && isInBeam(phase.sentry, 360, 20)) {
      if (!phase.sentry.revealed) revealEntity(phase.sentry, "◉", "Motion on sonar. A sentry is patrolling this water.");
      phase.sentry.revealed = true;
    }
    if (phase.ore && isInBeam(phase.ore, 360, 20)) {
      if (!phase.ore.revealed) revealEntity(phase.ore, "✹", "Magnetic ore tremor detected. Wait for its pulse to fade before crossing.");
      phase.ore.revealed = true;
    }
  }

  function updateMovingHazards(timestamp) {
    const phase = game.phase;
    if (phase.sentry) {
      phase.sentry.y = 50 + Math.sin(timestamp * 0.0012 + game.phaseIndex) * (18 + game.levelIndex);
      phase.sentry.element.style.top = `${phase.sentry.y}%`;
    }
    if (phase.ore) {
      phase.ore.active = Math.sin(timestamp * 0.00145 + game.phaseIndex * 1.7) > 0.18;
      phase.ore.element.classList.toggle("is-active", phase.ore.active);
    }
  }

  function isCollidingWithHazard(x, y, timestamp) {
    const point = { x, y };
    if (game.phase.hazards.some((hazard) => distanceBetween(point, hazard) < 40)) return true;
    if (game.phase.sentry && distanceBetween(point, game.phase.sentry) < 47) return true;
    return Boolean(game.phase.ore && game.phase.ore.active && distanceBetween(point, game.phase.ore) < 56);
  }

  function distanceBetween(first, second) {
    return Math.hypot((first.x - second.x) * 10, (first.y - second.y) * 6);
  }

  function handleCollision(timestamp) {
    if (timestamp - game.lastCollisionAt < 1500) return;
    game.lastCollisionAt = timestamp;
    game.hull -= 1;
    game.energy = Math.max(0, game.energy - 18);
    clearHeldControls();
    setScanMode(false, false);
    game.x = game.checkpointX;
    game.y = game.checkpointY;
    playerElement.style.setProperty("--sub-x", `${game.x}%`);
    playerElement.style.setProperty("--sub-y", `${game.y}%`);
    playerElement.classList.add("is-protected");
    window.setTimeout(() => playerElement.classList.remove("is-protected"), 1100);

    if (game.hull <= 0) {
      game.hull = MAX_HULL;
      game.energy = Math.max(game.energy, Math.floor(game.maxEnergy * 0.55));
      game.actions = Math.max(game.actions - 1, 0);
      setRadio("Emergency hull repair complete. Control restored your pressure seals; use the scanned safe corridor.");
    } else {
      setRadio("Impact! Emergency ballast returned you to the last safe checkpoint. Watch for moving hazards.");
    }
    updateHud();
  }

  function updatePlayer(dt, timestamp) {
    const held = Array.from(heldControls.values());
    const aimLeft = held.includes("aim-left");
    const aimRight = held.includes("aim-right");
    const rotate = Number(aimRight) - Number(aimLeft);
    if (rotate) {
      game.aim = Math.max(-MAX_AIM, Math.min(MAX_AIM, game.aim + rotate * AIM_SPEED * dt));
      updateAimReadout();
    }

    const horizontal = Number(held.includes("move-right")) - Number(held.includes("move-left"));
    const vertical = Number(held.includes("move-down")) - Number(held.includes("move-up"));
    const magnitude = Math.hypot(horizontal, vertical) || 1;
    const speed = MOVE_SPEED * (game.scanning ? 0.4 : 1);
    const nextX = Math.max(6, Math.min(94, game.x + (horizontal / magnitude) * speed * dt));
    const nextY = Math.max(12, Math.min(88, game.y + (vertical / magnitude) * speed * dt));
    playerElement.classList.toggle("is-thrusting", Boolean(horizontal || vertical));

    if ((horizontal || vertical) && !isCollidingWithHazard(nextX, nextY, timestamp)) {
      game.x = nextX;
      game.y = nextY;
      playerElement.style.setProperty("--sub-x", `${game.x}%`);
      playerElement.style.setProperty("--sub-y", `${game.y}%`);
    } else if ((horizontal || vertical) && timestamp - game.lastCollisionAt >= 1500) {
      handleCollision(timestamp);
    }
  }

  function updateAimReadout() {
    playerElement.style.setProperty("--periscope-angle", `${game.aim}deg`);
    const rounded = Math.round(game.aim);
    if (rounded === 0) directionReadout.textContent = "0° · FORWARD";
    else directionReadout.textContent = `${Math.abs(rounded)}° · ${rounded < 0 ? "LEFT" : "RIGHT"}`;
  }

  function updateEnergy(dt) {
    if (game.scanning) {
      game.energy = Math.max(0, game.energy - SCAN_DRAIN * dt);
      if (game.energy <= 0) {
        setScanMode(false, false);
        setRadio("Scanner energy depleted. Capacitors are recharging; wait a moment before sweeping again.");
      }
    } else {
      game.energy = Math.min(game.maxEnergy, game.energy + ENERGY_RECHARGE * dt);
    }
  }

  function updateGame(timestamp) {
    game.frame = 0;
    if (gameplayScreen.hidden || !game.phase || game.phaseFinished) {
      game.previousFrame = 0;
      return;
    }

    const dt = game.previousFrame ? Math.min((timestamp - game.previousFrame) / 1000, 0.05) : 0;
    game.previousFrame = timestamp;
    updateEnergy(dt);
    updateMovingHazards(timestamp);
    updatePlayer(dt, timestamp);
    scanForThings();

    if (timestamp - game.lastUiUpdate > 120) {
      updateHud();
      game.lastUiUpdate = timestamp;
    }
    game.frame = window.requestAnimationFrame(updateGame);
  }

  function spendAction() {
    if (game.actions <= 0) {
      setRadio("Action budget exhausted. Press R or use the restart instrument to retry this phase.");
      return false;
    }
    game.actions -= 1;
    updateHud();
    return true;
  }

  function selectGlyph(glyph) {
    if (!game.signalCollected) {
      setRadio("Recover the signal echo before tuning the relay.");
      return;
    }
    if (!GLYPHS.includes(glyph)) return;
    game.selectedGlyph = glyph;
    ui.selectedGlyph.textContent = `TUNED TO ${glyph}`;
    ui.puzzleHint.textContent = `Tuner set to ${glyph}. The relay needs ${game.phase.symbol}.`;
    renderSymbolChoices();
    if (glyph === game.phase.symbol) setRadio(`Resonance matched: ${glyph}. Find the amber relay and align the scope.`);
    else setRadio(`Tuner set to ${glyph}. Compare it with the signal glyph before activating the relay.`);
  }

  function interact() {
    if (!game.phase || game.phaseFinished) return;
    const signalDistance = distanceTo(game.phase.signal);
    const relayDistance = distanceTo(game.phase.relay);

    if (!game.signalCollected && signalDistance < 78) {
      if (!game.signalKnown) {
        setRadio("The echo is close, but still masked. Switch on the periscope and sweep across it.");
        return;
      }
      if (!spendAction()) return;
      game.signalCollected = true;
      game.phase.signal.element.classList.add("is-collected");
      game.phase.signal.element.querySelector(".world-object__label").textContent = "GLYPH RECOVERED";
      game.checkpointX = Math.min(94, game.phase.signal.x + 7);
      game.checkpointY = game.phase.signal.y;
      game.energy = Math.min(game.maxEnergy, game.energy + 12);
      game.score += 100;
      ui.selectedGlyph.textContent = "NO GLYPH SELECTED";
      renderSymbolChoices();
      updateMissionMessage();
      updateHud();
      setRadio(`Echo recovered: ${game.phase.symbol}. Tune the matching glyph, then locate the amber relay.`);
      return;
    }

    if (relayDistance < 88) {
      if (!game.signalCollected) {
        setRadio("Control needs the signal glyph first. Locate the echo and recover it before approaching this relay.");
        return;
      }
      if (!game.relayKnown) {
        setRadio("Relay is in range but still masked. Scan its position to reveal the target and its mark.");
        return;
      }
      if (!game.scanning) {
        setRadio("The relay needs a live periscope lock. Switch scanning on, aim at the amber beacon, and press E.");
        return;
      }
      const bearing = angleTo(game.phase.relay);
      const alignment = Math.abs(normalizeAngle(bearing - game.aim));
      if (alignment > 16) {
        setRadio(`Periscope is ${Math.round(alignment)}° off target. Turn toward ${Math.round(bearing)}° and try again.`);
        return;
      }
      if (game.selectedGlyph !== game.phase.symbol) {
        if (game.selectedGlyph && !spendAction()) return;
        if (game.selectedGlyph) game.energy = Math.max(0, game.energy - 9);
        ui.puzzleHint.textContent = `Incorrect resonance. The relay is marked ${game.phase.symbol}; retune and try again.`;
        setRadio(`Incorrect resonance. The relay requires ${game.phase.symbol}. Retune the console; the safe channel remains open.`);
        updateHud();
        return;
      }
      if (!spendAction()) return;
      completePhase();
      return;
    }

    if (!game.signalCollected) {
      setRadio("Move toward the signal echo. Sweep the periscope when its silhouette is nearby.");
    } else if (!game.relayKnown) {
      setRadio("Signal secured. Keep moving toward the amber relay and scan to reveal its location.");
    } else {
      setRadio("Approach the relay. Keep the beam aligned with its amber beacon, then press E.");
    }
  }

  function completePhase() {
    game.phaseFinished = true;
    setScanMode(false, false);
    const firstCompletion = progress.completed[game.levelIndex] === game.phaseIndex;
    const reward = firstCompletion ? 500 : 100;
    game.score += reward;
    game.energy = Math.min(game.maxEnergy, game.energy + 24);
    game.totalRescues += 1;

    if (firstCompletion) {
      progress.completed[game.levelIndex] = game.phaseIndex + 1;
      progress.score = game.score;
      saveCampaign();
      renderLevelCards();
    }

    ui.phaseClearScore.textContent = `+${reward} SIGNAL SCORE · +24 ENERGY`;
    updateHud();

    if (game.phaseIndex < 4) {
      ui.phaseClearCopy.textContent = `${game.phase.name}, phase ${game.phaseIndex + 1} of 5 is secure. The next relay is waiting.`;
      showScreen("phase-clear-screen");
      return;
    }

    if (game.levelIndex === LEVELS.length - 1 && progress.completed.every((count) => count === 5)) {
      ui.finalScore.textContent = `FINAL SIGNAL SCORE · ${String(game.score).padStart(4, "0")}`;
      showScreen("victory-screen");
      return;
    }

    ui.levelCompleteTitle.textContent = `${game.phase.name} SECURED.`;
    ui.levelCompleteCopy.textContent = `All five relays are restored in ${game.phase.name}. Control has a new region ready for the Nautilus.`;
    showScreen("level-complete-screen");
  }

  function pauseGame() {
    if (!gameplayScreen.hidden) showScreen("pause-screen");
  }

  function isEditableTarget(target) {
    return target instanceof HTMLElement
      && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }

  function getKeyAction(code) {
    if (code === "KeyW" || code === "ArrowUp") return "move-up";
    if (code === "KeyS" || code === "ArrowDown") return "move-down";
    if (code === "KeyA" || code === "ArrowLeft") return game.scanning ? "aim-left" : "move-left";
    if (code === "KeyD" || code === "ArrowRight") return game.scanning ? "aim-right" : "move-right";
    return null;
  }

  function nudgeAim(action) {
    const direction = action === "aim-right" ? 1 : -1;
    game.aim = Math.max(-MAX_AIM, Math.min(MAX_AIM, game.aim + direction * AIM_TAP_STEP));
    updateAimReadout();
  }

  function handleKeyDown(event) {
    if (isEditableTarget(event.target)) return;
    const screen = document.querySelector(".screen:not([hidden])");

    if (event.code === "Escape") {
      event.preventDefault();
      if (screen === gameplayScreen) pauseGame();
      else if (screen && screen.id === "pause-screen") showScreen("gameplay");
      return;
    }

    if (screen !== gameplayScreen) return;

    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) setScanMode(!game.scanning);
      return;
    }
    if (event.code === "KeyE") {
      event.preventDefault();
      if (!event.repeat) interact();
      return;
    }
    if (event.code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) startGame(game.levelIndex, game.phaseIndex);
      return;
    }
    if (/^Digit[1-5]$/.test(event.code)) {
      event.preventDefault();
      selectGlyph(GLYPHS[Number(event.code.slice(-1)) - 1]);
      return;
    }

    const action = getKeyAction(event.code);
    if (!action) return;
    event.preventDefault();
    if (!heldControls.has(event.code)) {
      if (action === "aim-left" || action === "aim-right") nudgeAim(action);
      heldControls.set(event.code, action);
    }
  }

  function handleKeyUp(event) {
    if (!heldControls.has(event.code)) return;
    event.preventDefault();
    heldControls.delete(event.code);
  }

  function eventElement(event, selector) {
    return event.target instanceof Element ? event.target.closest(selector) : null;
  }

  document.addEventListener("click", (event) => {
    const screenButton = eventElement(event, "[data-screen]");
    if (screenButton) {
      event.preventDefault();
      showScreen(screenButton.dataset.screen);
      return;
    }

    const actionButton = eventElement(event, "[data-action]");
    if (actionButton) {
      const action = actionButton.dataset.action;
      if (action === "start") startGame(getNextUnfinishedLevel());
      else if (action === "resume") showScreen("gameplay");
      else if (action === "restart") startGame(game.levelIndex, game.phaseIndex);
      else if (action === "next-phase") startGame(game.levelIndex, game.phaseIndex + 1);
      else if (action === "replay-phase") startGame(game.levelIndex, game.phaseIndex);
      else if (action === "next-level") startGame(game.levelIndex + 1, progress.completed[game.levelIndex + 1]);
      else if (action === "interact") interact();
      return;
    }

    const startLevel = eventElement(event, "[data-level-start]");
    if (startLevel) {
      const index = Number(startLevel.dataset.levelStart);
      startGame(index, progress.completed[index] >= 5 ? 0 : progress.completed[index]);
      return;
    }

    const replayLevel = eventElement(event, "[data-level-replay]");
    if (replayLevel) {
      startGame(Number(replayLevel.dataset.levelReplay), 0);
      return;
    }

    const glyphChoice = eventElement(event, "[data-glyph]");
    if (glyphChoice) selectGlyph(glyphChoice.dataset.glyph);
  });

  document.querySelector(".brand-mark").addEventListener("click", (event) => {
    event.preventDefault();
    showScreen("main-menu");
  });

  scanButtons.forEach((button) => button.addEventListener("click", () => setScanMode(!game.scanning)));
  document.querySelector(".touch-interact").addEventListener("click", interact);
  document.querySelectorAll("[data-hold]").forEach((button) => {
    button.addEventListener("pointerdown", (event) => {
      if (gameplayScreen.hidden) return;
      event.preventDefault();
      const action = button.dataset.hold;
      const source = `pointer-${event.pointerId}`;
      button.setPointerCapture(event.pointerId);
      if (action === "aim-left" || action === "aim-right") nudgeAim(action);
      heldControls.set(source, action);
    });
    const release = (event) => heldControls.delete(`pointer-${event.pointerId}`);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", clearHeldControls);

  document.querySelectorAll('[data-screen="pause-screen"]').forEach((button) => {
    button.addEventListener("click", () => setScanMode(false, false));
  });

  document.getElementById("gameplay").addEventListener("contextmenu", (event) => event.preventDefault());
  document.getElementById("gameplay").addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });

  renderLevelCards();
  setScanMode(false, false);
  updateAimReadout();
})();
