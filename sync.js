const syncChannels = [];
function createSyncChannel() {
  const channel = {
    onmessage: null,
    postMessage(data) {
      syncChannels.forEach(other => {
        if (other !== channel && other.onmessage) other.onmessage({ data });
      });
    }
  };
  syncChannels.push(channel);
  return channel;
}

const sound = (() => {
  const SHORT = ["send", "notification", "done", "typing", "wave", "yogurt"].map(name => `assets/${name}.mp3`);
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const out = ctx.createGain(); // the switch: sounds are muted, not stopped
  out.connect(ctx.destination);
  // or an iPhone on silent plays the music but none of the other sounds
  if (navigator.audioSession) try { navigator.audioSession.type = "playback"; } catch (e) { /* as it was */ }

  const buffers = {}; // decoded, by file
  const tracks = [];
  let on = true;

  const wake = () => { if (ctx.state !== "running") ctx.resume().catch(() => {}); };
  for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) document.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  function start(src, gain, loop, from, fadeIn = 0) {
    const node = ctx.createBufferSource(), level = ctx.createGain();
    node.buffer = buffers[src];
    node.loop = loop;
    level.gain.value = fadeIn ? 0 : gain;
    if (fadeIn) {
      level.gain.setValueAtTime(0, ctx.currentTime);
      level.gain.linearRampToValueAtTime(gain, ctx.currentTime + fadeIn);
    }
    node.connect(level).connect(out);
    node.start(0, from);
    node.level = level.gain;
    return node;
  }
  const canPlay = src => ctx.state === "running" && !!buffers[src];

  async function download(src) {
    const answer = await fetch(src);
    if (!answer.ok) throw new Error(src + ": " + answer.status);
    return answer;
  }

  return {
    ctx, out, buffers,
    get on() { return on; },
    set(value) {
      on = value;
      out.gain.value = on ? 1 : 0;
      tracks.forEach(track => track.mute(!on));
    },
    once(src, { gain = 1, from = 0, ended = () => {} } = {}) {
      if (!canPlay(src)) return ended();
      start(src, gain, false, from).onended = ended;
    },
    // a sound that can be paused, and picks up where it was. It goes round unless loop
    // is false. fade (seconds) softens every start and stop except that of the file itself
    pausable(src, { gain = 1, loop = true, from = 0, fade = 0 } = {}) {
      let node = null, at = from, since = 0, done = false;
      return {
        get paused() { return !node; },
        get done() { return done; },
        play() { // still paused after this if it hasn't arrived yet: just ask again
          if (node || done || !canPlay(src)) return;
          node = start(src, gain, loop, at, at > 0 ? fade : 0);
          node.onended = () => { node = null; done = true; };
          since = ctx.currentTime;
        },
        pause() {
          if (!node) return;
          node.onended = null;
          if (fade) {
            node.level.cancelScheduledValues(ctx.currentTime);
            node.level.setValueAtTime(node.level.value, ctx.currentTime);
            node.level.linearRampToValueAtTime(0, ctx.currentTime + fade / 2);
          }
          node.stop(ctx.currentTime + fade / 2);
          node = null;
          at = (at + ctx.currentTime - since) % buffers[src].duration;
        }
      };
    },
    // long music, looping
    track(src, volume = 1) {
      const el = new Audio();
      el.preload = "none"; // until load()
      el.src = src;
      el.loop = true;
      // an iPhone ignores an element's own volume
      const level = IOS ? ctx.createGain() : null;
      if (level) ctx.createMediaElementSource(el).connect(level).connect(out);
      let used = false;
      const track = {
        get paused() { return el.paused; },
        get volume() { return volume; },
        set volume(v) { volume = v; if (level) level.gain.value = v; else el.volume = v; },
        get currentTime() { return el.currentTime; },
        set currentTime(t) { el.currentTime = t; },
        set playbackRate(r) { el.playbackRate = r; },
        play() { used = true; return el.play(); },
        pause() { el.pause(); },
        mute(value) { el.muted = value; },
        async load() {
          const file = await (await download(src)).blob();
          if (!used) el.src = URL.createObjectURL(file);
        }
      };
      track.volume = volume;
      tracks.push(track);
      return track;
    },
    async load() {
      await Promise.allSettled(SHORT.map(async src => {
        buffers[src] = await ctx.decodeAudioData(await (await download(src)).arrayBuffer());
      }));
      const [first, ...later] = tracks;
      await first.load().catch(() => {});
      later.forEach(track => track.load().catch(() => {}));
    }
  };
})();
