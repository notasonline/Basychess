import { Chess } from "chess.js";
import {
  AppLanguage,
  BoardArrow,
  BoardCircle,
  CoachAiSettings,
  CoachBoardVisuals,
  CoachChatMessage,
  CoachPositionDossier,
  getCoachPersona,
  parseAndStripBoardMarks,
  simulatePvMovie,
  validateCoachVisuals,
  verifyCoachResponseFacts,
} from "@basychess/shared";
import {
  COACH_TOOL_SPECS,
  CoachToolExecutionTracker,
  StockfishProbeFn,
  executeCoachTool,
} from "./coachTools.js";

export interface OllamaModelInfo {
  name: string;
  sizeBytes: number;
  modifiedAt?: string;
}

export interface OllamaPullJob {
  jobId: string;
  model: string;
  status: string;
  percent: number;
  completedBytes: number;
  totalBytes: number;
  done: boolean;
  error?: string;
}

export interface GroundedCoachResponse {
  text: string;
  visuals: CoachBoardVisuals;
  toolsUsed: string[];
  factChecked: boolean;
  factCorrected: boolean;
  provider: string;
  model: string;
}

const pullJobs = new Map<string, OllamaPullJob>();

function normalizeBaseUrl(url: string | undefined, fallback: string): string {
  const clean = (url || fallback).trim().replace(/\/+$/, "");
  return clean || fallback;
}

function buildSystemPrompt(lang: AppLanguage, personaId?: string, enableTools = true): string {
  const persona = getCoachPersona(personaId);
  if (lang === "en") {
    return [
      `${persona.aiPersonaPromptEn} You are coaching inside the BasyChess desktop app.`,
      "STRICT ANTI-HALLUCINATION PROTOCOL (ZERO TOLERANCE):",
      "1. You CANNOT reliably visualize chess geometry or multi-move variations in your head. Rely STRICTLY on the verified Board X-Ray, Pre-Simulated Line Movies, Stockfish evaluations, and Tool Outputs.",
      "2. NEVER mention any piece on a square, pin, fork, capture, or move that is NOT explicitly confirmed in the dossier or returned by your tools.",
      enableTools
        ? "3. When the student asks about any hypothetical move, sequence, or idea NOT already simulated in the dossier, ALWAYS call `simular_sequencia`, `avaliar_lance_alternativo`, `avaliar_posicao_stockfish`, or `raio_x_posicao` FIRST before answering."
        : "3. If a detail is not confirmed in the dossier, do NOT guess — stick strictly to the verified facts.",
      "4. Be concise, complete, and genuinely instructive (typically 2 short paragraphs, ~90-180 words). Always finish every sentence cleanly. Explain WHY the move works or fails strategically and tactically, and state the concrete plan.",
      "5. Speak as a supportive coach sitting beside the student (say 'White's queen on f3' or 'Black's rook', never 'my queen' as if you were the opponent). You may bold key moves with **move**.",
      "6. OPTIONAL BOARD ARROWS: At the very end of your reply on its own line, you may add up to 3 visual board highlights using valid squares a1-h8 in this exact format: `[BOARD: arrow e4f6 green, circle f7 red]` (green = best move/plan, red = threat/refutation, yellow = tactic/pin, blue = key square). Only draw squares explicitly confirmed in the facts.",
    ].join("\n");
  }
  return [
    `${persona.aiPersonaPromptPt} Você atua dentro do aplicativo BasyChess.`,
    "PROTOCOLO RÍGIDO ANTI-ALUCINAÇÃO (TOLERÂNCIA ZERO):",
    "1. Você NÃO consegue visualizar geometria de tabuleiro nem variantes longas de cabeça com precisão. Baseie-se ESTRITAMENTE no Raio-X do Tabuleiro, nos Filmes Pré-Simulados das Linhas, nas avaliações do Stockfish e nos retornos das Ferramentas.",
    "2. É PROIBIDO afirmar qualquer peça em uma casa, cravada, garfo, captura ou lance que NÃO esteja explicitamente confirmado no dossiê ou retornado pelas ferramentas.",
    enableTools
      ? "3. Sempre que o aluno perguntar sobre qualquer lance alternativo, sequência hipotética ou ideia que NÃO esteja simulada no dossiê, CHAME PRIMEIRO `simular_sequencia`, `avaliar_lance_alternativo`, `avaliar_posicao_stockfish` ou `raio_x_posicao` antes de responder."
      : "3. Se um detalhe não estiver confirmado no dossiê, NÃO invente nem suponha — atenha-se estritamente aos fatos verificados.",
    "4. Seja conciso, completo e realmente didático (em geral 2 parágrafos curtos, cerca de 90 a 180 palavras). Conclua todas as frases por completo. Explique O PORQUÊ tático e estratégico do lance (ou erro) e o plano concreto.",
    "5. Fale como um treinador ao lado do aluno observando a partida (diga 'a dama branca em f3' ou 'as Brancas', nunca 'minha dama' como se você fosse o adversário). Use vocabulário autêntico de xadrez em português do Brasil e destaque lances-chave com **lance**.",
    "6. SETAS NO TABULEIRO (OPCIONAL): Na última linha da resposta, você pode incluir até 3 marcações visuais usando casas válidas a1-h8 exatamente neste formato: `[BOARD: arrow e4f6 green, circle f7 red]` (green = melhor lance/plano, red = ameaça/refutação, yellow = tática/cravada, blue = casa-chave). Só aponte casas 100% confirmadas nos fatos.",
  ].join("\n");
}

