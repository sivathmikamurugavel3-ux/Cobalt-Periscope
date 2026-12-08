(() => {
  const screens = Array.from(document.querySelectorAll(".screen"));
  const screenById = new Map(screens.map((screen) => [screen.id, screen]));
  const navigationButtons = document.querySelectorAll("[data-screen]");

  function showScreen(id) {
    const nextScreen = screenById.get(id);
    if (!nextScreen) return;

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
})();