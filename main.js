const stage = document.getElementById("stage");
const blocks = Array.from(document.querySelectorAll(".block"));

const {
  Engine,
  Render,
  Runner,
  Bodies,
  Body,
  Composite,
  Mouse,
  MouseConstraint,
  Events,
} = Matter;

const engine = Engine.create({
  positionIterations: 22,
  velocityIterations: 14,
  constraintIterations: 6,
});
engine.gravity.y = 1.2;

const WORLD_W = window.innerWidth * 3;
const WORLD_H = window.innerHeight;

const render = Render.create({
  element: stage,
  engine,
  options: {
    width: WORLD_W,
    height: WORLD_H,
    wireframes: false,
    background: "transparent",
    pixelRatio: window.devicePixelRatio || 1,
  },
});

// Matter.js sets canvas style.width/height automatically based on pixelRatio
// so we only need to clear the background
render.canvas.style.background = "transparent";

const runner = Runner.create();

const W = window.innerWidth;
const H = window.innerHeight;

const wallStyle = { render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 } };

const walls = {
  // Main page floor/ceiling/left
  floor:   Bodies.rectangle(W / 2,      H + 50,  W,   100, { isStatic: true, label: "floor",    ...wallStyle }),
  ceiling: Bodies.rectangle(W / 2,      -50,     W,   100, { isStatic: true, label: "ceiling",  ...wallStyle }),
  left:    Bodies.rectangle(-50,        H / 2,   100, H,   { isStatic: true, label: "left",     ...wallStyle }),
  // Right wall of main page — sits flush with the window right edge so blocks bounce off it;
  // removed once labels fade in so blocks can be thrown to the sub-page
  right:   Bodies.rectangle(W + 50,     H / 2,   100, H,   { isStatic: true, label: "right",    ...wallStyle }),
  // Sub-page floor/ceiling/far-right
  floor2:   Bodies.rectangle(W + W / 2, H + 50,  W,   100, { isStatic: true, label: "floor2",   ...wallStyle }),
  ceiling2: Bodies.rectangle(W + W / 2, -50,     W,   100, { isStatic: true, label: "ceiling2", ...wallStyle }),
  right2:   Bodies.rectangle(W * 2 + 50, H / 2,  100, H,   { isStatic: true, label: "right2",   ...wallStyle }),
  // Pictures page floor/ceiling/far-right
  floor3:   Bodies.rectangle(W * 2 + W / 2, H + 50,  W,   100, { isStatic: true, label: "floor3",   ...wallStyle }),
  ceiling3: Bodies.rectangle(W * 2 + W / 2, -50,     W,   100, { isStatic: true, label: "ceiling3", ...wallStyle }),
  right3:   Bodies.rectangle(W * 3 + 50, H / 2,  100, H,   { isStatic: true, label: "right3",   ...wallStyle }),
  // Mid-left of sub-page — removed when block returns
  midLeft: Bodies.rectangle(W - 50,    H / 2,   100, H,   { isStatic: true, label: "midLeft",  ...wallStyle }),
};

const palette = {
  "block--pink": "#ff5ec4",
  "block--orange": "#b85e00",
  "block--sand": "#c0b490",
  "block--lavender": "#bfabcc",
  "block--lime": "#f2ff26",
  "block--peach": "#ffcfc4",
  "block--blue": "#0024cc",
};

const baseArea = 120 * 120;
const baseDensity = 0.001;

const bodies = blocks.map((block, index) => {
  const width = Number(block.dataset.width) || 120;
  const height = Number(block.dataset.height) || 120;
  const startX = width / 2 + Math.random() * (window.innerWidth - width);
  const startY = height / 2 + Math.random() * (window.innerHeight * 0.6);
  const className = Array.from(block.classList).find((name) => palette[name]);
  const area = width * height;
  const density = baseDensity * (area / baseArea);
  const shape = block.dataset.shape;
  const physicsOptions = {
    restitution: 0.3,
    friction: 0.5,
    frictionAir: 0.004,
    density,
    render: {
      fillStyle: palette[className] || "#999999",
    },
  };

  const body = shape === "triangle"
    ? Bodies.polygon(startX, startY, 3, width / 1.4, physicsOptions)
    : Bodies.rectangle(startX, startY, width, height, physicsOptions);

  body._label = block.dataset.label || null;
  body._labelColor = block.classList.contains("block--lime") ? "#bebebe" : "#ffffff";
  body._blockWidth = Number(block.dataset.width) || 120;
  body._fontSize = ["systems-thinking", "social-critique"].includes(body._label) ? 11 : 16;
  return body;
});

const textSettings = {
  value: "Play",
  fontSize: 200,
  fontFamily: "Helvetica Neue, Arial, sans-serif",
  color: "#222222",
};

