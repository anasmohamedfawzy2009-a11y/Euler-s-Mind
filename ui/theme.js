(() => {
  let choice = "light";
  try { choice = localStorage.getItem("sat-tutor:theme") || choice; } catch {}
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  function apply(value) {
    choice = ["light","dark","system"].includes(value) ? value : "light";
    const dark = choice === "dark" || (choice === "system" && scheme.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }
  apply(choice);
  scheme.addEventListener("change", () => apply(choice));
  window.tutorTheme = {
    get choice() { return choice; },
    set(value) { apply(value); try { localStorage.setItem("sat-tutor:theme",choice); } catch {} }
  };
})();

// Apply the saved text size before the first screen is drawn.
(() => {
  const sizes = [100, 125, 150, 175, 200];
  const key = "sat-tutor:text-size";
  let size = 100;
  function apply(value) {
    const requested = Number(value);
    size = sizes.includes(requested) ? requested : 100;
    document.documentElement.style.fontSize = size + "%";
    document.documentElement.style.setProperty("--text-scale", String(size / 100));
    document.documentElement.dataset.textSize = String(size);
  }
  try { size = localStorage.getItem(key) || 100; } catch {}
  apply(size);
  window.tutorTextSize = {
    get choice() { return size; },
    set(value) {
      apply(value);
      try { localStorage.setItem(key, String(size)); } catch {}
    }
  };
})();
