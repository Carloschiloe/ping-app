// M9 — the tools Ping's assistant can call. Reads run immediately and return
// only actor-visible data, keyed by opaque refs. Writes never execute: they
// freeze a validated plan step as a pending action that only a confirmation
// in a LATER user turn can authorize. That rule is enforced here, not asked
// of the model.
import { randomUUID } from 'node:crypto';
import { getToolArgumentSchema, getToolContract } from '../toolRegistry.service';
import { isOpenCommitmentStatus } from '../../utils/commitmentStatus';
import type { CanonicalCommitmentStatus } from '../../utils/commitmentStatus';
import type { AgentPlanStep } from '../../types/agentPlan';
import { describeLocal, formatLocal, localDateTimeToIso, localDayRangeToIso } from './assistantTime';
import type { AssistantRefTable } from './assistantRefs';
import type {
    AssistantActionRecord,
    AssistantCommitment,
    AssistantDataPort,
    AssistantToolDefinition,
    AssistantToolTrace,
    AssistantTurnOutput,
} from './assistantTypes';

export interface AssistantToolContext {
    actorUserId: string;
    timezone: string;
    now: Date;
    data: AssistantDataPort;
    refs: AssistantRefTable;
    /** Every action this conversation knows, mutated as the turn goes. */
    actions: AssistantActionRecord[];
    /** Action refs that existed before this turn started. */
    priorActionRefs: ReadonlySet<string>;
    /** False when the user's words were not captured verbatim (voice fallback). */
    userWordsHeard: boolean;
    trace: AssistantToolTrace[];
    citations: Map<string, AssistantTurnOutput['citations'][number]>;
}

type ToolResult = Record<string, unknown>;
type ToolHandler = (args: Record<string, any>, ctx: AssistantToolContext) => Promise<ToolResult>;

const nullable = (schema: Record<string, unknown>) => ({ ...schema, type: [schema.type as string, 'null'] });
const LOCAL_DATE = { type: 'string', description: 'Local date YYYY-MM-DD' };
const LOCAL_DATE_TIME = { type: 'string', description: 'Local date and time YYYY-MM-DDTHH:MM in the user\'s time zone' };
const REF = (what: string) => ({ type: 'string', description: `Ref of ${what}, exactly as a previous tool result showed it` });

function tool(name: string, description: string, properties: Record<string, unknown>): AssistantToolDefinition {
    return {
        type: 'function',
        function: {
            name,
            description,
            parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
            strict: true,
        },
    };
}