// Rasterise the WHOLE word onto one canvas at a working scale,
// then build BOTH row slabs AND column slabs and pick whichever
// gives tighter coverage. The key fix is we record the pre-creation
// centroid precisely so the text draw has zero offset error.
function buildWordCollider(word, fontSize, fontFamily) {
  const scale = 0.4;
  const fs = Math.round(fontSize * scale);
  const pad = Math.round(fs * 0.25);

  const measure = document.createElement("canvas");
  measure.width = 1;
  measure.height = 1;
  const mctx = measure.getContext("2d");
  mctx.font = `${fs}px ${fontFamily}`;
  const mw = Math.ceil(mctx.measureText(word).width) + pad * 2;
  const mh = Math.round(fs * 1.5) + pad * 2;

  const offscreen = document.createElement("canvas");
  offscreen.width = mw;
  offscreen.height = mh;
  const ctx = offscreen.getContext("2d");
  ctx.font = `${fs}px ${fontFamily}`;
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";
  // draw baseline so ascenders and descenders are both captured
  ctx.fillText(word, pad, Math.round(fs * 0.85) + pad);

  const { data } = ctx.getImageData(0, 0, mw, mh);
  const alpha = (x, y) =>
    x < 0 || x >= mw || y < 0 || y >= mh ? 0 : data[(y * mw + x) * 4 + 3];

  // Tight pixel bounding box
  let minX = mw, maxX = 0, minY = mh, maxY = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (alpha(x, y) > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;

  const inv = 1 / scale;
  const wordW = (maxX - minX + 1) * inv;
  const wordH = (maxY - minY + 1) * inv;

  // Row slabs — each row band captures the full left→right extent of ink
  const rowStep = 2;
  const slabs = [];
  for (let row = minY; row <= maxY; row += rowStep) {
    let rMinX = mw, rMaxX = 0;
    for (let y = row; y < Math.min(row + rowStep, maxY + 1); y++) {
      for (let x = minX; x <= maxX; x++) {
        if (alpha(x, y) > 20) {
          if (x < rMinX) rMinX = x;
          if (x > rMaxX) rMaxX = x;
        }
      }
    }
    if (rMaxX >= rMinX) {
      const sx = ((rMinX + rMaxX) / 2 - minX) * inv - wordW / 2;
      const sy = (row - minY + rowStep / 2) * inv - wordH / 2;
      const sw = Math.max((rMaxX - rMinX + 1) * inv, 2);
      const sh = rowStep * inv;
      slabs.push({ x: sx, y: sy, w: sw, h: sh });
    }
  }

  // Also add column slabs so strokes that are thin horizontally
  // (like the leg of 'y' or the bowl of 'P') get full coverage
  const colStep = 2;
  for (let col = minX; col <= maxX; col += colStep) {
    let cMinY = mh, cMaxY = 0;
    for (let x = col; x < Math.min(col + colStep, maxX + 1); x++) {
      for (let y = minY; y <= maxY; y++) {
        if (alpha(x, y) > 20) {
          if (y < cMinY) cMinY = y;
          if (y > cMaxY) cMaxY = y;
        }
      }
    }
    if (cMaxY >= cMinY) {
      const sx = (col - minX + colStep / 2) * inv - wordW / 2;
      const sy = ((cMinY + cMaxY) / 2 - minY) * inv - wordH / 2;
      const sw = colStep * inv;
      const sh = Math.max((cMaxY - cMinY + 1) * inv, 2);
      slabs.push({ x: sx, y: sy, w: sw, h: sh });
    }
  }

  // The pixel offset of the ink baseline from the top of bounding box,
  // used to align the canvas text draw with the physics centroid.
  const baselineOffsetFromTop = (Math.round(fs * 0.85) + pad - minY) * inv;

  return { slabs, wordW, wordH, baselineOffsetFromTop };
}

const wordCollider = buildWordCollider(
  textSettings.value,
  textSettings.fontSize,
  textSettings.fontFamily
);

const totalTextWidth = wordCollider ? wordCollider.wordW : 400;

// Spawn position — random but kept on screen
const spawnX = totalTextWidth / 2 + Math.random() * Math.max(window.innerWidth - totalTextWidth, 1);
const spawnY = textSettings.fontSize / 2 + Math.random() * (window.innerHeight * 0.4);

// Build all slab parts at their final world positions (relative to spawnX/spawnY)
const parts = (wordCollider ? wordCollider.slabs : []).map((slab) =>
  Bodies.rectangle(
    spawnX + slab.x,
    spawnY + slab.y,
    slab.w,
    slab.h,
    { render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 } }
  )
);

// Merge into one rigid compound body.
// Body.create({ parts }) recalculates the centroid from all part masses,
// so textBody.position after creation won't equal spawnX/spawnY.
// We capture the shift and compensate in the text draw.
const textBody = Body.create({
  parts,
  restitution: 0.3,
  friction: 0.5,
  frictionAir: 0.004,
  density: baseDensity * ((totalTextWidth * textSettings.fontSize * 0.9) / baseArea),
  render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 },
});

