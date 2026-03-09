const crypto = require("crypto");
const path = require("path");
const { JsonStore } = require("../utils/store");
const { chunkText, scoreText, topKeywords } = require("../utils/text");

class KnowledgeService {
  constructor({ dataDir }) {
    this.store = new JsonStore(path.join(dataDir, "knowledge.json"), []);
  }

  ingestDocument(document = {}) {
    const normalized = this.normalizeDocument(document);
    this.store.update((current) => [...current, normalized]);
    return normalized;
  }

  normalizeDocument(document) {
    const content = String(document.content || "").trim();
    const chunks = chunkText(content).map((chunkTextValue, index) => ({
      id: crypto.randomUUID(),
      index,
      text: chunkTextValue,
      keywords: topKeywords(chunkTextValue),
    }));

    return {
      id: document.id || crypto.randomUUID(),
      title: String(document.title || "Untitled runbook"),
      source: String(document.source || "manual-upload"),
      tags: Array.isArray(document.tags) ? document.tags.map(String) : [],
      content,
      createdAt: new Date().toISOString(),
      chunks,
    };
  }

  listDocuments() {
    return this.store.read().map((document) => ({
      id: document.id,
      title: document.title,
      source: document.source,
      tags: document.tags,
      createdAt: document.createdAt,
      chunkCount: document.chunks.length,
    }));
  }

  search(query, limit = 5) {
    const results = [];

    for (const document of this.store.read()) {
      for (const chunk of document.chunks) {
        const score = scoreText(query, `${document.title}\n${chunk.text}\n${document.tags.join(" ")}`);
        if (score <= 0) {
          continue;
        }

        results.push({
          score,
          documentId: document.id,
          title: document.title,
          source: document.source,
          tags: document.tags,
          chunkId: chunk.id,
          chunkIndex: chunk.index,
          snippet: chunk.text,
          keywords: chunk.keywords,
        });
      }
    }

    return results.sort((left, right) => right.score - left.score).slice(0, limit);
  }

  seedDemoDocuments() {
    if (this.store.read().length > 0) {
      return [];
    }

    const documents = [
      {
        title: "Checkout database timeout playbook",
        source: "runbook://checkout/db-timeout",
        tags: ["checkout", "database", "incident"],
        content: [
          "Symptoms: checkout-api emits repeated TimeoutError messages while confirming orders and conversion drops suddenly.",
          "Triage: verify database connection saturation, inspect p95 query latency, and compare the failing pods to healthy pods in the same region.",
          "Mitigation: shift traffic away from the unhealthy replica set, increase the checkout write timeout to 5 seconds only as a temporary measure, and drain pods with a stale connection pool.",
          "Follow-up: inspect connection pool churn, add idempotent order confirmation retries, and create an alert on repeated order save failures.",
        ].join("\n\n"),
      },
      {
        title: "JWT issuer mismatch remediation",
        source: "runbook://auth/jwt-issuer",
        tags: ["auth", "identity", "security"],
        content: [
          "Symptoms: auth-service rejects valid sessions after an identity provider migration and logs issuer mismatch errors.",
          "Triage: compare the configured issuer URL with the token issuer in recent requests and validate the JWKS endpoint cache.",
          "Mitigation: roll forward the issuer allow-list, refresh cached signing keys, and monitor login success rate for 15 minutes.",
        ].join("\n\n"),
      },
      {
        title: "Payments upstream 502 checklist",
        source: "runbook://payments/upstream-502",
        tags: ["payments", "retry", "dependency"],
        content: [
          "Symptoms: payment-worker logs repeated retry messages after upstream gateway 502 responses.",
          "Mitigation: reduce concurrency against the payment gateway, verify gateway status pages, and cap retry fanout to prevent queue storms.",
        ].join("\n\n"),
      },
    ];

    return documents.map((document) => this.ingestDocument(document));
  }
}

module.exports = {
  KnowledgeService,
};
