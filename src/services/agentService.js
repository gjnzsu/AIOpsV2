const crypto = require("crypto");
const path = require("path");
const { JsonStore } = require("../utils/store");

class AgentService {
  constructor({ dataDir, logService, signatureService, knowledgeService, llmService }) {
    this.logService = logService;
    this.signatureService = signatureService;
    this.knowledgeService = knowledgeService;
    this.llmService = llmService;
    this.conversationStore = new JsonStore(path.join(dataDir, "conversations.json"), []);
  }

  async chat({ question, conversationId }) {
    const trimmedQuestion = String(question || "").trim();
    if (!trimmedQuestion) {
      throw new Error("Question is required.");
    }

    const conversation = this.loadConversation(conversationId);
    conversation.messages.push({
      role: "user",
      content: trimmedQuestion,
      timestamp: new Date().toISOString(),
    });

    const intent = this.detectIntent(trimmedQuestion);
    const services = this.logService.listServices();
    const detectedService = services.find((service) =>
      trimmedQuestion.toLowerCase().includes(service.toLowerCase())
    );
    const detectedLevel = ["error", "warn", "fatal", "info", "debug"].find((level) =>
      trimmedQuestion.toLowerCase().includes(level)
    );

    const logs = this.logService.query({
      search: trimmedQuestion,
      service: detectedService,
      level: detectedLevel ? detectedLevel.toUpperCase() : undefined,
      limit: 20,
    });
    const fallbackLogs = logs.length > 0 ? logs : this.logService.query({ service: detectedService, limit: 20 });
    const summary = this.logService.getSummary(detectedService ? { service: detectedService } : {});
    const signatures = this.signatureService.extractFromLogs(fallbackLogs).slice(0, 5);
    const knowledge = this.knowledgeService.search(trimmedQuestion, 4);

    const evidence = {
      intent,
      summary,
      logs: fallbackLogs.slice(0, 6),
      signatures,
      knowledge,
    };

    let answer = this.buildDeterministicAnswer(trimmedQuestion, evidence);
    let usedExternalModel = false;

    try {
      const modelAnswer = await this.llmService.summarize({
        question: trimmedQuestion,
        evidence,
        conversation: conversation.messages,
      });

      if (modelAnswer) {
        answer = modelAnswer;
        usedExternalModel = true;
      }
    } catch (error) {
      answer = `${answer}\n\nModel fallback note: ${error.message}.`;
    }

    conversation.messages.push({
      role: "assistant",
      content: answer,
      timestamp: new Date().toISOString(),
    });

    this.saveConversation(conversation);

    return {
      conversationId: conversation.id,
      intent,
      plan: this.buildPlan(intent),
      usedExternalModel,
      answer,
      evidence,
    };
  }

  detectIntent(question) {
    const lower = question.toLowerCase();

    if (/(runbook|how do|how to|knowledge|fix|remediate|playbook)/.test(lower)) {
      return "knowledge";
    }

    if (/(signature|pattern|recurring|cluster|fingerprint)/.test(lower)) {
      return "signature";
    }

    if (/(incident|error|latency|timeout|logs|service|failed|failure)/.test(lower)) {
      return "observability";
    }

    return "hybrid";
  }

  buildPlan(intent) {
    const plans = {
      observability: [
        "Inspect the most relevant recent logs.",
        "Group failures into likely signatures.",
        "Recommend the next operator action.",
      ],
      signature: [
        "Cluster similar failures into normalized signatures.",
        "Quantify repetition and blast radius.",
        "Link the strongest signature to supporting logs and runbooks.",
      ],
      knowledge: [
        "Retrieve matching runbooks and remediation notes.",
        "Cross-check with recent production signals.",
        "Return the most actionable steps first.",
      ],
      hybrid: [
        "Pull both runtime evidence and knowledge matches.",
        "Resolve the strongest hypothesis from the available evidence.",
        "Recommend next diagnostic or mitigation steps.",
      ],
    };

    return plans[intent] || plans.hybrid;
  }

  buildDeterministicAnswer(question, evidence) {
    const lines = [];
    const topSignature = evidence.signatures[0];
    const topKnowledge = evidence.knowledge[0];
    const recentError = evidence.logs.find((log) => ["ERROR", "FATAL"].includes(log.level)) || evidence.logs[0];

    if (topSignature) {
      lines.push(
        `Primary signal: \`${topSignature.pattern}\` in ${topSignature.services.join(", ")} with ${topSignature.count} matching events.`
      );
    } else if (recentError) {
      lines.push(`Primary signal: recent ${recentError.level.toLowerCase()} from \`${recentError.service}\` saying "${recentError.message}".`);
    } else {
      lines.push("Primary signal: there is not enough runtime evidence yet. Ingest more logs or narrow the question to a service or incident.");
    }

    if (recentError) {
      lines.push(
        `Most relevant log: ${recentError.timestamp} from \`${recentError.service}\` in \`${recentError.environment}\` via \`${recentError.source}\`.`
      );
    }

    if (topKnowledge) {
      lines.push(
        `Best knowledge match: \`${topKnowledge.title}\` (${topKnowledge.source}) with score ${topKnowledge.score}.`
      );
    }

    lines.push("Recommended next steps:");

    if (topKnowledge) {
      lines.push(`1. Follow the runbook guidance in \`${topKnowledge.title}\` and validate whether it matches the current incident shape.`);
    } else {
      lines.push("1. Retrieve or ingest a runbook that covers this failure mode so the operator response can be standardized.");
    }

    if (topSignature) {
      lines.push(`2. Triage the signature blast radius across ${topSignature.services.length} service(s) and confirm whether the pattern is still active.`);
    } else {
      lines.push("2. Cluster the latest error logs again after collecting a few more failure samples.");
    }

    lines.push(`3. If the question "${question}" is still open after those checks, ask the chatbot for a service-specific summary.`);

    return lines.join("\n");
  }

  loadConversation(conversationId) {
    const conversations = this.conversationStore.read();
    const existing = conversationId
      ? conversations.find((conversation) => conversation.id === conversationId)
      : null;

    if (existing) {
      return existing;
    }

    return {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      messages: [],
    };
  }

  saveConversation(conversation) {
    this.conversationStore.update((conversations) => {
      const index = conversations.findIndex((entry) => entry.id === conversation.id);
      if (index === -1) {
        return [...conversations, conversation];
      }

      const copy = [...conversations];
      copy[index] = conversation;
      return copy;
    });
  }
}

module.exports = {
  AgentService,
};
