const $ = (id) => document.getElementById(id);
const es = new URLSearchParams(location.search).get("lang") === "es";
const t = (a, b) => (es ? b : a);
if (es) {
  document.documentElement.lang = "es";
  $("back").href = "/es/word-curations/";
  $("back").textContent = "← Colección de palabras";
  $("search").placeholder = "Buscar palabra…";
  $("discover").textContent = "✧ Descubrir una palabra";
  for (const [id, label] of Object.entries({
    plus: "Acercar",
    minus: "Alejar",
    reset: "Restablecer vista",
    search: "Buscar palabra",
    time: "Hasta la fecha",
    sky: "Mapa de palabras",
  }))
    $(id).ariaLabel = label;
}
$("subtitle").textContent = t("A Cartography of Curiosity", "Una cartografía de la curiosidad");
const format = new Intl.DateTimeFormat(es ? "es-MX" : "en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const groups = new Map(),
  counts = new Map();
const days = (s) => Date.parse(s) / 86400000;
const points = rows.map(
  ([date, word, definition, source, spanish, xyz, links = [], original, mutual], i) => {
    const key = word.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    const family = groups.get(key);
    const terms = [
      ...new Set(
        String(definition)
          .toLowerCase()
          .match(/\p{L}{5,}/gu) || [],
      ),
    ];
    for (const term of terms) counts.set(term, (counts.get(term) || 0) + 1);
    const p = {
      i,
      date,
      day: days(date),
      word,
      key,
      definition,
      source,
      spanish,
      family,
      terms,
      xyz,
      links,
      original,
      mutual,
      plane: rows[i][9],
    };
    family.push(p);
    return p;
  },
);
const first = points[0].day,
  last = points.at(-1).day;
const repeats = [...groups.values()].filter((g) => g.length > 1);
const gap = (p, i) => (i ? p.day - p.family[i - 1].day : 0);
const rediscoveries = repeats
  .flatMap((g) => g.filter((p, i) => gap(p, i) > 0))
  .sort((a, b) => gap(b, b.family.indexOf(b)) - gap(a, a.family.indexOf(a)));
const frequent = [...repeats].sort((a, b) => b.length - a.length).map((g) => g.at(-1));
// The site's Spanish detector can miss short glosses. Absence from its
// list alone isn't enough evidence for a bilingual discovery.
const englishEvidence =
  /\b(the|and|or|of|with|to|an|in|for|that|something|someone|from|by|is|not)\b/i;
const bilingual = points
  .filter((p) => {
    if (p.original !== p.i || !p.mutual || !p.spanish) return false;
    const match = points[p.links[0]];
    return !match.spanish && englishEvidence.test(match.definition);
  })
  .sort((a, b) => b.mutual - a.mutual);
let pairIndex = 0;
const seed = (n) => {
  const x = Math.sin(n * 172.73 + 34.4) * 43158.234;
  return x - Math.floor(x);
};
const hash = (s) => Array.from(s).reduce((a, c) => (31 * a + c.codePointAt(0)) % 1000003, 7);
const tau = 2 * Math.PI;
const generic = new Set(
  "something someone especially usually often being having person people things certain manner particular another without which their that through between hacer alguien alguna manera tiene cuando sobre forma persona".split(
    " ",
  ),
);
// A shared, moderately frequent definition term anchors each neighborhood.
for (const family of groups.values()) {
  const terms = family.flatMap((p) => p.terms);
  const term = terms
    .filter((x) => !generic.has(x) && counts.get(x) >= 6 && counts.get(x) < 90)
    .sort((a, b) => counts.get(b) - counts.get(a))[0];
  const h = hash(term || family[0].key),
    angle = tau * seed(h),
    r = Math.sqrt(seed(h + 1)) * 0.87;
  for (const p of family) {
    p.term = p.xyz ? null : term;
    const u = seed(p.i),
      v = seed(p.i + 1),
      w = seed(p.i + 2),
      f = (p.day - first) / Math.max(1, last - first);
    const a = (f * tau * (last - first)) / 365.2425,
      radius = 0.42 + 0.09 * u;
    const b = tau * seed(hash(p.key)),
      d = 0.13 + 0.75 * f;
    p.layouts = [
      p.xyz
        ? p.xyz.map((value, j) => value + (p.original === p.i ? 0 : 0.045 * (seed(p.i + j) - 0.5)))
        : [
            r * Math.cos(angle) * 1.32 + 0.18 * (u - 0.5),
            r * Math.sin(angle) + 0.18 * (v - 0.5),
            seed(h + 2) - 0.5 + 0.15 * w,
          ],
      [(f - 0.5) * 2.25, radius * Math.cos(a), radius * Math.sin(a)],
      [d * Math.cos(b), d * Math.sin(b), f - 0.5],
    ];
    p.rgb = p.spanish ? [1, 0.54, 0.23] : [0.35, 0.85, 0.96];
  }
}
const names = [
  t("Universe", "Universo"),
  t("Timeline", "Cronología"),
  t("Echoes", "Ecos"),
  "Atlas",
];
const captions = [
  points.some((p) => p.xyz)
    ? t(
        "Nearby words often share meaning. Explore related definitions across English and Spanish.",
        "Las palabras cercanas suelen compartir significado. Explora definiciones en inglés y español.",
      )
    : t(
        "Words cluster around shared terms in their definitions. Unmatched words stand alone.",
        "Agrupaciones por términos comunes en las definiciones. Las demás palabras quedan sueltas.",
      ),
  t(
    "Each turn spans about a year. Follow the spiral from the earliest entries to the latest.",
    "Cada vuelta abarca cerca de un año, desde las primeras palabras hasta las últimas.",
  ),
  t(
    "Repeated words only. Each spoke traces one word from earlier to later encounters.",
    "Solo palabras repetidas. Cada radio sigue una palabra del primer encuentro al último.",
  ),
];
const canvas = $("sky"),
  ctx = canvas.getContext("2d"),
  slider = $("time");
slider.max = last - first;
slider.value = slider.max;
let mode = 0,
  selected = rediscoveries[0] || points[0],
  zoom = 1,
  yaw = 0,
  pitch = -0.22,
  W,
  H,
  dpr,
  renderer;
let visible = [],
  playing,
  frame,
  started = 0,
  discovery = 1;
const cutoff = () => first + Number(slider.value);
const button = (label, fn) => {
  const el = document.createElement("button");
  el.textContent = label;
  el.onclick = fn;
  return el;
};
function details() {
  const p = selected;
  $("date").textContent = format.format(p.day * 86400000);
  $("language").textContent = p.spanish ? t("Spanish", "Español") : t("English", "Inglés");
  $("language").classList.toggle("es", p.spanish);
  $("word").textContent = p.word;
  $("meaning").textContent = p.definition;
  $("source").textContent = p.source || t("Source unrecorded", "Sin fuente registrada");
  const neighborhood = $("neighborhood");
  neighborhood.hidden = !mapped || !p.site;
  if (!neighborhood.hidden) {
    neighborhood.textContent =
      p.site.r.id === islets
        ? t("Islets · Browse group", "Islotes · Explorar grupo")
        : p.site.r.name + "  ›  " + topics[p.plane[3]].join(" · ");
    neighborhood.title = t("Browse this neighborhood", "Explorar este vecindario");
    neighborhood.onclick = () => atlas.neighborhood(p);
  }
  const i = p.family.indexOf(p),
    delta = gap(p, i);
  const encounters = p.family.filter((q) => q.day <= cutoff() && included(q));
  const closest = p.mutual && points[p.links[0]];
  $("story").textContent = [
    mode === 0 &&
    closest &&
    closest.day <= cutoff() &&
    included(closest) &&
    p.spanish !== closest.spanish
      ? t("Mutual top suggestion · ", "Sugerencia principal mutua · ") + closest.word
      : "",
    encounters.length > 2
      ? t(encounters.length + " encounters", encounters.length + " encuentros")
      : "",
    delta
      ? t(
          "Reappeared after " + delta.toLocaleString() + " days.",
          "Volvió tras " + delta + " días.",
        )
      : "",
    mode === 0 && p.term && p.terms.includes(p.term)
      ? t("Shared term · ", "Término común · ") + p.term
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  $("history").replaceChildren(
    ...(encounters.length > 1
      ? encounters.map((q) => {
          const sameDay = encounters.filter((e) => e.date === q.date);
          const el = button(
            q.date + (sameDay.length > 1 ? " · " + (sameDay.indexOf(q) + 1) : ""),
            () => select(q),
          );
          el.title = q.definition;
          el.ariaPressed = String(q === p);
          return el;
        })
      : []),
  );
  const related = p.links
    .map((i) => points[i].family.find((q) => q.original === i && included(q)))
    .filter((q) => q && q.day <= cutoff());
  $("related").hidden = mode !== 0 || !related.length;
  if (!$("related").hidden) {
    const heading = document.createElement("small");
    heading.textContent = t("Related definitions", "Definiciones afines");
    $("related").replaceChildren(
      heading,
      ...related.map((q) => {
        const el = button(q.word, () => select(q));
        el.title = q.definition;
        el.classList.toggle("spanish", q.spanish);
        return el;
      }),
    );
  }
}
function select(p, keepView = false) {
  stop();
  if (!included(p)) $("sources").value = "";
  selected = p;
  if (!keepView) zoom = 1;
  if (mode === 2 && p.family[1]) slider.value = Math.max(+slider.value, p.family[1].day - first);
  if (p.day > cutoff()) slider.value = p.day - first;
  if (mode === 2 && p.family.length === 1) setMode(0);
  $("results").replaceChildren();
  $("search").value = "";
  update();
  if (mapped && !keepView) atlas.locate(p);
}
function update(follow = false) {
  $("tip").hidden = true;
  visible = points.filter(
    (p) => included(p) && p.day <= cutoff() && (mode !== 2 || p.family[1]?.day <= cutoff()),
  );
  $("until").textContent = new Date(cutoff() * 86400000).toISOString().slice(0, 10);
  $("stats").textContent =
    visible.length.toLocaleString() +
    t(" entries · ", " registros · ") +
    new Set(visible.map((p) => p.key)).size.toLocaleString() +
    t(" words", " palabras");
  if (follow || !visible.includes(selected)) selected = visible.at(-1);
  document.querySelector("article").hidden = !selected;
  $("discover").disabled = mapped && !visible.length;
  if (selected) {
    details();
    $("caption").textContent = captions[mode];
  } else
    $("caption").textContent = t(
      "No repeated words yet. Move the date forward.",
      "Aún no hay repeticiones. Avanza la fecha.",
    );
  slider.setAttribute("aria-valuetext", format.format(cutoff() * 86400000));
  if (mapped) atlas.refresh();
  else draw();
}
let mapped = false,
  threeRequest;
const sources = $("sources");
sources.ariaLabel = t("Filter Atlas by source", "Filtrar el atlas por fuente");
sources.add(new Option(t("All sources", "Todas las fuentes"), ""));
for (const source of [...new Set(points.map((p) => p.source).filter(Boolean))].sort((a, b) =>
  a.localeCompare(b),
))
  sources.add(new Option(source, source));
function included(p) {
  return !mapped || !sources.value || p.source === sources.value;
}
const atlas = createMap();
sources.onchange = () => {
  stop();
  atlas.home(false);
  update(true);
};
function setMode(n) {
  stop();
  mapped = n === 3;
  $("cartography").hidden = !mapped;
  document.body.classList.toggle("mapped", mapped);
  $("tip").hidden = true;
  $("key").innerHTML = mapped
    ? t(
        "<span>English</span><span>Spanish</span>Drag to pan · Scroll to zoom",
        "<span>Inglés</span><span>Español</span>Arrastra para mover · Rueda para acercar",
      )
    : orbitKey;
  for (const el of $("views").children) el.ariaPressed = String(+el.dataset.mode === n);
  if (mapped) {
    mode = 0;
    cancelAnimationFrame(frame);
    atlas.home(false);
    update();
    return;
  }
  atlas.hide();
  if (!renderer) loadThree();
  fromFit = fit;
  mode = n;
  zoom = 1;
  yaw = n === 1 ? 0.16 : 0;
  pitch = n === 1 ? -0.35 : -0.14;
  $("caption").textContent = captions[n];
  for (const p of points) p.from = p.pos?.slice() || p.layouts[n];
  started = performance.now() - (matchMedia("(prefers-reduced-motion: reduce)").matches ? 1000 : 0);
  update();
}
for (const i of contours.length ? [3, 1, 2, 0] : [0, 1, 2]) {
  const el = button(names[i], () => setMode(i));
  el.dataset.mode = i;
  $("views").append(el);
}
const orbitKey = t(
  "<span>English</span><span>Spanish</span>Drag to orbit · Scroll to zoom",
  "<span>Inglés</span><span>Español</span>Arrastra para girar · Rueda para acercar",
);
$("discover").onclick = () => {
  if (mapped && sources.value && visible.length)
    return select(visible[discovery++ % visible.length]);
  if (mode === 0 && bilingual.length && pairIndex++ % 3 === 0) {
    const p = bilingual[Math.floor((pairIndex - 1) / 3) % bilingual.length];
    slider.value = Math.max(+slider.value, points[p.links[0]].day - first);
    return select(p);
  }
  // Alternate long gaps with the collection's most frequent returns.
  const pool = discovery % 2 ? frequent : rediscoveries;
  const index = Math.floor(discovery++ / 2);
  select(pool[index % pool.length] || points[index % points.length]);
};
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
$("search").oninput = (e) => {
  const s = fold(e.target.value.trim());
  const matches = s
    ? [...groups.keys()]
        .filter((k) => fold(k).includes(s) && groups.get(k).some(included))
        .sort((a, b) =>
          fold(a) === s ? -1 : fold(b) === s ? 1 : fold(a).indexOf(s) - fold(b).indexOf(s),
        )
        .slice(0, 8)
    : [];
  $("results").replaceChildren(
    ...matches.map((k) =>
      button(groups.get(k)[0].word, () => select(groups.get(k).find(included))),
    ),
  );
  if (s && !matches.length) $("results").textContent = t("No matches", "Sin resultados");
};
$("search").onkeydown = (e) => {
  if (e.key === "Escape") {
    $("results").replaceChildren();
    $("search").value = "";
  }
  if (e.key === "Enter") $("results").querySelector("button")?.click();
};
function stop() {
  clearInterval(playing);
  playing = null;
  $("play").textContent = "▶";
  $("play").ariaLabel = t("Play", "Reproducir");
}
stop();
$("play").onclick = () => {
  if (playing) {
    stop();
    draw();
    return;
  }
  if (slider.value === slider.max) {
    slider.value = 0;
    update(true);
  }
  $("play").textContent = "Ⅱ";
  $("play").ariaLabel = t("Pause", "Pausa");
  playing = setInterval(() => {
    slider.value = +slider.value + 7;
    update(true);
    if (slider.value === slider.max) {
      stop();
      draw();
    }
  }, 60);
};
slider.oninput = () => {
  stop();
  update(true);
};
$("reset").onclick = () => {
  stop();
  if (mapped) return atlas.home();
  slider.value = slider.max;
  setMode(mode);
};
function resize() {
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  dpr = Math.min(2, devicePixelRatio);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderer?.resize();
  if (visible.length || started) draw();
}
let fit = 2.32,
  fromFit = fit;
function project(p, x, y, z, scale) {
  const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
  const perspective = 1 / Math.max(0.5, 1 - (depth * Math.cos(pitch) + y * Math.sin(pitch)) * 0.24);
  p.x = W / 2 + scale * perspective * (x * Math.cos(yaw) + z * Math.sin(yaw));
  p.y = H / 2 + scale * perspective * (y * Math.cos(pitch) - depth * Math.sin(pitch));
  return perspective;
}
function draw() {
  if (mapped) return;
  cancelAnimationFrame(frame);
  const progress = !started ? 1 : Math.min(1, (performance.now() - started) / 850),
    blend = progress * progress * (3 - 2 * progress);
  fit = fromFit + blend * ((mode === 1 ? 1.65 : 2.32) - fromFit);
  const scale = Math.min(W / 2.85, H / fit) * zoom;
  ctx.clearRect(0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  for (const p of visible) {
    const target = p.layouts[mode];
    p.pos ??= new Float32Array(3);
    for (let j = 0; j < 3; j++)
      p.pos[j] = progress === 1 ? target[j] : p.from[j] + blend * (target[j] - p.from[j]);
    const [x, y, z] = p.pos;
    const perspective = project(p, x, y, z, scale);
    const size = (0.95 + seed(p.i) * 1.48) * Math.min(1.25, W / 650 + 0.24);
    p.size = (p.family === selected?.family ? 5 : size * (mode === 1 ? 0.65 : 1)) * perspective;
    if (!renderer) {
      ctx.fillStyle = p.spanish ? "#ff8849bb" : "#5ccfe5aa";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.72, 0, tau);
      ctx.fill();
    }
  }
  renderer?.paint();
  ctx.globalCompositeOperation = "source-over";
  labels.length = 0;
  annotate(progress, scale);
  if (selected) {
    ctx.strokeStyle = "#ffe6ac";
    ctx.beginPath();
    for (const p of selected.family) if (p.day <= cutoff()) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    const { x, y } = selected;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, tau);
    ctx.stroke();
    label(selected, true);
  }
  if (progress < 1) frame = requestAnimationFrame(draw);
}
let drag;
const labels = [];
function nearest(e) {
  for (const { x, y, width, p } of labels)
    if (e.offsetX >= x && e.offsetX <= x + width && e.offsetY >= y - 16 && e.offsetY <= y + 4)
      return p;
  let distance = 144,
    hit;
  for (const p of visible) {
    const d = (p.x - e.offsetX) ** 2 + (p.y - e.offsetY) ** 2;
    if (d < distance) {
      hit = p;
      distance = d;
    }
  }
  return hit;
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, yaw, pitch];
  $("tip").hidden = true;
};
canvas.onpointermove = (e) => {
  if (drag) {
    if (Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) return;
    yaw = drag[2] + (e.clientX - drag[0]) * 0.008;
    pitch = drag[3] + (e.clientY - drag[1]) * 0.008;
    draw();
    return;
  }
  const p = nearest(e),
    tip = $("tip");
  tip.hidden = !p;
  if (p) {
    tip.textContent = p.word;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, p.x + 8)) + "px";
    tip.style.top = Math.min(H - tip.offsetHeight, p.y + 10) + "px";
  }
};
canvas.onpointerup = (e) => {
  if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
    const p = nearest(e);
    if (p) select(p, true);
  }
  drag = null;
  draw();
};
canvas.onpointercancel = () => (drag = null);
canvas.onpointerleave = () => ($("tip").hidden = true);
function zoomBy(factor) {
  if (mapped) return atlas.step(factor);
  zoom = Math.min(5, Math.max(0.5, zoom * factor));
  $("tip").hidden = true;
  draw();
}
$("plus").onclick = () => zoomBy(1.3);
$("minus").onclick = () => zoomBy(1 / 1.3);
canvas.onwheel = (e) => {
  e.preventDefault();
  zoomBy(Math.exp(-e.deltaY * 0.001));
};
resize();
setMode(contours.length ? 3 : 0);
new ResizeObserver(resize).observe(canvas);

