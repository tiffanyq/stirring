(() => {
  const SUNRISE_MS = 5000, SUNSET_MS = 6000;
  // Once the opening message has been sent: the yogurt, a step later the spoon, and
  // another step later the box, with the credit and the sound button
  const MESSAGE_ARRIVES_MS = 750; // its animation, see .preamble-sent in phone.css
  const REVEAL_AFTER_MS = 500, REVEAL_STEP_MS = 300;
  document.documentElement.style.setProperty("--reveal-step", REVEAL_STEP_MS + "ms");
  const LOADING_MAX_MS = 8000; // start anyway if something never arrives
  const SOUNDS_MAX_MS = 12000; // the same for the sounds, which "Begin" waits for
  const FONTS = "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Luxurious+Script&family=TikTok+Sans:opsz,slnt,wdth,wght@12..36,-6..0,75..150,300..900&display=swap";
  const body = document.body;
  const layer = document.getElementById("landing");
  const suns = [document.getElementById("sunrise"), document.getElementById("phoneSunrise")];
  const phoneDark = document.getElementById("phoneBgPauseOverlay");
  let sunriseTimer = null;
  let dialogueArrived;
  const dialogue = new Promise(resolve => { dialogueArrived = resolve; });

  // --- loading ---
  // only what the first screen shows. The phone's own video, which is still
  // covered, can go on arriving behind it, and the sounds while the line is typed
  async function fonts() {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONTS;
    await new Promise(resolve => { link.onload = link.onerror = resolve; document.head.append(link); });
    await Promise.all(["400 40px 'Instrument Serif'", "400 40px 'Luxurious Script'", "400 40px 'TikTok Sans'"].map(f => document.fonts.load(f)));
  }
  function firstFrame(video) {
    return new Promise(resolve => {
      if (video.readyState >= 2) resolve();
      else video.addEventListener("loadeddata", resolve, { once: true });
    });
  }
  const pictures = [...document.querySelectorAll("#tub, #spoon")].map(img => img.decode());
  const ready = Promise.race([
    Promise.allSettled([dialogue, fonts(), firstFrame(document.getElementById("bgVideo")), ...pictures]),
    new Promise(resolve => setTimeout(resolve, LOADING_MAX_MS))
  ]).then(() => {
    window.pageLayout.refit(); // the real fonts have different widths
    body.classList.remove("loading");
  });
  // after the first screen, so they don't hold that up
  const sounds = ready.then(() => Promise.race([
    sound.load(),
    new Promise(resolve => setTimeout(resolve, SOUNDS_MAX_MS))
  ]));

  function stopSunrise() {
    clearTimeout(sunriseTimer);
    suns.forEach(sun => sun.classList.remove("rising"));
    phoneDark.classList.remove("dawn");
  }
  // The end of the conversation: the same light goes down on the left, in
  // purple, blue and grey, and leaves the page in its light blue
  const dusk = [document.getElementById("bgPauseOverlay"), document.getElementById("sunset"), suns[1]];
  let sunsetTimer = null;
  function stopSunset() {
    clearTimeout(sunsetTimer);
    dusk.forEach(el => el.classList.remove("setting"));
  }
  // First only the phone, with person 1 typing on it. Everything else, and then
  // the box, comes in once that's sent
  let run = 0;
  async function open(withSound) {
    const mine = ++run;
    layer.hidden = true;
    body.classList.add("landing", "opening");
    window.phonePage.chargeBattery();
    await ready;
    if (mine !== run) return;
    await window.phonePage.typeOpening(withSound);
    if (mine !== run) return;
    await new Promise(resolve => setTimeout(resolve, MESSAGE_ARRIVES_MS + REVEAL_AFTER_MS));
    await sounds;
    if (mine !== run) return;
    body.classList.remove("opening");
    await new Promise(resolve => setTimeout(resolve, REVEAL_STEP_MS * 2));
    if (mine !== run) return;
    layer.hidden = false;
  }

  window.landing = {
    dialogueArrived,
    SUNSET_MS,
    sunset() {
      stopSunrise();
      stopSunset();
      document.documentElement.style.setProperty("--sunset", SUNSET_MS + "ms");
      dusk.forEach(el => el.classList.add("setting"));
      sunsetTimer = setTimeout(stopSunset, SUNSET_MS);
    },
    stopSunset,
    get showing() { return body.classList.contains("landing"); },
    // right after both sides have been reset. From "Replay" the typing can be
    // heard: by then the page is known to have sound
    show(withSound = false) {
      stopSunrise();
      window.yogurtPage.stopMusic();
      window.yogurtPage.setNight(true);
      open(withSound);
    }
  };

  // Safari doesn't always follow the link's own target="_blank"
  document.getElementById("credit").addEventListener("click", e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const tab = window.open("", "_blank");
    if (!tab) return; // blocked: then the link itself
    e.preventDefault();
    tab.opener = null;
    tab.location.href = e.currentTarget.href;
  });

  // Enter works without having to tab to the button first
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.repeat || layer.hidden || e.target.closest("a, button, input, textarea, select")) return;
    e.preventDefault(); // or it would also send the first message
    document.getElementById("begin").click();
  });
  document.getElementById("begin").addEventListener("click", e => {
    e.currentTarget.blur(); // so the next key press stirs
    layer.hidden = true;
    body.classList.remove("landing");
    window.yogurtPage.startMusic();
    window.yogurtPage.setNight(false, SUNRISE_MS);
    window.yogurtPage.playTitle();
    window.phonePage.start();
    window.phonePage.drainBattery();
    window.yogurtPage.showSpoonTip(true);
    document.documentElement.style.setProperty("--sunrise", SUNRISE_MS + "ms");
    suns.forEach(sun => sun.classList.add("rising"));
    phoneDark.classList.add("dawn");
    sunriseTimer = setTimeout(stopSunrise, SUNRISE_MS);
  });
})();
