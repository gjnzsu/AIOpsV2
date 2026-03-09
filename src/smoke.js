const fs = require("fs");
const path = require("path");
const { createAppContext } = require("./server");

async function run() {
  const tempDir = path.join(process.cwd(), "data", ".smoke");
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });

  const context = createAppContext({ dataDir: tempDir });
  context.logService.seedDemoLogs();
  context.knowledgeService.seedDemoDocuments();

  const summary = context.logService.getSummary();
  const signatures = context.signatureService.extract();
  const knowledge = context.knowledgeService.search("checkout timeout remediation");
  const chat = await context.agentService.chat({
    question: "What is the main issue in checkout-api and what should I do next?",
  });

  if (summary.totalLogs < 3) {
    throw new Error("Smoke test failed: expected demo logs.");
  }

  if (signatures.length === 0) {
    throw new Error("Smoke test failed: expected signatures.");
  }

  if (knowledge.length === 0) {
    throw new Error("Smoke test failed: expected knowledge retrieval results.");
  }

  if (!chat.answer || !chat.evidence) {
    throw new Error("Smoke test failed: expected chat response.");
  }

  console.log("Smoke test passed.");

  fs.rmSync(tempDir, { recursive: true, force: true });
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
