import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModelV1 } from "ai";

export type LlmProvider = "gemini" | "groq";

export function getLlmProvider(): LlmProvider {
  return process.env.LLM_PROVIDER?.toLowerCase() === "groq" ? "groq" : "gemini";
}

export function getLlmModelInfo(): {
  provider: LlmProvider;
  modelName: string;
  hasKey: boolean;
} {
  const provider = getLlmProvider();
  if (provider === "groq") {
    return {
      provider,
      modelName: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      hasKey: Boolean(
        process.env.GROQ_API_KEY &&
          !process.env.GROQ_API_KEY.startsWith("your-")
      ),
    };
  }
  return {
    provider,
    modelName: process.env.GEMINI_MODEL || "gemini-flash-latest",
    hasKey: Boolean(
      process.env.GEMINI_API_KEY &&
        !process.env.GEMINI_API_KEY.startsWith("your-")
    ),
  };
}

export function createChatModel(): LanguageModelV1 {
  const info = getLlmModelInfo();
  if (!info.hasKey) {
    throw new Error(
      `Missing API key for provider "${info.provider}". Set ${
        info.provider === "groq" ? "GROQ_API_KEY" : "GEMINI_API_KEY"
      } in .env.local.`
    );
  }

  if (info.provider === "groq") {
    const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
    return groq(info.modelName);
  }

  const google = createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });
  return google(info.modelName);
}

// Rough USD per 1M tokens rates for eval cost reporting.
export function estimateTokenCostUsd(
  provider: LlmProvider,
  promptTokens: number,
  completionTokens: number
): number {
  const rates =
    provider === "groq"
      ? { input: 0.59, output: 0.79 }
      : { input: 0.15, output: 0.6 };
  return (
    (promptTokens / 1_000_000) * rates.input +
    (completionTokens / 1_000_000) * rates.output
  );
}
