const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

// Identify senses by content so edits cannot shift unrelated coordinates.
function sense(word, definition) {
  const key = word.normalize("NFC").trim().toLowerCase();
  const text =
    key +
    ": " +
    String(definition || "")
      .normalize("NFC")
      .trim()
      .replace(/\s+/gu, " ");
  const id = createHash("sha256").update(text).digest("hex").slice(0, 24);
  return { id, key, text };
}
module.exports = { sense };

if (require.main === module) {
  const matter = require("gray-matter");
  const dir = path.resolve(__dirname, "../../src/word-curations");
  const senses = new Map();
  let count = 0;
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith(".md")) continue;
    for (const { word, definition } of matter.read(path.join(dir, name)).data.words || []) {
      const item = sense(word, definition);
      senses.set(item.id, item);
      count++;
    }
  }
  console.error(count, "encounters,", senses.size, "distinct inputs");
  process.stdout.write(JSON.stringify([...senses.values()]));
}
