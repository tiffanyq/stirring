// Places the text, phone, yogurt and spoon in the window, and starts the page
// with the words from dialogue.json.
(() => {
  const $ = id => document.getElementById(id);

  // width / height of the pictures and the phone
  const RATIO = { tub: 500 / 612, spoon: 500 / 627, phone: 1250 / 2612 };
  // The yogurt starts a little below the top of its picture and ends above the
  // bottom of it. The last line of the text tucks in behind its rim by this much
  // of its size.
  const RIM = 40 / 612, FOOT = 574 / 612, TUCK = 0.39;
  // where the middles of the yogurt and spoon are in their pictures
  const MIDDLE = { tub: 306 / 612, spoon: 311.5 / 627 };

  // --- desktop ---
  // The text and the phone (on the left) are one block with the same space on
  // either side, and the yogurt sits under the middle of the text. Sizes are in px
  // for a window this big. Nothing grows past them: a bigger window shows the same
  // arrangement, centred, with more background around it.
  const FULL = { w: 1725, h: 1392 };
  const DESKTOP = {
    phone: 753.447, // height
    text: 0.598 * FULL.w, // width
    words: 800, // the widest the lines get, in a smaller window too if there is room
    wordsMargin: 40, // on either side of them, see #copy
    gap: 75, // between phone and text
    tub: 0.28 * FULL.h, spoon: 0.23 * FULL.h, // heights
    spoonAside: 0.154 * FULL.w, // from the middle of the yogurt to that of the spoon
    textSize: 40, messageSize: 1
  };
  // In a smaller window the phone keeps its size for as long as it can, while the
  // text, yogurt and spoon shrink, to half at most
  const SMALLEST = 0.5, SIDE_MARGIN = 24, SOUND_MARGIN = 72; // clear of the sound button
  const PHONE_MARGIN = 64; // at least this much above and below the phone
  const SMALLEST_PHONE = 480; // height. Only a window too low for that makes it smaller

  // --- mobile ---
  // The phone is in the middle, with its top running off the screen. The yogurt
  // stands at the bottom, above the footer. The text goes from edge to edge.
  const MOBILE = {
    phone: 0.72, // width, of the screen's
    cutOff: 0.06, // of the phone's height, at least
    gap: 186, // from the end of the phone to the yogurt; the box with "Begin" goes there
    tub: 0.22, // height, of the screen's
    textMargin: 16,
    footer: 52, // as much air above its letters as below its underline
    textSize: 19, messageSize: 0.89
  };
  const BOX_H = 118, AIR = 14; // the box with "Begin", and the space around it

  // --- the stage ---
  // Narrower than this it has the mobile layout, also when a window is made that
  // narrow later on. A phone held sideways has the desktop one, since the mobile one
  // needs height.
  const MOBILE_BELOW = 768;
  let mobile = false;
  const stage = { w: 0, h: 0, scale: 1 };

  function fitStage() {
    mobile = innerWidth < MOBILE_BELOW && !(innerHeight < 500 && innerWidth > innerHeight);
    // the desktop layout has no room below that width, so there it is drawn at
    // that width and scaled down as a whole
    stage.scale = mobile ? 1 : Math.min(1, innerWidth / MOBILE_BELOW);
    stage.w = innerWidth / stage.scale;
    stage.h = innerHeight / stage.scale;
    const el = $("stage");
    el.style.width = stage.w + "px";
    el.style.height = stage.h + "px";
    // set even at 1: the transform is what keeps position: fixed things inside
    el.style.transform = `scale(${stage.scale})`;
    document.body.classList.toggle("mobile", mobile);
  }
  // the part of the stage the arrangement takes up
  function area() {
    if (mobile) return { w: stage.w, h: stage.h };
    return { w: Math.min(stage.w, FULL.w), h: Math.min(stage.h, FULL.h) };
  }

  // --- placing things ---
  const textEnd = (tub, textSize) => tub.y + tub.h * RIM + textSize * TUCK;
  const spoonY = (tub, h) => tub.y + tub.h * MIDDLE.tub - h * MIDDLE.spoon;

  function desktopBoxes() {
    const a = area();
    let phoneH = Math.min(DESKTOP.phone, Math.max(160, a.h - PHONE_MARGIN * 2));
    let phoneW = phoneH * RATIO.phone;
    const column = DESKTOP.text + DESKTOP.gap;
    const margin = Math.max(SIDE_MARGIN, (FULL.w - column - DESKTOP.phone * RATIO.phone) / 2) * a.w / FULL.w;
    const k = Math.min(1, Math.max(SMALLEST, Math.min((a.w - margin * 2 - phoneW) / column, a.h / FULL.h)));
    // text at its smallest and still too wide: now the phone gives way, down to its
    // own smallest size, and after that the lines get shorter
    phoneW = Math.min(phoneW, Math.max(SMALLEST_PHONE * RATIO.phone, a.w - SIDE_MARGIN * 2 - column * k));
    phoneH = phoneW / RATIO.phone;
    // a low window makes everything smaller, which leaves room at the sides. The text
    // takes that
    const besides = phoneW + DESKTOP.gap * k;
    const room = stage.w - SOUND_MARGIN * 2 - besides;
    const textW = Math.min(DESKTOP.words + DESKTOP.wordsMargin * 2 * k, Math.max(DESKTOP.text * k, room), stage.w - SIDE_MARGIN * 2 - besides);
    const x = (stage.w - besides - textW) / 2;
    const phone = { x, y: (stage.h - phoneH) / 2, w: phoneW, h: phoneH };
    // the yogurt stands level with the bottom of the phone, the spoon is beside it
    // with their middles level, and the text ends at the top of the yogurt
    const textX = x + besides, middle = textX + textW / 2;
    const tubH = DESKTOP.tub * k, tubW = tubH * RATIO.tub;
    const tub = { x: middle - tubW / 2, y: phone.y + phoneH - tubH * FOOT, w: tubW, h: tubH };
    const spoonH = DESKTOP.spoon * k, spoonW = spoonH * RATIO.spoon;
    const textSize = DESKTOP.textSize * k;
    return {
      phone, tub, textSize, messageSize: DESKTOP.messageSize,
      spoon: { x: middle + DESKTOP.spoonAside * k - spoonW / 2, y: spoonY(tub, spoonH), w: spoonW, h: spoonH },
      text: { x: textX, w: textW, end: textEnd(tub, textSize) }
    };
  }

  function mobileBoxes() {
    const { w, h } = stage;
    const tubH = MOBILE.tub * h, tubW = tubH * RATIO.tub;
    const tub = { x: (w - tubW) / 2, y: h - MOBILE.footer - tubH * FOOT, w: tubW, h: tubH };
    const phoneW = MOBILE.phone * w, phoneH = phoneW / RATIO.phone;
    const phoneY = Math.min(-phoneH * MOBILE.cutOff, tub.y + tubH * RIM - MOBILE.gap - phoneH);
    // the spoon has the size and the place next to the yogurt that it has on desktop
    const spoonH = tubH * DESKTOP.spoon / DESKTOP.tub, spoonW = spoonH * RATIO.spoon;
    const beside = DESKTOP.spoonAside / (DESKTOP.tub * RATIO.tub) * tubW;
    const aside = Math.min(w / 2 - 24 - spoonW * 0.13, Math.max(tubW / 2 + spoonW * 0.4, beside));
    return {
      tub, textSize: MOBILE.textSize, messageSize: MOBILE.messageSize,
      phone: { x: (w - phoneW) / 2, y: phoneY, w: phoneW, h: phoneH },
      spoon: { x: w / 2 + aside - spoonW / 2, y: spoonY(tub, spoonH), w: spoonW, h: spoonH },
      text: { x: MOBILE.textMargin, w: w - MOBILE.textMargin * 2, end: textEnd(tub, MOBILE.textSize) }
    };
  }

  const boxes = () => mobile ? mobileBoxes() : desktopBoxes();
  // where the spoon froze, measured from the yogurt so it holds on a resize
  let frozenSpoon = null;

  function put(el, box) {
    el.style.left = box.x + "px"; el.style.top = box.y + "px";
    el.style.width = box.w + "px"; el.style.height = box.h + "px";
  }

  function refit() {
    fitStage();
    const { text, phone, tub, spoon, textSize, messageSize } = boxes();
    put($("phone"), phone);
    put($("tub"), tub);
    put($("spoon"), frozenSpoon ? { ...spoon, x: tub.x + frozenSpoon.x * tub.w, y: tub.y + frozenSpoon.y * tub.h } : spoon);
    // the words fill their area from the bottom and run off the top of the screen.
    // A little more below, so letters like g aren't cut off on the last line
    const tails = Math.ceil(textSize * 0.25);
    put($("textBox"), { x: text.x, y: 0, w: text.w, h: text.end + tails });
    $("textBox").style.paddingBottom = tails + "px";

    const scale = phone.w / 1250; // the phone is drawn at its full size, see phone.css
    $("phoneBody").style.transform = `scale(${scale})`;
    const root = document.documentElement.style;
    root.setProperty("--stage-unit", area().w / 100 + "px");
    root.setProperty("--yogurt-middle", text.x + text.w / 2 + "px");
    root.setProperty("--yogurt-width", text.w + "px");
    root.setProperty("--text-scale", textSize / 40);
    root.setProperty("--message-scale", messageSize);

    const phoneEnd = phone.y + phone.h, rim = tub.y + tub.h * RIM;
    if (mobile) {
      // the messages begin where the screen starts, not at the top of the phone
      root.setProperty("--thread-top", (15 - phone.y) / scale - 40 + "px");
      // the box with "Begin" stands halfway between the end of the phone and the top
      // of the yogurt, as does "Replay", and the opening message above it
      const boxTop = Math.max(AIR, Math.min(stage.h - BOX_H - AIR, (phoneEnd + rim - BOX_H) / 2));
      root.setProperty("--box-foot", stage.h - boxTop - BOX_H + "px");
      root.setProperty("--between", boxTop + BOX_H / 2 + "px");
      root.setProperty("--sent-foot", (phoneEnd - boxTop + AIR) / scale - 40 + "px");
    } else for (const name of ["--thread-top", "--sent-foot"]) root.removeProperty(name);
    window.yogurtPage.scrollTextToEnd();
    window.yogurtPage.fitBigText();
    window.yogurtPage.placeSpoonTip();
    window.phonePage.refit();
  }

  // the other scripts work in stage coordinates through these
  window.pageLayout = {
    area,
    refit,
    restSpoon() { frozenSpoon = null; put($("spoon"), boxes().spoon); },
    freezeSpoon() {
      const { tub } = boxes(), spoon = this.rectOf($("spoon"));
      frozenSpoon = { x: (spoon.left - tub.x) / tub.w, y: (spoon.top - tub.y) / tub.h };
    },
    pointOf(e) { return { x: e.clientX / stage.scale, y: e.clientY / stage.scale }; },
    rectOf(el) {
      const r = el.getBoundingClientRect(), k = stage.scale;
      const left = r.left / k, top = r.top / k, width = r.width / k, height = r.height / k;
      return { left, top, width, height, right: left + width, bottom: top + height };
    }
  };

  $("soundToggle").addEventListener("click", () => {
    sound.set(!sound.on);
    $("soundToggle").setAttribute("aria-pressed", sound.on);
    $("soundToggle").blur(); // so the next key press stirs
  });

  window.addEventListener("resize", refit);
  document.addEventListener("DOMContentLoaded", async () => {
    refit();
    const dialogue = await (await fetch("dialogue.json", { cache: "no-cache" })).json();
    window.phonePage.setDialogue(dialogue);
    window.yogurtPage.setDialogue(dialogue);
    refit(); // the messages are spaced to fit the conversation
    window.landing.show();
    window.landing.dialogueArrived();
  });
})();
