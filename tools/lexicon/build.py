"""Build Lexicon's semantic Atlas locally. Network access is opt-in for model setup."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess

import numpy as np

os.environ["USE_TF"] = "0"

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".lexicon-cache"
MODEL = CACHE / "model"
REPO = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
REVISION = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
VECTOR_FILE = CACHE / f"{REVISION}-mean128-v1.npz"
DEFINITIONS = CACHE / f"{REVISION}-definition-v2.npz"
OUTPUT = ROOT / "lexicon" / "atlas.json"
CHECKSUMS = {
    "model.safetensors": "eaa086f0ffee582aeb45b36e34cdd1fe2d6de2bef61f8a559a1bbc9bd955917b",
    "tokenizer.json": "2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8",
}


def encode(items, device, batch_size):
    import torch
    from tokenizers import Tokenizer
    from transformers import BertModel

    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    print("Encoding on", torch.cuda.get_device_name() if device == "cuda" else device)
    for name, expected in CHECKSUMS.items():
        digest = hashlib.sha256()
        with (MODEL / name).open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
        if digest.hexdigest() != expected:
            raise ValueError(f"Unexpected {name}. Re-run with --download.")
    tokenizer = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=128)
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
    model = BertModel.from_pretrained(str(MODEL), local_files_only=True,
                                      use_safetensors=True, attn_implementation="eager")
    model.to(device).eval()
    with torch.inference_mode():
        for start in range(0, len(items), batch_size):
            batch = items[start:start + batch_size]
            tokens = tokenizer.encode_batch([item["text"] for item in batch])
            ids = torch.tensor([t.ids for t in tokens], device=device)
            mask = torch.tensor([t.attention_mask for t in tokens], device=device)
            hidden = model(input_ids=ids, attention_mask=mask).last_hidden_state
            weights = mask.unsqueeze(-1)
            pooled = (hidden * weights).sum(1) / weights.sum(1)
            vectors = torch.nn.functional.normalize(pooled).cpu().numpy()
            yield from zip([item["id"] for item in batch], vectors)


def embeddings(items, args, path=VECTOR_FILE):
    cache = {}
    if path.exists():
        with np.load(path, allow_pickle=False) as data:
            cache.update(zip(data["ids"], data["vectors"]))
    missing = [item for item in items if item["id"] not in cache]
    print(len(missing), "new vectors")
    if missing:
        cache.update(encode(missing, args.device, args.batch_size))
    x = np.stack([cache[item["id"]] for item in items])
    if x.shape != (len(items), 384) or not np.allclose(np.linalg.norm(x, axis=1), 1, atol=1e-5):
        raise ValueError("Invalid embedding matrix")
    if missing:
        tmp = path.with_suffix(".tmp.npz")
        np.savez(tmp, ids=[item["id"] for item in items], vectors=x)
        tmp.replace(path)
    return x


def combined(items, args):
    definitions = [dict(a, text=a["text"][len(a["key"]) + 2:] or a["key"]) for a in items]
    gloss = embeddings(definitions, args, DEFINITIONS)
    original = embeddings(items, args)
    # Concatenating scaled unit vectors gives a weighted cosine kernel.
    return np.hstack([gloss * np.sqrt(.8), original * np.sqrt(.2)]).astype("f")


def project(items, x):
    import umap
    from geography import districts

    # Exact cosine distances are practical at this collection size (~75 MiB).
    distances = 1 - x @ x.T
    np.maximum(distances, 0, out=distances)
    np.fill_diagonal(distances, 0)
    print("Projecting into 3D")
    params = dict(n_neighbors=20, n_components=3, min_dist=0.14, random_state=42,
                  n_jobs=1, metric="precomputed", n_epochs=400)
    coords = umap.UMAP(**params).fit_transform(distances)
    # Keep the same scale on each axis. Compress only the outer fringe.
    coords -= np.median(coords, axis=0)
    radius = np.linalg.norm(coords, axis=1, keepdims=True)
    coords /= np.maximum(np.percentile(radius, 98), radius)
    if not np.isfinite(coords).all():
        raise ValueError("Non-finite projection")
    print("Building semantic regions and local maps")
    ids = [item["id"] for item in items]
    return dict(version=1, model=REPO, revision=REVISION, projection=params, definitionWeight=.8,
                ids=ids, **districts(items, x, distances),
                xyz=coords.astype(float).round(5).tolist())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Fetch pinned model files first")
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    parser.add_argument("--batch-size", type=int, default=64)
    args = parser.parse_args()
    CACHE.mkdir(exist_ok=True)
    if args.download:
        from huggingface_hub import snapshot_download
        snapshot_download(REPO, revision=REVISION, local_dir=MODEL,
                          allow_patterns=[*CHECKSUMS, "config.json"])
    os.environ["HF_HUB_OFFLINE"] = "1"
    items = json.loads(subprocess.check_output(["node", "tools/lexicon/senses.cjs"], cwd=ROOT))
    vectors = combined(items, args)
    data = project(items, vectors)
    from cartogram import enrich
    enrich(data)
    tmp = CACHE / "atlas.tmp"
    tmp.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf8")
    tmp.replace(OUTPUT)
    print("Wrote", OUTPUT)


if __name__ == "__main__":
    main()
