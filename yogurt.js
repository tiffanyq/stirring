// The yogurt side: the text, the stirring, the music and the big text.
(() => {

const yogurtSyncChannel = createSyncChannel(); // to and from phone.js, see sync.js

function broadcastYogurtAdvance() {
  yogurtSyncChannel.postMessage({ type: "advance", time: Date.now() });
  lastLocalAdvanceTime = Date.now();
  yogurtHasEverAdvanced = true;
}

// false until the first stir. Until then the title stays yellow
let yogurtHasEverAdvanced = false;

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
  document.getElementById("copy").classList.add("conversation-over");

  // crossfades into the ending track, so there is no gap. It's already playing, silently
  endingTrack.currentTime = ENDING_TRACK_START_S;
  if (endingTrack.paused) startEndingTrackSilently();
  fadeTrack(endingTrack, ENDING_TRACK_VOLUME, ENDING_FADE_IN_MS);
  fadeTrack(backingTrack, 0, BACKING_FADE_OUT_MS);
}

function showEndScreen() {
  atEndScreen = true;
  stopSpoonDrag();
  document.getElementById("stage").classList.add("at-end");
  window.pageLayout.freezeSpoon();
}

function setYogurtSpent(spent) {
  document.getElementById("tub").classList.toggle("spent", spent);
  document.getElementById("spoon").classList.toggle("spent", spent);
}

// without a new word for this long (ms), the yogurt side counts as paused
const YOGURT_IDLE_GAP_MS = 400; // the same as the phone's, so both sides switch at once
let lastLocalAdvanceTime = -Infinity;

function isYogurtLocallyAdvancing() {
  return Date.now() - lastLocalAdvanceTime <= YOGURT_IDLE_GAP_MS;
}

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
function tryStartBackingTrack() {
  if (window.landing.showing) return;
  const track = conversationOver ? endingTrack : backingTrack;
  if (track.paused) {
    track.play().catch(() => {});
  }
}
// on a touch screen only the end of a touch counts as a tap
for (const type of ["pointerdown", "touchend", "click", "keydown"]) document.addEventListener(type, tryStartBackingTrack);

// messages from the phone side, see phone.js
yogurtSyncChannel.onmessage = (event) => {
  if (!event.data) return;
  if (event.data.type === "conversationComplete") {
    endYogurtExperience();
    window.landing.sunset();
  } else if (event.data.type === "finalBigText") {
    showEndScreen();
  } else if (event.data.type === "allFlashesComplete") {
    document.getElementById("replay").hidden = false;
  } else if (event.data.type === "conversationReset") {
    resetYogurt();
  } else if (event.data.type === "delayFlash") {
    showBigText(event.data.text, event.data.isSpeaker2);
  } else if (event.data.type === "delayFlashEnd") {
    document.querySelectorAll(".delay-flash").forEach(el => el.classList.add("leaving"));
  }
};

// The big text over the whole page. phone.js decides when it comes and goes, and hides
// it while someone stirs
function showBigText(text, isSpeaker2) {
  const flash = document.createElement("div");
  flash.className = "delay-flash" + (isSpeaker2 ? " speaker-2" : "") + (conversationOver ? " everywhere" : "");
  flash.textContent = text;
  flash.addEventListener("animationend", () => { if (flash.classList.contains("leaving")) flash.remove(); });
  document.getElementById("bigText").appendChild(flash);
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
  document.querySelectorAll(".delay-flash").forEach(flash => {
    const fits = size => {
      flash.style.fontSize = size + "px";
      return flash.offsetHeight <= room * BIG_TEXT_MAX_HEIGHT_RATIO && flash.scrollWidth <= flash.clientWidth;
    };
    let low = BIG_TEXT_MIN_FONT_PX;
    let high = room * BIG_TEXT_MAX_FONT_RATIO;
    while (high - low > 1) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle; else high = middle;
    }
    flash.style.fontSize = Math.max(low * BIG_TEXT_EASE, BIG_TEXT_MIN_FONT_PX) + "px";

    // the lines share a left edge, but the block as a whole sits in the middle
    // of the page: move it over by however far its longest line is off centre
    flash.style.marginLeft = "";
    const words = document.createRange();
    words.selectNodeContents(flash);
    const lines = [...words.getClientRects()];
    const box = flash.getBoundingClientRect();
    const off = box.left + box.right - Math.min(...lines.map(l => l.left)) - Math.max(...lines.map(l => l.right));
    const scale = box.width / flash.offsetWidth; // the mobile view is drawn scaled
    flash.style.marginLeft = off / 2 / scale + "px";
  });
}

let dialogue = []; // one word each, from "thoughts" in dialogue.json
let counter = 0;
const TEXT_WEIGHTS = [300,400,500,600,700,800,900];
const TEXT_SLANTS = [-6,-5,-4,-3,-2,-1,0];
const TEXT_WIDTHS = [75,87.5,100,11.5,125,150];
const COLORS = ["#ffa9a9", "#fff783", "#98d6ff", "#ffc890"];

