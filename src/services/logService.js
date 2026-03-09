const crypto = require("crypto");
const path = require("path");
const { JsonStore } = require("../utils/store");
const { scoreText } = require("../utils/text");

const LEVELS = ["DEBUG", "INFO", "WARN", "ERROR", "FATAL"];

class LogService {
  constructor({ dataDir }) {
    this.store = new JsonStore(path.join(dataDir, "logs.json"), []);
  }

  ingest(rawLogs) {
    const logs = Array.isArray(rawLogs) ? rawLogs : [rawLogs];
    const normalizedLogs = logs.map((entry) => this.normalizeLog(entry));

    this.store.update((current) => [...current, ...normalizedLogs]);
    return normalizedLogs;
  }

  normalizeLog(entry = {}) {
    const timestamp = entry.timestamp ? new Date(entry.timestamp) : new Date();
    const level = String(entry.level || "INFO").toUpperCase();

    return {
      id: entry.id || crypto.randomUUID(),
      timestamp: Number.isNaN(timestamp.getTime()) ? new Date().toISOString() : timestamp.toISOString(),
      service: String(entry.service || "unknown-service"),
      level: LEVELS.includes(level) ? level : "INFO",
      environment: String(entry.environment || "prod"),
      source: String(entry.source || "manual-ingest"),
      message: String(entry.message || "").trim(),
      stack: String(entry.stack || "").trim(),
      tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
      attributes: entry.attributes && typeof entry.attributes === "object" ? entry.attributes : {},
    };
  }

  query(filters = {}) {
    const { search = "", level, service, environment, from, to, limit } = filters;

    const fromTime = from ? new Date(from).getTime() : null;
    const toTime = to ? new Date(to).getTime() : null;

    let results = this.store.read().filter((log) => {
      const timestamp = new Date(log.timestamp).getTime();

      if (level && String(log.level).toUpperCase() !== String(level).toUpperCase()) {
        return false;
      }

      if (service && !String(log.service).toLowerCase().includes(String(service).toLowerCase())) {
        return false;
      }

      if (environment && String(log.environment).toLowerCase() !== String(environment).toLowerCase()) {
        return false;
      }

      if (fromTime && timestamp < fromTime) {
        return false;
      }

      if (toTime && timestamp > toTime) {
        return false;
      }

      if (search) {
        const haystack = [
          log.service,
          log.level,
          log.message,
          log.stack,
          log.source,
          JSON.stringify(log.attributes),
          log.tags.join(" "),
        ].join(" ");

        return scoreText(search, haystack) > 0;
      }

      return true;
    });

    results.sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp));

    if (typeof limit === "number" && limit > 0) {
      results = results.slice(0, limit);
    }

    return results;
  }

  getSummary(filters = {}) {
    const logs = this.query(filters);
    const byLevel = {};
    const byService = {};

    for (const log of logs) {
      byLevel[log.level] = (byLevel[log.level] || 0) + 1;
      byService[log.service] = (byService[log.service] || 0) + 1;
    }

    return {
      totalLogs: logs.length,
      byLevel,
      byService,
      recentErrors: logs.filter((log) => ["ERROR", "FATAL"].includes(log.level)).slice(0, 8),
    };
  }

  listServices() {
    return Array.from(new Set(this.store.read().map((log) => log.service))).sort();
  }

  seedDemoLogs() {
    if (this.store.read().length > 0) {
      return [];
    }

    const now = Date.now();
    const demoLogs = [
      {
        timestamp: new Date(now - 4 * 60 * 1000).toISOString(),
        service: "checkout-api",
        level: "ERROR",
        environment: "prod",
        source: "kubernetes",
        message: "Database timeout after 3200ms while confirming order ORD-103942",
        stack: "TimeoutError: query exceeded deadline\n    at OrderRepository.save (/srv/app/order.js:42)\n    at CheckoutHandler.confirm (/srv/app/checkout.js:91)",
        tags: ["incident", "database"],
        attributes: { region: "ap-southeast-1", pod: "checkout-86bc8f5f48-xj4z2" },
      },
      {
        timestamp: new Date(now - 6 * 60 * 1000).toISOString(),
        service: "checkout-api",
        level: "ERROR",
        environment: "prod",
        source: "kubernetes",
        message: "Database timeout after 2950ms while confirming order ORD-103941",
        stack: "TimeoutError: query exceeded deadline\n    at OrderRepository.save (/srv/app/order.js:42)\n    at CheckoutHandler.confirm (/srv/app/checkout.js:91)",
        tags: ["incident", "database"],
        attributes: { region: "ap-southeast-1", pod: "checkout-86bc8f5f48-pbm91" },
      },
      {
        timestamp: new Date(now - 7 * 60 * 1000).toISOString(),
        service: "payment-worker",
        level: "WARN",
        environment: "prod",
        source: "worker",
        message: "Retrying Stripe capture due to 502 upstream response for payment pay_192882",
        tags: ["payments", "retry"],
        attributes: { queue: "capture-jobs" },
      },
      {
        timestamp: new Date(now - 11 * 60 * 1000).toISOString(),
        service: "auth-service",
        level: "ERROR",
        environment: "prod",
        source: "kubernetes",
        message: "JWT validation failed for issuer https://login.internal.example.com on request req-9981",
        stack: "AuthError: token issuer mismatch\n    at validateToken (/srv/app/auth.js:17)\n    at middleware (/srv/app/server.js:88)",
        tags: ["auth"],
        attributes: { region: "ap-southeast-1" },
      },
      {
        timestamp: new Date(now - 15 * 60 * 1000).toISOString(),
        service: "recommendation-api",
        level: "INFO",
        environment: "prod",
        source: "kubernetes",
        message: "Model refresh completed successfully in 18s",
        tags: ["ml"],
        attributes: { modelVersion: "2026.03.09.1" },
      },
      {
        timestamp: new Date(now - 17 * 60 * 1000).toISOString(),
        service: "checkout-api",
        level: "ERROR",
        environment: "prod",
        source: "kubernetes",
        message: "Database timeout after 3010ms while confirming order ORD-103937",
        stack: "TimeoutError: query exceeded deadline\n    at OrderRepository.save (/srv/app/order.js:42)\n    at CheckoutHandler.confirm (/srv/app/checkout.js:91)",
        tags: ["incident", "database"],
        attributes: { region: "ap-southeast-1", pod: "checkout-86bc8f5f48-jd2n8" },
      },
    ];

    return this.ingest(demoLogs);
  }
}

module.exports = {
  LogService,
};
