function createMap() {
  const surface = $("chart"),
    pen = surface.getContext("2d"),
    mini = $("mini");
  const panel = $("directory"),
    menu = $("regions"),
    preview = $("preview");
  // Names travel with their community. A regenerated map can have a different count.
  const columns = Math.ceil(Math.sqrt(regionData.length));
  const rows = Math.ceil(regionData.length / columns);
  const regions = regionData.map(([en, esName, examples], i) => ({
    id: i,
    name: t(en, esName),
    examplesList: examples,
    radius: layout?.[i]?.[2] ?? 0.45,
    x: layout?.[i]?.[0] ?? (((i % columns) + 0.5 + 0.06 * Math.sin(i * 2)) * 4) / columns,
    y: layout?.[i]?.[1] ?? ((Math.floor(i / columns) + 0.5 + 0.06 * Math.cos(i * 3)) * 4) / rows,
    paths: contours[i].map((d) => new Path2D(d)),
    senses: [],
    colors: ["#73b5a0", "#d0a565", "#80a5cc", "#ad98bc"][(i + Math.floor(i / columns)) % 4],
  }));

  const ordered = regions.slice().sort((a, b) => a.name.localeCompare(b.name));
  const largestFirst = regions.slice().sort((a, b) => b.radius - a.radius);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let camera = { x: 2, y: 2, z: 1 },
    animation,
    width,
    height,
    ratio,
    sx,
    sy,
    top,
    focus,
    hover,
    hits = [];
  const touches = new Map();
  let gesture,
    moved = false;
  const near = (x, y) =>
    regions.reduce((best, r) =>
      Math.hypot(x - r.x, y - r.y) / r.radius < Math.hypot(x - best.x, y - best.y) / best.radius
        ? r
        : best,
    );
  const X = (x) => width / 2 + (x - camera.x) * sx * camera.z;
  const Y = (y) => top + sy * 2 + (y - camera.y) * sy * camera.z;
  const world = (x, y) => [
    camera.x + (x - width / 2) / sx / camera.z,
    camera.y + (y - top - sy * 2) / sy / camera.z,
  ];
  for (const p of points) {
    if (!p.plane || !regions.length) continue;
    const [id, x, y] = p.plane,
      r = regions[id];
    p.site = { r, x: r.x + (x * r.radius) / 1000, y: r.y + (y * r.radius) / 1000 };
    r.senses.push(p);
  }
  const layers = createLayers(regions, closeList, visit);
  for (const r of ordered) {
    r.senses.sort((a, b) => a.word.localeCompare(b.word));
    r.label = button(r.name, () => visit(r));
    r.sample = document.createElement("small");
    r.label.append(r.sample);
    r.label.onpointerenter = () => showRegion(r);
    r.label.onpointerleave = clearHover;
    r.label.onfocus = () => showRegion(r);
    r.label.onblur = clearHover;
    $("districts").append(r.label);
    r.option = new Option(r.name, r.id);
    menu.add(r.option);
  }
  menu.add(new Option(t("Regions", "Regiones"), ""), 0);
  menu.value = "";
  menu.ariaLabel = t("Go to region", "Ir a la región");
  menu.onchange = () => (menu.value === "" ? home() : visit(regions[+menu.value]));
  $("homeMap").textContent = t("↖ All", "↖ Todo");
  $("homeMap").onclick = () => home();
  $("browse").textContent = t("Browse A–Z", "Índice A–Z");
  $("browse").onclick = () => {
    panel.hidden = !panel.hidden;
    fillList();
  };
  $("browse").ariaExpanded = "false";
  $("browse").setAttribute("aria-controls", "directory");
  function fillList(topicId = "") {
    stop();
    $("browse").ariaExpanded = String(!panel.hidden);
    if (panel.hidden) return;
    const entries = focus
      ? focus.active
      : [...new Map(visible.map((p) => [p.key, p])).values()].sort((a, b) =>
          a.word.localeCompare(b.word),
        );
    const heading = document.createElement("strong");
    heading.textContent = (focus?.name || "Atlas") + " · " + entries.length;
    const close = button("×", closeList);
    close.ariaLabel = t("Close index", "Cerrar índice");
    const bar = document.createElement("div");
    bar.append(heading, close);
    const words = document.createElement("div");
    const filter = document.createElement("input");
    filter.type = "search";
    filter.placeholder = filter.ariaLabel = t("Filter words", "Filtrar palabras");
    const topic = document.createElement("select");
    topic.ariaLabel = t("Neighborhood", "Vecindario");
    topic.add(new Option(t("All neighborhoods", "Todos los vecindarios"), ""));
    if (focus) {
      for (const id of new Set(entries.map((p) => p.plane[3]))) {
        topic.add(new Option(topics[id].join(" · "), id));
      }
      topic.value = String(topicId);
    }
    topic.hidden = !focus;
    function render(limit = 120) {
      const query = fold(filter.value.trim());
      const seen = new Set();
      const matches = entries.filter(
        (p) =>
          (!topic.value || p.plane[3] === +topic.value) &&
          fold(p.key).includes(query) &&
          !seen.has(p.key) &&
          seen.add(p.key),
      );
      heading.textContent = (focus?.name || "Atlas") + " · " + matches.length;
      words.replaceChildren(
        ...matches.slice(0, limit).map((p) => {
          const b = button(p.word, () => {
            closeList();
            select(p);
          });
          b.title = p.definition;
          b.classList.toggle("spanish", p.spanish);
          return b;
        }),
      );
      if (matches.length > limit)
        words.append(button(t("More words", "Más palabras"), () => render(limit + 120)));
      if (!matches.length) words.textContent = t("No matches", "Sin resultados");
    }
    filter.oninput = () => {
      words.scrollTop = 0;
      render();
    };
    filter.onkeydown = (e) => {
      if (e.key === "Escape") closeList();
    };
    topic.onchange = filter.oninput;
    panel.replaceChildren(bar, topic, filter, words);
    render();
  }
  function closeList() {
    panel.hidden = true;
    $("browse").ariaExpanded = "false";
  }
  function clearHover() {
    preview.hidden = true;
    if (hover) {
      hover = null;
      paint();
    }
  }
  function showRegion(r) {
    if (!r.words.length) return;
    hover = r;
    preview.textContent =
      r.name +
      "  ·  " +
      r.words.length +
      t(" words", " palabras") +
      "  ·  " +
      r.spanish +
      " ES / " +
      (r.words.length - r.spanish) +
      " EN\n" +
      r.examples;
    preview.hidden = false;
    paint();
  }
  function refresh() {
    const day = cutoff();
    preview.hidden = true;
    hover = null;
    for (const r of regions) {
      const seen = new Set(),
        senses = new Set();
      r.active = r.senses.filter(
        (p) => p.day <= day && included(p) && !senses.has(p.original) && senses.add(p.original),
      );
      r.words = r.active.filter((p) => !seen.has(p.key) && seen.add(p.key));
      r.spanish = r.words.reduce((n, p) => n + Number(p.spanish), 0);
      const preferred = r.examplesList
        .map((key) => r.words.find((p) => p.key === key))
        .filter(Boolean);
      const sample = [...new Set([...preferred, ...r.words])].slice(0, 3);
      r.representative = sample[0];
      r.examples = sample.map((p) => p.word).join(" · ");
      const subtitle =
        r.id === islets
          ? t("Unclassified", "Sin clasificar")
          : sources.value
            ? r.words.length + t(" words", " palabras")
            : sample
                .slice(0, 2)
                .map((p) => p.word)
                .join(" · ");
      if (r.sample.textContent !== subtitle) r.sample.textContent = subtitle;
      r.option.disabled = !r.words.length;
      r.label.disabled = !r.words.length;
      r.label.setAttribute("aria-label", r.name + " · " + r.words.length);
    }
    closeList();
    layers.refresh();
    resize();
  }
  function resize() {
    if (!mapped) return;
    const w = surface.clientWidth,
      h = surface.clientHeight;
    if (!w || !h) return;
    for (const r of regions) {
      const title = w < 440 ? r.name : r.name + " (" + r.words.length + ")";
      if (r.option.textContent !== title) r.option.textContent = title;
    }
    if (width !== w || height !== h || ratio !== devicePixelRatio) {
      width = w;
      height = h;
      ratio = devicePixelRatio;
      surface.width = w * Math.min(2, ratio);
      surface.height = h * Math.min(2, ratio);
      top = 40;
      sx = w / 4;
      sy = (h - top - 40) / 4;
    }
    paint();
  }
  new ResizeObserver(resize).observe(surface);
  function paint() {
    if (!width || !mapped) return;
    const z = camera.z,
      overview = z < 2.15;
    const current = overview ? null : near(camera.x, camera.y);
    if (focus !== current) {
      focus = current;
      menu.value = focus?.id ?? "";
    }
    $("homeMap").disabled = z === 1;
    $("caption").textContent =
      focus && focus.id === islets
        ? t(
            "Separate groups with no clear region. Spacing between groups is arbitrary.",
            "Grupos sin región clara. La distancia entre grupos es arbitraria.",
          )
        : overview
          ? t(
              "Choose a region to explore its words.",
              "Elige una región para explorar sus palabras.",
            )
          : t(
              "Select a word or open the A–Z index for ",
              "Elige una palabra o abre el índice de ",
            ) +
            focus.name +
            ".";
    pen.setTransform(surface.width / width, 0, 0, surface.height / height, 0, 0);
    pen.clearRect(0, 0, width, height);
    hits = [];
    const candidates = [];
    if (overview) {
      layers.draw(pen, X, Y, hover);
      placeLabels(z);
    }
    for (const r of regions) {
      const x = X(r.x),
        y = Y(r.y),
        w = sx * z * r.radius,
        h = sy * z * r.radius;
      const inside = x + w >= 0 && x - w <= width && y + h >= 0 && y - h <= height;
      r.label.classList.toggle("muted", !!r.dim);
      r.label.hidden = !overview || !inside || !r.showTitle;
      if (!inside) continue;
      if (overview) {
        r.label.style.left = r.labelX + "px";
        r.label.style.top = r.labelY + "px";
        r.label.style.setProperty("--area", r.colors);
        r.label.classList.toggle("chosen", r === selected?.site?.r);
      }
      pen.save();
      pen.translate(x, y);
      pen.scale(w / 100, h / 100);
      pen.globalAlpha = !r.words.length || r.dim ? 0.15 : hover && hover !== r ? 0.52 : 1;
      pen.lineWidth = 85 / Math.sqrt(w * h);
      for (const [i, path] of r.paths.entries()) {
        pen.fillStyle = r.colors + (i === 0 ? (hover === r ? "55" : "23") : "11");
        pen.strokeStyle = r.colors + (i === 0 ? "ac" : "65");
        pen.fill(path, "evenodd");
        pen.stroke(path);
      }
      pen.restore();
      for (const p of r.active || []) {
        const px = X(p.site.x),
          py = Y(p.site.y);
        if (px < 0 || py < 0 || px > width || py > height) continue;
        pen.fillStyle = p.tint;
        pen.globalAlpha = p.dim ? 0.08 : p.weight === 4 ? 1 : overview ? 0.4 : 0.82;
        pen.beginPath();
        pen.arc(
          px,
          py,
          (overview ? 0.78 : Math.min(3, 1.3 + z * 0.11)) *
            (overview && (width >= 650 || p.weight === 4) ? p.weight : Math.sqrt(p.weight)),
          0,
          tau,
        );
        pen.fill();
        if (!overview) candidates.push({ p, x: px, y: py });
      }
      pen.globalAlpha = 1;
    }
    if (!visible.length)
      $("caption").textContent = t(
        "No entries yet for this source. Advance the date.",
        "Aún no hay registros de esta fuente. Avanza la fecha.",
      );
    if (!overview) words(candidates);
    mini.hidden = overview || width < 460;
    if (!mini.hidden) {
      const c = mini.getContext("2d");
      c.clearRect(0, 0, 216, 124);
      for (const r of regions) {
        c.fillStyle = r.colors;
        c.beginPath();
        c.ellipse(r.x * 54, r.y * 31, 45 * r.radius, 25 * r.radius, 0, 0, tau);
        c.fill();
      }
      c.strokeStyle = "#fff1bf";
      c.lineWidth = 3;
      c.strokeRect((camera.x - 2 / z) * 54, (camera.y - 2 / z) * 31, 216 / z, 124 / z);
    }
  }
  // Reserve space for names first. Only show examples where they fit.
  function placeLabels(z) {
    const boxes = [];
    const fits = (b) =>
      b.x >= b.w &&
      b.x <= width - b.w &&
      b.y > 38 + b.h &&
      b.y < height - b.h - 36 &&
      boxes.every(
        (o) => o.r === b.r || Math.abs(o.x - b.x) >= o.w + b.w || Math.abs(o.y - b.y) >= o.h + b.h,
      );
    for (const r of largestFirst) {
      r.showTitle = false;
      const font = clamp(
        Math.min(width * 0.031, sx * z * r.radius * 0.28),
        width < 550 ? 11 : 13,
        20,
      );
      pen.font = font + "px Georgia";
      const w = pen.measureText(r.name).width / 2 + 4;
      const x = X(r.x),
        y = Y(r.y);
      if (x < 0 || x > width || y < 0 || y > height) continue;
      for (const offset of [0, -0.32, 0.32, -0.55, 0.55]) {
        const b = {
          r,
          x: clamp(x, w + 2, width - w - 2),
          y: y + offset * sy * z * r.radius,
          w,
          h: font * 0.58 + 2,
        };
        if (!fits(b)) continue;
        boxes.push(b);
        r.showTitle = true;
        r.labelX = b.x;
        r.labelY = b.y;
        r.label.style.fontSize = font + "px";
        r.sample.style.display = "none";
        break;
      }
    }
    for (const b of boxes) {
      const r = b.r,
        numeric = r.label.classList.contains("numeric");
      if (!r.sample.textContent || (!numeric && width < 750)) continue;
      pen.font = numeric ? "12px monospace" : "italic 13px Georgia";
      const w = Math.max(b.w, pen.measureText(r.sample.textContent).width / 2 + 6);
      const h = b.h + 9;
      if (w < width * 0.117 && fits({ ...b, w, h })) {
        b.w = w;
        b.h = h;
        r.sample.style.display = "block";
      }
    }
  }
  function words(candidates) {
    const active = selected?.original;
    const origin = candidates.find(({ p }) => p.original === active);
    if (origin) {
      pen.save();
      pen.strokeStyle = "#ffda8f99";
      pen.setLineDash([3, 4]);
      for (const q of candidates) {
        if (q.p.dim || !selected.links.includes(q.p.original)) continue;
        pen.beginPath();
        pen.moveTo(origin.x, origin.y);
        pen.lineTo(q.x, q.y);
        pen.stroke();
      }
      pen.restore();
    }
    const rank = (p) =>
      p.original === active
        ? 1000
        : selected?.links.includes(p.original)
          ? 100
          : p.weight * 10 + Math.min(9, p.family.length);
    candidates.sort((a, b) => rank(b.p) - rank(a.p) || a.p.i - b.p.i);
    const seen = new Set();
    for (const { p, x, y } of candidates) {
      const chosen = p.original === active,
        related = !p.dim && selected?.links.includes(p.original);
      if (chosen || related) {
        pen.strokeStyle = chosen ? "#ffe0a4" : "#f3d79eaa";
        pen.beginPath();
        pen.arc(x, y, chosen ? 8 : 5, 0, tau);
        pen.stroke();
      }
      if (
        (p.dim && !chosen) ||
        seen.has(p.key) ||
        y < 62 ||
        y > height - 40 ||
        (!mini.hidden && y > height - 77 && x < 117)
      )
        continue;
      pen.font = chosen ? "italic 21px Georgia" : related ? "italic 18px Georgia" : "16px Georgia";
      const length = Math.min(width - 30, pen.measureText(p.word).width);
      const leftSide =
        x + 9 + length > width ||
        (related && p.site.r.id === islets && x > length + 15 && origin && origin.x + 120 < width);
      const left = clamp(leftSide ? x - length - 9 : x + 9, 6, width - length - 6);
      if (
        hits.some(
          (b) => Math.abs(y - b.y) < 26 && left < b.right + 10 && left + length > b.left - 10,
        )
      )
        continue;
      hits.push({ p, left, right: left + length, y });
      seen.add(p.key);
      pen.strokeStyle = "#0a1b21";
      pen.lineWidth = 4;
      pen.lineJoin = "round";
      pen.strokeText(p.word, left, y + 5, length);
      pen.fillStyle = chosen ? "#ffdf9a" : p.tint;
      pen.fillText(p.word, left, y + 5, length);
    }
    for (const point of candidates) hits.push({ ...point, left: point.x - 5, right: point.x + 5 });
  }
  function move(x, y, z) {
    z = clamp(z, 1, 32);
    camera = {
      x: clamp(x, Math.max(0, 3 / z - 1), Math.min(4, 5 - 3 / z)),
      y: clamp(y, Math.max(0, 3 / z - 1), Math.min(4, 5 - 3 / z)),
      z,
    };
    paint();
  }
  function fly(x, y, z, animate = true) {
    cancelAnimationFrame(animation);
    clearHover();
    closeList();
    if (!animate || reduced.matches) return move(x, y, z);
    const from = camera,
      start = performance.now();
    const distance = Math.hypot(x - from.x, y - from.y);
    function tick(now) {
      const progress = clamp((now - start) / 510, 0, 1),
        f = progress * progress * (3 - 2 * progress);
      const level =
        (from.z + (z - from.z) * f) / (1 + Math.min(3, distance) * Math.sin(f * Math.PI) * 0.7);
      move(from.x + (x - from.x) * f, from.y + (y - from.y) * f, level);
      if (progress < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  }
  function home(animate = true) {
    fly(2, 2, 1, animate);
  }
  function visit(r) {
    if (!r.words.length) return;
    if (r.dim) {
      $("layer").value = "meaning";
      update();
    }
    stop();
    const representative = r.representative;
    select(representative, true);
    fly(r.x, r.y, 1.8 / r.radius);
  }
  function locate(p) {
    if (!p.site) {
      home();
      $("caption").textContent = t(
        "Run the Atlas refresh to place this word.",
        "Actualiza el atlas para ubicar esta palabra.",
      );
      return;
    }
    fly(p.site.x, p.site.y, Math.max(p.site.r.id === islets ? 14 : 7, camera.z));
  }
  function zoom(factor, x = width / 2, y = top + sy * 2) {
    cancelAnimationFrame(animation);
    clearHover();
    closeList();
    const [wx, wy] = world(x, y),
      z = clamp(camera.z * factor, 1, 32);
    move(wx - ((wx - camera.x) * camera.z) / z, wy - ((wy - camera.y) * camera.z) / z, z);
  }
  function step(factor) {
    if (factor > 1 && camera.z === 1 && selected?.site) {
      const { x, y } = selected.site.r;
      fly(x, y, 1.8 / selected.site.r.radius);
    } else zoom(factor > 1 ? 1.6 : 1 / 1.6);
  }
  function hit(x, y) {
    if (camera.z < 2.15) return near(...world(x, y));
    return hits.find(
      (b) =>
        b.left - 3 <= x && b.right + 3 >= x && Math.abs(b.y - y) < (b.x === undefined ? 12 : 6),
    )?.p;
  }
  function metric() {
    const [a, b = a] = touches.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  surface.onpointerdown = (e) => {
    cancelAnimationFrame(animation);
    clearHover();
    closeList();
    surface.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    moved = touches.size > 1;
    gesture = metric();
  };
  surface.onpointermove = (e) => {
    const x = e.offsetX,
      y = e.offsetY;
    if (!touches.has(e.pointerId)) {
      if (!panel.hidden) return;
      const item = hit(x, y);
      surface.style.cursor = item ? "pointer" : "grab";
      if (camera.z < 2.15 && item?.words.length) {
        if (hover !== item) showRegion(item);
      } else if (item?.word) {
        preview.hidden = false;
        preview.textContent = item.word + " · " + item.definition;
      } else clearHover();
      return;
    }
    touches.set(e.pointerId, { x, y });
    const next = metric(),
      dx = next.x - gesture.x,
      dy = next.y - gesture.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    if (gesture.d && next.d) zoom(next.d / gesture.d, next.x, next.y);
    move(camera.x - dx / sx / camera.z, camera.y - dy / sy / camera.z, camera.z);
    gesture = next;
  };
  surface.onpointerleave = clearHover;
  surface.onpointerup = (e) => {
    touches.delete(e.pointerId);
    if (touches.size) {
      gesture = metric();
      return;
    }
    if (moved) return;
    const item = hit(e.offsetX, e.offsetY);
    if (!item) return;
    if (item.words) visit(item);
    else {
      select(item, true);
      if (width < 460) {
        preview.hidden = false;
        preview.textContent = item.word + " · " + item.definition;
      }
    }
  };
  surface.onpointercancel = () => {
    touches.clear();
    moved = true;
  };
  surface.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.035 : 0.0015)), e.offsetX, e.offsetY);
  };
  surface.onkeydown = (e) => {
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (dirs[e.key]) {
      e.preventDefault();
      const [x, y] = dirs[e.key];
      move(camera.x + x / camera.z, camera.y + y / camera.z, camera.z);
    } else if (e.key === "+" || e.key === "=") zoom(1.6);
    else if (e.key === "-") zoom(1 / 1.6);
    else if (e.key === "Home" || e.key === "Escape") home();
  };
  mini.onclick = (e) =>
    fly((e.offsetX / mini.clientWidth) * 4, (e.offsetY / mini.clientHeight) * 4, camera.z);
  function hide() {
    $("evidence").hidden = true;
    cancelAnimationFrame(animation);
    touches.clear();
    closeList();
    clearHover();
  }
  function neighborhood(p) {
    cancelAnimationFrame(animation);
    clearHover();
    const { x, y } = p.site.r;
    move(x, y, 1.8 / p.site.r.radius);
    panel.hidden = false;
    fillList(p.plane[3]);
    if (surface.getBoundingClientRect().bottom < 100) surface.scrollIntoView({ block: "center" });
  }
  return { home, locate, step, refresh, hide, neighborhood };
}