// The centroid after Body.create; record delta from our intended origin
const centroidDeltaX = textBody.position.x - spawnX;
const centroidDeltaY = textBody.position.y - spawnY;

// Now place the body at its random spawn
Body.setPosition(textBody, { x: spawnX, y: spawnY });

// ─── Sustainability subpage image body ──────────────────────────────────────
// Load the image; physics body is sized to match aspect ratio
const sustImg = new Image();
sustImg.src = "sustainability/Recycle!/sust-main.JPG";

// Body dimensions — sized to ~14% of viewport width, aspect ratio set once image loads
let SUST_W = Math.round(W * 0.13);
let SUST_H = Math.round(SUST_W * 1.35); // temporary fallback until image loads

// Start position: resting on the subpage floor, centred horizontally
const sustBody = Bodies.rectangle(
  W + W * 0.45,          // x: roughly centre of subpage
  H - SUST_H / 2 - 2,   // y: sitting on floor
  SUST_W,
  SUST_H,
  {
    restitution: 0.25,
    friction: 0.6,
    frictionAir: 0.01,
    density: 0.002,
    render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 },
  }
);
sustBody._isSustImage = true;

// Once loaded, correct the height to match the real aspect ratio
sustImg.onload = () => {
  SUST_H = Math.round(SUST_W * (sustImg.naturalHeight / sustImg.naturalWidth));
};

// ─── Notpla subpage image body ───────────────────────────────────────────────
const notplaImg = new Image();
notplaImg.src = "sustainability/Notpla/sust-token2.avif";
let NOTPLA_W = Math.round(W * 0.13);
let NOTPLA_H = Math.round(NOTPLA_W * 1.35);
const notplaBody = Bodies.rectangle(
  W + W * 0.65,
  H - NOTPLA_H / 2 - 2,
  NOTPLA_W,
  NOTPLA_H,
  {
    restitution: 0.25,
    friction: 0.6,
    frictionAir: 0.01,
    density: 0.002,
    render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 },
  }
);
notplaBody._isNotplaImage = true;
notplaImg.onload = () => {
  const aspect = notplaImg.naturalHeight / notplaImg.naturalWidth;
  // Pin the longer side to SUST_H so token2 is the same overall height as token1.
  const target = SUST_H;
  if (aspect >= 1) {
    // Portrait: longer side is height
    NOTPLA_H = target;
    NOTPLA_W = Math.round(NOTPLA_H / aspect);
  } else {
    // Landscape: longer side is width
    NOTPLA_W = target;
    NOTPLA_H = Math.round(NOTPLA_W * aspect);
  }
  // Rebuild the physics body with the correct dimensions.
  const cx = notplaBody.position.x;
  Body.set(notplaBody, {
    vertices: Matter.Vertices.fromPath(
      `0 0 ${NOTPLA_W} 0 ${NOTPLA_W} ${NOTPLA_H} 0 ${NOTPLA_H}`,
      notplaBody
    ),
  });
  Body.setPosition(notplaBody, { x: cx, y: H - NOTPLA_H / 2 - 2 });
};

Composite.add(engine.world, [
  walls.floor, walls.ceiling, walls.left, walls.right,
  walls.floor2, walls.ceiling2, walls.right2,
  walls.floor3, walls.ceiling3, walls.right3,
  ...bodies,
  textBody,
]);

const mouse = Mouse.create(render.canvas);
const mouseConstraint = MouseConstraint.create(engine, {
  mouse,
  constraint: {
    stiffness: 1,
    damping: 0.2,
    render: { visible: false },
  },
});

Composite.add(engine.world, mouseConstraint);
render.mouse = mouse;

// If the user releases the mouse outside the canvas (e.g. on a gallery button),
// Matter.js never gets the mouseup — manually clear its button state and
// release any grabbed body so it doesn't stay frozen as isStatic.
document.addEventListener("mouseup", (e) => {
  if (e.target === render.canvas) return; // canvas handles its own mouseup normally
  mouse.button = -1;
  if (grabbedBody) {
    grabbedBody.isStatic = false;
    if (velHistory.length > 0) {
      let vx = 0, vy = 0;
      for (const v of velHistory) { vx += v.x; vy += v.y; }
      Matter.Body.setVelocity(grabbedBody, { x: vx / velHistory.length, y: vy / velHistory.length });
    } else {
      Matter.Body.setVelocity(grabbedBody, { x: 0, y: 0 });
    }
    grabbedBody = null;
    velHistory.length = 0;
  }
});

Render.run(render);
Runner.run(runner, engine);

// Start the interaction timer on first mousedown anywhere, so the label
// fade (and right-wall removal) doesn't require a full drag to begin.
render.canvas.addEventListener("mousedown", () => {
  if (firstInteractionTime === null) firstInteractionTime = performance.now();
}, { once: true });

function resizeStage() {
  // Resize is complex with a 2×world; skip dynamic resize for now
  // (page reload will reinitialise at correct size)
}

window.addEventListener("resize", resizeStage);