export const ASSISTANT_TOOL_DEFINITIONS: AssistantToolDefinition[] = [
    tool('list_commitments', 'List the user\'s commitments (their own, the ones they owe others and the ones they asked of others), ordered by due time, earliest first.', {
        from: nullable({ ...LOCAL_DATE, description: 'First local day to include (YYYY-MM-DD), or null for no lower bound' }),
        to: nullable({ ...LOCAL_DATE, description: 'Last local day to include (YYYY-MM-DD), or null for no upper bound' }),
        status: { type: 'string', enum: ['open', 'overdue', 'done', 'cancelled', 'all'], description: 'open = not finished yet (default meaning of "what do I have"); overdue = open and already past due' },
        person: nullable(REF('a person (from find_person) to filter by')),
        text: nullable({ type: 'string', description: 'Words that should appear in the title, or null' }),
    }),
    tool('get_commitment', 'Details of one commitment or proposal.', { ref: REF('a commitment') }),
    tool('list_proposals', 'Proposals from or to other people that are still waiting for an answer, mine or theirs.', {}),
    tool('find_person', 'Find the user\'s contacts by name.', { name: { type: 'string' } }),
    tool('search_messages', 'Search the user\'s chat messages.', {
        text: nullable({ type: 'string', description: 'Words to search for, or null' }),
        person: nullable(REF('a person whose direct conversation to search')),
    }),
    tool('search_memory', 'Search the facts the user told Vorian to remember, beyond the ones already listed in the conversation.', { query: { type: 'string' } }),
    tool('propose_create_commitment', 'Prepare a new commitment for the user to confirm. Nothing is created until the user confirms in a later message.', {
        title: { type: 'string', description: 'Short activity title in the user\'s words, without the date or time' },
        due: LOCAL_DATE_TIME,
        kind: { type: 'string', enum: ['task', 'meeting'], description: 'meeting for a reunión, junta, llamada or any appointment at a fixed time; task for something to do' },
        person: nullable(REF('the person who should do it, when it is not the user (they are asked to accept it)')),
        with: nullable(REF('the person the user meets with, for a meeting both attend; it goes to them in their chat to accept, as when scheduled from the chat')),
    }),
    tool('propose_reschedule', 'Prepare moving an existing commitment to a new date/time, for the user to confirm.', { ref: REF('the commitment'), due: LOCAL_DATE_TIME }),
    tool('propose_complete', 'Prepare marking an existing commitment as done, for the user to confirm.', {
        ref: REF('the commitment'),
        note: nullable({ type: 'string', description: 'What the outcome was, if the user said it' }),
    }),
    tool('propose_cancel', 'Prepare cancelling an existing commitment, for the user to confirm.', { ref: REF('the commitment') }),
    tool('propose_edit', 'Prepare renaming an existing commitment, for the user to confirm.', { ref: REF('the commitment'), title: { type: 'string' } }),
    tool('propose_respond', 'Prepare the user\'s answer to a proposal that waits for them, for the user to confirm.', {
        ref: REF('the proposal'),
        decision: { type: 'string', enum: ['accept', 'reject', 'counter'] },
        due: nullable({ ...LOCAL_DATE_TIME, description: 'New local date/time when the decision is counter, else null' }),
    }),
    tool('propose_send_message', 'Prepare a chat message to a contact, for the user to confirm.', { person: REF('the recipient'), text: { type: 'string' } }),
    tool('propose_remember', 'Prepare saving a lasting fact about the user (asked for, or offered after they mentioned it), for the user to confirm.', {
        fact: { type: 'string', description: 'The fact in one short sentence, in the user\'s language and point of view (e.g. "Mi jefe se llama Pedro")' },
    }),
    tool('propose_forget', 'Prepare forgetting a remembered fact, for the user to confirm.', { ref: REF('a remembered fact') }),
    tool('confirm_action', 'Execute a pending action. Only when the user, in their latest message, clearly agreed to it. If in that same message they agreed and also changed its title or time ("sí, ponle de título…", "dale, pero a las 4"), pass the change here: it runs with that change, without asking again.', {
        action: REF('the pending action'),
        newTitle: nullable({ type: 'string', description: 'New title the user gave while agreeing, or null' }),
        newDue: nullable({ ...LOCAL_DATE_TIME, description: 'New local date/time YYYY-MM-DDTHH:MM the user gave while agreeing, or null' }),
    }),
    tool('discard_action', 'Drop a pending action the user does not want.', { action: REF('the pending action') }),
];

// ── Projection of canonical data for the model ───────────────────────────

const OPEN: CanonicalCommitmentStatus[] = ['proposed', 'accepted', 'counter_proposal'];

function statusLabel(item: AssistantCommitment, now: Date): string {
    if (item.status === 'resolved') return 'completado';
    if (item.status === 'cancelled') return 'cancelado';
    if (item.status === 'rejected') return 'rechazado';
    if (item.entityType === 'commitment_proposal') return item.actorCanRespond ? 'propuesta que espera tu respuesta' : 'propuesta esperando a otros';
    if (item.dueAt && new Date(item.dueAt) < now) return 'vencido';
    return 'pendiente';
}

function joinNames(names: string[]): string {
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
}

function relationLabel(item: AssistantCommitment, actorUserId: string, names: Record<string, string>): string {
    const owner = item.ownerUserId;
    const assignee = item.assignedToUserId ?? owner;
    if (owner === actorUserId && assignee === actorUserId) {
        return item.withPeople?.length ? `tuyo, con ${joinNames(item.withPeople)}` : 'tuyo';
    }
    if (assignee === actorUserId) return `te lo pidió ${names[owner] ?? 'otra persona'}`;
    if (owner === actorUserId) return `se lo pediste a ${names[assignee] ?? 'otra persona'}`;
    return `entre ${names[owner] ?? 'otra persona'} y ${names[assignee] ?? 'otra persona'}`;
}

// One line the person can recognise in the sources list.
function citationLabel(text: string): string {
    const line = text.replace(/\s+/g, ' ').trim();
    return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}

