const crypto = require("crypto");
const { normalizeSignatureText, topKeywords } = require("../utils/text");

class SignatureService {
  constructor({ logService }) {
    this.logService = logService;
  }

  extract(filters = {}) {
    const logs = this.logService.query(filters);
    return this.extractFromLogs(logs);
  }

  extractFromLogs(logs = []) {
    const signatureMap = new Map();

    for (const log of logs) {
      if (!["ERROR", "FATAL", "WARN"].includes(log.level)) {
        continue;
      }

      const fingerprint = this.buildFingerprint(log);

      if (!signatureMap.has(fingerprint)) {
        signatureMap.set(fingerprint, {
          fingerprint,
          signatureId: crypto.createHash("sha1").update(fingerprint).digest("hex").slice(0, 12),
          pattern: normalizeSignatureText(log.message),
          count: 0,
          services: new Set(),
          levels: new Set(),
          firstSeen: log.timestamp,
          lastSeen: log.timestamp,
          exampleMessage: log.message,
          stackPreview: log.stack.split("\n").slice(0, 3).join("\n"),
          keywords: topKeywords(log.message),
          logIds: [],
        });
      }

      const current = signatureMap.get(fingerprint);
      current.count += 1;
      current.services.add(log.service);
      current.levels.add(log.level);
      current.logIds.push(log.id);
      current.firstSeen = current.firstSeen < log.timestamp ? current.firstSeen : log.timestamp;
      current.lastSeen = current.lastSeen > log.timestamp ? current.lastSeen : log.timestamp;
    }

    return Array.from(signatureMap.values())
      .map((signature) => ({
        ...signature,
        services: Array.from(signature.services).sort(),
        levels: Array.from(signature.levels).sort(),
      }))
      .sort((left, right) => {
        if (right.count !== left.count) {
          return right.count - left.count;
        }

        return new Date(right.lastSeen) - new Date(left.lastSeen);
      });
  }

  buildFingerprint(log) {
    const stackLead = String(log.stack || "")
      .split("\n")
      .slice(0, 2)
      .join(" ")
      .trim();

    return `${log.service}|${normalizeSignatureText(log.message)}|${normalizeSignatureText(stackLead)}`;
  }
}

module.exports = {
  SignatureService,
};
