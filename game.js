(() => {
  const screens = Array.from(document.querySelectorAll(".screen"));
  const screenById = new Map(screens.map((screen) => [screen.id, screen]));
  const navigationButtons = document.querySelectorAll("[data-screen]");
  const gameplayScreen = document.getElementById("gameplay");
  const gameplayArea = document.querySelector(".gameplay-container");
  const submarine = document.getElementById("player-submarine");
  const directionReadout = document.getElementById("periscope-direction");
  const scanStatus = document.getElementById("periscope-status");
  const scanButtons = document.querySelectorAll(".touch-scan");
  const holdButtons = document.querySelectorAll("[data-hold]");

  const heldControls = new Map();
  const keyActions = new Map([
    ["KeyA", "aim-left"],
    ["ArrowLeft", "aim-left"],
    ["KeyD", "aim-right"],
    ["ArrowRight", "aim-right"],
    ["KeyW", "forward"],
    ["ArrowUp", "forward"],
    ["KeyS", "reverse"],
    ["ArrowDown", "reverse"]
  ]);
  const maxAim = 65;
  const aimSpeed = 85;
  const aimTapStep = 3;
  const thrustSpeed = 155;
  let aimAngle = 0;
  let submarineOffset = 0;
  let scanning = false;
  let animationFrame = 0;
  let previousFrameTime = 0;
  let lastDisplayedAngle = null;

  function isGameplayActive() {
    return gameplayScreen && !gameplayScreen.hidden;
  }

  function setScanMode(active) {
    scanning = active;
    gameplayScreen.classList.toggle("is-scanning", active);
    gameplayArea.classList.toggle("is-scanning", active);
    submarine.classList.toggle("is-scanning", active);
    scanStatus.textContent = active ? "ACTIVE · THRUST 40%" : "STANDBY";

    scanButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-label", active ? "Deactivate periscope scan" : "Activate periscope scan");
      button.textContent = active ? "STOP" : "SCAN";
    });
  }

  function toggleScan() {
    if (isGameplayActive()) setScanMode(!scanning);
  }

  function updateDirectionReadout() {
    submarine.style.setProperty("--periscope-angle", `${aimAngle}deg`);
    const roundedAngle = Math.round(aimAngle);
    if (roundedAngle === lastDisplayedAngle) return;

    lastDisplayedAngle = roundedAngle;
    if (roundedAngle === 0) {
      directionReadout.textContent = "0° · FORWARD";
    } else {
      const direction = roundedAngle < 0 ? "LEFT" : "RIGHT";
      directionReadout.textContent = `${Math.abs(roundedAngle)}° · ${direction}`;
    }
  }

  function nudgePeriscope(control) {
    const turn = control === "aim-right" ? 1 : -1;
    aimAngle = Math.max(-maxAim, Math.min(maxAim, aimAngle + turn * aimTapStep));
    updateDirectionReadout();
  }

  function isControlHeld(control) {
    for (const heldControl of heldControls.values()) {
      if (heldControl === control) return true;
    }
    return false;
  }

  function requestMotionFrame() {
    if (!animationFrame && isGameplayActive()) {
      animationFrame = window.requestAnimationFrame(updateMotion);
    }
  }

  function updateMotion(timestamp) {
    animationFrame = 0;
    if (!isGameplayActive()) {
      previousFrameTime = 0;
      return;
    }

    const elapsed = previousFrameTime ? Math.min((timestamp - previousFrameTime) / 1000, 0.05) : 0;
    previousFrameTime = timestamp;

    const turn = Number(isControlHeld("aim-right")) - Number(isControlHeld("aim-left"));
    aimAngle = Math.max(-maxAim, Math.min(maxAim, aimAngle + turn * aimSpeed * elapsed));
    updateDirectionReadout();

    const thrust = Number(isControlHeld("forward")) - Number(isControlHeld("reverse"));
    submarine.classList.toggle("is-thrusting", Boolean(thrust));
    if (thrust && gameplayArea.clientWidth) {
      const maxOffset = Math.max(0, (gameplayArea.clientWidth - submarine.offsetWidth) / 2 - 12);
      const thrustModifier = scanning ? 0.4 : 1;
      submarineOffset = Math.max(
        -maxOffset,
        Math.min(maxOffset, submarineOffset + thrust * thrustSpeed * thrustModifier * elapsed)
      );
      submarine.style.setProperty("--submarine-offset", `${submarineOffset}px`);
    }

    if (heldControls.size) {
      animationFrame = window.requestAnimationFrame(updateMotion);
    } else {
      previousFrameTime = 0;
    }
  }

  function clearHeldControls() {
    heldControls.clear();
    previousFrameTime = 0;
  }

  function showScreen(id) {
    const nextScreen = screenById.get(id);
    if (!nextScreen) return;

    if (nextScreen !== gameplayScreen) {
      clearHeldControls();
      setScanMode(false);
    }

    screens.forEach((screen) => {
      screen.hidden = screen !== nextScreen;
    });

    const heading = nextScreen.querySelector("h1, h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  }

  navigationButtons.forEach((button) => {
    button.addEventListener("click", () => showScreen(button.dataset.screen));
  });

  scanButtons.forEach((button) => {
    button.addEventListener("click", toggleScan);
  });

  function handleKeyDown(event) {
    if (!isGameplayActive()) return;

    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
      return;
    }

    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) toggleScan();
      return;
    }

    const action = keyActions.get(event.code);
    if (!action) return;

    event.preventDefault();
    if (!heldControls.has(event.code)) {
      if (action === "aim-left" || action === "aim-right") nudgePeriscope(action);
      heldControls.set(event.code, action);
      requestMotionFrame();
    }
  }

  function handleKeyUp(event) {
    if (!heldControls.has(event.code)) return;
    event.preventDefault();
    heldControls.delete(event.code);
    if (!heldControls.size) previousFrameTime = 0;
  }

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", clearHeldControls);

  holdButtons.forEach((button) => {
    button.addEventListener("pointerdown", (event) => {
      if (!isGameplayActive()) return;
      event.preventDefault();
      const source = `pointer-${event.pointerId}`;
      button.setPointerCapture(event.pointerId);
      if (button.dataset.hold === "aim-left" || button.dataset.hold === "aim-right") {
        nudgePeriscope(button.dataset.hold);
      }
      heldControls.set(source, button.dataset.hold);
      requestMotionFrame();
    });

    const releasePointer = (event) => {
      const source = `pointer-${event.pointerId}`;
      heldControls.delete(source);
      if (!heldControls.size) previousFrameTime = 0;
    };

    button.addEventListener("pointerup", releasePointer);
    button.addEventListener("pointercancel", releasePointer);
    button.addEventListener("lostpointercapture", releasePointer);
  });

  window.addEventListener("resize", () => {
    const maxOffset = Math.max(0, (gameplayArea.clientWidth - submarine.offsetWidth) / 2 - 12);
    submarineOffset = Math.max(-maxOffset, Math.min(maxOffset, submarineOffset));
    submarine.style.setProperty("--submarine-offset", `${submarineOffset}px`);
  });

  setScanMode(false);
  updateDirectionReadout();
})();
