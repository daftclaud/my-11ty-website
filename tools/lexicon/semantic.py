"""Community detection in embedding space, independent of the display projection."""
from collections import defaultdict

import networkx as nx
import numpy as np
from scipy.cluster.hierarchy import linkage, fcluster


def sense_groups(keys, vectors):
    # Pool votes for similar glosses of the same spelling, never delete entries.
    families = defaultdict(list)
    for i, key in enumerate(keys):
        families[key].append(i)
    first = np.arange(len(keys))
    for family in families.values():
        if len(family) < 2:
            continue
        tree = linkage(vectors[family], method="average", metric="cosine")
        groups = fcluster(tree, .25, criterion="distance")
        for i, group in zip(family, groups):
            first[i] = family[np.flatnonzero(groups == group)[0]]
    return np.unique(first, return_inverse=True)[1]


def semantic_graph(keys, vectors, groups):
    graph = nx.Graph()
    graph.add_nodes_from(range(int(groups.max()) + 1))
    similarities = vectors @ vectors.T
    ranks = []
    for i, scores in enumerate(similarities):
        a = int(groups[i])
        seen = {keys[i]}
        row = []
        for j in np.argsort(-scores):
            if keys[j] in seen:
                continue
            row.append(int(j))
            b = int(groups[j])
            weight = max(.01, float(scores[j]) - .4)**2 / (len(seen) + 2)**.75
            graph.add_edge(a, b, weight=graph.get_edge_data(a, b, {}).get("weight", 0) + weight)
            seen.add(keys[j])
            if len(row) == 15:
                break
        ranks.append(row)
    return graph, np.array(ranks), similarities


def cluster(items, vectors):
    keys = [item["key"] for item in items]
    groups = sense_groups(keys, vectors)
    graph, ranks, scores = semantic_graph(keys, vectors, groups)
    parts = nx.community.louvain_communities(graph, resolution=1.1, seed=42)
    sizes = np.bincount(groups)
    parts = [sub for part in parts for sub in (
        nx.community.louvain_communities(graph.subgraph(part), resolution=.4, seed=42)
        if sizes[list(part)].sum() > .07 * len(items) else [part])]
    raw = np.empty(len(graph), dtype=int)
    for i, part in enumerate(parts):
        raw[list(part)] = i
    initial = raw[groups]
    # A weak placement can be left open. Decide once, before removing any votes.
    weak = (initial[ranks] == initial[:, None]).sum(1) < 3
    labels = np.empty_like(initial)
    topics = np.empty_like(initial)
    district = offset = 0
    for part in parts:
        members = set(groups[~weak]) & part
        if not members:
            continue
        for topic in nx.community.louvain_communities(graph.subgraph(members), resolution=1.4, seed=42):
            mask = np.isin(groups, list(topic)) & ~weak
            labels[mask], topics[mask] = district, offset
            offset += 1
        district += 1
    islets = district if weak.any() else None
    labels[weak] = district
    floating = nx.Graph()
    floating.add_nodes_from(np.flatnonzero(weak))
    # Repeated near-equivalent definitions can occupy each other's reverse rank.
    reverse = [set(groups[row]) for row in ranks]
    links, closest, support, secondary = [], [], [], []
    for i, row in enumerate(ranks):
        counts = np.bincount(labels[row], minlength=district+1)
        support.append(None if weak[i] else int(counts[labels[i]]))
        counts[labels[i]] = 0
        counts[district] = 0
        other = counts.argmax()
        secondary.append([int(other), int(counts[other])] if counts[other] >= 4 else None)
        matches = []
        for j in row:
            both_open = weak[i] and weak[j]
            reciprocal = groups[i] in reverse[j]
            if both_open:
                if not reciprocal or scores[i, j] < .46:
                    continue
            elif scores[i, j] < .55 or (not reciprocal and scores[i, j] < .65):
                continue
            matches.append(int(j))
            if both_open:
                floating.add_edge(i, int(j))
        links.append(matches[:5])
        closest.append(round(float(scores[i, matches[0]]), 5) if matches else None)
    for component in nx.connected_components(floating):
        topics[list(component)] = offset
        offset += 1
    return labels, topics, dict(neighbors=links, closest=closest, support=support,
                                secondary=secondary, islets=islets)


