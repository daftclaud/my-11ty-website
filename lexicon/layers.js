function createLayers(regions, closeList, visit) {
  const layer = $("layer"),
    axis = $("axis"),
    browse = $("exploreLayer"),
    panel = $("directory"),
    evidence = $("evidence");
  const colors = ["#91e1d5", "#ffb77e"];
  const modes = {
    meaning: [
      t("Meaning", "Significado"),
      t("Area reflects all distinct senses", "Área según el total de acepciones"),
    ],
    support: [
      t("Local agreement", "Afinidad local"),
      t("Nearest 15 words in the same region", "De 15 vecinos, cuántos comparten región"),
    ],
    returns: [
      t("Encounters", "Encuentros"),
      t("Times collected per word", "Registros por palabra"),
    ],
    books: [
      t("Sources", "Fuentes"),
      t("Distinct sources per word", "Fuentes distintas por palabra"),
    ],
    year: [t("First seen", "Primer registro"), t("Year first recorded", "Año del primer registro")],
    language: [
      t("Languages", "Idiomas"),
      t("Share of words in Spanish", "Proporción de palabras en español"),
    ],
    bridges: [
      t("Bridges", "Puentes"),
      t("Thicker lines show stronger links", "El grosor indica afinidad"),
    ],
    contrast: [t("Contrasts", "Contrastes"), t("Curated senses", "Acepciones seleccionadas")],
  };
  const names = (g) => g.names.slice(es ? 2 : 0, es ? 4 : 2);
  layer.ariaLabel = t("Map layer", "Capa del mapa");
  axis.ariaLabel = t("Contrast", "Contraste");
  for (const [key, [label]] of Object.entries(modes)) layer.add(new Option(label, key));
  contrasts.forEach((g, i) => axis.add(new Option(names(g).join(" / "), i)));
  for (const r of regions) r.base = r.colors;
  let active,
    edges = [],
    sides;
  const unique = (list) =>
    [
      ...new Map(
        list
          .slice()
          .reverse()
          .map((p) => [p.key, p]),
      ).values(),
    ].reverse();
  function examples(g) {
    return g.sides.map((ids) => unique(ids.map((id) => active.get(id)).filter(Boolean)));
  }
  layer.onchange = axis.onchange = () => {
    stop();
    atlas.home(false);
    update();
  };
  function bridges() {
    const groups = new Map();
    for (const p of active.values())
      for (const id of p.links) {
        const q = active.get(id);
        if (!q || q.site.r === p.site.r || q.site.r.id === islets || p.site.r.id === islets)
          continue;
        const [a, b] = p.site.r.id < q.site.r.id ? [p, q] : [q, p],
          left = a.site.r,
          right = b.site.r;
        const key = left.id + "-" + right.id;
        if (!groups.has(key)) groups.set(key, { left, right, count: 0, pairs: new Map() });
        const edge = groups.get(key);
        edge.count++;
        edge.pairs.set(a.key + "|" + b.key, [a, b]);
      }
    for (const e of groups.values())
      e.score = e.count / Math.sqrt(e.left.active.length * e.right.active.length);
    return [...groups.values()].sort((a, b) => b.score - a.score);
  }
  const chip = (p, i) => {
    const b = button(p.word, () => select(p));
    b.title = p.definition;
    b.style.color = colors[i];
    return b;
  };
  browse.onclick = () => {
    stop();
    closeList();
    panel.hidden = false;
    const bar = document.createElement("div"),
      list = document.createElement("div");
    const close = button("×", closeList);
    close.ariaLabel = t("Close", "Cerrar");
    bar.append(browse.textContent, close);
    panel.replaceChildren(bar, list);
    if (layer.value === "contrast") {
      sides.forEach((ps, i) => {
        const h = document.createElement("h3");
        h.textContent = names(contrasts[axis.value])[i] + " · " + ps.length;
        h.style.color = colors[i];
        list.append(h, ...ps.map((p) => chip(p, i)));
      });
    } else {
      const routes = document.createElement("select");
      routes.ariaLabel = t("Region pair", "Par de regiones");
      edges.forEach((e, i) =>
        routes.add(new Option(e.left.name + " ↔ " + e.right.name + " (" + e.pairs.size + ")", i)),
      );
      panel.insertBefore(routes, list);
      routes.onchange = () => {
        list.replaceChildren();
        for (const [a, b] of edges[routes.value].pairs.values()) {
          const row = document.createElement("div");
          row.append(chip(a, 0), " · ", chip(b, 1));
          list.append(row);
        }
      };
      routes.onchange();
    }
    close.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest" });
  };
  function refresh() {
    const mode = layer.value,
      g = contrasts[axis.value],
      contrast = mode === "contrast",
      bridge = mode === "bridges";
    active = new Map(regions.flatMap((r) => r.active.map((p) => [p.original, p])));
    edges = bridge ? bridges() : [];
    sides = examples(g);
    axis.hidden = !contrast;
    browse.hidden = !contrast && !bridge;
    browse.textContent = bridge
      ? t("Explore links", "Ver vínculos")
      : t("View words", "Ver palabras");
    browse.disabled = bridge ? !edges.length : !sides.flat().length;
    document.body.dataset.layer = mode;
    const stats = new Map();
    if (["returns", "books", "year"].includes(mode))
      for (const p of visible) {
        if (!stats.has(p.key))
          stats.set(p.key, { returns: 0, books: new Set(), year: +p.date.slice(0, 4) });
        const s = stats.get(p.key);
        s.returns++;
        if (p.source) s.books.add(p.source);
      }
    const firstYear = +points[0].date.slice(0, 4),
      lastYear = +points.at(-1).date.slice(0, 4);
    const range = {
      support: [0, 15],
      year: [firstYear, lastYear],
      returns: [1, Math.max(2, ...Array.from(stats.values(), (s) => s.returns))],
      books: [0, Math.max(1, ...Array.from(stats.values(), (s) => s.books.size))],
    }[mode];
    const scale = $("scale");
    scale.replaceChildren(modes[mode][1]);
    if (range || contrast) {
      const [a, b] = range || names(g);
      const ramp = document.createElement("i");
      scale.append(" · " + a + " ", ramp, " " + b);
    }
    for (const r of regions) {
      let n = 0;
      for (const p of r.active) {
        const s = stats.get(p.key);
        p.metric = mode === "support" ? rows[p.i][10] : mode === "books" ? s.books.size : s?.[mode];
        p.weight = 1;
        p.dim = false;
        p.tint = colors[+p.spanish];
        if (contrast) {
          const side = g.sides.findIndex((ids) => ids.includes(p.original));
          p.dim = side < 0;
          if (!p.dim) {
            p.tint = colors[side];
            p.weight = 4;
            n++;
          }
        } else if (mode === "support" && r.id === islets) {
          p.tint = "#bea8cf";
        } else if (range) {
          const v = (p.metric - range[0]) / Math.max(1, range[1] - range[0]);
          p.tint = mix(v);
          p.weight = 1 + v * 1.8;
        } else if (bridge) {
          p.weight = p.links.some((id) => active.has(id) && active.get(id).site.r !== r) ? 1.7 : 1;
        }
      }
      r.dim = contrast && !n;
      r.label.classList.toggle("numeric", Boolean(range || mode === "language" || contrast));
      if (!r.active.length) r.sample.textContent = "";
      r.colors = r.base;
      if (!r.active.length) continue;
      if (mode === "support" && r.id === islets) {
        r.sample.textContent = t("Unclassified", "Sin clasificar");
      } else if (range) {
        const values = mode === "support" ? r.active : r.words;
        const mean = values.reduce((s, p) => s + p.metric, 0) / values.length;
        r.colors = mix((mean - range[0]) / Math.max(1, range[1] - range[0]));
        r.sample.textContent =
          (mode === "year" ? Math.round(mean) : mean.toFixed(1)) +
          (mode === "support" ? " / 15" : "");
      } else if (mode === "language") {
        r.colors = mix(r.spanish / r.words.length);
        r.sample.textContent = Math.round((100 * r.spanish) / r.words.length) + "% ES";
      } else if (contrast) {
        r.sample.textContent = n ? String(n) : "";
        if (n) r.representative = r.active.find((p) => !p.dim);
      } else if (bridge) {
        const e = edges.find((e) => e.left === r || e.right === r);
        r.sample.textContent = e ? "\u2194 " + (e.left === r ? e.right : e.left).name : "";
      }
    }
    evidence.hidden = !selected?.site;
    evidence.replaceChildren();
    if (evidence.hidden) return;
    const p = active.get(selected.original);
    if (!p) return;
    evidence.append(
      p.site.r.id === islets
        ? t(
            "Unclassified · Fewer than 3 of 15 neighbors supported the initial region.",
            "Sin clasificar · Menos de 3 de 15 vecinos apoyaron la región inicial.",
          )
        : rows[p.i][10] + t(" of 15 neighbors in this region", " de 15 vecinos en esta región"),
    );
    const affinity = rows[p.i][11];
    if (affinity && p.links.some((id) => active.get(id)?.site.r.id === affinity[0])) {
      const [id, count] = affinity,
        r = regions[id];
      const link = button(
        count + t(" of 15 in ", " de 15 en ") + r.name,
        () => visit(r),
      );
      link.disabled = !r.active.length;
      evidence.append(document.createElement("br"), link);
    }
    if (range && mode !== "support")
      evidence.append(document.createElement("br"), modes[mode][0] + " · " + p.metric);
    for (const group of contrasts) {
      const side = group.sides.findIndex((ids) => ids.includes(p.original));
      if (side < 0) continue;
      const ps = examples(group);
      for (const i of [side, 1 - side]) {
        const others = ps[i].filter((q) => q.key !== p.key).slice(0, 3);
        if (!others.length) continue;
        for (const el of $("related").querySelectorAll("button"))
          if (others.some((q) => q.word === el.textContent)) el.remove();
        if (!$("related").querySelector("button")) $("related").hidden = true;
        const line = document.createElement("div");
        line.append(
          (i === side ? t("Similar", "Afines") : t("Contrast", "Contraste")) +
            " · " +
            names(group)[i],
          document.createElement("br"),
          ...others.map((q) => chip(q, i)),
        );
        evidence.append(line);
      }
    }
  }
  function mix(v) {
    return (
      "#" +
      [145 + 110 * v, 225 - 42 * v, 213 - 87 * v]
        .map((n) => Math.round(n).toString(16).padStart(2, "0"))
        .join("")
    );
  }
  function draw(ctx, X, Y, hover) {
    if (!edges.length) return;
    ctx.save();
    const links = hover
      ? edges.filter((e) => e.left === hover || e.right === hover).slice(0, 4)
      : edges.slice(0, 14);
    for (const { left: a, right: b, score } of links) {
      const x = X(a.x),
        y = Y(a.y),
        u = X(b.x),
        v = Y(b.y);
      ctx.strokeStyle = hover ? "#ffda9fc9" : "#b7e4d693";
      ctx.lineWidth = 0.6 + (3 * score) / edges[0].score;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + u) / 2 + (v - y) * 0.17, (y + v) / 2 - (u - x) * 0.17, u, v);
      ctx.stroke();
    }
    ctx.restore();
  }
  return { refresh, draw };
}
