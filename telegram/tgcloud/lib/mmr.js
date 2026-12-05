/**
 * Maximal marginal relevance selection. No `sdk` import, so it is testable locally.
 * @module mmr
 */

/**
 * Cosine similarity of two vectors of equal length.
 *
 * @param {number[]} a - First vector.
 * @param {number[]} b - Second vector.
 * @returns {number} Similarity, or 0 if either vector is all zeros.
 */
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

/**
 * Pick candidates that are relevant to the query and different from each other.
 *
 * @param {number[]} queryVector - Embedding of the search text.
 * @param {{values: number[]}[]} candidates - Matches returned by Pinecone.
 * @param {number} k - How many to select.
 * @param {number} lambda - 1 favours relevance, 0 favours variety.
 * @returns {{values: number[]}[]} Selected candidates, in selection order.
 */
export function mmr(queryVector, candidates, k, lambda) {
  const left = candidates.map((c) => ({ c, relevance: cosine(queryVector, c.values) }));
  const picked = [];
  while (picked.length < k && left.length) {
    let best = 0, bestScore = -Infinity;
    left.forEach(({ c, relevance }, i) => {
      // The first pick is purely the most relevant.
      const score = picked.length
        ? lambda * relevance - (1 - lambda) * Math.max(...picked.map((p) => cosine(c.values, p.values)))
        : relevance;
      if (score > bestScore) { best = i; bestScore = score; }
    });
    picked.push(left.splice(best, 1)[0].c);
  }
  return picked;
}