async function projectCommitments(items: AssistantCommitment[], ctx: AssistantToolContext) {
    const ids = [...new Set(items.flatMap((item) => [item.ownerUserId, item.assignedToUserId ?? item.ownerUserId]))]
        .filter((id) => id !== ctx.actorUserId);
    const names = ids.length ? await ctx.data.personNames(ids) : {};
    return items.map((item) => {
        ctx.citations.set(item.id, { sourceType: item.entityType, sourceId: item.id, label: item.title });
        return {
            ref: ctx.refs.refFor('commitment', item.id, item.title),
            title: item.title,
            when: item.dueAt ? formatLocal(item.dueAt, ctx.timezone) : 'sin fecha',
            status: statusLabel(item, ctx.now),
            relation: relationLabel(item, ctx.actorUserId, names),
            ...(item.withPeople?.length ? { with: item.withPeople } : {}),
        };
    });
}

function byDueAt(a: AssistantCommitment, b: AssistantCommitment): number {
    if (!a.dueAt) return b.dueAt ? 1 : 0;
    if (!b.dueAt) return -1;
    return a.dueAt.localeCompare(b.dueAt);
}

async function resolveCommitment(ref: unknown, ctx: AssistantToolContext): Promise<AssistantCommitment | ToolResult> {
    const entry = ctx.refs.resolve(ref, 'commitment');
    if (!entry) return { error: 'unknown_ref', detail: 'Use a ref from a previous tool result; list or search first.' };
    const item = await ctx.data.getCommitment(entry.id);
    if (!item) return { error: 'not_found', detail: 'That commitment is no longer visible to the user.' };
    return item;
}

function isError(value: unknown): value is ToolResult {
    return !!value && typeof value === 'object' && 'error' in (value as Record<string, unknown>);
}

// ── Pending actions ───────────────────────────────────────────────────────

function buildStep(toolId: string, operation: string, args: Record<string, unknown>, expectedEffect: string, sourceIds: Array<{ sourceType: string; sourceId: string }>): AgentPlanStep {
    const contract = getToolContract(toolId);
    if (!contract) throw new Error(`Unknown tool ${toolId}`);
    return {
        stepId: randomUUID(),
        toolId: contract.toolId,
        toolVersion: contract.version,
        operation,
        arguments: args,
        dependsOn: [],
        condition: { type: 'always', description: 'No preconditions — can be attempted immediately.' },
        expectedEffect,
        authorizationRequirement: contract.authorizationRequirement,
        confirmationRequirement: contract.confirmationPolicy,
        sideEffectClass: contract.sideEffectClass,
        riskLevel: 'medium',
        preconditions: [],
        postconditions: [],
        rollbackCapability: 'reversible_by_owner',
        provenance: { resolvedFrom: 'canonical_context', canonicalSourceRefs: sourceIds },
        status: 'pending',
    };
}

// Words that say what kind of thing it is, not which one: two meetings that
// share only these are not the same meeting.
const GENERIC_TITLE_WORDS = new Set([
    'a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'lo', 'los', 'mi', 'para', 'por', 'que', 'su', 'tu', 'un', 'una', 'y',
    'ver', 'reunion', 'reunirse', 'junta', 'cita', 'llamada', 'llamar', 'hablar', 'visita', 'visitar', 'ir',
]);

function titleWords(title: string): Set<string> {
    const folded = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return new Set(folded.split(/[^a-z0-9ñ]+/).filter((word) => word && !GENERIC_TITLE_WORDS.has(word)));
}

/** Two titles name the same thing: they share a telling word, or have none and read the same. */
export function sameCommitmentTitle(a: string, b: string): boolean {
    const left = titleWords(a);
    const right = titleWords(b);
    if (left.size === 0 && right.size === 0) {
        return a.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === b.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    }
    for (const word of left) if (right.has(word)) return true;
    return false;
}

/**
 * An open commitment of the user's that already is this one: a like title at
 * the very same date and time. One on another day or at another hour (an old
 * "Ver a Emi" that already passed) is not it, and does not stop a new one.
 */
async function sameTimeTwin(title: string, dueAt: string, ctx: AssistantToolContext): Promise<AssistantCommitment | null> {
    const at = new Date(dueAt).getTime();
    const minute = 60 * 1000;
    try {
        const near = await ctx.data.listCommitments({
            from: new Date(at - minute).toISOString(), to: new Date(at + minute).toISOString(), statuses: OPEN, limit: 40,
        });
        return near.find((item) => item.entityType === 'commitment'
            && item.dueAt !== null
            && Math.abs(new Date(item.dueAt).getTime() - at) < minute
            && sameCommitmentTitle(item.title, title)) ?? null;
    } catch {
        return null;
    }
}

