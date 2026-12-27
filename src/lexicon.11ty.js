const fs = require("node:fs");
const path = require("node:path");
const { sense } = require("../tools/lexicon/senses.cjs");

// Resolve content IDs at build time. Neither vectors nor model files reach the browser.
function attachAtlas(entries) {
  const file = path.join(__dirname, "../lexicon/atlas.json");
  if (!fs.existsSync(file)) return;
  const {
    version,
    ids,
    xyz,
    neighbors,
    closest,
    plane,
    contours,
    regions,
    topics,
    layout,
    support,
    secondary,
    islets,
  } = JSON.parse(fs.readFileSync(file, "utf8"));
  if (version !== 1 || ids.length !== xyz.length || ids.length !== neighbors.length)
    throw new Error("Invalid Lexicon Atlas. Regenerate with npm run lexicon:atlas.");
  const index = new Map(ids.map((id, i) => [id, i]));
  const positions = entries.map(([, word, definition]) => index.get(sense(word, definition).id));
  const first = new Map();
  positions.forEach((position, i) => {
    if (position !== undefined && !first.has(position)) first.set(position, i);
  });
  let pending = 0;
  positions.forEach((position, i) => {
    if (position === undefined) return pending++;
    const links = neighbors[position].filter((j) => first.has(j)).map((j) => first.get(j));
    const top = neighbors[position][0];
    const mutual = first.has(top) && neighbors[top][0] === position;
    entries[i].push(
      xyz[position],
      links,
      first.get(position),
      mutual ? closest?.[position] : null,
      plane?.[position],
      support?.[position],
      secondary?.[position],
    );
  });
  if (pending) console.warn(`Lexicon: ${pending} encounters awaiting npm run lexicon:atlas`);
  const contrasts = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../lexicon/contrasts.json"), "utf8"),
  ).map(({ names, sides }) => ({
    names,
    sides: sides.map((side) =>
      side.map(({ id }) => first.get(index.get(id))).filter(Number.isInteger),
    ),
  }));
  return regions && topics ? { contours, regions, topics, layout, contrasts, islets } : null;
}

module.exports = class Lexicon {
  data() {
    return { layout: false, permalink: "lexicon/index.html", eleventyExcludeFromCollections: true };
  }

  render({ collections }) {
    const file = path.join(__dirname, "../spanish_words_found.json");
    const detected = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
    const es = new Set(detected.map((x) => x.date_folder + "|" + x.word.toLowerCase()));
    const known = new Set(detected.map((x) => x.word.toLowerCase()));
    const entries = collections.word_curation
      .flatMap(({ data }) => {
        if (!Array.isArray(data.words)) return [];
        const date = (data.date || data.page.date).toISOString().slice(0, 10);
        return data.words.map(({ word, definition, source }) => [
          date,
          word,
          definition || "",
          source || "",
          es.has(date + "|" + word.toLowerCase()) ||
            (/\b(que|del|una|algo|alguien|y|o|con|para)\b/i.test(definition) &&
              /[áíóúñ]/i.test(word)) ||
            (known.has(word.toLowerCase()) &&
              !/\b(the|and|or|of|with|to|an|in|for|that|is)\b/i.test(definition)),
        ]);
      })
      .sort((a, b) => a[0].localeCompare(b[0]));
    const geography = attachAtlas(entries);
    const read = (name) => fs.readFileSync(path.join(__dirname, "../lexicon", name), "utf8");
    return read("page.html")
      .replace("/*styles*/", () => read("style.css"))
      .replace("/*app*/", () => read("layers.js") + "\n" + read("map.js") + "\n" + read("app.js"))
      .replace("/*contours*/", () =>
        JSON.stringify(geography || { contours: [], regions: [], topics: [] }).replaceAll(
          "<",
          "\\u003c",
        ),
      )
      .replace("/*entries*/", () => JSON.stringify(entries).replaceAll("<", "\\u003c"));
  }
};
