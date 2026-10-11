import { buildSystemPrompt } from "~/lib/aiPrompt";

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

const GROQ_CREDIT_LIMIT = 8000;
const WINDOW_MS = 60_000;
const creditLog = new Map<string, { timestamp: number; credits: number }[]>();

function cleanupOldCredits(key: string, now: number) {
  const entries = creditLog.get(key) || [];
  const valid = entries.filter((e) => now - e.timestamp < WINDOW_MS);
  creditLog.set(key, valid);
  return valid;
}

function getCreditsUsed(entries: { timestamp: number; credits: number }[]) {
  return entries.reduce((sum, e) => sum + e.credits, 0);
}

async function waitForCredits(key: string, estimatedCredits: number): Promise<boolean> {
  const now = Date.now();
  const entries = cleanupOldCredits(key, now);
  const usedCredits = getCreditsUsed(entries);

  if (usedCredits + estimatedCredits > GROQ_CREDIT_LIMIT) {
    const oldest = entries[0];
    const waitTime = WINDOW_MS - (now - oldest.timestamp) + 100;
    console.log(`[RATE LIMIT] Waiting ${waitTime}ms - used: ${usedCredits}, estimated: ${estimatedCredits}, limit: ${GROQ_CREDIT_LIMIT}`);
    await new Promise((resolve) => setTimeout(resolve, waitTime));
    return true;
  }
  return false;
}

function recordCredits(key: string, credits: number) {
  const now = Date.now();
  const entries = cleanupOldCredits(key, now);
  entries.push({ timestamp: now, credits });
  creditLog.set(key, entries);
}

export async function POST(event: { request: Request }) {
  const userKey = event.request.headers.get("x-groq-key");
  const apiKey = userKey || process.env.GROQ_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "No Groq API key provided. Set your key in the chat panel or configure GROQ_API_KEY on the server." },
      { status: 500 },
    );
  }

  let body: { messages?: ChatMessage[]; editorContent?: string; smartModel?: boolean };
  try {
    body = await event.request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const userMessages = body.messages ?? [];
  const editorContent = body.editorContent ?? "";
  const model = body.smartModel ? "qwen/qwen3.8-27b" : "openai/gpt-oss-20b";

  if (userMessages.length === 0) {
    return Response.json({ error: "No messages provided" }, { status: 400 });
  }

  const systemPrompt = buildSystemPrompt(editorContent);

  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      ...userMessages.slice(-3),
    ],
    temperature: 0.7,
    max_tokens: body.smartModel ? 4096 : 2048,
  };

  const estimatedTokens = systemPrompt.length + userMessages.slice(-6).reduce((sum, msg) => sum + msg.content.length, 0);
  const estimatedCredits = Math.ceil(estimatedTokens / 4) + payload.max_tokens;

  try {
    const wasRateLimited = await waitForCredits(apiKey, estimatedCredits);

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const errorText = errorData ? JSON.stringify(errorData) : await response.text();

      if (response.status === 429) {
        const errorMessage = errorData?.error?.message || "";
        console.log(`[RATE LIMIT] Groq 429 response: ${errorMessage}`);
        if (errorMessage.toLowerCase().includes("daily") || errorMessage.toLowerCase().includes("quota")) {
          return Response.json(
            {
              error: "Daily credit limit exceeded",
              details: "Your Groq API key has reached its daily credit limit. Please try again tomorrow or use a different API key.",
            },
            { status: 429 },
          );
        }
        return Response.json(
          {
            error: "Rate limit exceeded",
            details: "Too many requests. Please wait a moment before trying again.",
          },
          { status: 429 },
        );
      }

      return Response.json(
        { error: `Groq API error: ${response.status}`, details: errorText },
        { status: 502 },
      );
    }

    const data = await response.json();
    const assistantMessage = data.choices?.[0]?.message?.content ?? "";
    const actualCredits = data.usage?.total_tokens || estimatedCredits;
    recordCredits(apiKey, actualCredits);

    return Response.json({ content: assistantMessage, rateLimited: wasRateLimited });
  } catch (err) {
    return Response.json(
      { error: "Failed to reach Groq API", details: String(err) },
      { status: 502 },
    );
  }
}
