import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
  Wifi,
  X,
  AlertCircle,
} from "lucide-react";
import {
  COACH_PERSONAS,
  CoachAiProvider,
  CoachAiSettings,
  DEFAULT_COACH_AI_SETTINGS,
  LOCAL_AI_MODEL_CATALOG,
  getCoachPersona,
} from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface CoachAiSettingsModalProps {
  coachAi: CoachAiSettings;
  onSave: (next: CoachAiSettings) => void;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
}

interface ProviderPreset {
  id: CoachAiProvider;
  label: string;
  badgePt: string;
  badgeEn: string;
  descPt: string;
  descEn: string;
  needsKey: boolean;
  needsBaseUrl: boolean;
  defaultBaseUrl?: string;
  defaultModel: string;
  models: Array<{ id: string; label: string }>;
  keyUrl?: string;
  keyUrlLabel?: string;
  local?: boolean;
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "offline",
    label: "Offline V2 (Embutido)",
    badgePt: "Grátis · 0ms",
    badgeEn: "Free · 0ms",
    descPt: "Motor tático e posicional V2 local. Instantâneo, sem internet e sem chave.",
    descEn: "Built-in V2 tactical & positional engine. Instant, offline, no API key needed.",
    needsKey: false,
    needsBaseUrl: false,
    defaultModel: "",
    models: [],
  },
  {
    id: "gemini",
    label: "Google Gemini",
    badgePt: "Cota Gratuita",
    badgeEn: "Free Tier",
    descPt: "Excelente em português e raciocínio de xadrez ancorado no Stockfish.",
    descEn: "Great chess coaching prose anchored on Stockfish with generous free tier.",
    needsKey: true,
    needsBaseUrl: false,
    defaultModel: "gemini-3.5-flash-lite",
    models: [
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Cota Gratuita · Rápido)" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Recomendado)" },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
      { id: "gemini-3-flash-preview", label: "Gemini 3 Flash Preview" },
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
      { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview" },
    ],
    keyUrl: "https://aistudio.google.com/apikey",
    keyUrlLabel: "Google AI Studio",
  },
  {
    id: "openai",
    label: "OpenAI (ChatGPT)",
    badgePt: "API",
    badgeEn: "API",
    descPt: "Modelos GPT-4o / GPT-4.1 com ótima clareza didática.",
    descEn: "GPT-4o / GPT-4.1 models with clear pedagogical explanations.",
    needsKey: true,
    needsBaseUrl: false,
    defaultModel: "gpt-4o-mini",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o mini (Rápido e econômico)" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini (Excelente equilíbrio)" },
      { id: "gpt-4o", label: "GPT-4o (Avançado)" },
      { id: "gpt-4.1", label: "GPT-4.1 (Máxima qualidade)" },
    ],
    keyUrl: "https://platform.openai.com/api-keys",
    keyUrlLabel: "OpenAI API Keys",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    badgePt: "API",
    badgeEn: "API",
    descPt: "Escrita super natural de nível livro de Grande Mestre.",
    descEn: "Remarkably natural GM-book quality writing style.",
    needsKey: true,
    needsBaseUrl: false,
    defaultModel: "claude-haiku-4-5",
    models: [
      { id: "claude-haiku-4-5", label: "Claude Haiku 4.5 (Rápido e ótimo)" },
      { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5 (Qualidade GM)" },
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku" },
    ],
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyUrlLabel: "Anthropic Console",
  },
  {
    id: "groq",
    label: "Groq",
    badgePt: "Grátis · Ultra-rápido",
    badgeEn: "Free · Ultra-fast",
    descPt: "Inferência instantânea com Llama 3.3 70B e Qwen 3.",
    descEn: "Blazing-fast inference with Llama 3.3 70B and Qwen 3.",
    needsKey: true,
    needsBaseUrl: false,
    defaultModel: "llama-3.3-70b-versatile",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (Recomendado)" },
      { id: "qwen/qwen3-32b", label: "Qwen 3 32B" },
      { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" },
    ],
    keyUrl: "https://console.groq.com/keys",
    keyUrlLabel: "Groq Console",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    badgePt: "API Econômica",
    badgeEn: "Low-cost API",
    descPt: "Excelente raciocínio lógico por custo muito baixo.",
    descEn: "Strong logical reasoning at very low API cost.",
    needsKey: true,
    needsBaseUrl: false,
    defaultModel: "deepseek-chat",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat (Rápido)" },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner (Profundo)" },
    ],
    keyUrl: "https://platform.deepseek.com/api_keys",
    keyUrlLabel: "DeepSeek Platform",
  },
  {
    id: "ollama",
    label: "Ollama (IA Local)",
    badgePt: "100% Offline",
    badgeEn: "100% Offline",
    descPt: "Rode modelos leves (2–4 GB) direto no seu PC com privacidade total.",
    descEn: "Run compact models (2–4 GB) directly on your computer with full privacy.",
    needsKey: false,
    needsBaseUrl: true,
    defaultBaseUrl: "http://127.0.0.1:11434",
    defaultModel: "qwen2.5:3b",
    models: LOCAL_AI_MODEL_CATALOG.map((m) => ({
      id: m.ollamaTag,
      label: `${m.name} (${m.sizeLabel})`,
    })),
    local: true,
  },
  {
    id: "lmstudio",
    label: "LM Studio / Custom",
    badgePt: "Local / HTTP",
    badgeEn: "Local / HTTP",
    descPt: "Conecta ao LM Studio, llama.cpp server ou qualquer API compatível com OpenAI.",
    descEn: "Connects to LM Studio, llama.cpp server, or any OpenAI-compatible endpoint.",
    needsKey: false,
    needsBaseUrl: true,
    defaultBaseUrl: "http://127.0.0.1:1234/v1",
    defaultModel: "local-model",
    models: [],
    local: true,
  },
];

