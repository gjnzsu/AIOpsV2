const state = {
  conversationId: null,
};

const demoLogPayload = JSON.stringify(
  [
    {
      timestamp: new Date().toISOString(),
      service: "checkout-api",
      level: "ERROR",
      environment: "prod",
      source: "manual",
      message: "Database timeout after 3100ms while confirming order ORD-104122",
      stack: "TimeoutError: query exceeded deadline\n    at OrderRepository.save (/srv/app/order.js:42)",
      tags: ["incident", "database"],
      attributes: { region: "ap-southeast-1" },
    },
  ],
  null,
  2
);

const demoKnowledge = [
  "Symptoms: checkout-api emits repeated timeout errors during order confirmation.",
  "Triage: inspect database saturation, compare failing pods to healthy ones, and review query latency.",
  "Mitigation: move traffic off unhealthy replicas and temporarily increase write timeout only if queue depth is rising.",
].join("\n\n");

document.getElementById("log-input").value = demoLogPayload;
document.getElementById("knowledge-content").value = demoKnowledge;

document.getElementById("seed-demo").addEventListener("click", async () => {
  const payload = await api("/api/demo/seed", { method: "POST" });
  toast(`Seeded ${payload.seededLogs} logs and ${payload.seededDocuments} documents.`);
  await refreshAll();
});

document.getElementById("log-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const raw = document.getElementById("log-input").value.trim();
  const parsed = JSON.parse(raw);
  const payload = await api("/api/logs/ingest", {
    method: "POST",
    body: JSON.stringify({ logs: parsed }),
  });
  toast(`Ingested ${payload.count} log record(s).`);
  await refreshAll();
});

document.getElementById("knowledge-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const documentPayload = {
    title: document.getElementById("knowledge-title").value.trim(),
    source: document.getElementById("knowledge-source").value.trim(),
    tags: document
      .getElementById("knowledge-tags")
      .value.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    content: document.getElementById("knowledge-content").value.trim(),
  };

  await api("/api/knowledge/documents", {
    method: "POST",
    body: JSON.stringify(documentPayload),
  });

  toast("Knowledge document added.");
  document.getElementById("knowledge-title").value = "";
  document.getElementById("knowledge-source").value = "";
  document.getElementById("knowledge-tags").value = "";
  await refreshKnowledgeInventory();
});

document.getElementById("log-query-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await refreshLogs();
});

document.getElementById("refresh-signatures").addEventListener("click", async () => {
  await refreshSignatures();
});

document.getElementById("knowledge-search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await searchKnowledge();
});

document.getElementById("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.getElementById("chat-input");
  const question = input.value.trim();

  if (!question) {
    return;
  }

  appendChat("user", question);
  input.value = "";

  const response = await api("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      question,
      conversationId: state.conversationId,
    }),
  });

  state.conversationId = response.conversationId;
  appendChat("assistant", response.answer);
});

async function refreshAll() {
  await Promise.all([
    refreshHealth(),
    refreshSummary(),
    refreshLogs(),
    refreshSignatures(),
    refreshKnowledgeInventory(),
  ]);
}

async function refreshHealth() {
  const health = await api("/api/health");
  document.getElementById("health-status").textContent = health.status.toUpperCase();
  document.getElementById("model-status").textContent = health.llmConfigured ? "Configured" : "Deterministic";
}

async function refreshSummary() {
  const summary = await api("/api/logs/summary");
  const container = document.getElementById("summary-cards");
  const metrics = [
    { label: "Logs", value: summary.totalLogs },
    { label: "Errors", value: summary.byLevel.ERROR || 0 },
    { label: "Warn", value: summary.byLevel.WARN || 0 },
    { label: "Services", value: Object.keys(summary.byService).length },
  ];

  container.innerHTML = metrics
    .map(
      (metric) => `
        <div class="metric">
          <span class="muted">${escapeHtml(metric.label)}</span>
          <span class="metric-value">${escapeHtml(String(metric.value))}</span>
        </div>
      `
    )
    .join("");
}

async function refreshLogs() {
  const search = document.getElementById("log-search").value.trim();
  const service = document.getElementById("log-service").value.trim();
  const level = document.getElementById("log-level").value;
  const query = new URLSearchParams({ limit: "20" });

  if (search) {
    query.set("search", search);
  }

  if (service) {
    query.set("service", service);
  }

  if (level) {
    query.set("level", level);
  }

  const payload = await api(`/api/logs?${query.toString()}`);
  const container = document.getElementById("log-results");
  container.innerHTML = payload.logs.length
    ? payload.logs.map(renderLogCard).join("")
    : `<div class="result-card"><p class="muted">No logs matched the current query.</p></div>`;
}