// ─── Page transition state ────────────────────────────────────────────────────
let currentPage = "main"; // "main" | "sub"
let transitioning = false;
const canvas = render.canvas;
const throwLabel = document.querySelector(".throw-label");

const subpages = {
  sustainability:        document.getElementById("page-sustainability"),
  "speculative-design":  document.getElementById("page-speculative-design"),
  "systems-thinking":    document.getElementById("page-systems-thinking"),
  "graphic-design":      document.getElementById("page-graphic-design"),
  "social-critique":     document.getElementById("page-social-critique"),
  pictures:              document.getElementById("page-pictures"),
  notpla:                document.getElementById("page-notpla"),
};

let currentSubPage = null;   // which subpage is active (e.g. "sustainability")
let currentDepthPage = null; // second-level page within a subpage (e.g. "pictures")

function slideToSub(pageKey) {
  if (transitioning || currentPage !== "main") return;
  transitioning = true;
  currentSubPage = pageKey;

  canvas.classList.add("shifted");
  const page = subpages[pageKey];
  if (page) page.classList.add("shifted");
  if (throwLabel) throwLabel.style.opacity = "0";

  // Add image bodies only for the sustainability subpage
  if (pageKey === "sustainability") {
    Body.setPosition(sustBody, { x: W + W * 0.35, y: H - SUST_H / 2 - 2 });
    Body.setVelocity(sustBody, { x: 0, y: 0 });
    Body.setAngularVelocity(sustBody, 0);
    Body.setAngle(sustBody, 0);
    Composite.add(engine.world, sustBody);
    Body.setPosition(notplaBody, { x: W + W * 0.65, y: H - NOTPLA_H / 2 - 2 });
    Body.setVelocity(notplaBody, { x: 0, y: 0 });
    Body.setAngularVelocity(notplaBody, 0);
    Body.setAngle(notplaBody, 0);
    Composite.add(engine.world, notplaBody);
    // Remove the far-right wall so tokens can be thrown off the right edge
    Composite.remove(engine.world, walls.right2);
  }

  // After transition ends, mark complete — midLeft stays removed so blocks roam freely
  setTimeout(() => {
    currentPage = "sub";
    transitioning = false;
  }, 750);
}

function slideToMain(exitingBody) {
  if (transitioning || currentPage !== "sub") return;
  transitioning = true;

  canvas.classList.remove("shifted");
  Object.values(subpages).forEach((p) => { if (p) p.classList.remove("shifted"); });
  if (throwLabel) throwLabel.style.opacity = "1";

  // Remove sustainability image body after the slide completes, not before,
  // so it doesn't visibly pop out mid-transition
  const leavingSust = currentSubPage === "sustainability";

  setTimeout(() => {
    if (leavingSust) {
      if (Composite.get(engine.world, sustBody.id, "body"))   Composite.remove(engine.world, sustBody);
      if (Composite.get(engine.world, notplaBody.id, "body")) Composite.remove(engine.world, notplaBody);
      Composite.add(engine.world, walls.right2);
    }
    currentPage = "main";
    currentSubPage = null;
    transitioning = false;
  }, 750);
}

function slideToPictures() {
  if (transitioning || currentSubPage !== "sustainability") return;
  transitioning = true;
  currentDepthPage = "pictures";

  // Reset gallery to first image each time the page is entered
  galleryIndex = 0;
  if (galleryImg) galleryImg.src = galleryImages[0];

  // Shift canvas a second step to -200vw and bring pictures panel in
  canvas.classList.remove("shifted");
  canvas.classList.add("shifted-2");
  const sustPage = subpages["sustainability"];
  const picPage = subpages["pictures"];
  if (sustPage) sustPage.classList.remove("shifted");
  if (picPage)  picPage.classList.add("shifted");

  // sustBody keeps its velocity — it flies naturally into the pictures zone
  // Release any active grab so the body doesn't stay isStatic after the transition
  if (grabbedBody) {
    grabbedBody.isStatic = false;
    grabbedBody = null;
    velHistory.length = 0;
  }
  mouse.button = -1;

  setTimeout(() => { transitioning = false; }, 750);
}

function slideBackToSustainability() {
  if (transitioning || currentDepthPage !== "pictures") return;
  transitioning = true;
  currentDepthPage = null;

  // Slide canvas back to -100vw and remove pictures panel
  canvas.classList.remove("shifted-2");
  canvas.classList.add("shifted");
  const picPage = subpages["pictures"];
  const sustPage2 = subpages["sustainability"];
  if (picPage)   picPage.classList.remove("shifted");
  if (sustPage2) sustPage2.classList.add("shifted");
  resetGalleryPointerEvents();

  // sustBody keeps its velocity — it flies naturally back into the sustainability zone
  // Release any active grab so the body doesn't stay isStatic after the transition
  if (grabbedBody) {
    grabbedBody.isStatic = false;
    grabbedBody = null;
    velHistory.length = 0;
  }
  mouse.button = -1;

  setTimeout(() => { transitioning = false; }, 750);
}

