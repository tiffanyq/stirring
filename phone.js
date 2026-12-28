// The phone side: the opening line, the messages and their timing.
(() => {
// filled from dialogue.json
let conversation = { conversation: [] };
let preamble = { preamble: [] };

// --- taking turns ---
// Only one side moves at a time: while words are being stirred up, the messages wait.
// Without a new word for this long (ms) they go on
const YOGURT_ADVANCE_ALLOWABLE_GAP_MS = 400;
const GATE_POLL_MS = 50;
// How long (ms) a message blinks yellow before it shows as big text, random in between.
// They take turns: the next one starts once the last big text is gone
const PENDING_MIN_MS = 500;
const PENDING_MAX_MS = 2500;

const yogurtSyncChannel = createSyncChannel(); // to and from yogurt.js, see sync.js
let lastYogurtAdvanceTime = -Infinity;
const pendingGateIntervals = [];

yogurtSyncChannel.onmessage = (event) => {
  if (!event.data) return;
  if (event.data.type === "advance") {
    lastYogurtAdvanceTime = event.data.time;
    // does nothing once it has started, which is usually with "Begin"
    handleStart();
  } else if (event.data.type === "conversationReset") {
    resetScript();
  } else if (event.data.type === "advanceDialogue") {
    // Enter was pressed
    handleSendClick();
  }
};

function isYogurtAdvancing() {
  return Date.now() - lastYogurtAdvanceTime <= YOGURT_ADVANCE_ALLOWABLE_GAP_MS;
}

// runs callback now, or as soon as nobody is stirring
function whenYogurtIdle(callback) {
  if (!isYogurtAdvancing()) {
    callback();
    return;
  }
  const intervalId = setInterval(() => {
    if (isYogurtAdvancing()) return;
    clearInterval(intervalId);
    const idx = pendingGateIntervals.indexOf(intervalId);
    if (idx !== -1) pendingGateIntervals.splice(idx, 1);
    callback();
  }, GATE_POLL_MS);
  pendingGateIntervals.push(intervalId);
}

let currentLine = 0;
const activeLines = [];
// lines still to show as big text, in message order
const waitingLines = [];
// true from the moment a line turns yellow until its big text has faded out
let bigTextUnderway = false;
const DIMMED_OPACITY = 0.7;
const AUTO_ADVANCE_MS = 4000;
const FIRST_LINE_MS = 2000; // from "Begin", while the battery is still running down
let activeCircleTimerId = null;

// --- sounds ---
// played by sync.js. One that can't play yet is dropped, so they don't all go off at
// once later on

function playSpeakerSound(speaker, isLastLine) {
  const src = isLastLine ? "assets/done.mp3" : speaker === "1" ? "assets/send.mp3" : speaker === "2" ? "assets/notification.mp3" : null;
  if (!src) return;
  playTrackedSpeakerSound(src);
}

// The typing sound never overlaps the sent and received ones: it waits until this long
// (ms) after they finish. typingSoundReadyAt is when it may start
const TYPING_SOUND_DELAY_MS = 500;
let typingSoundReadyAt = 0;

function playTrackedSpeakerSound(src) {
  typingSoundReadyAt = Infinity; // block typing.mp3 for as long as this is playing
  sound.once(src, { ended() { typingSoundReadyAt = performance.now() + TYPING_SOUND_DELAY_MS; } });
}

// wave.mp3 starts this long (ms) before the big text
const WAVE_LEAD_MS = 2000;
// louder than the file. If it sounds distorted, lower this
const WAVE_VOLUME_MULTIPLIER = 1.5;
const WAVE_FADE_S = 0.6; // when it starts partway in

// --- background color ---
const OVERLAY_ORIGINAL = [180, 220, 255]; // light blue
const OVERLAY_ALPHA = 0.8;
// the background takes on a tint with each message: purple for person 1, green for 2
const SPEAKER_OVERLAY_COLORS = { "1": [230, 217, 242], "2": [199, 211, 207] };
const SPEAKER_OVERLAY_LINGER_MS = 1000;
const SPEAKER_OVERLAY_FADE_MS = 3000;
// while someone is stirring
const YOGURT_GATE_OVERLAY_COLOR = [128, 128, 128]; // grey
const YOGURT_GATE_FADE_MS = 300;

let speakerOverlayColor = OVERLAY_ORIGINAL;
let speakerOverlayFadeStart = -Infinity;

// the fade to and from that grey starts at whatever color is showing
let yogurtGateActive = false;
let yogurtGateFadeStart = -Infinity;
let yogurtGateFadeFromColor = OVERLAY_ORIGINAL;
let lastRenderedOverlayColor = OVERLAY_ORIGINAL;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function lerpRGB(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}

function computeOverlayColor(now) {
  const speakerElapsed = now - speakerOverlayFadeStart;
  if (speakerElapsed < SPEAKER_OVERLAY_LINGER_MS) {
    return speakerOverlayColor;
  }

  const fadeElapsed = speakerElapsed - SPEAKER_OVERLAY_LINGER_MS;
  if (fadeElapsed < SPEAKER_OVERLAY_FADE_MS) {
    const t = easeOutCubic(fadeElapsed / SPEAKER_OVERLAY_FADE_MS);
    return lerpRGB(speakerOverlayColor, OVERLAY_ORIGINAL, t);
  }

  return OVERLAY_ORIGINAL;
}

function overlayTick() {
  const now = performance.now();
  const bgOverlay = document.getElementById("phoneBgOverlay");

  // grey before "Begin" and while someone stirs, and never again once the messages are done
  const currentlyGated = !conversationComplete && (!conversationStarted || isYogurtAdvancing());
  if (currentlyGated !== yogurtGateActive) {
    yogurtGateActive = currentlyGated;
    yogurtGateFadeFromColor = lastRenderedOverlayColor;
    yogurtGateFadeStart = now;
  }

  const dark = document.getElementById("phoneBgPauseOverlay");
  dark.classList.toggle("paused", currentlyGated);
  if (currentlyGated && conversationStarted) dark.classList.remove("dawn"); // stirred during the sunrise: back to quick changes
  document.getElementById("messageThread").classList.toggle("hidden-while-paused", currentlyGated);

  runBigText(now, currentlyGated && conversationStarted);

  const typingSoundShouldPlay = typingIndicatorShowing && !currentlyGated && now >= typingSoundReadyAt;
  if (typingSoundShouldPlay && typingAudio.paused) {
    typingAudio.play();
  } else if (!typingSoundShouldPlay && !typingAudio.paused) {
    typingAudio.pause();
  }

  const targetColor = yogurtGateActive ? YOGURT_GATE_OVERLAY_COLOR : computeOverlayColor(now);
  const t = Math.min((now - yogurtGateFadeStart) / YOGURT_GATE_FADE_MS, 1);
  const [r, g, b] = lerpRGB(yogurtGateFadeFromColor, targetColor, easeOutCubic(t));

  lastRenderedOverlayColor = [r, g, b];
  bgOverlay.style.backgroundColor = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${OVERLAY_ALPHA})`;
  requestAnimationFrame(overlayTick);
}

function triggerSpeakerOverlay(speaker) {
  const color = SPEAKER_OVERLAY_COLORS[speaker];
  if (!color) return;
  speakerOverlayColor = color;
  speakerOverlayFadeStart = performance.now();
}

function resetOverlayState() {
  speakerOverlayColor = OVERLAY_ORIGINAL;
  speakerOverlayFadeStart = -Infinity;
}

// --- big text ---
// Stirring keeps the thought away for as long as it lasts: it hides the big text and
// stops everything about it, sound included, to go on from there afterwards. Once every
// message has landed it can't be avoided anymore. So this has a clock of its own, which
// overlayTick() runs
let bigTextClock = 0, bigTextLastTick = 0;
let bigTextTimers = []; // { at, run }
let waves = []; // the wave sounds still playing
function afterBigTextTime(ms, run) {
  bigTextTimers.push({ at: bigTextClock + ms, run });
}
function runBigText(now, avoided) {
  const layer = document.getElementById("bigText");
  if (avoided !== layer.classList.contains("avoided")) {
    layer.classList.toggle("avoided", avoided);
    waves = waves.filter(wave => !wave.done);
    waves.forEach(wave => avoided ? wave.pause() : wave.play());
  }
  const passed = Math.min(now - bigTextLastTick, 250); // or a tab left in the background would skip ahead
  bigTextLastTick = now;
  if (avoided) return;
  bigTextClock += passed;
  const due = bigTextTimers.filter(timer => timer.at <= bigTextClock);
  bigTextTimers = bigTextTimers.filter(timer => timer.at > bigTextClock);
  due.forEach(timer => timer.run());
}

function playWave(fromMs = 0) {
  const wave = sound.pausable("assets/wave.mp3", { gain: WAVE_VOLUME_MULTIPLIER, loop: false, from: fromMs / 1000, fade: WAVE_FADE_S });
  wave.play();
  if (!wave.paused) waves.push(wave);
}
// Once every message has landed there is no wait before the next big text. Its wave then
// starts while the one before is still fading out, so it can swell from the beginning
let waveUnderway = false;
function playNextWaveEarly() {
  const waitsForSunset = waitingLines.length === 1 && sunsetOver > performance.now() + WAVE_LEAD_MS;
  if (!conversationComplete || !waitingLines.length || waitsForSunset) return;
  waveUnderway = true;
  playWave();
}

// Turns the oldest waiting message yellow, then shows its big text. The message blinks
// until that is gone. Once every message has landed they follow each other right away
function showNextBigText() {
  if (bigTextUnderway || waitingLines.length === 0) return;
  bigTextUnderway = true;

  const el = waitingLines.shift();
  let pendingMs = conversationComplete ? 0 : PENDING_MIN_MS + Math.random() * (PENDING_MAX_MS - PENDING_MIN_MS);
  // the last one waits until the sunset is over
  if (conversationComplete && waitingLines.length === 0) pendingMs = Math.max(pendingMs, sunsetOver - performance.now());

  el.classList.remove("shimmer");
  el.classList.add("active-link", "glitching");

  // on a wait shorter than the sound's lead it starts partway in, so it still peaks on
  // time
  const lead = Math.min(WAVE_LEAD_MS, pendingMs);
  if (!waveUnderway) afterBigTextTime(pendingMs - lead, () => playWave(WAVE_LEAD_MS - lead));
  waveUnderway = false;

  afterBigTextTime(pendingMs, () => {
    // the last one brings on the end screen, see yogurt.js
    const isFinal = conversationComplete && waitingLines.length === 0;
    if (isFinal) yogurtSyncChannel.postMessage({ type: "finalBigText" });
    flashText(el.textContent, el.classList.contains("speaker-2"), () => {
      el.classList.remove("active-link", "glitching");
      el.classList.add(isFinal ? "last-word" : "visited");
      bigTextUnderway = false;
      if (isFinal) yogurtSyncChannel.postMessage({ type: "allFlashesComplete" });
      showNextBigText();
    });
  });
}

const BIG_TEXT_FADE_OUT_MS = 1400; // see .leaving in yogurt.css
// yogurt.js draws it
function flashText(text, isSpeaker2, onComplete) {
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const holdDuration =
    wordCount <= 1 ? 2000 :
    wordCount <= 5 ? 3500 :
    wordCount <= 10 ? 5500 :
    wordCount <= 14 ? 7000 :
    8500;

  yogurtSyncChannel.postMessage({ type: "delayFlash", text, isSpeaker2 });
  afterBigTextTime(900 + holdDuration, () => yogurtSyncChannel.postMessage({ type: "delayFlashEnd" }));
  afterBigTextTime(900 + holdDuration + BIG_TEXT_FADE_OUT_MS - WAVE_LEAD_MS, playNextWaveEarly);
  afterBigTextTime(900 + holdDuration + BIG_TEXT_FADE_OUT_MS, onComplete);
}

function startLinkLifecycle(el) {
  if (el.dataset.lifecycleStarted) return;
  el.dataset.lifecycleStarted = "true";
  waitingLines.push(el);
  showNextBigText();
}

// adds a message to the phone, and lines up the ones before it to become big text
function placeLine(text, className, isLastLine) {
  activeLines.forEach(line => {
    line.style.opacity = String(DIMMED_OPACITY);
    startLinkLifecycle(line);
  });

  const speakerMatch = className.match(/speaker-(\d)/);
  if (speakerMatch) triggerSpeakerOverlay(speakerMatch[1]);
  if (speakerMatch) playSpeakerSound(speakerMatch[1], isLastLine);

  const el = document.createElement("div");
  el.className = className + " shimmer";
  setMessageText(el, text);
  // set before it is on the page, or the fade in wouldn't show
  el.style.opacity = "0";
  el.style.transform = "translateY(24px)";

  document.getElementById("messageThread").appendChild(el);
  hugText(el);
  scrollThreadToEnd();

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.style.opacity = "1";
      el.style.transform = "translateY(0)";
    });
  });

  activeLines.push(el);

  return el;
}

// the "..." where the next message will appear
let typingIndicatorEl = null;
let typingIndicatorShowing = false;
// a breath after a message before the next dots, shorter when the same person
// goes on
const BREATH_MS = 1000, SAME_PERSON_BREATH_MS = 200;
let breathTimer = null;
const typingAudio = sound.pausable("assets/typing.mp3");

function showTypingIndicator(speaker) {
  hideTypingIndicator();
  typingIndicatorShowing = true;

  const dots = document.createElement("div");
  dots.className = "typing-dots";
  dots.innerHTML = "<span></span><span></span><span></span>";

  const bubble = document.createElement("div");
  bubble.className = "typing-indicator" + (speaker === "1" ? " speaker-1" : "");
  bubble.appendChild(dots);
  document.getElementById("messageThread").appendChild(bubble);
  typingIndicatorEl = bubble;
  scrollThreadToEnd();
}

function hideTypingIndicator() {
  clearTimeout(breathTimer);
  typingIndicatorShowing = false;
  if (typingIndicatorEl) {
    typingIndicatorEl.remove();
    typingIndicatorEl = null;
  }
}

// typing.mp3 is somebody typing about 3.5 keys a second, much slower than the
// opening line. So that plays single keys out of it, in step with the letters:
// these are the moments (seconds) in the file where a key goes down.
const KEY_TIMES = [0.38, 0.55, 0.73, 1.06, 1.42, 1.77, 1.94, 2.14, 2.31, 2.49, 2.86, 3.02, 3.19, 3.55, 3.72, 3.89, 4.09, 4.46, 4.83, 5.03, 5.36, 5.7, 6.06];
const KEY_LEAD_S = 0.02, KEY_LENGTH_S = 0.15;
const KEY_GAP_MS = 75; // the letters come faster than separate keys can be heard
let lastKeyAt = 0, lastKey = -1;
function keyClick() {
  const now = performance.now(), { ctx } = sound, buffer = sound.buffers["assets/typing.mp3"];
  if (!buffer || ctx.state !== "running" || now - lastKeyAt < KEY_GAP_MS) return;
  lastKeyAt = now;
  lastKey = (lastKey + 1 + Math.floor(Math.random() * (KEY_TIMES.length - 1))) % KEY_TIMES.length; // never the same twice
  const key = ctx.createBufferSource(), fade = ctx.createGain();
  key.buffer = buffer;
  fade.gain.setValueAtTime(1, ctx.currentTime + KEY_LENGTH_S - 0.04);
  fade.gain.linearRampToValueAtTime(0, ctx.currentTime + KEY_LENGTH_S);
  key.connect(fade).connect(sound.out);
  key.start(0, Math.max(0, KEY_TIMES[lastKey] - KEY_LEAD_S), KEY_LENGTH_S);
}

// The opening line, before anything has begun: speaker 1 types it letter by
// letter, goes back over it (its "edits" in dialogue.json, in order) and sends
// it. The first time it makes no sound, because the page hasn't said yet that it
// has any. From "Replay" it does (withSound).
const TYPE_MS = [11, 34]; // per letter, random in between
const TYPE_SPACE_MS = 16; // extra between words
const DELETE_MS = 50;
const CARET_GLIDE_MS = 750; // the blue line moving to another place
const SECOND_THOUGHTS_MS = 1000; // before going back, once the typing has stopped
const ARRIVED_MS = 120; // before typing there
const SENDING_MS = 500; // the send button staying light
const SEND_PAUSE_MS = 600; // the send button is there from here on
let preambleRun = 0; // tells a line that is still being typed that it was cleared
const between = ([a, b]) => a + Math.random() * (b - a);

// resolves once the line is sent, and never if it's cleared before that
async function typeOpening(withSound = false) {
  clearPreamble();
  const run = preambleRun;
  const wait = ms => new Promise(resolve => setTimeout(() => { if (run === preambleRun) resolve(); }, ms));

  const draft = document.createElement("div");
  draft.className = "preamble-line preamble-text";
  const before = document.createTextNode(""), after = document.createTextNode("");
  const caret = document.createElement("span");
  caret.className = "caret";
  draft.append(before, caret, after);
  document.getElementById("messageInputBox").appendChild(draft);

  let text = "", at = 0; // at: where the blue line is
  function show(busy = true) {
    // the blue line is an edge of the letter before it (or after it, at the start), so
    // it is drawn along with the text and can't end up anywhere else
    const i = Math.max(0, at - 1);
    before.data = text.slice(0, i);
    caret.textContent = text[i] || "\u200b";
    after.data = text.slice(i + 1);
    caret.classList.toggle("at-start", at === 0);
    caret.classList.toggle("busy", busy); // it only blinks while nothing happens
  }
  async function type(added) {
    for (const letter of added) {
      text = text.slice(0, at) + letter + text.slice(at);
      at++;
      show();
      if (withSound) keyClick();
      await wait(between(TYPE_MS) + (letter === " " ? TYPE_SPACE_MS : 0));
    }
    show(false);
  }
  async function moveTo(target) {
    if (target === at) return;
    // over the short lines of a small screen it would jump from line to line, so
    // there it goes straight to its place, as from a tap
    if (document.body.classList.contains("mobile")) { at = target; show(false); return; }
    const from = at, start = performance.now();
    for (let t = 0; t < 1;) {
      await wait(16);
      t = Math.min((performance.now() - start) / CARET_GLIDE_MS, 1);
      at = Math.round(from + (target - from) * (1 - Math.cos(Math.PI * t)) / 2);
      show();
    }
    show(false);
  }

  show(false);
  await wait(350);
  for (const line of preamble.preamble) {
    if (text) await type("\n");
    let typed = 0;
    for (const { after, seconds } of line.pauses || []) {
      const found = line.text.indexOf(after, typed);
      if (found < 0) continue;
      const end = found + after.length;
      await type(line.text.slice(typed, end));
      await wait(seconds * 1000);
      typed = end;
    }
    await type(line.text.slice(typed));
    for (const edit of line.edits || []) {
      const place = edit.after || edit.before || edit.delete;
      const found = place ? text.indexOf(place) : 0;
      if (found < 0) continue;
      await wait(SECOND_THOUGHTS_MS);
      await moveTo(place ? found + (edit.before ? 0 : place.length) : edit.at === "start" ? 0 : text.length);
      await wait(edit.wait > 0 ? edit.wait * 1000 : ARRIVED_MS);
      for (let n = edit.delete ? place.length : 0; n > 0; n--) {
        text = text.slice(0, at - 1) + text.slice(at);
        at--;
        show();
        if (withSound) keyClick();
        await wait(DELETE_MS);
      }
      await type(edit.add || "");
    }
  }
  if (!text) { draft.remove(); return; }
  const sendButton = document.getElementById("sendButton");
  sendButton.classList.add("ready");
  await wait(SEND_PAUSE_MS);
  // the send button is pressed, and the message leaves a moment later
  sendButton.classList.add("sending");
  if (withSound) playTrackedSpeakerSound("assets/send.mp3");
  setTimeout(() => { if (run === preambleRun) sendButton.classList.remove("sending"); }, SENDING_MS);
  await wait(140);
  draft.remove();
  const sent = document.createElement("div");
  sent.className = "preamble-line preamble-text preamble-sent speaker-1";
  sent.textContent = text;
  document.getElementById("phoneScreen").appendChild(sent);
  hugText(sent);
}

// The button sends when person 1 is next. Before a message of person 2 there is
// nothing to send, only a wait to skip
function setButtonFor(speaker) {
  const button = document.getElementById("sendButton"), skips = speaker === "2";
  button.classList.toggle("skips", skips);
  button.setAttribute("aria-label", skips ? "fast forward" : "send");
}

function clearPreamble() {
  setButtonFor("1"); // whose opening line it is
  preambleRun++;
  document.getElementById("sendButton").classList.remove("ready", "sending");
  document.querySelectorAll(".preamble-line").forEach(el => el.remove());
}

// the night before took a lot out of it
const BATTERY_FULL = 96, BATTERY_LOW = 48;
const BATTERY_DRAIN_MS = 4000; // from "Begin"
let batteryFrame = null;
function setBattery(percent) {
  // whole percents only, so it isn't laid out again on every frame of the sunrise
  const label = Math.round(percent) + "%", number = document.getElementById("batteryPercent");
  if (number.textContent === label) return;
  number.textContent = label;
  document.getElementById("batteryFill").style.width = label;
}
function drainBattery(on = true) {
  cancelAnimationFrame(batteryFrame);
  setBattery(on ? BATTERY_FULL : BATTERY_LOW);
  const group = document.getElementById("batteryGroup");
  group.classList.toggle("draining", on);
  if (!on) return;
  const start = performance.now();
  function tick(now) {
    const t = Math.min(Math.max((now - start) / BATTERY_DRAIN_MS, 0), 1);
    setBattery(BATTERY_FULL + (BATTERY_LOW - BATTERY_FULL) * t);
    if (t < 1) batteryFrame = requestAnimationFrame(tick);
    else group.classList.remove("draining");
  }
  batteryFrame = requestAnimationFrame(tick);
}

// Counts down to the next message, frame by frame, so that it can stop while someone is
// stirring and go on from there
function startCircleTimer(button, onComplete, duration) {
  cancelCircleTimer();

  button.style.transition = "none";
  button.style.setProperty("--fill", "0%");
  void button.offsetWidth;

  let elapsedMs = 0;
  let lastFrameTime = null;

  function tick(timestamp) {
    if (lastFrameTime === null) lastFrameTime = timestamp;
    const delta = timestamp - lastFrameTime;
    lastFrameTime = timestamp;

    if (!isYogurtAdvancing()) {
      elapsedMs = Math.min(elapsedMs + delta, duration);
      button.style.setProperty("--fill", (elapsedMs / duration) * 100 + "%");
    }

    if (elapsedMs >= duration) {
      activeCircleTimerId = null;
      onComplete();
      return;
    }
    activeCircleTimerId = requestAnimationFrame(tick);
  }

  activeCircleTimerId = requestAnimationFrame(tick);
}

function startAutoAdvanceTimer(duration = AUTO_ADVANCE_MS) {
  startCircleTimer(document.getElementById("next"), advanceScript, duration);
}

function cancelCircleTimer() {
  if (activeCircleTimerId !== null) {
    cancelAnimationFrame(activeCircleTimerId);
    activeCircleTimerId = null;
  }
}

function cancelAutoAdvanceTimer() {
  cancelCircleTimer();
}

function goToNextLine() {
  cancelAutoAdvanceTimer();
  whenYogurtIdle(advanceScript);
}

function goToStart() {
  cancelAutoAdvanceTimer();
  whenYogurtIdle(handleStart);
}

function handleSendClick() {
  if (window.landing.showing) return;
  if (conversationStarted) {
    goToNextLine();
  } else {
    goToStart();
  }
}

function advanceScript() {
  const lines = conversation.conversation;

  if (currentLine >= lines.length) {
    return;
  }

  hideTypingIndicator();
  const line = lines[currentLine];
  const isLastLine = currentLine === lines.length - 1;
  placeLine(line.text, "dialogue-line speaker-" + line.speaker, isLastLine);
  currentLine++;

  if (currentLine >= lines.length) {
    const nextBtn = document.getElementById("next");
    nextBtn.disabled = true;
    nextBtn.style.transition = "none";
    nextBtn.style.setProperty("--fill", "0%");
    void nextBtn.offsetWidth;
    nextBtn.style.transition = "";

    document.getElementById("messageInputBar").style.display = "none";
    conversationComplete = true;
    document.getElementById("phoneBgVideo").playbackRate = 0.5;
    yogurtSyncChannel.postMessage({ type: "conversationComplete" });
    sunsetOver = performance.now() + window.landing.SUNSET_MS + 1500; // and the light blue has been seen
    // no next line will come to set this one going, so it goes by itself
    startLinkLifecycle(activeLines[activeLines.length - 1]);
    return;
  }

  const next = lines[currentLine].speaker;
  setButtonFor(next);
  breathTimer = setTimeout(() => showTypingIndicator(next), next === line.speaker ? SAME_PERSON_BREATH_MS : BREATH_MS);
  startAutoAdvanceTimer();
}

let conversationStarted = false;
// every message has landed
let conversationComplete = false;
let sunsetOver = 0; // when the sunset that starts with it has finished

function handleStart() {
  if (conversationStarted) return;
  conversationStarted = true;

  clearPreamble();
  setButtonFor(conversation.conversation[0].speaker);
  showTypingIndicator(conversation.conversation[0].speaker);
  startAutoAdvanceTimer(FIRST_LINE_MS);
}

function resetScript() {
  clearPreamble(); // a reset can land while the opening line is still showing
  document.getElementById("phoneBgVideo").playbackRate = 1;

  bigTextTimers = [];
  waveUnderway = false;
  waves.forEach(wave => wave.pause());
  waves = [];

  pendingGateIntervals.forEach(id => clearInterval(id));
  pendingGateIntervals.length = 0;

  cancelCircleTimer();

  document.querySelectorAll(".dialogue-line").forEach(el => el.remove());
  readingBack = false;
  drawThreadBar();

  activeLines.length = 0;
  waitingLines.length = 0;
  bigTextUnderway = false;
  currentLine = 0;
  resetOverlayState();
  conversationStarted = false;
  conversationComplete = false;
  hideTypingIndicator();

  const nextBtn = document.getElementById("next");
  nextBtn.disabled = false;
  nextBtn.style.display = "none";
  nextBtn.style.transition = "none";
  nextBtn.style.setProperty("--fill", "0%");
  void nextBtn.offsetWidth;
  nextBtn.style.transition = "";

  document.getElementById("messageInputBar").style.display = "flex";
}

// messages wrap by themselves, except that these endings get a line of their own:
// "I think we should / break up" and "are you ok? it's been / a whole day :("
function setMessageText(el, text) {
  const broken = text.replace(/\s+((?:break up|a whole day)\W*)$/i, "\n$1");
  el.textContent = broken;
  el.classList.toggle("hand-broken", broken !== text);
}

// A message that wraps is as wide as its max-width, even when every line in it
// is shorter. This narrows speaker 1's to their longest line, so the text reads
// from a straight left edge and still reaches the right-hand side.
function hugText(el) {
  if (!el.classList.contains("speaker-1")) return;
  el.style.width = "";
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines = [...range.getClientRects()];
  const scale = el.getBoundingClientRect().width / el.offsetWidth; // the phone is drawn scaled
  if (!lines.length || !scale) return;
  const longest = Math.max(...lines.map(r => r.right)) - Math.min(...lines.map(r => r.left));
  el.style.width = Math.ceil(longest / scale) + 1 + "px";
}

// Spaces the messages so that the whole conversation fits on the phone and the
// first one is still there at the end. With room to spare there is more space
// where the other person starts talking; without it the text shrinks a little
// and the gaps close up. If even that can't do it (large messages, a long
// conversation) the oldest scroll away. Worked out from the whole conversation
// up front, so nothing changes size while it plays.
// Each step: [gap between messages, extra where the speaker changes, text size]
const FITS = [
  [1, 2, 1], [1, 1.8, 1], [1, 1.6, 1], [1, 1.4, 1], [1, 1.2, 1],
  [1, 1.4, 0.97], [1, 1.2, 0.97], [1, 1.2, 0.94], [1, 1, 0.94], [0.8, 0.8, 0.94],
  [0.7, 0.7, 0.91], [0.55, 0.55, 0.88], [0.45, 0.45, 0.84]
];
const ROOMY = FITS[2]; // when it scrolls anyway
function fitConversation() {
  const thread = document.getElementById("messageThread");
  const trial = document.createElement("div");
  trial.className = "message-thread";
  trial.style.visibility = "hidden";
  conversation.conversation.forEach(line => {
    const el = document.createElement("div");
    el.className = "dialogue-line speaker-" + line.speaker;
    setMessageText(el, line.text);
    trial.appendChild(el);
  });
  thread.after(trial);
  const use = (el, [gap, turn, text]) => {
    el.style.setProperty("--gap-fit", gap);
    el.style.setProperty("--turn-fit", turn);
    el.style.setProperty("--text-fit", text);
  };
  // on a small screen the text is small already, so there it scrolls instead
  const steps = document.body.classList.contains("mobile") ? FITS.filter(f => f[2] === 1) : FITS;
  const fit = steps.find(f => {
    use(trial, f);
    return trial.scrollHeight <= trial.clientHeight;
  });
  trial.remove();
  use(thread, fit || ROOMY);
}

// keeps the newest message in view
function scrollThreadToEnd() {
  const thread = document.getElementById("messageThread");
  if (!readingBack) thread.scrollTop = thread.scrollHeight;
  drawThreadBar();
}
// true while someone has scrolled up, so new messages don't pull them down again
let readingBack = false;
function drawThreadBar() {
  const thread = document.getElementById("messageThread"), bar = document.getElementById("threadBar");
  const all = thread.scrollHeight, seen = thread.clientHeight;
  bar.hidden = all <= seen + 2;
  if (bar.hidden) return;
  bar.firstElementChild.style.height = seen / all * 100 + "%";
  bar.firstElementChild.style.top = thread.scrollTop / all * 100 + "%";
}
function setUpThreadBar() {
  const thread = document.getElementById("messageThread"), bar = document.getElementById("threadBar");
  const noteReading = () => { readingBack = thread.scrollTop + thread.clientHeight < thread.scrollHeight - 60; };
  let byHand = 0; // only scrolling done by a person counts
  for (const type of ["wheel", "touchmove"]) thread.addEventListener(type, () => { byHand = performance.now(); }, { passive: true });
  thread.addEventListener("scroll", () => {
    if (performance.now() - byHand < 1500) { byHand = performance.now(); noteReading(); }
    drawThreadBar();
  });
  bar.addEventListener("pointerdown", e => {
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const box = bar.getBoundingClientRect(), part = thread.clientHeight / thread.scrollHeight;
    const go = ev => {
      thread.scrollTop = ((ev.clientY - box.top) / box.height - part / 2) * thread.scrollHeight;
      noteReading();
    };
    go(e);
    bar.addEventListener("pointermove", go);
    bar.addEventListener("lostpointercapture", () => bar.removeEventListener("pointermove", go), { once: true });
  });
}

// what the other scripts use
window.phonePage = {
  setDialogue(data) {
    preamble = { preamble: data.preamble };
    conversation = { conversation: data.conversation };
  },
  drainBattery,
  chargeBattery() { drainBattery(false); setBattery(BATTERY_FULL); },
  typeOpening,
  start: handleStart,
  // after a change of size
  refit() {
    fitConversation();
    document.querySelectorAll("#messageThread .dialogue-line, .preamble-sent").forEach(hugText);
    scrollThreadToEnd();
  }
};

document.addEventListener("DOMContentLoaded", () => {
  requestAnimationFrame(overlayTick);
  setUpThreadBar();
  document.getElementById("next").addEventListener("click", goToNextLine);
  document.getElementById("sendButton").addEventListener("click", handleSendClick);
});
})();