// adds the next word and moves the spoon along
function addDialogue(e) {
  if (atEndScreen || !dialogue.length) return;
  dragTipLater();
  const copy = document.getElementById("copy");
  const newStyle = getStyle();
  const newString = "<span style='" + newStyle + "'>" +dialogue[counter] + "</span>";
  const newCopy = copy.innerHTML + " " + newString;
  copy.innerHTML = newCopy;
  scrollTextToEnd();
  // once the conversation is over the two sides no longer take turns. The
  // stirring sound follows this too, so it stays silent
  if (!conversationOver) broadcastYogurtAdvance();
  counter++;
  if (counter == dialogue.length) {
    counter = 0; // repeat the dialogue if needed
  }
  stirSpoonAlongOval();
}

function getStyle() {
  const weight = TEXT_WEIGHTS[Math.floor(Math.random() * TEXT_WEIGHTS.length)];
  const slant =  TEXT_SLANTS[Math.floor(Math.random() * TEXT_SLANTS.length)];
  const width =  TEXT_WIDTHS[Math.floor(Math.random() * TEXT_WIDTHS.length)];
  let str = "font-weight:"+weight.toString()+";" + 'font-variation-settings:"slnt" ' + slant.toString() + ', "wdth" ' + width.toString() +';';
  str += "color:" + COLORS[Math.floor(Math.random() * COLORS.length)] + ";";
  return str;
}

// at least this long (ms) between words, so a fast drag doesn't add too many
const STIR_DEBOUNCE_MS = 50;

let spoonDragOffsetX = 0;
let spoonDragOffsetY = 0;
let lastStirTime = 0;

function positionSpoonNextToTub() {
  window.pageLayout.restSpoon();
}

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
  document.getElementById("spoonTip").classList.remove("on", "blink", "fading");
  if (!on) return;
  tipTimer = setTimeout(() => {
    putUpTip(START_TIP);
    blinkTipLater();
  }, TIP_AFTER_MS);
}
function putUpTip(text) {
  const tip = document.getElementById("spoonTip");
  tip.textContent = text;
  placeSpoonTip();
  tip.classList.add("on");
}
function tipIsUp(text) {
  const tip = document.getElementById("spoonTip");
  return tip.classList.contains("on") && tip.textContent === text;
}
function blinkTipLater() {
  if (!tipIsUp(START_TIP)) return;
  tipTimer = setTimeout(() => {
    if (!document.getElementById("spoon").classList.contains("dragging")) document.getElementById("spoonTip").classList.add("blink");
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
      const tip = document.getElementById("spoonTip");
      tip.classList.add("fading");
      tip.classList.remove("on");
    }, DRAG_TIP_SHOWN_MS);
  }, DRAG_TIP_AFTER_MS);
}

// follows the spoon, pointing at the end of its handle
function placeSpoonTip() {
  const tip = document.getElementById("spoonTip");
  const spoon = window.pageLayout.rectOf(document.getElementById("spoon"));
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
  const spoon = document.getElementById("spoon");
  if (spoon.classList.contains("dragging")) return; // don't fight the user's own drag
  const tub = document.getElementById("tub");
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
  const spoon = document.getElementById("spoon");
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
  const spoon = document.getElementById("spoon");
  const point = window.pageLayout.pointOf(e);
  spoon.style.left = (point.x - spoonDragOffsetX) + "px";
  spoon.style.top = (point.y - spoonDragOffsetY) + "px";
  placeSpoonTip();
  if (tipIsUp(DRAG_TIP) && !isSpoonInsideTub()) showSpoonTip(false);
  maybeAdvanceFromStirring();
}

function stopSpoonDrag() {
  const spoon = document.getElementById("spoon");
  if (tipIsUp(STIR_TIP)) { // let go without having stirred
    if (yogurtHasEverAdvanced) showSpoonTip(false);
    else putUpTip(START_TIP);
    blinkTipLater();
  }
  spoon.classList.remove("dragging");
  document.removeEventListener("pointermove", dragSpoon);
  document.removeEventListener("pointerup", stopSpoonDrag);
}

// whether the middle of the spoon is over the yogurt
function isSpoonInsideTub() {
  const spoonRect = document.getElementById("spoon").getBoundingClientRect();
  const tubRect = document.getElementById("tub").getBoundingClientRect();
  const spoonCenterX = spoonRect.left + spoonRect.width / 2;
  const spoonCenterY = spoonRect.top + spoonRect.height / 2;
  return (
    spoonCenterX >= tubRect.left && spoonCenterX <= tubRect.right &&
    spoonCenterY >= tubRect.top && spoonCenterY <= tubRect.bottom
  );
}

