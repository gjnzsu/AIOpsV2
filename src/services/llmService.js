class LlmService {
  constructor(config = {}) {
    this.baseUrl = config.baseUrl || "";
    this.apiKey = config.apiKey || "";
    this.model = config.model || "";
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.apiKey && this.model);
  }

  async summarize({ question, evidence, conversation }) {
    if (!this.isConfigured()) {
      return null;
    }

    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You are an AIOps incident analyst. Use only the provided evidence. If evidence is weak, say so directly and suggest the next diagnostic step.",
          },
          ...conversation.slice(-6).map((message) => ({
            role: message.role,
            content: message.content,
          })),
          {
            role: "user",
            content: `Question:\n${question}\n\nEvidence:\n${JSON.stringify(evidence, null, 2)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM request failed with status ${response.status}`);
    }

    const payload = await response.json();
    return payload.choices?.[0]?.message?.content || null;
  }
}

module.exports = {
  LlmService,
};