// Share projected coordinates with picking and the offline Canvas renderer.
async function enableThree() {
  const T = await import("./three.module.min.js");
  const gl = new T.WebGLRenderer({ alpha: true });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(0, 1, 1, 0, 0.1, 10);
  camera.position.z = 2;
  const geometry = new T.BufferGeometry();
  const attribute = (name, size) => {
    const attr = new T.BufferAttribute(new Float32Array(points.length * size), size);
    geometry.setAttribute(name, attr);
    return attr;
  };
  const position = attribute("position", 3),
    color = attribute("tint", 3),
    size = attribute("diameter", 1);
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `attribute float diameter; attribute vec3 tint; varying vec3 hue;
      void main(){ hue=tint; gl_PointSize=diameter; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 hue;
      void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(hue,exp(-r*r*38.)+.13*exp(-r*r*4.));}`,
  });
  const cloud = new T.Points(geometry, material);
  cloud.frustumCulled = false;
  scene.add(cloud);
  canvas.before(gl.domElement);
  gl.domElement.style.pointerEvents = "none";
  renderer = {
    resize() {
      gl.setPixelRatio(dpr);
      gl.setSize(W, H, false);
    },
    paint() {
      visible.forEach((p, i) => {
        position.setXYZ(i, p.x / W, 1 - p.y / H, 0);
        color.setXYZ(i, ...p.rgb);
        size.setX(i, p.size * 6 * dpr);
      });
      geometry.setDrawRange(0, visible.length);
      position.needsUpdate = color.needsUpdate = size.needsUpdate = true;
      gl.render(scene, camera);
    },
  };
  resize();
}
function loadThree() {
  threeRequest ??= enableThree().catch(() => console.info("Lexicon · Canvas mode"));
}
function label(p, active) {
  if (p.x < 0 || p.x > W || p.y < 0 || p.y > H) return;
  ctx.save();
  ctx.font = active ? "italic 21px Georgia" : "italic 16px Georgia";
  const width = Math.min(W - 12, ctx.measureText(p.word).width);
  const x = Math.max(
    6,
    Math.min(W - width - 6, p.x + width + 20 > W ? p.x - width - 14 : p.x + 13),
  );
  const y = Math.max(23, p.y - 10);
  labels.unshift({ x, y, width, p });
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#081325df";
  ctx.strokeText(p.word, x, y, W - 12);
  ctx.fillStyle = active ? "#ffe3ac" : p.spanish ? "#ffbf91" : "#b4d9e7";
  ctx.fillText(p.word, x, y, W - 12);
  ctx.restore();
}