async function propose(
    ctx: AssistantToolContext,
    toolName: string,
    toolId: string,
    objectiveType: string,
    args: Record<string, unknown>,
    summary: string,
    sourceIds: Array<{ sourceType: string; sourceId: string }> = [],
): Promise<ToolResult> {
    const parsed = getToolArgumentSchema(toolId)?.safeParse(args);
    if (!parsed?.success) return { error: 'invalid_arguments', detail: parsed?.error.issues.map((issue) => issue.message).join('; ') ?? 'unknown tool' };
    // A new proposal replaces what was pending from earlier turns; proposals
    // made together in this turn stay pending together.
    for (const action of ctx.actions) {
        if (action.state !== 'pending' || !ctx.priorActionRefs.has(action.ref)) continue;
        const entry = ctx.refs.resolve(action.ref, 'action');
        if (entry) await ctx.data.discardPendingAction(entry.id);
        action.state = 'superseded';
    }
    const step = buildStep(toolId, toolName, parsed.data as Record<string, unknown>, summary, sourceIds);
    const pending = await ctx.data.createPendingAction({ steps: [step], objectiveType, summary });
    const ref = ctx.refs.refFor('action', pending.id, summary);
    ctx.actions.push({ ref, summary, state: 'pending', toolId, toolName, objectiveType, args: parsed.data as Record<string, unknown> });
    const traced = ctx.trace[ctx.trace.length - 1];
    if (traced) traced.proposedAction = { ref, toolId, arguments: parsed.data as Record<string, unknown> };
    return {
        action: ref,
        summary,
        status: 'waiting_for_user_confirmation',
        instruction: 'In one natural Spanish sentence, tell the user what you will do (e.g. "Voy a crear «…» para el jueves 5 a las 18:00"), keeping the title, person and date exactly as in the summary, and ask whether to go ahead. It runs only if the user agrees in their next message.',
    };
}

// The user agreed to a pending action they heard and changed its title or
// time in the same breath: the changed action replaces it and runs at once.
async function reviseAgreedAction(
    record: AssistantActionRecord,
    oldId: string,
    args: Record<string, any>,
    ctx: AssistantToolContext,
): Promise<{ id: string; record: AssistantActionRecord } | ToolResult> {
    const old = record.args;
    const revisable = record.toolId === 'create_commitment' || record.toolId === 'reschedule_commitment';
    if (!old || !revisable || !record.toolName || !record.objectiveType) {
        return { error: 'change_not_supported', detail: 'That change cannot be applied directly; propose it again with the change and ask once more.' };
    }
    const next: Record<string, unknown> = { ...old };
    let summary = record.summary;
    if (args.newTitle) {
        if (record.toolId !== 'create_commitment') return { error: 'change_not_supported', detail: 'Only the time of a reschedule can change; propose again.' };
        const title = String(args.newTitle).trim();
        summary = summary.replace(`«${String(old.title)}»`, `«${title}»`);
        next.title = title;
    }
    if (args.newDue) {
        const dueAt = dueToIso(args.newDue, ctx);
        if (isError(dueAt)) return dueAt;
        if (new Date(dueAt as string) <= ctx.now) return { error: 'due_in_past', detail: 'That date and time already passed; ask the user for a future one.' };
        const key = record.toolId === 'create_commitment' ? 'dueAt' : 'newDueAt';
        summary = summary.replace(describeLocal(String(old[key]), ctx.timezone), describeLocal(dueAt as string, ctx.timezone));
        next[key] = dueAt;
    }
    const parsed = getToolArgumentSchema(record.toolId!)?.safeParse(next);
    if (!parsed?.success) return { error: 'invalid_arguments', detail: parsed?.error.issues.map((issue) => issue.message).join('; ') ?? 'unknown tool' };
    const step = buildStep(record.toolId!, record.toolName, parsed.data as Record<string, unknown>, summary, []);
    const pending = await ctx.data.createPendingAction({ steps: [step], objectiveType: record.objectiveType, summary });
    await ctx.data.discardPendingAction(oldId);
    record.state = 'superseded';
    const ref = ctx.refs.refFor('action', pending.id, summary);
    const revised: AssistantActionRecord = {
        ref, summary, state: 'pending',
        toolId: record.toolId, toolName: record.toolName, objectiveType: record.objectiveType, args: parsed.data as Record<string, unknown>,
    };
    ctx.actions.push(revised);
    return { id: pending.id, record: revised };
}