// runs on every movement of a drag
function maybeAdvanceFromStirring() {
  if (!isSpoonInsideTub()) return;
  const now = Date.now();
  if (now - lastStirTime < STIR_DEBOUNCE_MS) return;
  lastStirTime = now;
  addDialogue();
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
  document.getElementById("bgTint").style.backgroundImage = conversationOver
    ? ENDED_DARK_OVERLAY
    : `${DARK_OVERLAY}, ${colorOverlay}`;
  document.getElementById("bgVideo").playbackRate = conversationOver ? 0.5 : 1;

  const advancing = isYogurtLocallyAdvancing();
  const overlayEl = document.getElementById("bgPauseOverlay");
  const copyEl = document.getElementById("copy");
  const titleEl = document.getElementById("title");

  // from "Begin" to the first stir: the sunrise slowly fades into the grey, see layout.css
  overlayEl.classList.toggle("waiting", !window.landing.showing && !yogurtHasEverAdvanced && !atEndScreen);

  if (conversationOver) {
    // light blue first, then dark grey at the end screen, see layout.css
    overlayEl.classList.add("paused");
    overlayEl.classList.toggle("ended", !atEndScreen);
    copyEl.classList.remove("hidden-while-paused");
    titleEl.classList.add("hidden-while-paused");
  } else {
    // grey from "Begin" on, whenever nobody is stirring. The onboarding before
    // that shows the scene
    const showPausedOverlay = !window.landing.showing && !advancing;
    overlayEl.classList.toggle("paused", showPausedOverlay);
    // the words and title turn faint grey with it. The title keeps its yellow until the
    // first stir, so that its entrance can be seen
    copyEl.classList.toggle("hidden-while-paused", showPausedOverlay);
    titleEl.classList.toggle("hidden-while-paused", showPausedOverlay && yogurtHasEverAdvanced);
  }

  // on mobile the words run over the phone while someone stirs
  document.body.classList.toggle("words-on", advancing);

  if (advancing && yogurtAudio.paused) {
    yogurtAudio.play();
  } else if (!advancing && !yogurtAudio.paused) {
    yogurtAudio.pause();
  }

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
  void document.getElementById("title").offsetWidth; // makes the browser start the animations over
  spans.forEach((span, i) => span.classList.add(TITLE_ANIMATION_CLASSES[i]));
  titleTimer = setTimeout(replayTitleAnimation, TITLE_ACTIVE_MS + TITLE_PAUSE_SECONDS * 1000);
}

// back to how it was before "Begin"
function resetYogurt() {
  const wasOver = conversationOver;
  showSpoonTip(false);
  document.getElementById("copy").innerHTML = "";
  counter = 0;
  document.querySelectorAll(".delay-flash").forEach(el => el.remove());
  const overlay = document.getElementById("bgPauseOverlay");
  stirAngleDeg = 0;
  document.getElementById("stage").classList.remove("at-end");
  document.getElementById("replay").hidden = true;
  positionSpoonNextToTub();
  yogurtHasEverAdvanced = false;
  conversationOver = false;
  atEndScreen = false;
  scrollTextToEnd();
  setYogurtSpent(false);
  overlay.classList.remove("ended");
  window.landing.stopSunset();
  document.getElementById("copy").classList.remove("conversation-over");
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
  resetAndBroadcast();
  window.landing.show(true);
}
function resetAndBroadcast() {
  resetYogurt();
  yogurtSyncChannel.postMessage({ type: "conversationReset" });
}

// The newest line always sits at the bottom of the text area, on the rim of the
// yogurt, and pushes everything before it up and off the top of the screen.
function scrollTextToEnd() {
  const box = document.getElementById("textBox");
  const copy = document.getElementById("copy");
  const padding = parseFloat(box.style.paddingTop) || 0;
  const length = copy.offsetTop + copy.offsetHeight - padding + (parseFloat(box.style.paddingBottom) || 0);
  box.style.paddingTop = Math.max(0, box.clientHeight - length) + "px";
  box.scrollTop = Math.max(0, length - box.clientHeight);
}

// what the other scripts use
window.yogurtPage = {
  showSpoonTip,
  placeSpoonTip,
  setDialogue(data) {
    // words are added to the page as markup, so escape them here
    dialogue = data.thoughts.join(" ").trim().split(/\s+/)
      .map(word => word.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
  },
  startMusic() { // from the tap on "Begin"
    tryStartBackingTrack();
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
  // "r" starts over, Enter sends the next message, any other key stirs
  document.body.addEventListener("keypress", (e) => {
    if (window.landing.showing || e.target.closest("a, button, input, textarea")) return;
    if (e.key === "r" || e.key === "R") {
      playAgain();
    } else if (e.key === "Enter") {
      yogurtSyncChannel.postMessage({ type: "advanceDialogue" });
    } else {
      addDialogue(e);
    }
  });
  document.getElementById("spoon").addEventListener("pointerdown", startSpoonDrag);
  document.getElementById("replay").addEventListener("click", (e) => {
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