// Wire up "← Back" button on pictures page
const picturesPageEl = document.getElementById("page-pictures");
if (picturesPageEl) {
  picturesPageEl.addEventListener("click", (e) => {
    if (e.target.closest(".subpage__back")) slideBackToSustainability();
  });
}

function slideToNotpla() {
  if (transitioning || currentSubPage !== "sustainability") return;
  transitioning = true;
  currentDepthPage = "notpla";

  // Reset gallery to first image each time
  notplaGalleryIndex = 0;
  if (notplaGalleryImg) notplaGalleryImg.src = notplaGalleryImages[0];
  // Clear any stale pointer-events from a previous visit
  if (notplaSubpage)   notplaSubpage.style.pointerEvents = "none";
  if (notplaGalleryEl) notplaGalleryEl.classList.remove("gallery--hover");
  render.canvas.style.pointerEvents = "";

  canvas.classList.remove("shifted");
  canvas.classList.add("shifted-2");
  const sustPage = subpages["sustainability"];
  const notplaPage = subpages["notpla"];
  if (sustPage)   sustPage.classList.remove("shifted");
  if (notplaPage) notplaPage.classList.add("shifted");

  // notplaBody keeps velocity — flies into pictures zone
  if (grabbedBody) { grabbedBody.isStatic = false; grabbedBody = null; velHistory.length = 0; }
  mouse.button = -1;
  setTimeout(() => { transitioning = false; }, 750);
}

function slideBackFromNotpla() {
  if (transitioning || currentDepthPage !== "notpla") return;
  transitioning = true;
  currentDepthPage = null;

  canvas.classList.remove("shifted-2");
  canvas.classList.add("shifted");
  const notplaPage = subpages["notpla"];
  const sustPage   = subpages["sustainability"];
  if (notplaPage) notplaPage.classList.remove("shifted");
  if (sustPage)   sustPage.classList.add("shifted");

  if (grabbedBody) { grabbedBody.isStatic = false; grabbedBody = null; velHistory.length = 0; }
  mouse.button = -1;
  setTimeout(() => { transitioning = false; }, 750);
}

// Wire up "← Back" on notpla page
const notplaPageEl = document.getElementById("page-notpla");
if (notplaPageEl) {
  notplaPageEl.addEventListener("click", (e) => {
    if (e.target.closest(".subpage__back")) slideBackFromNotpla();
  });
}

// ─── Per-frame exit detection ─────────────────────────────────────────────────
Events.on(engine, "beforeUpdate", () => {
  if (transitioning) return;

  bodies.forEach((body) => {
    if (!body._label) return;
    const bx = body.position.x;
    const vx = body.velocity.x;

    if (currentPage === "main") {
      // Only trigger if this block was thrown by the user (was recently grabbed)
      // and is moving rightward fast enough — prevents pushes from other blocks
      const isThrown = body === grabbedBody || body._wasGrabbed;
      if (bx > W - 60 && vx > 1.5 && isThrown) {
        body._wasGrabbed = false;
        slideToSub(body._label);
      }
    } else if (currentPage === "sub") {
      const isThrown = body === grabbedBody || body._wasGrabbed;
      if (bx < W + 60 && vx < -1.5 && isThrown) {
        body._wasGrabbed = false;
        slideToMain(body);
      }
      // Hard-stop labelled blocks at the right edge of the subpage (W*2)
      // so they can never drift into the pictures zone
      const hw = (body.bounds.max.x - body.bounds.min.x) / 2;
      if (bx + hw > W * 2 - 2) {
        Body.setPosition(body, { x: W * 2 - hw - 2, y: body.position.y });
        Body.setVelocity(body, { x: Math.min(0, vx), y: body.velocity.y });
      }
    }
  });

  // Watch sustBody: thrown right → pictures; hard-stop so it can't cross back to main
  if (currentSubPage === "sustainability" && currentDepthPage === null
      && Composite.get(engine.world, sustBody.id, "body")) {
    const sbx = sustBody.position.x;
    const svx = sustBody.velocity.x;
    const halfW = SUST_W / 2;
    // Hard-stop at the midLeft boundary
    if (sbx - halfW < W + 2) {
      Body.setPosition(sustBody, { x: W + halfW + 2, y: sustBody.position.y });
      Body.setVelocity(sustBody, { x: Math.max(0, svx), y: sustBody.velocity.y });
    }
    // Thrown rightward off the far edge → go to pictures
    const isThrown = sustBody === grabbedBody || sustBody._wasGrabbed;
    if (sbx > W * 2 - 20 && svx > 1.5 && isThrown) {
      sustBody._wasGrabbed = false;
      slideToPictures();
    }
  }

  // Watch sustBody on pictures level: thrown left → back to sustainability
  if (currentDepthPage === "pictures"
      && Composite.get(engine.world, sustBody.id, "body")) {
    const sbx = sustBody.position.x;
    const svx = sustBody.velocity.x;
    const halfW = SUST_W / 2;
    // Hard-stop at right3 boundary
    if (sbx + halfW > W * 3 - 2) {
      Body.setPosition(sustBody, { x: W * 3 - halfW - 2, y: sustBody.position.y });
      Body.setVelocity(sustBody, { x: Math.min(0, svx), y: sustBody.velocity.y });
    }
    // Thrown leftward off the left edge → go back to sustainability
    const isThrown = sustBody === grabbedBody || sustBody._wasGrabbed;
    if (sbx < W * 2 + 60 && svx < -1.5 && isThrown) {
      sustBody._wasGrabbed = false;
      slideBackToSustainability();
    }
  }

  // Watch notplaBody: thrown right → notpla page; hard-stop left boundary
  if (currentSubPage === "sustainability" && currentDepthPage === null
      && Composite.get(engine.world, notplaBody.id, "body")) {
    const nbx = notplaBody.position.x;
    const nvx = notplaBody.velocity.x;
    const halfW = NOTPLA_W / 2;
    if (nbx - halfW < W + 2) {
      Body.setPosition(notplaBody, { x: W + halfW + 2, y: notplaBody.position.y });
      Body.setVelocity(notplaBody, { x: Math.max(0, nvx), y: notplaBody.velocity.y });
    }
    const isThrown = notplaBody === grabbedBody || notplaBody._wasGrabbed;
    if (nbx > W * 2 - 20 && nvx > 1.5 && isThrown) {
      notplaBody._wasGrabbed = false;
      slideToNotpla();
    }
  }

  // Watch notplaBody on notpla level: thrown left → back to sustainability
  if (currentDepthPage === "notpla"
      && Composite.get(engine.world, notplaBody.id, "body")) {
    const nbx = notplaBody.position.x;
    const nvx = notplaBody.velocity.x;
    const halfW = NOTPLA_W / 2;
    if (nbx + halfW > W * 3 - 2) {
      Body.setPosition(notplaBody, { x: W * 3 - halfW - 2, y: notplaBody.position.y });
      Body.setVelocity(notplaBody, { x: Math.min(0, nvx), y: notplaBody.velocity.y });
    }
    const isThrown = notplaBody === grabbedBody || notplaBody._wasGrabbed;
    if (nbx < W * 2 + 60 && nvx < -1.5 && isThrown) {
      notplaBody._wasGrabbed = false;
      slideBackFromNotpla();
    }
  }
});

