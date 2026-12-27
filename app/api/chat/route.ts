import { streamText, type CoreMessage } from "ai";
import { NextResponse } from "next/server";
import { getUserFromRequest, toPublicUser } from "@/lib/auth";
import { buildSystemPrompt, type MinimalChatMessage } from "@/lib/genie-guards";
import { createGenieMcpTools } from "@/lib/genie-tools";
import { createChatModel, getLlmModelInfo } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const info = getLlmModelInfo();
  if (!info.hasKey) {
    return NextResponse.json(
      {
        error: `Add your ${
          info.provider === "groq" ? "GROQ_API_KEY" : "GEMINI_API_KEY"
        } to .env.local and restart the dev server to chat with Genie.`,
      },
      { status: 503 }
    );
  }

  let body: { messages?: MinimalChatMessage[] };
  try {
    body = (await req.json()) as { messages?: MinimalChatMessage[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return NextResponse.json({ error: "Messages are required" }, { status: 400 });
  }

  const model = createChatModel();
  const { tools, close } = await createGenieMcpTools(user, messages);

  try {
    const result = streamText({
      model,
      system: buildSystemPrompt(toPublicUser(user)),
      messages: messages as unknown as CoreMessage[],
      tools,
      maxSteps: 6,
      onFinish: async () => {
        await close();
      },
    });

    return result.toDataStreamResponse({
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : "Chat stream error",
    });
  } catch (err) {
    await close();
    const message = err instanceof Error ? err.message : "Chat failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