function formatDossierPromptBlock(dossier: CoachPositionDossier, lang: AppLanguage): string {
  const isEn = lang === "en";
  const sideLabel =
    dossier.sideToMoveBefore === "w"
      ? isEn
        ? "White"
        : "Brancas"
      : isEn
        ? "Black"
        : "Pretas";

  const lines: string[] = [
    isEn ? "=== VERIFIED STOCKFISH & CHESS.JS DOSSIER ===" : "=== DOSSIÊ VERIFICADO (STOCKFISH + CHESS.JS) ===",
    `FEN (antes/before): ${dossier.fenBefore}`,
    `FEN (depois/after): ${dossier.fenAfter}`,
    isEn
      ? `Move played: ${dossier.moveNumber}${dossier.sideToMoveBefore === "w" ? "." : "..."} ${dossier.playedSan} (${sideLabel})`
      : `Lance jogado: ${dossier.moveNumber}${dossier.sideToMoveBefore === "w" ? "." : "..."} ${dossier.playedSan} (${sideLabel})`,
    isEn
      ? `Classification: ${dossier.classification || "analyzed"} | Accuracy: ${dossier.accuracy !== undefined ? `${dossier.accuracy.toFixed(1)}%` : "N/A"} | Phase: ${dossier.phase}`
      : `Classificação: ${dossier.classification || "analisado"} | Precisão: ${dossier.accuracy !== undefined ? `${dossier.accuracy.toFixed(1)}%` : "N/A"} | Fase: ${dossier.phase}`,
    isEn
      ? `Stockfish eval: before ${dossier.evalBeforeText} -> after ${dossier.evalAfterText}`
      : `Avaliação Stockfish: antes ${dossier.evalBeforeText} -> depois ${dossier.evalAfterText}`,
  ];

  if (dossier.opening) {
    lines.push(`${isEn ? "Opening" : "Abertura"}: ${dossier.opening}`);
  }
  lines.push(`${isEn ? "Material" : "Material"}: ${dossier.materialSummary}`);
  lines.push(`${isEn ? "Exact piece map (after move)" : "Mapa exato das peças (após o lance)"}: ${dossier.pieceMapSummary}`);

  // Layer 2: Board X-Ray & Null-Move threats
  if (dossier.boardXRay && dossier.boardXRay.length > 0) {
    lines.push(isEn ? "\n--- BOARD X-RAY (GEOMETRICALLY VERIFIED) ---" : "\n--- RAIO-X DO TABULEIRO (VERIFICADO GEOMETRICAMENTE) ---");
    for (const x of dossier.boardXRay) lines.push(`• ${x}`);
  }
  if (dossier.immediateThreats && dossier.immediateThreats.length > 0) {
    lines.push(isEn ? "--- IMMEDIATE THREATS (IF IGNORED) ---" : "--- AMEAÇAS IMEDIATAS (SE IGNORADAS) ---");
    for (const th of dossier.immediateThreats) lines.push(`• ${th}`);
  }

  // Layer 1: Pre-Simulated PV Movies (Best line + Refutation)
  if (dossier.bestMoveSan) {
    lines.push(`\n${isEn ? "Best engine move" : "Melhor lance da engine"}: ${dossier.bestMoveSan}`);
  }
  if (dossier.bestLineMovie && dossier.bestLineMovie.length > 0) {
    lines.push(isEn ? "--- PRE-SIMULATED BEST LINE MOVIE ---" : "--- FILME PRÉ-SIMULADO DA MELHOR LINHA ---");
    for (const step of dossier.bestLineMovie) lines.push(`  ${step}`);
  } else if (dossier.bestLineText) {
    lines.push(`${isEn ? "Best continuation (PV)" : "Melhor continuação (PV)"}: ${dossier.bestLineText}`);
  }

  if (dossier.refutationMovie && dossier.refutationMovie.length > 0) {
    lines.push(isEn ? "--- PRE-SIMULATED OPPONENT REPLY / REFUTATION MOVIE ---" : "--- FILME PRÉ-SIMULADO DA RESPOSTA / REFUTAÇÃO ---");
    for (const step of dossier.refutationMovie) lines.push(`  ${step}`);
  } else if (dossier.refutationLineText) {
    lines.push(`${isEn ? "Opponent's best reply / refutation" : "Melhor resposta / refutação do adversário"}: ${dossier.refutationLineText}`);
  }

  if (dossier.detectedTactics.length > 0) {
    lines.push(`\n${isEn ? "Verified tactical motifs" : "Temas táticos verificados"}: ${dossier.detectedTactics.join(", ")}`);
  }
  if (dossier.detectedPositional.length > 0) {
    lines.push(`${isEn ? "Verified positional notes" : "Notas posicionais verificadas"}: ${dossier.detectedPositional.join(" | ")}`);
  }
  if (dossier.sequenceNarrative) {
    lines.push(`${isEn ? "Verified sequence outcome" : "Resultado verificado da sequência"}: ${dossier.sequenceNarrative}`);
  }
  lines.push(
    `${isEn ? "Base factual summary" : "Resumo factual base"}: ${dossier.offlineHeadline} — ${dossier.offlineSummary}${dossier.offlineDetail ? ` ${dossier.offlineDetail}` : ""}`
  );

  return lines.join("\n");
}

interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const LOW_TEMP = 0.18;

/**
 * Multi-provider LLM runner with native Tool Calling loop (Layer 5) + automatic fallback when a local model
 * does not support tools.
 */
async function callProviderLlm(
  config: CoachAiSettings,
  messages: LlmMessage[],
  options: {
    maxTokens?: number;
    temperature?: number;
    enableTools?: boolean;
    lang?: AppLanguage;
    tracker?: CoachToolExecutionTracker;
    probeStockfish?: StockfishProbeFn;
  } = {}
): Promise<string> {
  const provider = config.provider;
  const apiKey = (config.apiKey || "").trim();
  const model = (config.model || "").trim();
  const maxTokens = options.maxTokens ?? 1200;
  const temperature = options.temperature ?? LOW_TEMP;
  const enableTools = Boolean(options.enableTools);
  const lang = options.lang || "pt";
  const tracker: CoachToolExecutionTracker = options.tracker || {
    toolsCalled: [],
    visitedFens: [],
    allowedSans: [],
  };

  if (provider === "offline") {
    throw new Error("Modo offline selecionado. Configure um provedor de IA ou Ollama local.");
  }

  const MAX_TOOL_ROUNDS = 3;

  // === 1. GOOGLE GEMINI NATIVE REST API (with native functionDeclarations / functionCall loop) ===
  if (provider === "gemini") {
    if (!apiKey) throw new Error("Informe sua chave API do Google Gemini.");
    const targetModel = (model || "gemini-3.5-flash-lite").replace(/^models\//, "");
    const systemMsg = messages.find((m) => m.role === "system")?.content || "";
    const contents: any[] = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const safeMaxTokens = Math.max(maxTokens, 4096);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiTools = enableTools
      ? [
          {
            functionDeclarations: COACH_TOOL_SPECS.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            })),
          },
        ]
      : undefined;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const useToolsThisRound = Boolean(geminiTools && round < MAX_TOOL_ROUNDS);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg }] } } : {}),
          contents,
          ...(useToolsThisRound ? { tools: geminiTools } : {}),
          generationConfig: {
            temperature,
            maxOutputTokens: safeMaxTokens,
          },
        }),
        signal: AbortSignal.timeout(45000),
      });

      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const rawErr = data?.error?.message || `Gemini HTTP ${res.status}`;
        if (useToolsThisRound && /tool|function|declaration/i.test(rawErr)) {
          // Graceful fallback without tools if a specific Gemini variant rejects functionDeclarations
          return callProviderLlm(config, messages, { ...options, enableTools: false });
        }
        if (res.status === 404 || /not found|deprecated|no longer available/i.test(rawErr)) {
          throw new Error(
            `Modelo "${targetModel}" indisponível na sua conta Gemini (${rawErr}). Clique em "Buscar modelos da chave" para escolher um modelo ativo.`
          );
        }
        throw new Error(rawErr);
      }

      const candidateContent = data?.candidates?.[0]?.content;
      const parts: any[] = candidateContent?.parts || [];
      const fnCalls = parts.filter((p: any) => p?.functionCall);

      if (fnCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
        // Append model's tool call turn
        contents.push({ role: "model", parts });
        // Execute all requested chess tools locally in milliseconds
        const responseParts: any[] = [];
        for (const fcPart of fnCalls) {
          const fc = fcPart.functionCall;
          const resultStr = await executeCoachTool(
            fc.name,
            fc.args || {},
            lang,
            tracker,
            options.probeStockfish
          );
          let parsedResp: any;
          try {
            parsedResp = JSON.parse(resultStr);
          } catch {
            parsedResp = { result: resultStr };
          }
          responseParts.push({
            functionResponse: {
              name: fc.name,
              response: parsedResp,
            },
          });
        }
        contents.push({ role: "user", parts: responseParts });
        continue;
      }

      const text = parts
        .filter((p: any) => !p?.thought && typeof p?.text === "string")
        .map((p: any) => p.text)
        .join("")
        .trim();
      if (!text) {
        const finish = data?.candidates?.[0]?.finishReason;
        throw new Error(
          `Gemini retornou resposta vazia${finish ? ` (${finish})` : ""}. Tente clicar em "Buscar modelos da chave" e escolher outro modelo Flash.`
        );
      }
      return text;
    }
    throw new Error("Limite de chamadas de ferramentas excedido no Gemini.");
  }

  // === 2. ANTHROPIC CLAUDE MESSAGES API (with native tool_use / tool_result loop) ===
  if (provider === "anthropic") {
    if (!apiKey) throw new Error("Informe sua chave API da Anthropic (Claude).");
    const targetModel = model || "claude-haiku-4-5";
    const systemMsg = messages.find((m) => m.role === "system")?.content || "";
    const chatMsgs: any[] = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));

    const claudeTools = enableTools
      ? COACH_TOOL_SPECS.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters,
        }))
      : undefined;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const useToolsThisRound = Boolean(claudeTools && round < MAX_TOOL_ROUNDS);
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: maxTokens,
          temperature,
          ...(systemMsg ? { system: systemMsg } : {}),
          ...(useToolsThisRound ? { tools: claudeTools } : {}),
          messages: chatMsgs,
        }),
        signal: AbortSignal.timeout(45000),
      });

      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error?.message || `Claude HTTP ${res.status}`);
      }

      const contentBlocks: any[] = Array.isArray(data?.content) ? data.content : [];
      const toolUses = contentBlocks.filter((b: any) => b?.type === "tool_use");

      if (toolUses.length > 0 && round < MAX_TOOL_ROUNDS) {
        chatMsgs.push({ role: "assistant", content: contentBlocks });
        const toolResults: any[] = [];
        for (const tu of toolUses) {
          const resultStr = await executeCoachTool(
            tu.name,
            tu.input || {},
            lang,
            tracker,
            options.probeStockfish
          );
          toolResults.push({
            type: "tool_result",
            tool_use_id: tu.id,
            content: resultStr,
          });
        }
        chatMsgs.push({ role: "user", content: toolResults });
        continue;
      }

      const text = contentBlocks
        .filter((c: any) => c?.type === "text" && typeof c.text === "string")
        .map((c: any) => c.text)
        .join("")
        .trim();
      if (!text) throw new Error("Claude retornou uma resposta vazia.");
      return text;
    }
    throw new Error("Limite de chamadas de ferramentas excedido no Claude.");
  }

  // === 3. LOCAL OLLAMA (/api/chat — with native tools + automatic fallback if model lacks tool support) ===
  if (provider === "ollama") {
    const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:11434");
    const targetModel = model || "qwen2.5:3b";
    const ollamaMsgs: any[] = messages.map((m) => ({ role: m.role, content: m.content }));
    const ollamaTools = enableTools
      ? COACH_TOOL_SPECS.map((t) => ({
          type: "function",
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        }))
      : undefined;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const useToolsThisRound = Boolean(ollamaTools && round < MAX_TOOL_ROUNDS);
      let res: Response;
      try {
        res = await fetch(`${base}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: targetModel,
            stream: false,
            messages: ollamaMsgs,
            ...(useToolsThisRound ? { tools: ollamaTools } : {}),
            options: {
              temperature,
              num_predict: maxTokens,
            },
          }),
          signal: AbortSignal.timeout(90000),
        });
      } catch (err: any) {
        throw new Error(
          `Não foi possível conectar ao Ollama em ${base}. Verifique se o Ollama está aberto (${err?.message || "conexão recusada"}).`
        );
      }

      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = String(data?.error || `Ollama HTTP ${res.status}`);
        if (useToolsThisRound && /does not support tools|tool/i.test(errMsg)) {
          return callProviderLlm(config, messages, { ...options, enableTools: false });
        }
        throw new Error(errMsg);
      }

      const msg = data?.message || {};
      const toolCalls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (toolCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
        ollamaMsgs.push(msg);
        for (const tc of toolCalls) {
          const fnName = tc?.function?.name || "";
          const rawArgs = tc?.function?.arguments;
          const args =
            typeof rawArgs === "string"
              ? (() => { try { return JSON.parse(rawArgs); } catch { return {}; } })()
              : rawArgs || {};
          const resultStr = await executeCoachTool(fnName, args, lang, tracker, options.probeStockfish);
          ollamaMsgs.push({ role: "tool", content: resultStr });
        }
        continue;
      }

      const text = String(msg.content || "").trim();
      if (!text) throw new Error("Ollama retornou resposta vazia.");
      return text;
    }
    throw new Error("Limite de chamadas de ferramentas excedido no Ollama.");
  }

  // === 4. OPENAI-COMPATIBLE: OpenAI, Groq, DeepSeek, LM Studio, Custom ===
  let endpoint = "";
  let defaultModel = "";
  if (provider === "openai") {
    if (!apiKey) throw new Error("Informe sua chave API da OpenAI (ChatGPT).");
    endpoint = "https://api.openai.com/v1/chat/completions";
    defaultModel = "gpt-4o-mini";
  } else if (provider === "groq") {
    if (!apiKey) throw new Error("Informe sua chave API da Groq.");
    endpoint = "https://api.groq.com/openai/v1/chat/completions";
    defaultModel = "llama-3.3-70b-versatile";
  } else if (provider === "deepseek") {
    if (!apiKey) throw new Error("Informe sua chave API da DeepSeek.");
    endpoint = "https://api.deepseek.com/v1/chat/completions";
    defaultModel = "deepseek-chat";
  } else if (provider === "lmstudio") {
    const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:1234/v1");
    endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    defaultModel = model || "local-model";
  } else {
    const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:8000/v1");
    endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    defaultModel = model || "default";
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  const oaiMsgs: any[] = messages.map((m) => ({ role: m.role, content: m.content }));
  const oaiTools = enableTools
    ? COACH_TOOL_SPECS.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
    : undefined;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const useToolsThisRound = Boolean(oaiTools && round < MAX_TOOL_ROUNDS);
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: model || defaultModel,
          messages: oaiMsgs,
          ...(useToolsThisRound ? { tools: oaiTools, tool_choice: "auto" } : {}),
          temperature,
          max_tokens: maxTokens,
        }),
        signal: AbortSignal.timeout(60000),
      });
    } catch (err: any) {
      throw new Error(`Falha de conexão com ${provider}: ${err?.message || "rede indisponível"}`);
    }

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = String(data?.error?.message || data?.message || `${provider} HTTP ${res.status}`);
      if (useToolsThisRound && /tool|function|unsupported/i.test(errMsg)) {
        return callProviderLlm(config, messages, { ...options, enableTools: false });
      }
      throw new Error(errMsg);
    }

    const choiceMsg = data?.choices?.[0]?.message || {};
    const toolCalls: any[] = Array.isArray(choiceMsg.tool_calls) ? choiceMsg.tool_calls : [];

    if (toolCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
      oaiMsgs.push(choiceMsg);
      for (const tc of toolCalls) {
        const fnName = tc?.function?.name || "";
        const rawArgs = tc?.function?.arguments;
        const args =
          typeof rawArgs === "string"
            ? (() => { try { return JSON.parse(rawArgs); } catch { return {}; } })()
            : rawArgs || {};
        const resultStr = await executeCoachTool(fnName, args, lang, tracker, options.probeStockfish);
        oaiMsgs.push({
          role: "tool",
          tool_call_id: tc.id || `call_${round}`,
          content: resultStr,
        });
      }
      continue;
    }

    const text = String(choiceMsg.content || "").trim();
    if (!text) throw new Error(`${provider} retornou resposta vazia.`);
    return text;
  }

  throw new Error(`Limite de chamadas de ferramentas excedido em ${provider}.`);
}

/**
 * Runs generation + Layer 4 Fact-Checker with up to 1 silent self-correction retry + visual board mark extraction.
 */
async function runGroundedGeneration(params: {
  config: CoachAiSettings;
  dossier: CoachPositionDossier;
  messages: LlmMessage[];
  lang: AppLanguage;
  enableTools: boolean;
  probeStockfish?: StockfishProbeFn;
  extraVisitedFens?: string[];
  extraAllowedSans?: string[];
}): Promise<GroundedCoachResponse> {
  const {
    config,
    dossier,
    messages,
    lang,
    enableTools,
    probeStockfish,
    extraVisitedFens = [],
    extraAllowedSans = [],
  } = params;

  const tracker: CoachToolExecutionTracker = {
    toolsCalled: [],
    visitedFens: [...extraVisitedFens],
    allowedSans: [...(dossier.allowedMovesWhitelist || []), ...extraAllowedSans],
  };

  // Reconstruct PV intermediate FENs so Fact-Checker knows every valid square along the PVs
  const extractPvTokens = (lineText?: string) =>
    (lineText || "")
      .replace(/\d+\.{1,3}/g, " ")
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const bestSim = simulatePvMovie(dossier.fenBefore, extractPvTokens(dossier.bestLineText), dossier.ply, lang);
  const refSim = simulatePvMovie(dossier.fenAfter, extractPvTokens(dossier.refutationLineText), dossier.ply + 1, lang);
  tracker.visitedFens.push(...bestSim.visitedFens, ...refSim.visitedFens);
  tracker.allowedSans.push(...bestSim.legalSans, ...refSim.legalSans);

  let raw = await callProviderLlm(config, messages, {
    maxTokens: 1200,
    temperature: LOW_TEMP,
    enableTools,
    lang,
    tracker,
    probeStockfish,
  });

  let parsed = parseAndStripBoardMarks(raw);
  let factCheck = verifyCoachResponseFacts({
    text: parsed.cleanText,
    fenBefore: dossier.fenBefore,
    fenAfter: dossier.fenAfter,
    extraVisitedFens: tracker.visitedFens,
    extraAllowedSans: tracker.allowedSans,
    lang,
  });

  let factCorrected = false;

  // Layer 4: Silent 1-shot self-correction if the Fact-Checker detected a phantom piece or illegal move!
  if (!factCheck.ok && factCheck.errors.length > 0) {
    const correctionPrompt =
      lang === "en"
        ? `FACT-CHECKER ALERT: Your draft contained factual chess errors:\n- ${factCheck.errors.join("\n- ")}\n\nRewrite your explanation cleanly removing those mistakes, relying ONLY on the verified Board X-Ray, Line Movies, and tool results. Keep it concise, didactic, and complete.`
        : `ALERTA DO VERIFICADOR FACTUAL: Seu rascunho continha erros factuais de xadrez:\n- ${factCheck.errors.join("\n- ")}\n\nReescreva sua explicação de forma limpa corrigindo esses erros e usando APENAS os fatos verificados do Raio-X, dos Filmes das Linhas e das ferramentas. Mantenha o texto conciso, didático e completo.`;

    try {
      const retryRaw = await callProviderLlm(
        config,
        [
          ...messages,
          { role: "assistant", content: raw },
          { role: "user", content: correctionPrompt },
        ],
        {
          maxTokens: 1200,
          temperature: 0.12,
          enableTools: false,
          lang,
          tracker,
        }
      );
      const retryParsed = parseAndStripBoardMarks(retryRaw);
      if (retryParsed.cleanText.length >= 25) {
        parsed = retryParsed;
        factCorrected = true;
      }
    } catch {
      // Keep original parsed text if retry fails
    }
  }

  // Strictly validate AI-emitted arrows & circles against real chess.js geometry
  // (drops any impossible arrows like c8->b2 or rays slicing through blocking pawns; client falls back to chess.js visuals!)
  const validatedVisuals = validateCoachVisuals(
    parsed.visuals,
    dossier.fenBefore,
    dossier.fenAfter,
    tracker.visitedFens
  );

  return {
    text: parsed.cleanText,
    visuals: validatedVisuals,
    toolsUsed: Array.from(new Set(tracker.toolsCalled)),
    factChecked: true,
    factCorrected,
    provider: config.provider,
    model: config.model,
  };
}

export async function generateAiMoveExplanation(
  config: CoachAiSettings,
  dossier: CoachPositionDossier,
  lang: AppLanguage,
  probeStockfish?: StockfishProbeFn
): Promise<GroundedCoachResponse> {
  const persona = getCoachPersona(config.personaId);
  const dossierText = formatDossierPromptBlock(dossier, lang);
  const userPrompt =
    lang === "en"
      ? `${dossierText}\n\nExplain this move clearly as ${persona.name}: what was the concrete tactical/strategic idea (or mistake), why does Stockfish evaluate it this way, and what is the practical plan? Include 1-2 [BOARD: ...] highlights at the end if helpful.`
      : `${dossierText}\n\nExplique este lance com clareza como ${persona.name}: qual foi a ideia tática e estratégica concreta (ou o motivo exato do erro), por que o Stockfish avalia assim e qual é o plano prático? Se ajudar visualmente, adicione 1 a 2 marcações [BOARD: ...] na última linha.`;

  return runGroundedGeneration({
    config,
    dossier,
    lang,
    enableTools: true,
    probeStockfish,
    messages: [
      { role: "system", content: buildSystemPrompt(lang, config.personaId, true) },
      { role: "user", content: userPrompt },
    ],
  });
}

export interface CandidateMoveContext {
  san: string;
  evalBeforeText: string;
  evalAfterText: string;
  replyLineText?: string;
  bestMoveSan?: string;
  offlineHeadline: string;
  offlineSummary: string;
  offlineDetail?: string;
  sequenceNarrative?: string;
  afterFen?: string;
  replyMovie?: string[];
}

export async function generateAiCoachChatReply(params: {
  config: CoachAiSettings;
  dossier: CoachPositionDossier;
  history: CoachChatMessage[];
  question: string;
  candidateAnalysis?: CandidateMoveContext;
  lang: AppLanguage;
  probeStockfish?: StockfishProbeFn;
}): Promise<{
  reply: string;
  visuals: CoachBoardVisuals;
  toolsUsed: string[];
  factChecked: boolean;
  factCorrected: boolean;
  provider: string;
  model: string;
}> {
  const { config, dossier, history, question, candidateAnalysis, lang, probeStockfish } = params;
  const isEn = lang === "en";

  let contextBlock = formatDossierPromptBlock(dossier, lang);
  const extraVisitedFens: string[] = [];
  const extraAllowedSans: string[] = [];

  if (candidateAnalysis) {
    extraAllowedSans.push(candidateAnalysis.san);
    if (candidateAnalysis.afterFen) {
      extraVisitedFens.push(candidateAnalysis.afterFen);
      if (candidateAnalysis.replyLineText) {
        const replyTokens = candidateAnalysis.replyLineText
          .replace(/\d+\.{1,3}/g, " ")
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const candSim = simulatePvMovie(candidateAnalysis.afterFen, replyTokens, dossier.ply + 1, lang);
        extraVisitedFens.push(...candSim.visitedFens);
        extraAllowedSans.push(...candSim.legalSans);
      }
    }
    contextBlock +=
      "\n\n" +
      (isEn
        ? `=== LIVE STOCKFISH CHECK ON STUDENT'S ALTERNATIVE MOVE: ${candidateAnalysis.san} ===\n` +
          `Evaluation shift: ${candidateAnalysis.evalBeforeText} -> ${candidateAnalysis.evalAfterText}\n` +
          (candidateAnalysis.replyLineText ? `Opponent's best refutation/reply: ${candidateAnalysis.replyLineText}\n` : "") +
          (candidateAnalysis.replyMovie?.length ? `Pre-simulated reply movie:\n  ${candidateAnalysis.replyMovie.join("\n  ")}\n` : "") +
          (candidateAnalysis.bestMoveSan ? `Engine top move in that position: ${candidateAnalysis.bestMoveSan}\n` : "") +
          `Verified tactical summary: ${candidateAnalysis.offlineHeadline} — ${candidateAnalysis.offlineSummary}` +
          (candidateAnalysis.sequenceNarrative ? ` ${candidateAnalysis.sequenceNarrative}` : "")
        : `=== CÁLCULO AO VIVO DO STOCKFISH PARA O LANCE ALTERNATIVO DO ALUNO: ${candidateAnalysis.san} ===\n` +
          `Variação da avaliação: ${candidateAnalysis.evalBeforeText} -> ${candidateAnalysis.evalAfterText}\n` +
          (candidateAnalysis.replyLineText ? `Melhor resposta/refutação do adversário: ${candidateAnalysis.replyLineText}\n` : "") +
          (candidateAnalysis.replyMovie?.length ? `Filme pré-simulado da refutação:\n  ${candidateAnalysis.replyMovie.join("\n  ")}\n` : "") +
          (candidateAnalysis.bestMoveSan ? `Melhor lance da engine na posição: ${candidateAnalysis.bestMoveSan}\n` : "") +
          `Resumo tático verificado: ${candidateAnalysis.offlineHeadline} — ${candidateAnalysis.offlineSummary}` +
          (candidateAnalysis.sequenceNarrative ? ` ${candidateAnalysis.sequenceNarrative}` : ""));
  }

  const llmMessages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(lang, config.personaId, true) },
    {
      role: "user",
      content: isEn
        ? `Here is the exact verified chess position context we are reviewing together:\n\n${contextBlock}`
        : `Aqui está o contexto exato e verificado da posição que estamos analisando juntos:\n\n${contextBlock}`,
    },
    {
      role: "assistant",
      content: isEn
        ? "Understood. I have the exact board X-Ray, Stockfish lines, and tools ready. What would you like to check?"
        : "Entendido! Estou com o Raio-X exato do tabuleiro, as linhas do Stockfish e as ferramentas de verificação prontos. O que você gostaria de analisar?",
    },
  ];

  for (const msg of history.slice(-6)) {
    llmMessages.push({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: msg.content,
    });
  }
  llmMessages.push({ role: "user", content: question });

  const res = await runGroundedGeneration({
    config,
    dossier,
    messages: llmMessages,
    lang,
    enableTools: true,
    probeStockfish,
    extraVisitedFens,
    extraAllowedSans,
  });

  // If the user asked about a specific alternative move (e.g. "Por que não Bxc6?") and AI visuals had no valid arrows,
  // provide exact deterministic chess.js arrows for that candidate move + opponent's first reply instead of stray circles!
  let finalVisuals: CoachBoardVisuals = res.visuals;
  if (candidateAnalysis && finalVisuals.arrows.length === 0) {
    const arrows: BoardArrow[] = [];
    const circles: BoardCircle[] = [];
    for (const baseFen of [dossier.fenBefore, dossier.fenAfter]) {
      try {
        const c = new Chess(baseFen);
        const mv = c.move(candidateAnalysis.san);
        if (mv) {
          arrows.push({ from: mv.from, to: mv.to, color: "Y" });
          const firstReplySan = (candidateAnalysis.replyLineText || "")
            .replace(/\d+\.{1,3}/g, " ")
            .trim()
            .split(/\s+/)[0];
          if (firstReplySan) {
            try {
              const rm = c.move(firstReplySan);
              if (rm && rm.from !== mv.from) {
                arrows.push({ from: rm.from, to: rm.to, color: "R" });
              }
            } catch {}
          }
          break;
        }
      } catch {}
    }
    if (arrows.length > 0) {
      finalVisuals = { arrows, circles };
    }
  }

  return {
    reply: res.text,
    visuals: finalVisuals,
    toolsUsed: res.toolsUsed,
    factChecked: res.factChecked,
    factCorrected: res.factCorrected,
    provider: res.provider,
    model: res.model,
  };
}

