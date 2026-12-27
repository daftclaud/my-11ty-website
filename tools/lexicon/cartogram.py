"""Scale actual coastline areas and pack the islands by normalized cross-links."""
import json

import numpy as np
from scipy.optimize import minimize


def coast_area(path):
    # contourpy's closed lines wind in opposite directions around holes.
    area = 0
    for ring in path.split("Z"):
        if ring:
            x, y = np.fromstring(ring[1:].replace(",", " "), sep=" ").reshape(-1, 2).T / 100
            area += (x @ np.roll(y, 1) - y @ np.roll(x, 1)) / 2
    return abs(area)


def pack(radii, affinity):
    """Minimize weighted squared separation with disk and frame penalties."""
    n = len(radii)
    i, j = np.triu_indices(n, k=1)
    weight = affinity[i, j] / max(affinity.max(), 1e-9)
    weight = weight**1.5 + .002
    rng = np.random.default_rng(42)

    def objective(flat, penalty):
        xy = flat.reshape(n, 2)
        diff = xy[i] - xy[j]
        dist = np.maximum(1e-8, np.linalg.norm(diff, axis=1))
        overlap = np.minimum(0, dist - radii[i] - radii[j] - .045)
        outside = xy - np.clip(xy, radii[:, None], 4 - radii[:, None])
        value = weight @ (dist**2) + penalty * (overlap @ overlap + np.sum(outside**2))
        grad = penalty * outside
        force = (weight + penalty * overlap / dist)[:, None] * diff
        np.add.at(grad, i, force)
        np.add.at(grad, j, -force)
        return value, 2 * grad.ravel()

    best = None
    for _ in range(12):
        start = rng.uniform(.4, 3.6, 2*n)
        for penalty in (10, 200, 10000):
            result = minimize(objective, start, args=(penalty,), method="L-BFGS-B", jac=True)
            start = result.x
        if best is None or result.fun < best.fun:
            best = result
    return best.x.reshape(n, 2)


def enrich(atlas):
    labels = np.array(atlas["plane"])[:, 0]
    sizes = np.bincount(labels)
    areas = np.array([coast_area(paths[0]) for paths in atlas["contours"]])
    if np.any(areas <= 0):
        raise ValueError("Missing outer coastline")
    scales = np.sqrt(sizes / areas)
    scales *= np.sqrt(8.6 / (np.pi * (scales @ scales)))
    links = np.zeros((len(sizes), len(sizes)))
    for i, row in enumerate(atlas["neighbors"]):
        for j in row:
            links[labels[i], labels[j]] += 1
    np.fill_diagonal(links, 0)
    if atlas.get("islets") is not None:
        links[atlas["islets"], :] = 0
        links[:, atlas["islets"]] = 0
    affinity = (links + links.T) / np.sqrt(np.outer(sizes, sizes))
    centers = pack(scales, affinity)
    atlas["layout"] = np.column_stack((centers, scales)).round(6).tolist()