export const CoachAiSettingsModal: React.FC<CoachAiSettingsModalProps> = ({
  coachAi,
  onSave,
  onClose,
  onOpenExternal,
}) => {
  const { lang, isEn, tr } = useI18n();
  const [draft, setDraft] = useState<CoachAiSettings>({
    ...DEFAULT_COACH_AI_SETTINGS,
    ...coachAi,
  });
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number;
    sample?: string;
    error?: string;
  } | null>(null);

  // Live model discovery from the user's API key (or LM Studio server)
  const [discoveringModels, setDiscoveringModels] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<Array<{ id: string; label: string }>>([]);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const lastFetchedKeyRef = useRef<string>("");

  // Ollama live status + 1-click model pull
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<{
    running: boolean;
    models: Array<{ name: string; sizeBytes: number }>;
    error?: string;
  } | null>(null);
  const [pullingModel, setPullingModel] = useState<{
    jobId: string;
    model: string;
    status: string;
    percent: number;
    error?: string;
  } | null>(null);
  const pollRef = useRef<number | null>(null);

  const activePreset =
    PROVIDER_PRESETS.find((p) => p.id === draft.provider) || PROVIDER_PRESETS[0];
  const activePersona = getCoachPersona(draft.personaId);

  const refreshOllama = async (url?: string) => {
    setOllamaChecking(true);
    try {
      const st = await api.coachOllamaStatus(url || draft.baseUrl || "http://127.0.0.1:11434");
      setOllamaStatus(st);
      if (st.running && st.models.length > 0 && !st.models.some((m) => m.name === draft.model)) {
        // Keep user choice if non-empty, otherwise pick first installed
        if (!draft.model) {
          setDraft((prev) => ({ ...prev, model: st.models[0].name }));
        }
      }
    } catch {
      setOllamaStatus({ running: false, models: [], error: tr("Não conectado", "Not connected") });
    } finally {
      setOllamaChecking(false);
    }
  };

  const handleFetchProviderModels = async (overrideDraft?: CoachAiSettings) => {
    const target = overrideDraft || draft;
    if (target.provider === "offline") return;
    setDiscoveringModels(true);
    setDiscoverError(null);
    try {
      const res = await api.coachListModels(target);
      if (res.ok && res.models.length > 0) {
        setDiscoveredModels(res.models);
        // Auto-select first active model if current draft model is not in the live list
        if (!res.models.some((m) => m.id === target.model)) {
          setDraft((prev) => ({ ...prev, model: res.models[0].id }));
        }
      } else {
        setDiscoveredModels([]);
        setDiscoverError(
          res.error || tr("Nenhum modelo encontrado para esta chave.", "No models found for this key.")
        );
      }
    } catch (err: any) {
      setDiscoveredModels([]);
      setDiscoverError(err?.message || tr("Erro ao buscar modelos.", "Failed to fetch models."));
    } finally {
      setDiscoveringModels(false);
    }
  };

  useEffect(() => {
    setDiscoveredModels([]);
    setDiscoverError(null);
    lastFetchedKeyRef.current = "";
    if (draft.provider === "ollama") {
      void refreshOllama(draft.baseUrl);
    }
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [draft.provider]);

  // Auto-discover available models shortly after the user pastes a cloud API key
  useEffect(() => {
    if (draft.provider === "offline" || draft.provider === "ollama" || draft.provider === "lmstudio") return;
    const key = (draft.apiKey || "").trim();
    if (key.length < 20) return;
    const sig = `${draft.provider}:${key}`;
    if (lastFetchedKeyRef.current === sig) return;
    const timer = window.setTimeout(() => {
      lastFetchedKeyRef.current = sig;
      void handleFetchProviderModels({ ...draft, apiKey: key });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [draft.provider, draft.apiKey]);

  const handleSelectProvider = (id: CoachAiProvider) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === id) || PROVIDER_PRESETS[0];
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      provider: id,
      model:
        prev.provider === id && prev.model
          ? prev.model
          : preset.defaultModel || prev.model,
      baseUrl: preset.defaultBaseUrl || prev.baseUrl,
    }));
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.coachTestConnection(draft, lang);
      setTestResult(res);
    } catch (err: any) {
      setTestResult({ ok: false, latencyMs: 0, error: err?.message || "Erro" });
    } finally {
      setTesting(false);
    }
  };

  const handlePullOllamaModel = async (tag: string) => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    try {
      const job = await api.coachOllamaPull(draft.baseUrl || "http://127.0.0.1:11434", tag);
      setPullingModel({
        jobId: job.jobId,
        model: tag,
        status: job.status,
        percent: job.percent,
      });
      pollRef.current = window.setInterval(async () => {
        try {
          const st = await api.coachOllamaPullStatus(job.jobId);
          setPullingModel({
            jobId: st.jobId,
            model: st.model,
            status: st.status,
            percent: st.percent,
            error: st.error,
          });
          if (st.done) {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (!st.error) {
              setDraft((prev) => ({ ...prev, model: tag }));
              void refreshOllama(draft.baseUrl);
              setTimeout(() => setPullingModel(null), 1500);
            }
          }
        } catch {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      }, 700);
    } catch (err: any) {
      setPullingModel({
        jobId: "",
        model: tag,
        status: "Erro",
        percent: 0,
        error: err?.message || "Falha ao iniciar download.",
      });
    }
  };

  const installedOllamaNames = new Set((ollamaStatus?.models || []).map((m) => m.name));
  const isModelInstalled = (tag: string) =>
    installedOllamaNames.has(tag) || installedOllamaNames.has(`${tag}:latest`);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 820, maxHeight: "90vh", display: "flex", flexDirection: "column" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img
              src={activePersona.avatar}
              alt={activePersona.name}
              style={{
                width: 38,
                height: 38,
                borderRadius: 9,
                border: "1.5px solid #22c55e",
                objectFit: "cover",
              }}
            />
            <div>
              <h3 style={{ margin: 0, fontSize: 15 }}>
                {activePersona.name} — {tr("Professor Híbrido (Stockfish + IA)", "Hybrid Coach (Stockfish + AI)")}
              </h3>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                {tr(
                  "Escolha seu professor favorito e o motor de explicação (Offline V2, API ou IA local).",
                  "Choose your favorite chess legend and explanation engine (Offline V2, API, or local AI)."
                )}
              </div>
            </div>
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Coach Persona Picker (8 Legends) */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", marginBottom: 6 }}>
              {tr(
                "ESCOLHA SEU PROFESSOR (FOTO, NOME E ESTILO NAS EXPLICAÇÕES COM IA)",
                "CHOOSE YOUR COACH (AVATAR, NAME AND PERSONALITY IN AI EXPLANATIONS)"
              )}
            </div>
            <div className="coach-persona-grid">
              {COACH_PERSONAS.map((persona) => {
                const selected = activePersona.id === persona.id;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    className={`coach-persona-card ${selected ? "selected" : ""}`}
                    onClick={() => setDraft((prev) => ({ ...prev, personaId: persona.id }))}
                    title={isEn ? persona.styleEn : persona.stylePt}
                  >
                    <img
                      src={persona.avatar}
                      alt={persona.name}
                      className="coach-persona-avatar"
                      draggable={false}
                    />
                    <div className="coach-persona-info">
                      <div className="coach-persona-name">{persona.name}</div>
                      <div className="coach-persona-title">
                        {isEn ? persona.titleEn : persona.titlePt}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provider Grid */}
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", marginBottom: 6 }}>
              {tr("ESCOLHA O MOTOR DE EXPLICAÇÃO DO PROFESSOR", "CHOOSE THE COACH EXPLANATION ENGINE")}
            </div>
            <div className="coach-provider-grid">
              {PROVIDER_PRESETS.map((p) => {
                const selected = draft.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`coach-provider-card ${selected ? "selected" : ""}`}
                    onClick={() => handleSelectProvider(p.id)}
                  >
                    <div className="coach-provider-top">
                      <span className="coach-provider-name">
                        {p.id === "offline" ? (
                          <Sparkles size={13} />
                        ) : p.local ? (
                          <Cpu size={13} />
                        ) : (
                          <Bot size={13} />
                        )}
                        {p.label}
                      </span>
                      <span className={`coach-provider-badge ${p.id === "offline" || p.local ? "local" : ""}`}>
                        {isEn ? p.badgeEn : p.badgePt}
                      </span>
                    </div>
                    <div className="coach-provider-desc">{isEn ? p.descEn : p.descPt}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Offline V2 info panel */}
          {draft.provider === "offline" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: "#4ade80", display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={15} />
                {tr("Modo Offline V2 Ativo (100% local, sem chave API)", "Offline V2 Mode Active (100% local, no API key)")}
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                {tr(
                  "Analisa tática (garfos, cravadas, espetos, ataques descobertos, peças penduradas, sacrifícios, mates), conceitos estratégicos V2 (postos avançados, escudo do rei, baterias, profilaxia, peões isolados/passados, finais) e narrativas multi-lance da PV. Você ainda pode testar variantes no tabuleiro e conversar com o Professor!",
                  "Analyzes tactics (forks, pins, skewers, discovered attacks, hanging pieces, sacrifices, mates), V2 strategic concepts (outposts, king shield, batteries, prophylaxis, isolated/passed pawns, endgames), and multi-move PV narratives. You can still test variations on the board and chat with Coach Tal!"
                )}
              </p>
            </div>
          )}

          {/* Cloud API Configuration */}
          {draft.provider !== "offline" && !activePreset.local && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <KeyRound size={14} /> {tr("Credenciais da API", "API Credentials")} — {activePreset.label}
                </strong>
                {activePreset.keyUrl && (
                  <button
                    type="button"
                    className="btn btn-sm btn-blue"
                    onClick={() => onOpenExternal(activePreset.keyUrl!)}
                  >
                    <ExternalLink size={12} /> {tr("Obter chave em", "Get key at")} {activePreset.keyUrlLabel}
                  </button>
                )}
              </div>

              <div className="form-grid">
                <div className="field-group">
                  <label>{tr("Chave API (salva apenas localmente no seu PC)", "API Key (stored locally on your PC only)")}</label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type={showKey ? "text" : "password"}
                      value={draft.apiKey || ""}
                      onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                      placeholder={tr("Cole sua chave API aqui...", "Paste your API key here...")}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowKey((v) => !v)}
                      title={showKey ? tr("Ocultar", "Hide") : tr("Mostrar", "Show")}
                    >
                      {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <span>
                      {tr("Modelo", "Model")}
                      {discoveredModels.length > 0 && (
                        <span style={{ color: "#4ade80", fontWeight: 700, marginLeft: 6, fontSize: 10.5 }}>
                          ({discoveredModels.length} {tr("ativos na chave", "active on key")})
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "1px 7px", fontSize: 10.5 }}
                      disabled={discoveringModels || !(draft.apiKey || "").trim()}
                      onClick={() => void handleFetchProviderModels()}
                      title={tr("Consultar os modelos ativos disponíveis na sua chave API", "Query active models available on your API key")}
                    >
                      <RefreshCw size={10} className={discoveringModels ? "spin-icon" : ""} />
                      {discoveringModels
                        ? tr("Buscando...", "Fetching...")
                        : tr("Buscar modelos da chave", "Fetch key models")}
                    </button>
                  </label>
                  {(() => {
                    const optionsList = discoveredModels.length > 0 ? discoveredModels : activePreset.models;
                    return (
                      <select
                        value={
                          optionsList.some((m) => m.id === draft.model)
                            ? draft.model
                            : "__custom__"
                        }
                        onChange={(e) => {
                          if (e.target.value !== "__custom__") {
                            setDraft((prev) => ({ ...prev, model: e.target.value }));
                          }
                        }}
                      >
                        {optionsList.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                        <option value="__custom__">{tr("Outro modelo (digitar abaixo)...", "Other model (type below)...")}</option>
                      </select>
                    );
                  })()}
                  {discoverError && (
                    <div style={{ fontSize: 10.5, color: "#f87171", marginTop: 3 }}>{discoverError}</div>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label>{tr("ID exato do modelo (editável)", "Exact model ID (editable)")}</label>
                <input
                  type="text"
                  className="mono"
                  value={draft.model}
                  onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                  placeholder={activePreset.defaultModel}
                />
              </div>
            </div>
          )}

          {/* Local AI Configuration (Ollama / LM Studio) + Direct Download Links */}
          {activePreset.local && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Server size={14} /> {activePreset.label}
                </strong>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-blue"
                    onClick={() => onOpenExternal("https://ollama.com/download")}
                  >
                    <Download size={12} /> {tr("Baixar Ollama", "Download Ollama")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenExternal("https://lmstudio.ai/")}
                  >
                    <ExternalLink size={12} /> {tr("Baixar LM Studio", "Download LM Studio")}
                  </button>
                  {draft.provider === "ollama" && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void refreshOllama(draft.baseUrl)}
                      disabled={ollamaChecking}
                    >
                      <RefreshCw size={12} className={ollamaChecking ? "spin-icon" : ""} />
                      {tr("Detectar", "Detect")}
                    </button>
                  )}
                </div>
              </div>

              <div className="form-grid">
                <div className="field-group">
                  <label>{tr("Endereço do Servidor Local", "Local Server URL")}</label>
                  <input
                    type="text"
                    className="mono"
                    value={draft.baseUrl || activePreset.defaultBaseUrl || ""}
                    onChange={(e) => setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))}
                    placeholder={activePreset.defaultBaseUrl}
                  />
                </div>
                <div className="field-group">
                  <label>{tr("Modelo Ativo", "Active Model")}</label>
                  {draft.provider === "ollama" && ollamaStatus?.models?.length ? (
                    <select
                      value={draft.model}
                      onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                    >
                      {ollamaStatus.models.map((m) => (
                        <option key={m.name} value={m.name}>
                          {m.name} ({(m.sizeBytes / 1073741824).toFixed(1)} GB)
                        </option>
                      ))}
                      {!ollamaStatus.models.some((m) => m.name === draft.model) && draft.model && (
                        <option value={draft.model}>{draft.model}</option>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      className="mono"
                      value={draft.model}
                      onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                      placeholder={activePreset.defaultModel}
                    />
                  )}
                </div>
              </div>

              {draft.provider === "lmstudio" && (
                <div className="field-group">
                  <label>{tr("Chave API (opcional, apenas se seu servidor exigir)", "API Key (optional, only if your server requires one)")}</label>
                  <input
                    type="password"
                    value={draft.apiKey || ""}
                    onChange={(e) => setDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder="lm-studio"
                  />
                </div>
              )}

              {/* Live Ollama server status banner */}
              {draft.provider === "ollama" && ollamaStatus && (
                <div
                  style={{
                    fontSize: 11.5,
                    padding: "7px 10px",
                    borderRadius: 7,
                    background: ollamaStatus.running
                      ? "rgba(34, 197, 94, 0.1)"
                      : "rgba(234, 179, 8, 0.1)",
                    border: `1px solid ${
                      ollamaStatus.running
                        ? "rgba(34, 197, 94, 0.35)"
                        : "rgba(234, 179, 8, 0.35)"
                    }`,
                    color: "var(--text-primary)",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  {ollamaStatus.running ? (
                    <>
                      <CheckCircle2 size={14} style={{ color: "#22c55e", flexShrink: 0 }} />
                      <span>
                        {tr(
                          `Ollama ativo! ${ollamaStatus.models.length} modelo(s) instalado(s). Você pode baixar qualquer modelo recomendado abaixo em 1 clique.`,
                          `Ollama is running! ${ollamaStatus.models.length} model(s) installed. You can pull any recommended model below in 1 click.`
                        )}
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertCircle size={14} style={{ color: "#eab308", flexShrink: 0 }} />
                      <span>
                        {tr(
                          "Ollama não está aberto neste computador. Baixe e instale pelo botão 'Baixar Ollama' acima, abra-o e clique em 'Detectar'.",
                          "Ollama is not running on this computer. Download and install via 'Download Ollama' above, start it, and click 'Detect'."
                        )}
                      </span>
                    </>
                  )}
                </div>
              )}

              {/* Active Ollama pull progress bar */}
              {pullingModel && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 7,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-strong)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                    <strong>
                      {tr("Baixando no Ollama:", "Pulling in Ollama:")} <span className="mono">{pullingModel.model}</span>
                    </strong>
                    <span className="mono">{pullingModel.percent}%</span>
                  </div>
                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${pullingModel.percent}%` }} />
                  </div>
                  <div style={{ fontSize: 11, color: pullingModel.error ? "#f87171" : "var(--text-muted)", marginTop: 4 }}>
                    {pullingModel.error || pullingModel.status}
                  </div>
                </div>
              )}

              {/* Recommended compact local models catalog with direct download links */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", marginBottom: 6 }}>
                  {tr(
                    "MODELOS PEQUENOS RECOMENDADOS PARA O PROFESSOR TAL (LINKS DIRETOS)",
                    "RECOMMENDED COMPACT LOCAL MODELS FOR COACH TAL (DIRECT LINKS)"
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {LOCAL_AI_MODEL_CATALOG.map((m) => {
                    const installed = draft.provider === "ollama" && isModelInstalled(m.ollamaTag);
                    const isSelected = draft.model === m.ollamaTag;
                    return (
                      <div key={m.id} className={`coach-local-model-row ${isSelected ? "selected" : ""}`}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 12.5 }}>{m.name}</strong>
                            <span className="coach-tag mono">{m.sizeLabel}</span>
                            <span className="coach-tag">{m.ramRequired}</span>
                            <span style={{ fontSize: 10.5, color: "#4ade80", fontWeight: 600 }}>
                              {isEn ? m.qualityEn : m.qualityPt}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
                            {isEn ? m.descriptionEn : m.descriptionPt}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0, flexWrap: "wrap" }}>
                          {draft.provider === "ollama" && ollamaStatus?.running && (
                            installed ? (
                              <button
                                type="button"
                                className={`btn btn-sm ${isSelected ? "btn-primary" : ""}`}
                                onClick={() => setDraft((prev) => ({ ...prev, model: m.ollamaTag }))}
                              >
                                <CheckCircle2 size={11} /> {isSelected ? tr("Selecionado", "Selected") : tr("Usar", "Use")}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={Boolean(pullingModel && !pullingModel.error)}
                                onClick={() => void handlePullOllamaModel(m.ollamaTag)}
                                title={`ollama pull ${m.ollamaTag}`}
                              >
                                <Download size={11} /> {tr("Instalar no Ollama", "Pull in Ollama")}
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onOpenExternal(m.ollamaUrl)}
                            title={m.ollamaUrl}
                          >
                            <ExternalLink size={11} /> Ollama
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onOpenExternal(m.ggufUrl)}
                            title={tr("Baixar arquivo GGUF (para LM Studio)", "Download GGUF file (for LM Studio)")}
                          >
                            <ExternalLink size={11} /> GGUF
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Hybrid Behavior Toggle + Connection Test */}
          {draft.provider !== "offline" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <label className={`pill-tag ${draft.autoExplain ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(draft.autoExplain)}
                    onChange={(e) => setDraft((prev) => ({ ...prev, autoExplain: e.target.checked }))}
                    style={{ display: "none" }}
                  />
                  {tr(
                    "Explicar automaticamente com IA ao trocar de lance (consome API / CPU a cada lance)",
                    "Auto-explain with AI on every move (uses API / CPU per move)"
                  )}
                </label>

                <button
                  type="button"
                  className="btn btn-sm btn-blue"
                  onClick={() => void handleTest()}
                  disabled={testing}
                >
                  {testing ? <Loader2 size={13} className="spin-icon" /> : <Wifi size={13} />}
                  {testing ? tr("Testando...", "Testing...") : tr("Testar Conexão", "Test Connection")}
                </button>
              </div>

              {testResult && (
                <div
                  style={{
                    fontSize: 11.5,
                    padding: "7px 10px",
                    borderRadius: 7,
                    background: testResult.ok ? "rgba(34, 197, 94, 0.12)" : "rgba(239, 68, 68, 0.12)",
                    border: `1px solid ${testResult.ok ? "rgba(34, 197, 94, 0.4)" : "rgba(239, 68, 68, 0.4)"}`,
                    color: "var(--text-primary)",
                  }}
                >
                  {testResult.ok ? (
                    <>
                      <strong style={{ color: "#4ade80" }}>
                        {tr("Conectado com sucesso!", "Connected successfully!")} ({testResult.latencyMs}ms)
                      </strong>{" "}
                      — <em>“{testResult.sample}”</em>
                    </>
                  ) : (
                    <>
                      <strong style={{ color: "#f87171" }}>{tr("Erro na conexão:", "Connection error:")}</strong>{" "}
                      {testResult.error}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            {tr("Cancelar", "Cancel")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            {tr("Salvar Configurações do Professor", "Save Coach Settings")}
          </button>
        </div>
      </div>
    </div>
  );
};