# Editorial labels follow clustering. Anchors have no vote in the graph.
THEMES = [
    ("Pace", "Ritmo", "flit careen lumber fleet hastily swift saunter"),
    ("Events", "Sucesos", "portent causality precipitate sobrevenir calamity loom"),
    ("Reproach", "Reproche", "revile berate lambast contemptuous vitriol rebuke"),
    ("Demeanor", "Carácter", "surly diffident insolent haughty shrewish uncongenial"),
    ("Admiration", "Admiración", "sublime august allure wonderful lauded embelesar"),
    ("Resources", "Recursos", "paucity glut pittance dearth acaudalado exiguo"),
    ("Language", "Lenguaje", "articulate oratory synecdoche monserga enunciado ideophone"),
    ("Joy", "Alegría", "elation jovial idyllic perky exuberant jaunty"),
    ("Water", "Agua", "tributary quay anegar estuary caudal awash"),
    ("Truth", "Verdad", "mendacious sham substantiate surmise delude specious"),
    ("Grief", "Dolor", "luctuoso poignant funesto dolorous plaintive doleful"),
    ("Growth", "Crecimiento", "burgeon germinar accretion proliferate incipient accrue"),
    ("Change", "Cambio", "abate menguar dwindle curtail wane hamper"),
    ("Limits", "Límites", "impervious stagnant irrevocable indelible insondable inasible"),
    ("Resolve", "Firmeza", "adamant obstinate obdurate intransigent demur dissuade"),
    ("Accord", "Acuerdo", "accord congruent comport hew jibe legitimate"),
    ("Models", "Modelos", "paragon quintessential parangón paradigmatically epitomize prime epitome"),
    ("Bearing", "Porte", "solemn prim resolutely resolute steadfast incisive acerbic"),
    ("Priority", "Prioridad", "imperative cardinal imperioso medular apremiante dire"),
    ("Rules", "Normas", "precept pauta canonical canon purview tramitar supersede"),
    ("Certainty", "Certeza", "decidedly indubitable tajante assured plausible terminante"),
    ("Union", "Unión", "coalesce aunar dovetail compound aglutinar adjunct adscribir"),
    ("Struggle", "Lucha", "grapple bregar onerous intractable mettle sobrellevar"),
    ("Insight", "Percepción", "insight peruse escudriñar inquirir perspicacious scrutinize"),
    ("Light", "Luz", "luminous dusk gloaming scintillating lambent albores"),
    ("Power", "Poder", "despotism coup potentate sovereign plutocracia hegemony"),
    ("Objects", "Objetos", "apparatus armoire atril mampara trellis jamb"),
    ("Space", "Espacio", "recinto trecho mid bookend intersperse ápice"),
    ("Vice", "Vicio", "iniquity obscene unscrupulous dissolute baseness inicuo"),
    ("Ties", "Vínculos", "liaison scion estirpe fraternizar protégé prosapia"),
    ("Oddities", "Rarezas", "inusitado insólito uncanny estrambótico inaudito desconcertante"),
]


def describe(items, x, labels, topics, islets):
    from scipy.optimize import linear_sum_assignment
    keys = np.array([item["key"] for item in items])
    regions = []
    sets = [set(keys[labels == i]) for i in range(labels.max() + 1)]
    if islets is not None:
        sets.pop()
    votes = [[len(words.intersection(theme[2].split())) for theme in THEMES] for words in sets]
    names = dict(zip(*linear_sum_assignment(-np.array(votes))))
    for i, words in enumerate(sets):
        j = names.get(i)
        if j is not None and votes[i][j] >= 3:
            en, es, anchors = THEMES[j]
            examples = [w for w in anchors.split() if w in words]
        else:
            central = representatives(keys, x, labels == i, x.mean(0))
            en = es = central[0]
            examples = central[1:]
            print("Review new region:", central[:8])
        regions.append([en, es, examples[:3]])
    if islets is not None:
        regions.append(["Islets", "Islotes", []])
    titles = []
    for i in range(topics.max() + 1):
        mask = topics == i
        parent = labels[np.flatnonzero(mask)[0]]
        titles.append(representatives(keys, x, mask, x[labels == parent].mean(0))[:2])
    return dict(regions=regions, topics=titles)


def representatives(keys, x, mask, background):
    # Prefer headwords central to this topic but distinctive within its parent.
    subset = x[mask]
    order = np.argsort(-subset @ (subset.mean(0) - background))
    return list(dict.fromkeys(keys[mask][order]))
