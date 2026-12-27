"""Build a two-dimensional district map and contour lines for Lexicon."""
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from contourpy import contour_generator


def contours(xy):
    density = np.histogram2d(*xy.T, bins=100, range=[(-1, 1)] * 2)[0].T
    density = gaussian_filter(density, 3.7)
    generator = contour_generator(z=density)
    layers = []
    for level in (.07, .21, .39, .59, .79):
        paths = []
        for line in generator.lines(density.max() * level):
            coords = np.rint((line[::3] - 49.5) * 2).astype(int)
            if len(coords) > 3:
                paths.append("M" + " ".join(f"{x},{y}" for x, y in coords) + "Z")
        layers.append("".join(paths))
    return layers


def archipelago(topics):
    """Each connected component gets an islet. Distances between them have no meaning."""
    rng = np.random.default_rng(42)
    ids, sizes = np.unique(topics, return_counts=True)
    pos = np.zeros((len(topics), 2))
    centers, radii, paths = [], [], []
    for k in np.argsort(-sizes):
        n = sizes[k]
        radius = .035 * np.sqrt(n)
        candidates = rng.uniform(-1, 1, (300, 2))
        clearance = .92 - radius - np.linalg.norm(candidates, axis=1)
        if centers:
            gaps = np.linalg.norm(candidates[:, None] - centers, axis=2) - radii - radius
            clearance = np.minimum(clearance, gaps.min(axis=1))
        center = candidates[clearance.argmax()]
        centers.append(center)
        radii.append(radius)
        theta = np.arange(n) * 2.4
        offsets = .032 * np.sqrt(np.arange(n))[:, None] * np.c_[np.cos(theta), np.sin(theta)]
        if n == 2:
            offsets = np.array([[0., -.024], [0., .024]])
        pos[topics == ids[k]] = center + offsets
        theta = np.arange(12) * np.pi / 6
        ring = center + radius * np.c_[np.cos(theta), np.sin(theta)]
        paths.append("M" + " ".join(f"{x},{y}" for x, y in np.rint(100*ring).astype(int)) + "Z")
    return pos, ["".join(paths)]


def districts(items, vectors, distances):
    import umap
    from semantic import cluster, describe

    labels, topics, evidence = cluster(items, vectors)
    metadata = describe(items, vectors, labels, topics, evidence["islets"])
    print(len(metadata["regions"]), "regions,", len(metadata["topics"]), "local topics")
    plane = np.zeros((len(items), 4), dtype=int)
    plane[:, 0] = labels
    plane[:, 3] = topics
    lines = []
    for district in range(len(metadata["regions"])):
        mask = labels == district
        count = int(mask.sum())
        if district == evidence["islets"]:
            pos, paths = archipelago(topics[mask])
            plane[mask, 1:3] = np.rint(pos * 1000)
            lines.append(paths)
            continue
        if count < 5:
            pos = np.random.default_rng(42).normal(size=(count, 2))
        else:
            # Projection only affects positions within a known community.
            local = distances[np.ix_(mask, mask)]
            pos = umap.UMAP(n_components=2, n_neighbors=min(12, count - 1),
                            metric="precomputed", min_dist=.24, random_state=42,
                            n_jobs=1, n_epochs=300).fit_transform(local).astype(float)
        pos -= np.median(pos, axis=0)
        pos /= np.maximum(1e-6, np.percentile(np.abs(pos), 97, axis=0))
        pos *= .79 / np.maximum(1, np.linalg.norm(pos, axis=1, keepdims=True))
        # Open tight clumps to make individual senses easier to target.
        for _ in range(16):
            a, b = cKDTree(pos).query_pairs(.056, output_type="ndarray").T
            diff = pos[a] - pos[b]
            length = np.maximum(1e-7, np.linalg.norm(diff, axis=1, keepdims=True))
            push = .16 * diff * (.056 / length - 1)
            np.add.at(pos, a, push)
            np.add.at(pos, b, -push)
        plane[mask, 1:3] = np.rint(pos * 1000)
        lines.append(contours(pos))
    return dict(plane=plane.tolist(), contours=lines, **metadata, **evidence)
