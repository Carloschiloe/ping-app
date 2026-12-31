// M-1F — Agent Orchestrator + read-only endpoint. Transport-layer DTOs.
// The orchestrator itself is transport-agnostic (sección 38): this file is
// what an HTTP controller (today) or a future voice/device adapter
// (tomorrow) maps to/from — the Core (buildAgentContext/synthesizeAgentResponse)
// never sees these types directly.
import type { AgentCitation, AgentFollowUp, AgentResponseStatus } from './agentResponse';

// ─── Public response (secciones 11, 12, 13) — deliberadamente mínimo. Nunca
// expone: model, duraciones internas, retrieval plan, provenance completo,
// diagnostics internos, ni el detalle por-claim (`claims`) — sólo lo que un
// cliente necesita para mostrar la respuesta y, opcionalmente, "saltar a la
// fuente" con una referencia opaca (sourceType+sourceId, no un id "secreto":
// es el mismo tipo de id que el cliente ya maneja en otras pantallas, ej. un
// message id de la lista de mensajes — lo protegido es el CONTENIDO, no el
// id en sí). ──────────────────────────────────────────────────────────────────
export interface AgentPublicResponse {
    status: AgentResponseStatus;
    answer: string;
    citations: AgentCitation[];
    followUp?: AgentFollowUp;
}