function dueToIso(value: unknown, ctx: AssistantToolContext): string | ToolResult {
    if (typeof value !== 'string') return { error: 'invalid_due', detail: 'Use YYYY-MM-DDTHH:MM.' };
    const iso = localDateTimeToIso(value, ctx.timezone);
    if (!iso) return { error: 'invalid_due', detail: 'Not a real local date and time; use YYYY-MM-DDTHH:MM.' };
    return iso;
}

async function personFromRef(ref: unknown, ctx: AssistantToolContext) {
    const entry = ctx.refs.resolve(ref, 'person');
    if (!entry) return null;
    const people = await ctx.data.findPeople(entry.label);
    return people.find((person) => person.id === entry.id) ?? null;
}

// ── Handlers ──────────────────────────────────────────────────────────────

const handlers: Record<string, ToolHandler> = {
    async list_commitments(args, ctx) {
        const range = localDayRangeToIso(args.from ?? undefined, args.to ?? undefined, ctx.timezone);
        if (!range) return { error: 'invalid_range', detail: 'Use real local dates YYYY-MM-DD with from <= to.' };
        let personId: string | undefined;
        if (args.person) {
            const person = ctx.refs.resolve(args.person, 'person');
            if (!person) return { error: 'unknown_ref', detail: 'Find the person first.' };
            personId = person.id;
        }
        const status = args.status as string;
        const statuses: CanonicalCommitmentStatus[] | undefined = status === 'done' ? ['resolved']
            : status === 'cancelled' ? ['cancelled', 'rejected']
                : status === 'all' ? undefined : OPEN;
        const to = status === 'overdue' && (!range.to || range.to > ctx.now.toISOString()) ? ctx.now.toISOString() : range.to;
        const items = (await ctx.data.listCommitments({
            from: range.from, to, statuses, text: args.text?.trim() || undefined, personId, limit: 40,
        }))
            .filter((item) => item.entityType === 'commitment')
            .filter((item) => status !== 'overdue' || (item.dueAt !== null && new Date(item.dueAt) < ctx.now && isOpenCommitmentStatus(item.status)))
            .sort(byDueAt);
        return { total: items.length, items: await projectCommitments(items.slice(0, 25), ctx), truncated: items.length > 25 };
    },

    async get_commitment(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const [projected] = await projectCommitments([item as AssistantCommitment], ctx);
        return projected;
    },

    async list_proposals(_args, ctx) {
        const items = (await ctx.data.listProposals()).sort(byDueAt);
        return { total: items.length, items: await projectCommitments(items.slice(0, 25), ctx) };
    },

    async find_person(args, ctx) {
        const people = await ctx.data.findPeople(String(args.name ?? '').trim());
        return { people: people.slice(0, 5).map((person) => ({ ref: ctx.refs.refFor('person', person.id, person.name), name: person.name })) };
    },

    async search_messages(args, ctx) {
        let conversationId: string | undefined;
        if (args.person) {
            const person = await personFromRef(args.person, ctx);
            if (!person) return { error: 'unknown_ref', detail: 'Find the person first.' };
            if (!person.conversationId) return { messages: [], note: 'No direct conversation with that person.' };
            conversationId = person.conversationId;
        }
        const hits = await ctx.data.searchMessages({ text: args.text?.trim() || undefined, conversationId });
        return {
            messages: hits.slice(0, 10).map((hit) => {
                ctx.citations.set(hit.id, { sourceType: 'message', sourceId: hit.id, label: citationLabel(`${hit.senderName}: ${hit.content}`) });
                return { from: hit.senderName, when: formatLocal(hit.createdAt, ctx.timezone), text: hit.content.slice(0, 500) };
            }),
        };
    },

    async search_memory(args, ctx) {
        const hits = await ctx.data.searchMemory(String(args.query ?? '').trim());
        return {
            facts: hits.slice(0, 10).map((hit) => {
                ctx.citations.set(hit.id, { sourceType: 'memory', sourceId: hit.id, label: citationLabel(hit.content) });
                return { ref: ctx.refs.refFor('memory', hit.id, hit.content.slice(0, 80)), fact: hit.content.slice(0, 500) };
            }),
        };
    },

    async propose_create_commitment(args, ctx) {
        const dueAt = dueToIso(args.due, ctx);
        if (isError(dueAt)) return dueAt;
        if (new Date(dueAt as string) <= ctx.now) return { error: 'due_in_past', detail: 'That date and time already passed; ask the user for a future one.' };
        let responsiblePersonId: string | null = null;
        let conversationId: string | null = null;
        let who = '';
        let sharedWith: string | null = null;
        const type = args.kind === 'meeting' ? 'meeting' : 'task';
        if (args.with && !args.person) {
            const other = await personFromRef(args.with, ctx);
            if (!other) return { error: 'unknown_ref', detail: 'Find the person first.' };
            conversationId = other.conversationId ?? null;
            // In their chat it goes to them to accept, as the chat does;
            // with no chat it stays in the user's own agenda.
            if (conversationId) sharedWith = other.name;
            else who = ` con ${other.name}`;
        } else if (args.person) {
            const person = await personFromRef(args.person, ctx);
            if (!person) return { error: 'unknown_ref', detail: 'Find the person first.' };
            if (!person.conversationId) return { error: 'no_conversation', detail: `There is no chat with ${person.name} to send the request through.` };
            responsiblePersonId = person.id;
            conversationId = person.conversationId;
            who = ` para ${person.name}`;
        }
        const title = String(args.title ?? '').trim();
        const twin = await sameTimeTwin(title, dueAt as string, ctx);
        if (twin) {
            return {
                already_scheduled: true,
                title: twin.title,
                when: describeLocal(twin.dueAt!, ctx.timezone),
                instruction: 'Nothing was proposed: the user already has this, open, at this same date and time. In one short sentence tell them it is already on their agenda, saying its title and the day and time from "when" exactly; do not ask to schedule it.',
            };
        }
        const what = type === 'meeting' ? 'la reunión ' : '';
        if (sharedWith) {
            return propose(ctx, 'propose_create_commitment', 'create_commitment', 'create_commitment_or_proposal',
                { title, dueAt, responsiblePersonId: null, conversationId, type, shared: true },
                `Proponerle a ${sharedWith} ${what}«${title}» ${describeLocal(dueAt as string, ctx.timezone)}, para que la acepte`);
        }
        return propose(ctx, 'propose_create_commitment', 'create_commitment', 'create_personal_commitment',
            { title, dueAt, responsiblePersonId, conversationId, type },
            `Crear ${what}«${title}»${who} ${describeLocal(dueAt as string, ctx.timezone)}`);
    },

    async propose_reschedule(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const commitment = item as AssistantCommitment;
        if (commitment.ownerUserId !== ctx.actorUserId && commitment.assignedToUserId !== ctx.actorUserId) return { error: 'not_allowed', detail: 'Only its owner or assignee can move it.' };
        const dueAt = dueToIso(args.due, ctx);
        if (isError(dueAt)) return dueAt;
        // With someone else in it the date is only proposed to them: Vorian
        // must not say it moved.
        const between = commitment.ownerUserId !== ctx.actorUserId
            || (!!commitment.assignedToUserId && commitment.assignedToUserId !== ctx.actorUserId);
        return propose(ctx, 'propose_reschedule', 'reschedule_commitment', 'reschedule_existing_commitment',
            { commitmentId: commitment.id, newDueAt: dueAt },
            `${between ? 'Proponer otra fecha para' : 'Mover'} «${commitment.title}»${between ? ':' : ' para'} ${describeLocal(dueAt as string, ctx.timezone)}`,
            [{ sourceType: commitment.entityType, sourceId: commitment.id }]);
    },

    async propose_complete(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const commitment = item as AssistantCommitment;
        if (commitment.ownerUserId !== ctx.actorUserId && commitment.assignedToUserId !== ctx.actorUserId) return { error: 'not_allowed', detail: 'Only its owner or assignee can complete it.' };
        if (!isOpenCommitmentStatus(commitment.status)) return { error: 'not_open', detail: 'It is already finished or cancelled.' };
        return propose(ctx, 'propose_complete', 'complete_commitment', 'complete_existing_commitment',
            { commitmentId: commitment.id, resolutionResult: String(args.note ?? '').trim() || 'Completado' },
            `Marcar «${commitment.title}» como completado`,
            [{ sourceType: commitment.entityType, sourceId: commitment.id }]);
    },

    async propose_cancel(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const commitment = item as AssistantCommitment;
        if (commitment.ownerUserId !== ctx.actorUserId && commitment.assignedToUserId !== ctx.actorUserId) return { error: 'not_allowed', detail: 'Only the person who created it or the person it was given to can cancel it.' };
        if (!isOpenCommitmentStatus(commitment.status)) return { error: 'not_open', detail: 'It is already finished or cancelled.' };
        return propose(ctx, 'propose_cancel', 'cancel_commitment', 'cancel_existing_commitment',
            { commitmentId: commitment.id },
            `Cancelar «${commitment.title}»`,
            [{ sourceType: commitment.entityType, sourceId: commitment.id }]);
    },

    async propose_edit(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const commitment = item as AssistantCommitment;
        if (commitment.ownerUserId !== ctx.actorUserId) return { error: 'not_allowed', detail: 'Only the person who created it can rename it.' };
        const title = String(args.title ?? '').trim();
        return propose(ctx, 'propose_edit', 'edit_commitment', 'edit_existing_commitment',
            { commitmentId: commitment.id, title },
            `Renombrar «${commitment.title}» como «${title}»`,
            [{ sourceType: commitment.entityType, sourceId: commitment.id }]);
    },

    async propose_respond(args, ctx) {
        const item = await resolveCommitment(args.ref, ctx);
        if (isError(item)) return item;
        const proposal = item as AssistantCommitment;
        if (proposal.entityType !== 'commitment_proposal' || !proposal.actorCanRespond) return { error: 'not_waiting_for_user', detail: 'That is not a proposal waiting for the user\'s answer.' };
        const decision = args.decision === 'accept' ? 'approve' : args.decision === 'reject' ? 'reject' : 'counter_propose';
        let proposedDueAt: string | null = null;
        if (decision === 'counter_propose') {
            const dueAt = dueToIso(args.due, ctx);
            if (isError(dueAt)) return dueAt;
            proposedDueAt = dueAt as string;
        }
        const verb = decision === 'approve' ? 'Aceptar' : decision === 'reject' ? 'Rechazar' : 'Proponer otra fecha para';
        return propose(ctx, 'propose_respond', 'respond_to_proposal', 'respond_to_existing_proposal',
            { proposalId: proposal.id, decision, proposedDueAt },
            `${verb} «${proposal.title}»${proposedDueAt ? `: ${describeLocal(proposedDueAt, ctx.timezone)}` : ''}`,
            [{ sourceType: proposal.entityType, sourceId: proposal.id }]);
    },

    async propose_send_message(args, ctx) {
        const person = await personFromRef(args.person, ctx);
        if (!person) return { error: 'unknown_ref', detail: 'Find the person first.' };
        if (!person.conversationId) return { error: 'no_conversation', detail: `There is no chat with ${person.name} yet.` };
        const content = String(args.text ?? '').trim();
        return propose(ctx, 'propose_send_message', 'send_message', 'communicate_message',
            { conversationId: person.conversationId, recipientPersonId: person.id, content },
            `Enviar a ${person.name}: «${content}»`);
    },

    async propose_remember(args, ctx) {
        const fact = String(args.fact ?? '').trim();
        return propose(ctx, 'propose_remember', 'remember_fact', 'remember_fact',
            { factContent: fact },
            `Recordar: «${fact}»`);
    },

    async propose_forget(args, ctx) {
        const entry = ctx.refs.resolve(args.ref, 'memory');
        if (!entry) return { error: 'unknown_ref', detail: 'Use a ref of a remembered fact the conversation showed.' };
        return propose(ctx, 'propose_forget', 'forget_fact', 'forget_fact',
            { memoryRecordId: entry.id },
            `Olvidar: «${entry.label}»`,
            [{ sourceType: 'memory', sourceId: entry.id }]);
    },

    async confirm_action(args, ctx) {
        const entry = ctx.refs.resolve(args.action, 'action');
        const record = entry ? ctx.actions.find((action) => action.ref === entry.ref) : undefined;
        if (!entry || !record) return { error: 'unknown_action', detail: 'There is no such pending action.' };
        // The user must have seen the proposal before agreeing to it: an
        // action created in this same turn can never be confirmed here.
        if (!ctx.priorActionRefs.has(entry.ref)) return { error: 'needs_user_confirmation', detail: 'Ask the user first; it can be confirmed only in their next message.' };
        if (record.state !== 'pending') return { error: 'not_pending', detail: `That action is ${record.state}.` };
        // A "yes" reconstructed by the voice model instead of transcribed from
        // the user is not consent; the action stays pending.
        if (!ctx.userWordsHeard) return { error: 'not_heard', detail: 'The answer was not heard clearly; nothing changed. Ask the user to say it again.' };
        let pendingId = entry.id;
        let target = record;
        if (args.newTitle || args.newDue) {
            const changed = await reviseAgreedAction(record, entry.id, args, ctx);
            if ('error' in changed) return changed;
            const revised = changed as { id: string; record: AssistantActionRecord };
            pendingId = revised.id;
            target = revised.record;
        }
        const outcome = await ctx.data.confirmPendingAction(pendingId);
        if (!outcome.ok) {
            target.state = outcome.reason === 'failed' ? 'failed' : target.state;
            return { error: outcome.reason, detail: outcome.reason === 'expired' ? 'It expired; propose it again.' : 'It could not be executed.' };
        }
        const done = outcome.result.status === 'done';
        target.state = done ? 'confirmed' : 'failed';
        const traced = ctx.trace[ctx.trace.length - 1];
        if (traced && done) traced.confirmed = true;
        return done
            ? { executed: true, summary: target.summary }
            : { executed: false, status: outcome.result.status, detail: 'It could not be completed; tell the user nothing changed.' };
    },

    async discard_action(args, ctx) {
        const entry = ctx.refs.resolve(args.action, 'action');
        const record = entry ? ctx.actions.find((action) => action.ref === entry.ref) : undefined;
        if (!entry || !record || record.state !== 'pending') return { error: 'unknown_action', detail: 'There is no such pending action.' };
        await ctx.data.discardPendingAction(entry.id);
        record.state = 'discarded';
        const traced = ctx.trace[ctx.trace.length - 1];
        if (traced) traced.discarded = true;
        return { discarded: true };
    },
};