async function refreshSignatures() {
  const payload = await api("/api/signatures/extract", { method: "POST", body: JSON.stringify({}) });
  const container = document.getElementById("signature-results");
  container.innerHTML = payload.signatures.length
    ? payload.signatures.map(renderSignatureCard).join("")
    : `<div class="result-card"><p class="muted">No signatures yet. Ingest error logs first.</p></div>`;
}

async function refreshKnowledgeInventory() {
  const payload = await api("/api/knowledge/documents");
  document.getElementById("knowledge-count").textContent = `${payload.documents.length} document(s)`;

  if (payload.documents.length > 0 && !document.getElementById("knowledge-search").value.trim()) {
    document.getElementById("knowledge-results").innerHTML = payload.documents
      .slice(0, 4)
      .map(renderDocumentCard)
      .join("");
  }
}

async function searchKnowledge() {
  const queryValue = document.getElementById("knowledge-search").value.trim();
  if (!queryValue) {
    await refreshKnowledgeInventory();
    return;
  }

  const payload = await api(`/api/knowledge/search?q=${encodeURIComponent(queryValue)}&limit=6`);
  const container = document.getElementById("knowledge-results");
  container.innerHTML = payload.results.length
    ? payload.results.map(renderKnowledgeResultCard).join("")
    : `<div class="result-card"><p class="muted">No knowledge chunks matched that query.</p></div>`;
}

function renderLogCard(log) {
  return `
    <article class="result-card">
      <header>
        <h3>${escapeHtml(log.service)}</h3>
        <span class="badge level-${escapeHtml(log.level.toLowerCase())}">${escapeHtml(log.level)}</span>
      </header>
      <p>${escapeHtml(log.message)}</p>
      <div class="badge-row">
        <span class="badge">${escapeHtml(log.environment)}</span>
        <span class="badge">${escapeHtml(log.source)}</span>
        <span class="badge">${escapeHtml(new Date(log.timestamp).toLocaleString())}</span>
      </div>
    </article>
  `;
}

function renderSignatureCard(signature) {
  return `
    <article class="result-card">
      <header>
        <h3>${escapeHtml(signature.pattern)}</h3>
        <span class="badge">${escapeHtml(String(signature.count))} events</span>
      </header>
      <p>${escapeHtml(signature.exampleMessage)}</p>
      <div class="badge-row">
        ${signature.services.map((service) => `<span class="badge">${escapeHtml(service)}</span>`).join("")}
        <span class="badge">Last seen ${escapeHtml(new Date(signature.lastSeen).toLocaleTimeString())}</span>
      </div>
    </article>
  `;
}

function renderKnowledgeResultCard(result) {
  return `
    <article class="result-card">
      <header>
        <h3>${escapeHtml(result.title)}</h3>
        <span class="badge">score ${escapeHtml(String(result.score))}</span>
      </header>
      <p>${escapeHtml(result.snippet)}</p>
      <div class="badge-row">
        <span class="badge">${escapeHtml(result.source)}</span>
        ${result.tags.map((tag) => `<span class="badge">${escapeHtml(tag)}</span>`).join("")}
      </div>
    </article>
  `;
}

function renderDocumentCard(documentRecord) {
  return `
    <article class="result-card">
      <header>
        <h3>${escapeHtml(documentRecord.title)}</h3>
        <span class="badge">${escapeHtml(String(documentRecord.chunkCount))} chunks</span>
      </header>
      <p class="muted">${escapeHtml(documentRecord.source)}</p>
      <div class="badge-row">
        ${documentRecord.tags.map((tag) => `<span class="badge">${escapeHtml(tag)}</span>`).join("")}
      </div>
    </article>
  `;
}

function appendChat(role, content) {
  const feed = document.getElementById("chat-feed");
  const entry = document.createElement("div");
  entry.className = `chat-message ${role}`;
  entry.textContent = content;
  feed.appendChild(entry);
  feed.scrollTop = feed.scrollHeight;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

function toast(message) {
  const element = document.getElementById("toast");
  element.textContent = message;
  element.classList.remove("hidden");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => {
    element.classList.add("hidden");
  }, 2600);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

appendChat(
  "assistant",
  "Ask for an incident summary, recurring signatures, or a runbook-backed remediation path."
);

refreshAll().catch((error) => {
  toast(error.message);
});
