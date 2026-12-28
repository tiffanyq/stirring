// The yogurt side: the text, the stirring, the music and the big text.
(() => {

const $ = id => document.getElementById(id);

// false until the first stir. Until then the title stays yellow
let hasStirred = false;

// First stage of the ending, once every message has landed: the page turns light
// blue, the yogurt and spoon lose their color, and stirring adds words silently
let conversationOver = false;

// Second stage, once the last message shows as big text: the page fades to dark
// grey, the spoon freezes and stirring stops. "Replay" follows when that text is gone
let atEndScreen = false;

function endYogurtExperience() {
  conversationOver = true;
  showSpoonTip(false);
  setYogurtSpent(true);
  // all words turn white
  $("copy").classList.add("conversation-over");

  // crossfades into the ending track, so there is no gap. It's already playing, silently
  endingTrack.currentTime = ENDING_TRACK_START_S;
  if (endingTrack.paused) startEndingTrackSilently();
  fadeTrack(endingTrack, ENDING_TRACK_VOLUME, ENDING_FADE_IN_MS);
  fadeTrack(backingTrack, 0, BACKING_FADE_OUT_MS);
}

function showEndScreen() {
  atEndScreen = true;
  stopSpoonDrag();
  $("stage").classList.add("at-end");
  window.pageLayout.freezeSpoon();
}

function setYogurtSpent(spent) {
  $("tub").classList.toggle("spent", spent);
  $("spoon").classList.toggle("spent", spent);
}

// Only one side moves at a time: while words are being stirred up, the messages wait.
// Without a new word for this long (ms) the stirring counts as stopped
const STIR_IDLE_MS = 400;
let lastStirredAt = -Infinity;
const isStirring = () => Date.now() - lastStirredAt <= STIR_IDLE_MS;

// --- music ---
// the stirring sound, only heard while words are being added
const yogurtAudio = sound.pausable("assets/yogurt.mp3");

// plays all the way through, stirring or not
const BACKING_TRACK_VOLUME = 0.18;
const ENDING_TRACK_VOLUME = 0.1875;
const ENDING_TRACK_PLAYBACK_RATE = 0.75; // slower, at the same pitch
const backingTrack = sound.track("assets/backing_track.mp3", BACKING_TRACK_VOLUME);

// loaded early on so it is ready the moment the conversation ends
const ENDING_TRACK_START_S = 0.45; // the file opens with this much silence
const ENDING_FADE_IN_MS = 1000;
const BACKING_FADE_OUT_MS = 3000;
const RESET_FADE_OUT_MS = 800;
const endingTrack = sound.track("assets/ending_track.mp3");

// An iPhone can refuse to start music without a tap, and the conversation can end
// without one. So this starts with the tap on "Begin", and the ending only turns it up
function startEndingTrackSilently() {
  clearInterval(trackFades.get(endingTrack));
  endingTrack.volume = 0;
  endingTrack.playbackRate = ENDING_TRACK_PLAYBACK_RATE;
  endingTrack.play().catch(() => {});
}

// eases a track to a volume; one that reaches 0 is paused
const trackFades = new Map();
function fadeTrack(track, volume, ms) {
  clearInterval(trackFades.get(track));
  const from = track.volume;
  const start = performance.now();
  trackFades.set(track, setInterval(() => {
    const t = Math.min((performance.now() - start) / ms, 1);
    track.volume = from + (volume - from) * t;
    if (t < 1) return;
    clearInterval(trackFades.get(track));
    if (volume === 0) track.pause();
  }, 40));
}
function stopTrack(track) {
  clearInterval(trackFades.get(track));
  track.pause();
}

// browsers only allow sound after a tap or key press, so this runs on each of them
function resumeMusic() {
  if (window.landing.showing) return;
  const track = conversationOver ? endingTrack : backingTrack;
  if (track.paused) track.play().catch(() => {});
}
// on a touch screen only the end of a touch counts as a tap
for (const type of ["pointerdown", "touchend", "click", "keydown"]) document.addEventListener(type, resumeMusic);

// The big text over the whole page. phone.js decides when it comes and goes, and hides
// it while someone stirs
function showBigText(text, isSpeaker2) {
  const el = document.createElement("div");
  el.className = "big-text" + (isSpeaker2 ? " speaker-2" : "") + (conversationOver ? " everywhere" : "");
  el.textContent = text;
  el.addEventListener("animationend", () => { if (el.classList.contains("leaving")) el.remove(); });
  $("bigText").appendChild(el);
  fitBigText();
}

// Finds the largest size that keeps the big text whole and on screen, then goes a
// little smaller so it is easy to read. Runs again when the window changes size
const BIG_TEXT_MAX_HEIGHT_RATIO = 0.96;
const BIG_TEXT_MAX_FONT_RATIO = 0.38; // of the height, so one short word doesn't get absurd
const BIG_TEXT_EASE = 0.8; // of the largest size that fits
const BIG_TEXT_MIN_FONT_PX = 10;

function fitBigText() {
  const room = window.pageLayout.area().h;
  document.querySelectorAll(".big-text").forEach(el => {
    const fits = size => {
      el.style.fontSize = size + "px";
      return el.offsetHeight <= room * BIG_TEXT_MAX_HEIGHT_RATIO && el.scrollWidth <= el.clientWidth;
    };
    let low = BIG_TEXT_MIN_FONT_PX;
    let high = room * BIG_TEXT_MAX_FONT_RATIO;
    while (high - low > 1) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle; else high = middle;
    }
    el.style.fontSize = Math.max(low * BIG_TEXT_EASE, BIG_TEXT_MIN_FONT_PX) + "px";

    // the lines share a left edge, but the block as a whole sits in the middle
    // of the page: move it over by however far its longest line is off centre
    el.style.marginLeft = "";
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = [...range.getClientRects()];
    const box = el.getBoundingClientRect();
    const off = box.left + box.right - Math.min(...lines.map(l => l.left)) - Math.max(...lines.map(l => l.right));
    const scale = box.width / el.offsetWidth; // the mobile view is drawn scaled
    el.style.marginLeft = off / 2 / scale + "px";
  });
}

let words = []; // one each, from "thoughts" in dialogue.json
let nextWord = 0;
const TEXT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
const TEXT_SLANTS = [-6, -5, -4, -3, -2, -1, 0];
const TEXT_WIDTHS = [75, 87.5, 100, 11.5, 125, 150];
const COLORS = ["#ffa9a9", "#fff783", "#98d6ff", "#ffc890"];

// adds the next word and moves the spoon along
function addWord() {
  if (atEndScreen || !words.length) return;
  dragTipLater();
  const word = document.createElement("span");
  word.style.cssText = randomStyle();
  word.textContent = words[nextWord];
  $("copy").append(" ", word);
  scrollTextToEnd();
  // once the conversation is over the two sides no longer take turns. The
  // stirring sound follows this too, so it stays silent
  if (!conversationOver) {
    lastStirredAt = Date.now();
    hasStirred = true;
    window.phonePage.start(); // does nothing if "Begin" already did
  }
  nextWord = (nextWord + 1) % words.length; // from the top again after the last one
  stirSpoonAlongOval();
}

const pick = list => list[Math.floor(Math.random() * list.length)];
function randomStyle() {
  return `font-weight: ${pick(TEXT_WEIGHTS)}; font-variation-settings: "slnt" ${pick(TEXT_SLANTS)}, "wdth" ${pick(TEXT_WIDTHS)}; color: ${pick(COLORS)};`;
}

// at least this long (ms) between words, so a fast drag doesn't add too many
const STIR_DEBOUNCE_MS = 50;

let spoonDragOffsetX = 0;
let spoonDragOffsetY = 0;
let lastStirTime = 0;

// The tooltip above the spoon: how to stir, from the start until the first
// stir, what to do with the spoon once it is picked up, and "Drag to stir" when it
// is left standing in the yogurt.
const START_TIP = "Drag the spoon to stir your yogurt!", STIR_TIP = "Stir the yogurt in the tub", DRAG_TIP = "Drag to stir";
const TIP_AFTER_MS = 3000; // from "Begin"
const TIP_BLINK_AFTER_MS = 3000; // of leaving the spoon alone
const DRAG_TIP_AFTER_MS = 3000; // since the last stir
const DRAG_TIP_SHOWN_MS = 2400; // its 0.4s fade in included. Then it fades out, until the next pause
let tipTimer = null;
function showSpoonTip(on) {
  clearTimeout(tipTimer);
  $("spoonTip").classList.remove("on", "blink", "fading");
  if (!on) return;
  tipTimer = setTimeout(() => {
    putUpTip(START_TIP);
    blinkTipLater();
  }, TIP_AFTER_MS);
}
function putUpTip(text) {
  const tip = $("spoonTip");
  tip.textContent = text;
  placeSpoonTip();
  tip.classList.add("on");
}
function tipIsUp(text) {
  const tip = $("spoonTip");
  return tip.classList.contains("on") && tip.textContent === text;
}
function blinkTipLater() {
  if (!tipIsUp(START_TIP)) return;
  tipTimer = setTimeout(() => {
    if (!$("spoon").classList.contains("dragging")) $("spoonTip").classList.add("blink");
  }, TIP_BLINK_AFTER_MS);
}
// after every word, so it only comes up once the stirring has stopped
function dragTipLater() {
  showSpoonTip(false);
  if (conversationOver) return;
  tipTimer = setTimeout(() => {
    if (!isSpoonInsideTub()) return;
    putUpTip(DRAG_TIP);
    tipTimer = setTimeout(() => {
      const tip = $("spoonTip");
      tip.classList.add("fading");
      tip.classList.remove("on");
    }, DRAG_TIP_SHOWN_MS);
  }, DRAG_TIP_AFTER_MS);
}

// follows the spoon, pointing at the end of its handle
function placeSpoonTip() {
  const tip = $("spoonTip");
  const spoon = window.pageLayout.rectOf($("spoon"));
  const handle = spoon.left + spoon.width * SPOON_HANDLE.x;
  const half = tip.offsetWidth / 2, edge = 12;
  const middle = Math.max(edge + half, Math.min(window.pageLayout.area().w - edge - half, handle));
  tip.style.left = middle - half + "px";
  tip.style.top = spoon.top + spoon.height * SPOON_HANDLE.y - tip.offsetHeight - 16 + "px";
  tip.style.setProperty("--point", Math.max(14, Math.min(half * 2 - 14, handle - middle + half)) + "px");
}
// where the end of the handle is in the spoon's picture
const SPOON_HANDLE = { x: 0.6, y: 0.03 };

// how far (degrees) the spoon moves around the oval with each word
const STIR_ANGLE_STEP_DEG = 15;
// how far below the top of the yogurt the oval is, as a part of its height
const STIR_OVAL_TOP_OFFSET_RATIO = 0.12;
// half the width and height of the oval, as parts of the yogurt's
const STIR_OVAL_RADIUS_X_RATIO = 0.28;
const STIR_OVAL_RADIUS_Y_RATIO = 0.08;

let stirAngleDeg = 0;

// one step around the oval, for stirring with the keyboard
function stirSpoonAlongOval() {
  const spoon = $("spoon");
  if (spoon.classList.contains("dragging")) return; // don't fight the user's own drag
  const tub = $("tub");
  const tubRect = window.pageLayout.rectOf(tub);
  const spoonRect = window.pageLayout.rectOf(spoon);

  const centerX = tubRect.left + tubRect.width / 2;
  const centerY = tubRect.top + tubRect.height * STIR_OVAL_TOP_OFFSET_RATIO;
  const radiusX = tubRect.width * STIR_OVAL_RADIUS_X_RATIO;
  const radiusY = tubRect.height * STIR_OVAL_RADIUS_Y_RATIO;

  const angleRad = stirAngleDeg * Math.PI / 180;
  const pointX = centerX + radiusX * Math.cos(angleRad);
  const pointY = centerY + radiusY * Math.sin(angleRad);

  spoon.style.left = (pointX - spoonRect.width / 2) + "px";
  spoon.style.top = (pointY - spoonRect.height / 2) + "px";

  stirAngleDeg = (stirAngleDeg + STIR_ANGLE_STEP_DEG) % 360;
}

function startSpoonDrag(e) {
  const spoon = $("spoon");
  const rect = window.pageLayout.rectOf(spoon);
  const point = window.pageLayout.pointOf(e);
  spoonDragOffsetX = point.x - rect.left;
  spoonDragOffsetY = point.y - rect.top;
  spoon.classList.add("dragging");
  if (!conversationOver && !isSpoonInsideTub()) { // until the first word it stirs up
    showSpoonTip(false);
    putUpTip(STIR_TIP);
  }
  document.addEventListener("pointermove", dragSpoon);
  document.addEventListener("pointerup", stopSpoonDrag);
  e.preventDefault(); // avoid selecting page text while dragging
}

function dragSpoon(e) {
  const spoon = $("spoon");
  const point = window.pageLayout.pointOf(e);
  spoon.style.left = (point.x - spoonDragOffsetX) + "px";
  spoon.style.top = (point.y - spoonDragOffsetY) + "px";
  placeSpoonTip();
  if (tipIsUp(DRAG_TIP) && !isSpoonInsideTub()) showSpoonTip(false);
  stirWithSpoon();
}

function stopSpoonDrag() {
  const spoon = $("spoon");
  if (tipIsUp(STIR_TIP)) { // let go without having stirred
    if (hasStirred) showSpoonTip(false);
    else putUpTip(START_TIP);
    blinkTipLater();
  }
  spoon.classList.remove("dragging");
  document.removeEventListener("pointermove", dragSpoon);
  document.removeEventListener("pointerup", stopSpoonDrag);
}

// whether the middle of the spoon is over the yogurt
function isSpoonInsideTub() {
  const spoonRect = $("spoon").getBoundingClientRect();
  const tubRect = $("tub").getBoundingClientRect();
  const spoonCenterX = spoonRect.left + spoonRect.width / 2;
  const spoonCenterY = spoonRect.top + spoonRect.height / 2;
  return (
    spoonCenterX >= tubRect.left && spoonCenterX <= tubRect.right &&
    spoonCenterY >= tubRect.top && spoonCenterY <= tubRect.bottom
  );
}

// runs on every movement of a drag
function stirWithSpoon() {
  if (!isSpoonInsideTub()) return;
  const now = Date.now();
  if (now - lastStirTime < STIR_DEBOUNCE_MS) return;
  lastStirTime = now;
  addWord();
}

// the background slowly cycles through these
const JEWEL_TONES = [
  [255, 51, 155],   // him, lights at van dusen/shirt
  [204, 62, 204], // me, just me
  [154, 204, 239],   // sky blue nyc
  [49, 129, 93],  // nyc bench green
  [254, 244, 20], // sky yellow nyc
];
const OVERLAY_ALPHA = 0.45;
const DARK_OVERLAY = "linear-gradient(rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.5))";
// the same as behind the phone's messages, for the light blue at the end
const ENDED_DARK_OVERLAY = "linear-gradient(rgba(0, 0, 0, 0.05), rgba(0, 0, 0, 0.3))";
const COLOR_TRANSITION_MS = 3000; // time to fully blend from one jewel tone to the next

let jewelIndex = 0;
let jewelStart = null;
// the landing screen stays in the darkest tone, and its sunrise leads into day
const NIGHT_TONE = [49, 129, 93]; // nyc bench green
const DAY_INDEX = 2; // sky blue nyc
let night = false;
let dawnMs = 0; // how long the change from night to day takes, while it is under way

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function animateOverlay(timestamp) {
  if (jewelStart === null) jewelStart = timestamp;
  const rawT = night ? 0 : Math.min((timestamp - jewelStart) / (dawnMs || COLOR_TRANSITION_MS), 1);
  // the day starts to break right away
  const t = dawnMs ? Math.sin(rawT * Math.PI / 2) : easeInOutSine(rawT);

  const from = night || dawnMs ? NIGHT_TONE : JEWEL_TONES[jewelIndex];
  const to = JEWEL_TONES[dawnMs ? DAY_INDEX : (jewelIndex + 1) % JEWEL_TONES.length];
  const r = Math.round(lerp(from[0], to[0], t));
  const g = Math.round(lerp(from[1], to[1], t));
  const b = Math.round(lerp(from[2], to[2], t));

  const colorOverlay = `linear-gradient(rgba(${r}, ${g}, ${b}, ${OVERLAY_ALPHA}), rgba(${r}, ${g}, ${b}, ${OVERLAY_ALPHA}))`;
  $("bgTint").style.backgroundImage = conversationOver
    ? ENDED_DARK_OVERLAY
    : `${DARK_OVERLAY}, ${colorOverlay}`;
  $("bgVideo").playbackRate = conversationOver ? 0.5 : 1;

  const stirring = isStirring();
  const overlayEl = $("bgPauseOverlay");
  const copyEl = $("copy");
  const titleEl = $("title");

  // from "Begin" to the first stir: the sunrise slowly fades into the grey, see layout.css
  overlayEl.classList.toggle("waiting", !window.landing.showing && !hasStirred && !atEndScreen);

  if (conversationOver) {
    // light blue first, then dark grey at the end screen, see layout.css
    overlayEl.classList.add("paused");
    overlayEl.classList.toggle("ended", !atEndScreen);
    copyEl.classList.remove("hidden-while-paused");
    titleEl.classList.add("hidden-while-paused");
  } else {
    // grey from "Begin" on, whenever nobody is stirring. The onboarding before
    // that shows the scene
    const showPausedOverlay = !window.landing.showing && !stirring;
    overlayEl.classList.toggle("paused", showPausedOverlay);
    // the words and title turn faint grey with it. The title keeps its yellow until the
    // first stir, so that its entrance can be seen
    copyEl.classList.toggle("hidden-while-paused", showPausedOverlay);
    titleEl.classList.toggle("hidden-while-paused", showPausedOverlay && hasStirred);
  }

  // on mobile the words run over the phone while someone stirs
  document.body.classList.toggle("words-on", stirring);

  if (stirring) yogurtAudio.play(); else yogurtAudio.pause();

  if (rawT >= 1) {
    jewelIndex = dawnMs ? DAY_INDEX : (jewelIndex + 1) % JEWEL_TONES.length;
    dawnMs = 0;
    jewelStart = timestamp;
  }
  requestAnimationFrame(animateOverlay);
}

// the title slides in, and again after every pause
const TITLE_ANIMATION_CLASSES = ["transition-down", "transition-right", "transition-up-one", "transition-up-two"];
const TITLE_ACTIVE_MS = 1400; // time for the full entrance to finish, see yogurt.css
const TITLE_PAUSE_SECONDS = 5; // between two times it slides in

let titleTimer = null;
function replayTitleAnimation() {
  clearTimeout(titleTimer);
  const spans = TITLE_ANIMATION_CLASSES.map((name) => document.querySelector("." + name));
  spans.forEach((span) => span.classList.remove(...TITLE_ANIMATION_CLASSES));
  void $("title").offsetWidth; // makes the browser start the animations over
  spans.forEach((span, i) => span.classList.add(TITLE_ANIMATION_CLASSES[i]));
  titleTimer = setTimeout(replayTitleAnimation, TITLE_ACTIVE_MS + TITLE_PAUSE_SECONDS * 1000);
}

// back to how it was before "Begin"
function resetYogurt() {
  const wasOver = conversationOver;
  showSpoonTip(false);
  $("copy").textContent = "";
  nextWord = 0;
  document.querySelectorAll(".big-text").forEach(el => el.remove());
  stirAngleDeg = 0;
  $("stage").classList.remove("at-end");
  $("replay").hidden = true;
  window.pageLayout.restSpoon();
  hasStirred = false;
  conversationOver = false;
  atEndScreen = false;
  scrollTextToEnd();
  setYogurtSpent(false);
  $("bgPauseOverlay").classList.remove("ended");
  window.landing.stopSunset();
  $("copy").classList.remove("conversation-over");
  // the ending track makes way for the backing track. A reset halfway through leaves
  // the backing track playing
  if (wasOver) {
    fadeTrack(endingTrack, 0, RESET_FADE_OUT_MS);
    clearInterval(trackFades.get(backingTrack));
    backingTrack.currentTime = 0;
    backingTrack.volume = BACKING_TRACK_VOLUME;
    backingTrack.play().catch(() => {});
  }
}

// hides the cursor after this long (ms) without moving
const CURSOR_IDLE_MS = 3000;
let cursorIdleTimeoutId = null;

function resetCursorIdleTimer() {
  document.documentElement.classList.remove("cursor-idle");
  clearTimeout(cursorIdleTimeoutId);
  cursorIdleTimeoutId = setTimeout(() => {
    document.documentElement.classList.add("cursor-idle");
  }, CURSOR_IDLE_MS);
}

function playAgain() {
  resetYogurt();
  window.phonePage.reset();
  window.landing.show(true);
}

// The newest line always sits at the bottom of the text area, on the rim of the
// yogurt, and pushes everything before it up and off the top of the screen.
function scrollTextToEnd() {
  const box = $("textBox");
  const copy = $("copy");
  const padding = parseFloat(box.style.paddingTop) || 0;
  const length = copy.offsetTop + copy.offsetHeight - padding + (parseFloat(box.style.paddingBottom) || 0);
  box.style.paddingTop = Math.max(0, box.clientHeight - length) + "px";
  box.scrollTop = Math.max(0, length - box.clientHeight);
}

// what the other scripts use
window.yogurtPage = {
  showSpoonTip,
  placeSpoonTip,
  // the stages phone.js goes through
  conversationOver() {
    endYogurtExperience();
    window.landing.sunset();
  },
  showEndScreen,
  showReplay() { $("replay").hidden = false; },
  isStirring,
  showBigText,
  hideBigText() { document.querySelectorAll(".big-text").forEach(el => el.classList.add("leaving")); },
  setDialogue(data) {
    words = data.thoughts.join(" ").trim().split(/\s+/);
  },
  startMusic() { // from the tap on "Begin"
    resumeMusic();
    startEndingTrackSilently();
  },
  stopMusic() { // from the top next time
    stopTrack(backingTrack);
    backingTrack.currentTime = 0;
    backingTrack.volume = BACKING_TRACK_VOLUME;
    if (!endingTrack.paused) fadeTrack(endingTrack, 0, 300); // gone before the typing starts
  },
  setNight(on, fadeMs = 0) {
    if (night && !on) {
      jewelStart = null; // counts from the next frame
      dawnMs = fadeMs;
    }
    night = on;
  },
  playTitle: replayTitleAnimation,
  scrollTextToEnd,
  fitBigText
};

document.addEventListener("DOMContentLoaded", () => {
  // Enter sends the next message, all other typing stirs
  const forGame = e => !window.landing.showing && !e.target.closest("a, button, input, textarea");
  document.body.addEventListener("keypress", (e) => {
    if (!forGame(e)) return;
    if (e.key === "Enter") window.phonePage.send();
    else addWord();
  });
  // doesn't count as a keypress, and in some browsers it goes back a page
  document.body.addEventListener("keydown", (e) => {
    if (e.key !== "Backspace") return;
    e.preventDefault();
    if (forGame(e)) addWord();
  });
  $("spoon").addEventListener("pointerdown", startSpoonDrag);
  $("replay").addEventListener("click", (e) => {
    e.currentTarget.blur(); // so the next key press stirs
    playAgain();
  });
  document.addEventListener("pointercancel", stopSpoonDrag);

  requestAnimationFrame(animateOverlay);
  titleTimer = setTimeout(replayTitleAnimation, TITLE_ACTIVE_MS + TITLE_PAUSE_SECONDS * 1000);

  document.addEventListener("mousemove", resetCursorIdleTimer);
  resetCursorIdleTimer();
});
})();
