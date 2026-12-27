import {
  AppLanguage,
  CoachAiSettings,
  CoachChatMessage,
  CoachPositionDossier,
  getCoachPersona,
} from "@basychess/shared";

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

const pullJobs = new Map<string, OllamaPullJob>();

function normalizeBaseUrl(url: string | undefined, fallback: string): string {
  const clean = (url || fallback).trim().replace(/\/+$/, "");
  return clean || fallback;
}

function buildSystemPrompt(lang: AppLanguage, personaId?: string): string {
  const persona = getCoachPersona(personaId);
  if (lang === "en") {
    return [
      `${persona.aiPersonaPromptEn} You are coaching inside the BasyChess desktop app.`,
      "CRITICAL GROUNDING RULES (NEVER VIOLATE):",
      "1. Rely STRICTLY on the verified Stockfish evaluations, principal variations (PV), piece map, and tactical/positional dossier provided.",
      "2. NEVER invent piece locations or suggest illegal moves not supported by the FEN/piece map or Stockfish lines.",
      "3. Be concise, complete, and genuinely instructive (typically 2 short paragraphs, ~90-180 words). Always finish every sentence cleanly. Explain WHY the move works or fails strategically and tactically, and state the concrete plan.",
      "4. Speak as a supportive coach sitting beside the student (say 'White's queen on f3' or 'Black's rook', never 'my queen' as if you were the opponent). Use natural chess terminology (outpost, pin, fork, open file, king safety, prophylaxis, initiative, pawn structure). You may bold key moves with **move**.",
    ].join("\n");
  }
  return [
    `${persona.aiPersonaPromptPt} Você atua dentro do aplicativo BasyChess.`,
    "REGRAS RÍGIDAS DE PRECISÃO (NUNCA VIOLE):",
    "1. Baseie-se ESTRITAMENTE nas avaliações reais do Stockfish, nas variantes principais (PV), no mapa exato de peças e no dossiê tático/posicional fornecidos.",
    "2. NUNCA invente casas de peças nem sugira lances ilegais fora do FEN/mapa de peças ou das linhas do Stockfish fornecidas.",
    "3. Seja conciso, completo e realmente instrutivo (em geral 2 parágrafos curtos, cerca de 90 a 180 palavras). Sempre conclua todas as frases e ideias por completo. Explique O PORQUÊ tático e estratégico do lance (ou do erro) e mostre o plano concreto para os próximos lances.",
    "4. Fale como um treinador ao lado do aluno observando a partida (diga 'a dama branca em f3' ou 'as Brancas', nunca 'minha dama' como se você fosse o adversário). Use vocabulário autêntico de xadrez em português do Brasil (garfo, cravada, posto avançado, coluna aberta, peão passado, profilaxia, iniciativa, escudo de peões). Você pode destacar lances-chave com **lance**.",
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
    isEn ? "=== VERIFIED STOCKFISH & BOARD DOSSIER ===" : "=== DOSSIÊ VERIFICADO (STOCKFISH + TABULEIRO) ===",
    `FEN (antes/before): ${dossier.fenBefore}`,
    `FEN (depois/after): ${dossier.fenAfter}`,
    isEn
      ? `Move played: ${dossier.moveNumber}${dossier.sideToMoveBefore === "w" ? "." : "..."} ${dossier.playedSan} (${sideLabel})`
      : `Lance jogado: ${dossier.moveNumber}${dossier.sideToMoveBefore === "w" ? "." : "..."} ${dossier.playedSan} (${sideLabel})`,
    isEn
      ? `Classification: ${dossier.classification || "analyzed"} | Accuracy: ${dossier.accuracy !== undefined ? `${dossier.accuracy.toFixed(1)}%` : "N/A"} | Phase: ${dossier.phase}`
      : `Classificação: ${dossier.classification || "analisado"} | Precisão: ${dossier.accuracy !== undefined ? `${dossier.accuracy.toFixed(1)}%` : "N/A"} | Fase: ${dossier.phase}`,
    isEn
      ? `Evaluation: before ${dossier.evalBeforeText} -> after ${dossier.evalAfterText}`
      : `Avaliação Stockfish: antes ${dossier.evalBeforeText} -> depois ${dossier.evalAfterText}`,
  ];

  if (dossier.opening) {
    lines.push(`${isEn ? "Opening" : "Abertura"}: ${dossier.opening}`);
  }
  lines.push(`${isEn ? "Material" : "Material"}: ${dossier.materialSummary}`);
  lines.push(`${isEn ? "Exact piece map (after move)" : "Mapa exato das peças (após o lance)"}: ${dossier.pieceMapSummary}`);

  if (dossier.bestMoveSan) {
    lines.push(`${isEn ? "Best engine move" : "Melhor lance da engine"}: ${dossier.bestMoveSan}`);
  }
  if (dossier.bestLineText) {
    lines.push(`${isEn ? "Best continuation (PV)" : "Melhor continuação (PV)"}: ${dossier.bestLineText}`);
  }
  if (dossier.refutationLineText) {
    lines.push(`${isEn ? "Opponent's best reply / refutation" : "Melhor resposta / refutação do adversário"}: ${dossier.refutationLineText}`);
  }
  if (dossier.detectedTactics.length > 0) {
    lines.push(`${isEn ? "Verified tactical motifs" : "Temas táticos verificados"}: ${dossier.detectedTactics.join(", ")}`);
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

async function callProviderLlm(
  config: CoachAiSettings,
  messages: LlmMessage[],
  maxTokens = 480
): Promise<string> {
  const provider = config.provider;
  const apiKey = (config.apiKey || "").trim();
  const model = (config.model || "").trim();

  if (provider === "offline") {
    throw new Error("Modo offline selecionado. Configure um provedor de IA ou Ollama local.");
  }

  // 1. Google Gemini Native REST API
  if (provider === "gemini") {
    if (!apiKey) throw new Error("Informe sua chave API do Google Gemini.");
    const targetModel = (model || "gemini-3.5-flash-lite").replace(/^models\//, "");
    const systemMsg = messages.find((m) => m.role === "system")?.content || "";
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    // Gemini 2.5 / 3 / 4 thinking models spend output budget on internal thoughts;
    // keep maxOutputTokens at 4096+ so the visible answer is NEVER cut mid-sentence.
    const safeMaxTokens = Math.max(maxTokens, 4096);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg }] } } : {}),
        contents,
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: safeMaxTokens,
        },
      }),
      signal: AbortSignal.timeout(45000),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const rawErr = data?.error?.message || `Gemini HTTP ${res.status}`;
      if (res.status === 404 || /not found|deprecated|no longer available/i.test(rawErr)) {
        throw new Error(
          `Modelo "${targetModel}" indisponível na sua conta Gemini (${rawErr}). Clique em "Buscar modelos da chave" para escolher um modelo ativo.`
        );
      }
      throw new Error(rawErr);
    }
    const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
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

  // 2. Anthropic Claude Messages API
  if (provider === "anthropic") {
    if (!apiKey) throw new Error("Informe sua chave API da Anthropic (Claude).");
    const targetModel = model || "claude-haiku-4-5";
    const systemMsg = messages.find((m) => m.role === "system")?.content || "";
    const chatMsgs = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));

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
        temperature: 0.45,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: chatMsgs,
      }),
      signal: AbortSignal.timeout(45000),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Claude HTTP ${res.status}`);
    }
    const text = (data?.content || [])
      .map((c: any) => (c?.type === "text" ? c.text : ""))
      .join("")
      .trim();
    if (!text) throw new Error("Claude retornou uma resposta vazia.");
    return text;
  }

  // 3. Local Ollama (/api/chat)
  if (provider === "ollama") {
    const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:11434");
    const targetModel = model || "qwen2.5:3b";
    let res: Response;
    try {
      res = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: targetModel,
          stream: false,
          messages,
          options: {
            temperature: 0.45,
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
      throw new Error(data?.error || `Ollama HTTP ${res.status}`);
    }
    const text = String(data?.message?.content || "").trim();
    if (!text) throw new Error("Ollama retornou resposta vazia.");
    return text;
  }

  // 4. OpenAI-Compatible providers: OpenAI, Groq, DeepSeek, LM Studio, Custom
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
    // custom OpenAI-compatible
    const base = normalizeBaseUrl(config.baseUrl, "http://127.0.0.1:8000/v1");
    endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
    defaultModel = model || "default";
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: model || defaultModel,
        messages,
        temperature: 0.45,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (err: any) {
    throw new Error(`Falha de conexão com ${provider}: ${err?.message || "rede indisponível"}`);
  }

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || data?.message || `${provider} HTTP ${res.status}`);
  }
  const text = String(data?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error(`${provider} retornou resposta vazia.`);
  return text;
}

export async function generateAiMoveExplanation(
  config: CoachAiSettings,
  dossier: CoachPositionDossier,
  lang: AppLanguage
): Promise<{ text: string; provider: string; model: string }> {
  const persona = getCoachPersona(config.personaId);
  const dossierText = formatDossierPromptBlock(dossier, lang);
  const userPrompt =
    lang === "en"
      ? `${dossierText}\n\nExplain this move clearly as ${persona.name}: what was the concrete tactical/strategic idea (or mistake), why does the engine evaluate it this way, and what should the player keep in mind here?`
      : `${dossierText}\n\nExplique este lance com clareza como ${persona.name}: qual foi a ideia tática e estratégica concreta (ou o motivo exato do erro), por que o Stockfish avalia assim e qual é o plano prático para o jogador nesta posição?`;

  const text = await callProviderLlm(
    config,
    [
      { role: "system", content: buildSystemPrompt(lang, config.personaId) },
      { role: "user", content: userPrompt },
    ],
    1200
  );

  return { text, provider: config.provider, model: config.model };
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
}

export async function generateAiCoachChatReply(params: {
  config: CoachAiSettings;
  dossier: CoachPositionDossier;
  history: CoachChatMessage[];
  question: string;
  candidateAnalysis?: CandidateMoveContext;
  lang: AppLanguage;
}): Promise<{ reply: string; provider: string; model: string }> {
  const { config, dossier, history, question, candidateAnalysis, lang } = params;
  const isEn = lang === "en";

  let contextBlock = formatDossierPromptBlock(dossier, lang);
  if (candidateAnalysis) {
    contextBlock += "\n\n" + (isEn
      ? `=== LIVE STOCKFISH CHECK ON STUDENT'S ALTERNATIVE MOVE: ${candidateAnalysis.san} ===\n` +
        `Evaluation shift: ${candidateAnalysis.evalBeforeText} -> ${candidateAnalysis.evalAfterText}\n` +
        (candidateAnalysis.replyLineText ? `Opponent's best refutation/reply: ${candidateAnalysis.replyLineText}\n` : "") +
        (candidateAnalysis.bestMoveSan ? `Engine top move in that position: ${candidateAnalysis.bestMoveSan}\n` : "") +
        `Verified tactical summary: ${candidateAnalysis.offlineHeadline} — ${candidateAnalysis.offlineSummary}` +
        (candidateAnalysis.sequenceNarrative ? ` ${candidateAnalysis.sequenceNarrative}` : "")
      : `=== CÁLCULO AO VIVO DO STOCKFISH PARA O LANCE ALTERNATIVO DO ALUNO: ${candidateAnalysis.san} ===\n` +
        `Variação da avaliação: ${candidateAnalysis.evalBeforeText} -> ${candidateAnalysis.evalAfterText}\n` +
        (candidateAnalysis.replyLineText ? `Melhor resposta/refutação do adversário: ${candidateAnalysis.replyLineText}\n` : "") +
        (candidateAnalysis.bestMoveSan ? `Melhor lance da engine na posição: ${candidateAnalysis.bestMoveSan}\n` : "") +
        `Resumo tático verificado: ${candidateAnalysis.offlineHeadline} — ${candidateAnalysis.offlineSummary}` +
        (candidateAnalysis.sequenceNarrative ? ` ${candidateAnalysis.sequenceNarrative}` : ""));
  }

  const llmMessages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(lang, config.personaId) },
    {
      role: "user",
      content: isEn
        ? `Here is the exact verified chess position context we are reviewing together:\n\n${contextBlock}`
        : `Aqui está o contexto exato e verificado da posição que estamos analisando juntos:\n\n${contextBlock}`,
    },
    {
      role: "assistant",
      content: isEn
        ? "Understood. I have the exact board state, Stockfish lines, and tactical facts in front of me. What would you like to know?"
        : "Entendido! Estou com o tabuleiro exato, as linhas do Stockfish e os fatos táticos aqui na minha frente. O que você gostaria de perguntar?",
    },
  ];

  // Include last 6 turns of conversation for natural follow-ups
  for (const msg of history.slice(-6)) {
    llmMessages.push({
      role: msg.role === "assistant" ? "assistant" : "user",
      content: msg.content,
    });
  }
  llmMessages.push({ role: "user", content: question });

  const reply = await callProviderLlm(config, llmMessages, 1200);
  return { reply, provider: config.provider, model: config.model };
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
      256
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

/**
 * Queries the selected AI provider's live `/models` endpoint using the user's API key (or local server)
 * so deprecated model IDs are automatically replaced with currently active models.
 */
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

      // Rank newest Flash / Hydrogen / Lite models first (most likely to work on Free Tier)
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

    // OpenAI-compatible: openai, groq, deepseek, lmstudio, custom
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