export async function testCoachAiConnection(
  config: CoachAiSettings,
  lang: AppLanguage
): Promise<{ ok: boolean; latencyMs: number; sample?: string; error?: string }> {
  const started = Date.now();
  const persona = getCoachPersona(config.personaId);
  try {
    const prompt =
      lang === "en"
        ? `Say 'Ready at the board!' in 8 words or less as ${persona.name}.`
        : `Responda em até 8 palavras como ${persona.name}: 'Pronto no tabuleiro!'`;
    const sample = await callProviderLlm(
      config,
      [
        { role: "system", content: `You are ${persona.name}, a concise chess coach.` },
        { role: "user", content: prompt },
      ],
      { maxTokens: 256, temperature: 0.3, enableTools: false, lang }
    );
    return { ok: true, latencyMs: Date.now() - started, sample };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err?.message || "Falha ao testar conexão.",
    };
  }
}

export interface DiscoveredProviderModel {
  id: string;
  label: string;
}

export async function listProviderModels(
  config: CoachAiSettings
): Promise<{ ok: boolean; models: DiscoveredProviderModel[]; error?: string }> {
  const provider = config.provider;
  const apiKey = (config.apiKey || "").trim();

  try {
    if (provider === "gemini") {
      if (!apiKey) return { ok: false, models: [], error: "Cole sua chave API do Gemini primeiro." };
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`;
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, models: [], error: data?.error?.message || `Gemini HTTP ${res.status}` };
      }
      const raw: any[] = Array.isArray(data?.models) ? data.models : [];
      const filtered = raw
        .filter((m) => {
          const id = String(m?.name || "").replace(/^models\//, "");
          const methods: string[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (!methods.includes("generateContent")) return false;
          if (!/^gemini-/i.test(id)) return false;
          if (/embedding|imagen|veo|tts|audio|robotics|computer-use|image-generation|aqa|bisociat/i.test(id)) return false;
          return true;
        })
        .map((m) => {
          const id = String(m.name || "").replace(/^models\//, "");
          const display = String(m.displayName || id);
          return {
            id,
            label: display !== id ? `${display} (${id})` : id,
          };
        });

      const scoreModel = (id: string): number => {
        let s = 0;
        if (/flash-lite/i.test(id)) s += 45;
        else if (/flash/i.test(id)) s += 50;
        else if (/hydrogen/i.test(id)) s += 42;
        else if (/pro/i.test(id)) s += 30;
        if (/gemini-4/i.test(id)) s += 40;
        else if (/gemini-3\.8/i.test(id)) s += 38;
        else if (/gemini-3\.6/i.test(id)) s += 36;
        else if (/gemini-3\.5/i.test(id)) s += 35;
        else if (/gemini-3\.1/i.test(id)) s += 31;
        else if (/gemini-3/i.test(id)) s += 30;
        else if (/gemini-2\.5/i.test(id)) s += 20;
        else if (/gemini-2\.0/i.test(id)) s += 5;
        if (/exp|preview/i.test(id)) s -= 4;
        if (/latest$/i.test(id)) s += 8;
        return s;
      };

      filtered.sort((a, b) => scoreModel(b.id) - scoreModel(a.id));
      return { ok: true, models: filtered };
    }

    if (provider === "anthropic") {
      if (!apiKey) return { ok: false, models: [], error: "Cole sua chave API da Anthropic primeiro." };
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(15000),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, models: [], error: data?.error?.message || `Anthropic HTTP ${res.status}` };
      }
      const list = (Array.isArray(data?.data) ? data.data : []).map((m: any) => ({
        id: String(m.id),
        label: m.display_name ? `${m.display_name} (${m.id})` : String(m.id),
      }));
      return { ok: true, models: list };
    }

    if (provider === "ollama") {
      const st = await inspectOllamaServer(config.baseUrl);
      if (!st.running) return { ok: false, models: [], error: st.error || "Ollama não está rodando." };
      return {
        ok: true,
        models: st.models.map((m) => ({
          id: m.name,
          label: `${m.name} (${(m.sizeBytes / 1073741824).toFixed(1)} GB)`,
        })),
      };
    }

    let url = "";
    if (provider === "openai") url = "https://api.openai.com/v1/models";
    else if (provider === "groq") url = "https://api.groq.com/openai/v1/models";
    else if (provider === "deepseek") url = "https://api.deepseek.com/v1/models";
    else {
      const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:1234/v1").replace(/\/chat\/completions$/, "");
      url = `${base}/models`;
    }

    const headers: Record<string, string> = {};
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, models: [], error: data?.error?.message || `${provider} HTTP ${res.status}` };
    }
    const raw: any[] = Array.isArray(data?.data) ? data.data : [];
    const list = raw
      .map((m) => String(m?.id || ""))
      .filter((id) => {
        if (!id) return false;
        if (provider === "openai") {
          return /^(gpt-|o[134]-|chatgpt-)/i.test(id) && !/audio|realtime|tts|whisper|embedding|dall-e|image|transcribe|search/i.test(id);
        }
        return !/whisper|tts|guard|embedding/i.test(id);
      })
      .sort()
      .map((id) => ({ id, label: id }));
    return { ok: true, models: list };
  } catch (err: any) {
    return { ok: false, models: [], error: err?.message || "Falha ao listar modelos." };
  }
}

export async function inspectOllamaServer(
  baseUrl?: string
): Promise<{ running: boolean; baseUrl: string; models: OllamaModelInfo[]; error?: string }> {
  const base = normalizeBaseUrl(baseUrl, "http://127.0.0.1:11434");
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      return { running: false, baseUrl: base, models: [], error: `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    const models: OllamaModelInfo[] = Array.isArray(data?.models)
      ? data.models.map((m: any) => ({
          name: String(m.name || m.model || ""),
          sizeBytes: Number(m.size || 0),
          modifiedAt: m.modified_at,
        }))
      : [];
    return { running: true, baseUrl: base, models };
  } catch (err: any) {
    return {
      running: false,
      baseUrl: base,
      models: [],
      error: err?.message || "Ollama não detectado localmente.",
    };
  }
}

export function startOllamaModelPull(baseUrl: string | undefined, modelTag: string): OllamaPullJob {
  const base = normalizeBaseUrl(baseUrl, "http://127.0.0.1:11434");
  const jobId = `pull_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const job: OllamaPullJob = {
    jobId,
    model: modelTag,
    status: "Iniciando download no Ollama...",
    percent: 0,
    completedBytes: 0,
    totalBytes: 0,
    done: false,
  };
  pullJobs.set(jobId, job);

  (async () => {
    try {
      const res = await fetch(`${base}/api/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: modelTag, stream: true }),
      });
      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => "");
        job.error = errText || `Ollama HTTP ${res.status}`;
        job.done = true;
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const obj = JSON.parse(trimmed);
            if (obj.error) {
              job.error = String(obj.error);
              job.done = true;
              return;
            }
            if (obj.status) job.status = String(obj.status);
            if (typeof obj.total === "number" && obj.total > 0) {
              job.totalBytes = obj.total;
              job.completedBytes = Number(obj.completed || 0);
              job.percent = Math.min(100, Math.round((job.completedBytes / job.totalBytes) * 100));
            }
            if (obj.status === "success") {
              job.percent = 100;
              job.done = true;
            }
          } catch {}
        }
      }
      job.percent = job.error ? job.percent : 100;
      job.done = true;
    } catch (err: any) {
      job.error = err?.message || "Falha ao baixar modelo no Ollama.";
      job.done = true;
    }
  })();

  return job;
}

export function getOllamaPullJob(jobId: string): OllamaPullJob | null {
  return pullJobs.get(jobId) || null;
}
