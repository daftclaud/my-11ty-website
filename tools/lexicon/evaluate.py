"""Compare the current Atlas with an earlier JSON export using cached vectors."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np

from build import ROOT, VECTOR_FILE, DEFINITIONS, OUTPUT


def evaluate(name, data, neighbors):
    labels = np.array(data["plane"])[:, 0]
    matches = labels[neighbors] == labels[:, None]
    counts = np.bincount(labels)
    chance = np.sum(counts * (counts - 1)) / (len(labels) * (len(labels) - 1))
    first = matches[:, :5]
    retention = first.mean()
    print(name, len(counts), "regions", counts.min(), "to", counts.max(), "glosses")
    print(f"  Top five {retention:.2%}, chance {chance:.2%}, adjusted {(retention-chance)/(1-chance):.2%}")
    print(f"  Ranks 16-25 {matches[:, 15:].mean():.2%}, no top-five neighbor {sum(~first.any(axis=1))}")


def benchmark():
    """Evaluate a small curated probe independently of geographic assignments."""
    atlas = json.loads(OUTPUT.read_text(encoding="utf8"))
    items = json.loads(subprocess.check_output(["node", "tools/lexicon/senses.cjs"], cwd=ROOT))
    keys = [a["key"] for a in items]
    ids = [a["id"] for a in items]
    assert ids == atlas["ids"]
    index = dict(zip(ids, range(len(items))))
    probes = {}
    for group in json.loads((OUTPUT.parent / "contrasts.json").read_text(encoding="utf8")):
        for side in group["sides"]:
            members = [index[a["id"]] for a in side if a["id"] in index]
            for i in members:
                targets = {keys[j] for j in members} - {keys[i]}
                if targets:
                    probes[i] = targets

    def read(path):
        with np.load(path, allow_pickle=False) as cache:
            vectors = dict(zip(cache["ids"], cache["vectors"]))
        return np.stack([vectors[k] for k in ids])

    original, gloss = read(VECTOR_FILE), read(DEFINITIONS)
    for name, x in [("Original", original), ("Definitions", gloss),
                    ("Blend", np.hstack([gloss*np.sqrt(.8), original*np.sqrt(.2)]))]:
        hits = []
        for i, row in zip(probes, x[list(probes)] @ x.T):
            seen = {keys[i]}
            for j in np.argsort(-row):
                if keys[j] in probes[i]:
                    hits.append(len(seen))
                    break
                seen.add(keys[j])
        print(name, "same-side hit in top five", sum(r <= 5 for r in hits), "/", len(hits),
              "median rank", np.median(hits))
    hits = sum(any(keys[j] in targets for j in atlas["neighbors"][i]) for i, targets in probes.items())
    print("Displayed after filtering", hits, "/", len(probes))
    labels = np.array(atlas["plane"])[:, 0]
    assert np.isfinite(atlas["xyz"]).all()
    assert np.isfinite(atlas["layout"]).all()
    for i, row in enumerate(atlas["neighbors"]):
        assert len({keys[j] for j in row} | {keys[i]}) == 1 + len(row)
        assert (atlas["support"][i] is None) == (labels[i] == atlas["islets"])
        assert 0 <= labels[i] < len(atlas["regions"])
    print("Unclassified", sum(labels == atlas["islets"]), "no suggestions",
          sum(not row for row in atlas["neighbors"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, nargs="?")
    args = parser.parse_args()
    if not args.baseline:
        benchmark()
        return
    old, new = (json.loads(p.read_text(encoding="utf8")) for p in (args.baseline, OUTPUT))
    if new.get("definitionWeight"):
        raise ValueError("Filtered links have variable lengths. Run without a baseline for the retrieval probe.")
    items = json.loads(subprocess.check_output(["node", "tools/lexicon/senses.cjs"], cwd=ROOT))
    ids = [item["id"] for item in items]
    if ids != old["ids"] or ids != new["ids"] or old["neighbors"] != new["neighbors"]:
        raise ValueError("Comparison needs identical inputs and related-word links")
    with np.load(VECTOR_FILE, allow_pickle=False) as data:
        cache = dict(zip(data["ids"], data["vectors"]))
    x = np.stack([cache[key] for key in ids])
    ranks = []
    for i, row in enumerate(x @ x.T):
        seen = {items[i]["key"]}
        links = []
        for j in np.argsort(-row):
            key = items[j]["key"]
            if key not in seen:
                links.append(int(j))
                seen.add(key)
                if len(links) == 25:
                    break
        # Use the actual displayed links for top-five statistics, even for ties.
        ranks.append(new["neighbors"][i] + links[5:])
    for name, atlas in [("Previous", old), ("Current", new)]:
        evaluate(name, atlas, np.array(ranks))


if __name__ == "__main__":
    main()