const PRELOAD_PAST_DAYS = 14;
const PRELOAD_NEXT_DAYS = 7;

function localDate(date: Date, timezone: string): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * The open agenda around today, looked up before the model starts, so the
 * usual questions ("¿qué tengo mañana?", "muévelo al viernes") are answered
 * without a whole model round spent asking for it (about 1.5 s on voice).
 */
export async function preloadAgenda(ctx: AssistantToolContext): Promise<{ from: string; to: string; result: ToolResult } | null> {
    const day = 24 * 60 * 60 * 1000;
    const from = localDate(new Date(ctx.now.getTime() - PRELOAD_PAST_DAYS * day), ctx.timezone);
    const to = localDate(new Date(ctx.now.getTime() + PRELOAD_NEXT_DAYS * day), ctx.timezone);
    // Looked up, not yet used: it does not show as a source of the answer.
    const citations = new Map(ctx.citations);
    try {
        const result = await handlers.list_commitments({ from, to, status: 'open', person: null, text: null }, ctx);
        return isError(result) ? null : { from, to, result };
    } catch {
        return null;
    } finally {
        ctx.citations.clear();
        citations.forEach((value, key) => ctx.citations.set(key, value));
    }
}

export async function runAssistantTool(name: string, rawArguments: string, ctx: AssistantToolContext): Promise<ToolResult> {
    let args: Record<string, any>;
    try {
        args = JSON.parse(rawArguments || '{}');
    } catch {
        ctx.trace.push({ name, arguments: {}, ok: false });
        return { error: 'invalid_json' };
    }
    ctx.trace.push({ name, arguments: args, ok: true });
    const handler = handlers[name];
    if (!handler) {
        ctx.trace[ctx.trace.length - 1].ok = false;
        return { error: 'unknown_tool' };
    }
    try {
        const result = await handler(args, ctx);
        if (isError(result)) ctx.trace[ctx.trace.length - 1].ok = false;
        return result;
    } catch (error) {
        ctx.trace[ctx.trace.length - 1].ok = false;
        return { error: 'tool_failed', detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' };
    }
}
