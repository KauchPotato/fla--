import { buildSystemPrompt } from "~/lib/aiPrompt";

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export async function POST(event: { request: Request }) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: "GROQ_API_KEY not configured" },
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
  const model = body.smartModel ? "openai/gpt-oss-120b" : "allam-2-7b";

  if (userMessages.length === 0) {
    return Response.json({ error: "No messages provided" }, { status: 400 });
  }

  const systemPrompt = buildSystemPrompt(editorContent);

  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      ...userMessages.slice(-6),
    ],
    temperature: 0.7,
    max_tokens: body.smartModel ? 4096 : 2048,
  };

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return Response.json(
        { error: `Groq API error: ${response.status}`, details: errorText },
        { status: 502 },
      );
    }

    const data = await response.json();
    const assistantMessage = data.choices?.[0]?.message?.content ?? "";

    return Response.json({ content: assistantMessage });
  } catch (err) {
    return Response.json(
      { error: "Failed to reach Groq API", details: String(err) },
      { status: 502 },
    );
  }
}