let grabbedBody = null;
const grabbedOffset = { x: 0, y: 0 };
const maxDragStep = 80;
let firstInteractionTime = null;
const FADE_DELAY = 5000;   // ms before fade starts
const FADE_DURATION = 1500; // ms to fully fade in
let labelAnglesFrozen = false;
let rightWallRemoved = false;

// Track mouse velocity over last N frames for throwing
const velHistory = [];
const VEL_HISTORY = 5;
let lastMousePos = { x: 0, y: 0 };

Events.on(mouseConstraint, "startdrag", (event) => {
  const body = (event.body && event.body.parent) ? event.body.parent : event.body;
  if (!body) return;
  if (firstInteractionTime === null) firstInteractionTime = performance.now();
  grabbedBody = body;
  if (body._label || body._isSustImage || body._isNotplaImage) body._wasGrabbed = true;
  grabbedOffset.x = mouseConstraint.mouse.position.x - body.position.x;
  grabbedOffset.y = mouseConstraint.mouse.position.y - body.position.y;
  body.isStatic = true;
  Matter.Body.setVelocity(body, { x: 0, y: 0 });
  Matter.Body.setAngularVelocity(body, 0);
  velHistory.length = 0;
  lastMousePos.x = mouseConstraint.mouse.position.x;
  lastMousePos.y = mouseConstraint.mouse.position.y;
});

Events.on(mouseConstraint, "enddrag", (event) => {
  const body = (event.body && event.body.parent) ? event.body.parent : event.body;
  if (!body) return;
  body.isStatic = false;

  // Average recent mouse deltas to get throw velocity
  if (velHistory.length > 0) {
    let vx = 0, vy = 0;
    for (const v of velHistory) { vx += v.x; vy += v.y; }
    vx /= velHistory.length;
    vy /= velHistory.length;
    Matter.Body.setVelocity(body, { x: vx, y: vy });
  } else {
    Matter.Body.setVelocity(body, { x: 0, y: 0 });
    Matter.Body.setAngularVelocity(body, 0);
  }

  if (grabbedBody === body) grabbedBody = null;
  velHistory.length = 0;
});

