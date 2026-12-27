# Lexicon Atlas

Eleventy reads the generated `lexicon/atlas.json` at build time. Keep this file with
the site if you want semantic placement on another machine. Neither Python nor
model downloads are part of an ordinary site build.

## Refresh after adding words

From the project root, run `npm run lexicon:atlas`. It selects the local
`.lexicon-env` if present and otherwise uses Python on PATH. The cached model
and vectors live in `.lexicon-cache`. Only new or edited word/definition pairs
need inference. Every run fits UMAP on the entire collection, so positions
can move after edits. Rebuild Eleventy or leave its dev server watching.

Until the next refresh, unrecognized entries remain searchable but have no map point or related links. Content IDs prevent edits or reordering from
assigning a different word's coordinates. Deleted targets drop out of links.

## First setup on another Windows PC

Use Python 3.10 or 3.11 and install the project's npm dependencies. In PowerShell:

```powershell
python -m venv .lexicon-env
.\.lexicon-env\Scripts\python.exe -m pip install --upgrade pip
# For GPU inference, install the appropriate CUDA build of PyTorch here first.
.\.lexicon-env\Scripts\python.exe -m pip install -r tools/lexicon/requirements.txt
npm run lexicon:atlas -- --download
```

The initial setup downloads dependencies and a pinned multilingual MiniLM model
from Hugging Face. Collection text stays local. Later runs work offline.
Use `-- --device cpu` or `-- --device cuda --batch-size 32` to override automatic
device selection. The CUDA setting applies to embedding inference. UMAP runs on CPU.

## Interpretation

The Node exporter reads the Markdown front matter under src/word-curations.
Each sense has a stable ID based on its spelling and definition. Two separate
MiniLM passes encode the definition alone and the headword plus definition.
An empty definition falls back to the spelling. Date, author and source are
excluded. The two normalized 384-dimensional vectors are concatenated after
scaling by sqrt(.8) and sqrt(.2). Their dot product weights the definition-only
score at 80%. These weights are a design choice.

For the card, take at most five suggestions from the 15 closest distinct other
headwords. A suggestion needs cosine similarity of at least .55 and reciprocal
top-15 membership (allowing pooled glosses), or .65 without reciprocity.
Two unclassified senses require reciprocal evidence and at least .46. This
lower cutoff allows sparse pairs but may include noise. Mutual top suggestions
rank each other first after filtering. These are heuristics, not probabilities.
Language labels come from the site's detector and are approximate. Related
words can be opposites or share context. They are not guaranteed translations.

UMAP uses exact precomputed cosine distances and a fixed seed. This requires
quadratic memory (about 75 MiB for the current distance matrix alone).
Coordinates are centered, uniformly scaled and bounded at the outer fringe.
Exact repeat encounters receive a small visual offset in the renderer.

## How the 2D Atlas groups words

Install the updated requirements (including NetworkX) before refreshing an
older environment. No Python packages are needed for the static website.

1. For each spelling, use average-linkage clustering at cosine distance
   0.25 to pool votes from similar glosses. This heuristic can group related
   senses. Every gloss retains its own embedding, links and encounter history.
2. Each gloss votes for 15 distinct other words. Both directions contribute
   max(.01, cosine - .4)^2 / (rank + 2)^.75. Run Louvain at resolution 1.1,
   subdividing communities over 7% of all senses at resolution .4.
3. Set aside senses with fewer than three of their 15 neighbors in the initial
   community. Their reciprocal links form connected components in Islets.
   Each component has its own outline. The positions of these outlines within
   Islets are arbitrary. Islets have no thematic affinity in the packing step.
   Recount support once after removal. If four or more neighbors belong to
   another named region, the card links to the strongest such alternative
   when there is also a visible suggested word in that region.
   Run Louvain within each named region at resolution 1.4 for neighborhoods.
   Use two representative words per neighborhood, ranked by similarity to
   its mean vector after subtracting the regional mean.
4. Assign editorial English and Spanish names using maximum overlap with
   reference words in semantic.py. At least three anchors must match.
   Otherwise use a representative headword and print a review message.
   Reference words never affect clustering. Check names after data changes.
5. Fit UMAP separately within each named region and draw smoothed density
   contours. Scale each outer contour's filled area in proportion to its
   sense count. Pack centers with a separation penalty and weighted springs.
   Affinity counts links across a pair of regions in both directions divided
   by the geometric mean of their sense counts. The optimizer emphasizes
   strong links. Orientation, spacing and contour smoothing are design
   choices. Map distances are approximate. The map keeps positions
   fixed while filtering by source or date. Neighborhood labels describe
   the whole collection even when a filter hides some members.

## Reading the Atlas layers

- Local agreement counts how many of the 15 nearest distinct other headwords
  share the selected sense's region across the full corpus. This describes
  neighborhood consistency without estimating a probability of correctness.
- Encounters, recorded source strings and earliest years summarize visible
  entries per headword. Regional means weight each headword once in that
  region. Languages measures the share of visible headwords marked Spanish.
- Bridges ranks visible cross-region links with the affinity formula above.
  The overview draws the top 14 and hover shows up to four per region.
  The list groups reciprocal links by word pair.
- Contrasts are editorial examples in lexicon/contrasts.json. Each entry
  references a specific word and definition by stable sense ID. Selecting a
  side does not infer dictionary antonymy for every combination. The model's
  related meanings are a separate signal. Review changed definitions when
  regenerating the collection because unmatched IDs drop out of the view.

## Evaluation

Run the local probe after building the Atlas.

    .\.lexicon-env\Scripts\python.exe -B tools/lexicon/evaluate.py

The probe counts senses that retrieve another headword on the same reviewed
side of a contrast. This is a small diagnostic set, with repeated spellings.
It is insufficient to measure overall semantic accuracy. The experiment
uses both local embedding caches. The previous same-neighbor comparison is
only suitable for older atlases using identical unfiltered top-five lists.

## Historical baseline before definition blending

December 2026 comparison across 4,430 distinct glosses, equally weighted:

| Method | Same-region share of top five |
| --- | ---: |
| Previous 2D UMAP + 16-way K-means | 62.10% |
| 384D K-means, 16 groups | 53.44% |
| 384D Ward linkage, 16 groups | 58.60% |
| 32D PCA + K-means, 16 groups | 52.76% |
| 32D PCA + Ward, 16 groups | 55.03% |
| Rank-weighted Louvain, 16 resulting groups | 68.69% |

K-means and Ward used the normalized means of pooled glosses. HDBSCAN
(min_cluster_size=20, min_samples=5) left 4,376 glosses unassigned in
384D and 3,679 unassigned after 32D PCA. This was unsuitable for a map
that should place every word. These are comparisons of specific settings.

The share for ranks 16–25 rose from 35.60% to 38.58%. These ranks are
outside each gloss's direct votes but can still participate in reciprocal
edges. Neither measure estimates human semantic accuracy. The number of
glosses sharing a region with none of their five links fell from 159 to 49.
Adjusted for region sizes, top-five retention rose from 59.53% to 66.26%.