function annotate(progress, scale) {
  ctx.save();
  ctx.globalAlpha = progress;
  if (mode === 2) {
    ctx.strokeStyle = "rgba(143,209,232,.115)";
    ctx.beginPath();
    for (const p of visible) {
      if (p !== p.family[0]) {
        const prev = p.family[p.family.indexOf(p) - 1];
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
  }
  if (mode === 1) {
    ctx.fillStyle = "#a1bfce";
    ctx.font = "12px monospace";
    // Mark calendar years on the spiral axis, independent of gaps in collecting.
    const cursor = {};
    ctx.beginPath();
    ctx.strokeStyle = "#95cee265";
    for (let day = first; day <= cutoff(); day += 5) {
      const a = ((day - first) * tau) / 365.2425;
      project(
        cursor,
        ((day - first) / (last - first) - 0.5) * 2.25,
        0.465 * Math.cos(a),
        0.465 * Math.sin(a),
        scale,
      );
      ctx.lineTo(cursor.x, cursor.y);
    }
    ctx.stroke();
    let lastX = -100;
    for (let year = +points[0].date.slice(0, 4); year <= +points.at(-1).date.slice(0, 4); year++) {
      const day = Math.max(first, days(year + "-01-01"));
      if (day > cutoff()) break;
      project(cursor, ((day - first) / (last - first) - 0.5) * 2.25, 0, 0, scale);
      if (Math.abs(cursor.x - lastX) > 34 && cursor.x < W - 16 && cursor.x > 16) {
        ctx.fillText(year, cursor.x - 14, H - 12);
        lastX = cursor.x;
      }
    }
  } else if (progress === 1 && !playing && !drag) {
    const placed = selected ? [selected] : [];
    for (const p of visible) {
      if (
        placed.length >= Math.min(10, W / 110) ||
        p.word.length > 12 ||
        p.word.length < 5 ||
        p.x < 40 ||
        p.x > W - 115 ||
        p.y < 44 ||
        p.y > H - 30
      )
        continue;
      if (
        placed.some(
          (q) => q.family === p.family || (Math.abs(q.x - p.x) < 155 && Math.abs(q.y - p.y) < 85),
        )
      )
        continue;
      placed.push(p);
      label(p, false);
    }
  }
  ctx.restore();
}