Events.on(engine, "afterUpdate", () => {
  if (grabbedBody) {
    const mx = mouseConstraint.mouse.position.x;
    const my = mouseConstraint.mouse.position.y;

    // Record velocity sample (pixels per frame)
    velHistory.push({ x: mx - lastMousePos.x, y: my - lastMousePos.y });
    if (velHistory.length > VEL_HISTORY) velHistory.shift();
    lastMousePos.x = mx;
    lastMousePos.y = my;

    const targetX = mx - grabbedOffset.x;
    const targetY = my - grabbedOffset.y;
    const dx = targetX - grabbedBody.position.x;
    const dy = targetY - grabbedBody.position.y;
    const distance = Math.hypot(dx, dy) || 1;
    const step = Math.min(distance, maxDragStep);
    Matter.Body.translate(grabbedBody, {
      x: (dx / distance) * step,
      y: (dy / distance) * step,
    });
  }
  mouseConstraint.constraint.pointA = mouseConstraint.mouse.position;
});

Events.on(render, "beforeRender", () => {
  const context = render.context;
  context.save();
  // Main page half — white
  const dpr = window.devicePixelRatio || 1;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, W * dpr, H * dpr);
  // Sub-page half — light grey
  context.fillStyle = "#f5f5f5";
  context.fillRect(W * dpr, 0, W * dpr, H * dpr);
  context.restore();
});

Events.on(render, "afterRender", () => {
  const context = render.context;

  // Draw block labels with fade-in after FADE_DELAY ms post first interaction
  let labelAlpha = 0;
  if (firstInteractionTime !== null) {
    const elapsed = performance.now() - firstInteractionTime - FADE_DELAY;
    labelAlpha = Math.min(1, Math.max(0, elapsed / FADE_DURATION));
  }

  // Fade the 'throw here' label in sync with block labels, but only on main page and not during a transition
  if (throwLabel && currentPage === "main" && !transitioning) throwLabel.style.opacity = labelAlpha;

  // Once labels are fully visible, permanently remove the right wall.
  // The _wasGrabbed check on slideToSub prevents accidental transitions.
  if (labelAlpha >= 1 && !rightWallRemoved) {
    Composite.remove(engine.world, walls.right);
    rightWallRemoved = true;
  }

  if (labelAlpha > 0) {
    // Snapshot the angle offset once so text appears level at reveal time,
    // then stays glued to the block's rotation from that point on.
    if (!labelAnglesFrozen) {
      bodies.forEach((body) => {
        if (!body._label) return;
        body._angleOffset = -body.angle;

        // Pre-compute wrapped lines using the fixed block width (never changes)
        const maxW = body._blockWidth - 12;
        const tempCanvas = document.createElement("canvas");
        const tempCtx = tempCanvas.getContext("2d");
        tempCtx.font = `400 ${body._fontSize}px 'Inter', sans-serif`;
        const rawWords = body._label.replace(/-/g, "- ").split(" ").filter(Boolean);
        const lines = [];
        let current = "";
        for (const word of rawWords) {
          const test = current ? current + " " + word : word;
          if (tempCtx.measureText(test).width <= maxW) {
            current = test;
          } else {
            if (current) lines.push(current);
            current = word;
          }
        }
        if (current) lines.push(current);
        body._labelLines = lines;
      });
      labelAnglesFrozen = true;
    }

    bodies.forEach((body) => {
      if (!body._label || !body._labelLines) return;
      context.save();
      context.globalAlpha = labelAlpha;
      context.translate(body.position.x, body.position.y);
      context.rotate(body.angle + body._angleOffset);
      context.font = `400 ${body._fontSize}px 'Inter', sans-serif`;
      context.fillStyle = body._labelColor;
      context.textAlign = "center";
      context.textBaseline = "middle";

      const lineH = body._fontSize * 1.25;
      const lines = body._labelLines;
      const totalH = lines.length * lineH;
      lines.forEach((line, i) => {
        const y = -totalH / 2 + lineH * i + lineH / 2;
        context.fillText(line, 0, y);
      });

      context.restore();
    });
  }

  // Draw the Play text body
  context.save();
  context.translate(textBody.position.x, textBody.position.y);
  context.rotate(textBody.angle);
  context.font = `${textSettings.fontSize}px ${textSettings.fontFamily}`;
  context.fillStyle = textSettings.color;
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  if (wordCollider) {
    const drawX = -wordCollider.wordW / 2 - centroidDeltaX;
    const drawY = -wordCollider.wordH / 2 + wordCollider.baselineOffsetFromTop - centroidDeltaY;
    context.fillText(textSettings.value, drawX, drawY);
  }
  context.restore();

  // Draw sustainability image block (only when it exists in the world)
  if ((currentSubPage === "sustainability" || currentDepthPage === "pictures") && sustImg.complete && sustImg.naturalWidth > 0
      && Composite.get(engine.world, sustBody.id, "body")) {
    context.save();
    context.translate(sustBody.position.x, sustBody.position.y);
    context.rotate(sustBody.angle);
    context.drawImage(sustImg, -SUST_W / 2, -SUST_H / 2, SUST_W, SUST_H);
    context.restore();
  }

  // Draw notpla image block
  if ((currentSubPage === "sustainability" || currentDepthPage === "notpla") && notplaImg.complete && notplaImg.naturalWidth > 0
      && Composite.get(engine.world, notplaBody.id, "body")) {
    context.save();
    context.translate(notplaBody.position.x, notplaBody.position.y);
    context.rotate(notplaBody.angle);
    context.drawImage(notplaImg, -NOTPLA_W / 2, -NOTPLA_H / 2, NOTPLA_W, NOTPLA_H);
    context.restore();
  }
});

