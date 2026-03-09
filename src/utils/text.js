const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "with"
]);

function tokenize(text = "") {
  return Array.from(
    new Set(
      String(text)
        .toLowerCase()
        .replace(/[^a-z0-9\s/_-]/g, " ")
        .split(/\s+/)
        .filter((token) => token && token.length > 2 && !STOP_WORDS.has(token))
    )
  );
}

function normalizeSignatureText(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/\b\d{4}-\d{2}-\d{2}t\d{2}:\d{2}:\d{2}(?:\.\d+)?z?\b/g, "<timestamp>")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "<ip>")
    .replace(/\b[0-9a-f]{8,}\b/gi, "<hex>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, "<uuid>")
    .replace(/\b\d+(?:ms|s|m|h)?\b/g, "<num>")
    .replace(/[A-Z]:\\[^\s]+/g, "<path>")
    .replace(/\/[^\s]+/g, "<path>")
    .replace(/\s+/g, " ")
    .trim();
}

function chunkText(content, maxLength = 700) {
  const paragraphs = String(content)
    .split(/\n{2,}/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return [];
  }

  const chunks = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (!current) {
      current = paragraph;
      continue;
    }

    if (`${current}\n\n${paragraph}`.length <= maxLength) {
      current = `${current}\n\n${paragraph}`;
      continue;
    }

    chunks.push(current);
    current = paragraph;
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.flatMap((chunk) => {
    if (chunk.length <= maxLength) {
      return [chunk];
    }

    const sentences = chunk.split(/(?<=[.!?])\s+/);
    const sliced = [];
    let bucket = "";

    for (const sentence of sentences) {
      if (!bucket) {
        bucket = sentence;
        continue;
      }

      if (`${bucket} ${sentence}`.length <= maxLength) {
        bucket = `${bucket} ${sentence}`;
      } else {
        sliced.push(bucket);
        bucket = sentence;
      }
    }

    if (bucket) {
      sliced.push(bucket);
    }

    return sliced;
  });
}

function scoreText(query, candidate) {
  const queryText = String(query || "").trim().toLowerCase();
  const candidateText = String(candidate || "").trim().toLowerCase();

  if (!queryText || !candidateText) {
    return 0;
  }

  const queryTokens = tokenize(queryText);
  const candidateTokens = tokenize(candidateText);

  if (queryTokens.length === 0 || candidateTokens.length === 0) {
    return 0;
  }

  const candidateSet = new Set(candidateTokens);
  const overlap = queryTokens.filter((token) => candidateSet.has(token)).length;
  const coverage = overlap / queryTokens.length;
  const density = overlap / candidateTokens.length;
  const phraseBoost = candidateText.includes(queryText) ? 0.35 : 0;

  return Number((coverage * 0.75 + density * 0.25 + phraseBoost).toFixed(4));
}

function topKeywords(text, count = 5) {
  return tokenize(text).slice(0, count);
}

module.exports = {
  chunkText,
  normalizeSignatureText,
  scoreText,
  tokenize,
  topKeywords
};