// ─── Gallery logic for page-pictures ─────────────────────────────────────────
const galleryImages = [
  "sustainability/Recycle!/sust-main2.JPG",
  "sustainability/Recycle!/sust-detail-right.JPG",
  "sustainability/Recycle!/sust-detail-left.JPG",
  "sustainability/Recycle!/sust-detail-bottom.jpg",
];
let galleryIndex = 0;
const galleryImg = document.getElementById("gallery-img");
const galleryPrev = document.querySelector("#page-pictures .gallery__arrow--prev");
const galleryNext = document.querySelector("#page-pictures .gallery__arrow--next");

function setGalleryImage(index) {
  galleryIndex = (index + galleryImages.length) % galleryImages.length;
  galleryImg.src = galleryImages[galleryIndex];
}

if (galleryPrev) galleryPrev.addEventListener("click", () => setGalleryImage(galleryIndex - 1));
if (galleryNext) galleryNext.addEventListener("click", () => setGalleryImage(galleryIndex + 1));

// ─── Gallery logic for page-notpla ───────────────────────────────────────────
const notplaGalleryImages = [
  "sustainability/Notpla/notpla3.jpg",
  "sustainability/Notpla/notpla1.avif",
  "sustainability/Notpla/notpla2.avif",
];
let notplaGalleryIndex = 0;
const notplaGalleryImg  = document.getElementById("notpla-gallery-img");
const notplaGalleryPrev = document.getElementById("notpla-prev");
const notplaGalleryNext = document.getElementById("notpla-next");

function setNotplaGalleryImage(index) {
  notplaGalleryIndex = (index + notplaGalleryImages.length) % notplaGalleryImages.length;
  notplaGalleryImg.src = notplaGalleryImages[notplaGalleryIndex];
}

if (notplaGalleryPrev) notplaGalleryPrev.addEventListener("click", () => setNotplaGalleryImage(notplaGalleryIndex - 1));
if (notplaGalleryNext) notplaGalleryNext.addEventListener("click", () => setNotplaGalleryImage(notplaGalleryIndex + 1));

// ── Gallery pointer-event switching ──────────────────────────────────────────
const galleryEl = document.querySelector("#page-pictures .gallery");
const picturesSubpage = document.getElementById("page-pictures");
const notplaGalleryEl = document.getElementById("notpla-gallery");
const notplaSubpage   = document.getElementById("page-notpla");

function updateGalleryPointerEvents(clientX, clientY) {
  const pad = 40;

  if (currentDepthPage === "pictures" && galleryEl && picturesSubpage) {
    if (grabbedBody) {
      picturesSubpage.style.pointerEvents = "none";
      render.canvas.style.pointerEvents = "";
      galleryEl.classList.remove("gallery--hover");
      return;
    }
    const rect = galleryEl.getBoundingClientRect();
    const inside = clientX >= rect.left - pad && clientX <= rect.right + pad
                 && clientY >= rect.top - pad && clientY <= rect.bottom + pad;
    picturesSubpage.style.pointerEvents = inside ? "all" : "none";
    render.canvas.style.pointerEvents   = inside ? "none" : "";
    galleryEl.classList.toggle("gallery--hover", inside);
  }

  if (currentDepthPage === "notpla" && notplaGalleryEl && notplaSubpage) {
    if (grabbedBody) {
      notplaSubpage.style.pointerEvents = "none";
      render.canvas.style.pointerEvents = "";
      notplaGalleryEl.classList.remove("gallery--hover");
      return;
    }
    const rect = notplaGalleryEl.getBoundingClientRect();
    const inside = clientX >= rect.left - pad && clientX <= rect.right + pad
                 && clientY >= rect.top - pad && clientY <= rect.bottom + pad;
    notplaSubpage.style.pointerEvents   = inside ? "all" : "none";
    render.canvas.style.pointerEvents   = inside ? "none" : "";
    notplaGalleryEl.classList.toggle("gallery--hover", inside);
  }
}

document.addEventListener("mousemove", (e) => {
  updateGalleryPointerEvents(e.clientX, e.clientY);
});

// When leaving any depth page, always reset pointer-events
function resetGalleryPointerEvents() {
  if (picturesSubpage) picturesSubpage.style.pointerEvents = "none";
  if (galleryEl)       galleryEl.classList.remove("gallery--hover");
  if (notplaSubpage)   notplaSubpage.style.pointerEvents = "none";
  if (notplaGalleryEl) notplaGalleryEl.classList.remove("gallery--hover");
  render.canvas.style.pointerEvents = "";
}
