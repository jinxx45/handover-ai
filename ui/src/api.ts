import type { CaseDetail, CaseSummary, Connector, DemoPerson, ManualItem, QuestionView } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/* ---------- pending-request tracker, so the UI can say what it's waiting for ---------- */
export type Pending = { id: number; label: string; started: number };
const pending = new Map<number, Pending>();
const listeners = new Set<(p: Pending[]) => void>();
let nextId = 1;
const emit = () => listeners.forEach((l) => l([...pending.values()]));
export function onPending(l: (p: Pending[]) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** What the person is waiting for, in their words, from the request being made. */
function labelFor(path: string, method: string): string {
  if (method === 'GET') return 'Loading';
  if (/\/depart$/.test(path)) return 'Finding everything they own';
  if (/\/retry$/.test(path)) return 'Starting the interview';
  if (/\/interview\/answer$/.test(path)) return 'Reading the answer';
  if (/\/interview\/finish$/.test(path)) return 'Writing the handover notes';
  if (/\/backfill$/.test(path)) return 'Finding the skills for this role';
  if (/\/onboarding$/.test(path)) return 'Building the 90-day plan';
  if (/\/ask$/.test(path)) return 'Looking for the answer';
  if (/\/approve$/.test(path)) return 'Publishing';
  return 'Saving';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const id = nextId++;
  pending.set(id, { id, label: labelFor(path, init?.method ?? 'GET'), started: Date.now() });
  emit();
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } finally {
    pending.delete(id);
    emit();
  }
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      message = body.detail ?? body.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(message, res.status);
  }
  return (await res.json()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  cases: () => request<CaseSummary[]>('/v1/cases'),
  case: (id: string) => request<CaseDetail>(`/v1/cases/${id}`),
  people: () => request<DemoPerson[]>('/v1/demo/people'),
  depart: (personId: string) => post<CaseDetail>(`/v1/demo/people/${personId}/depart`),
  answer: (id: string, answer: string) => post<CaseDetail>(`/v1/cases/${id}/interview/answer`, { answer }),
  finish: (id: string) => post<CaseDetail>(`/v1/cases/${id}/interview/finish`),
  retry: (id: string) => post<CaseDetail>(`/v1/cases/${id}/retry`),
  warmup: () => fetch('/v1/warmup').catch(() => undefined),
  approve: (id: string, approver: string) => post<CaseDetail>(`/v1/cases/${id}/pack/approve`, { approver }),
  ask: (id: string, question: string, askedBy = 'successor') =>
    post<QuestionView>(`/v1/cases/${id}/ask`, { question, askedBy }),
  onboarding: (id: string) => post<CaseDetail>(`/v1/cases/${id}/onboarding`),
  addLink: (id: string, body: { url: string; title: string; itemId?: string | null; turnLabel?: string | null; addedBy?: string }) =>
    post<CaseDetail>(`/v1/cases/${id}/attachments`, body),
  upload: async (id: string, file: Blob, fields: { title: string; itemId?: string | null; turnLabel?: string | null; addedBy?: string }, fileName = 'recording.webm') => {
    const form = new FormData();
    form.append('file', file, fileName);
    Object.entries(fields).forEach(([k, v]) => v && form.append(k, v));
    const res = await fetch(`/v1/cases/${id}/attachments/upload`, { method: 'POST', body: form });
    if (!res.ok) {
      let message = `${res.status} ${res.statusText}`;
      try {
        message = (await res.json()).detail ?? message;
      } catch {
        /* not JSON */
      }
      throw new ApiError(message, res.status);
    }
    return (await res.json()) as CaseDetail;
  },
  removeAttachment: (id: string, attachmentId: number) =>
    request<CaseDetail>(`/v1/cases/${id}/attachments/${attachmentId}`, { method: 'DELETE' }),
  backfill: (id: string) => post<CaseDetail>(`/v1/cases/${id}/backfill`),
  connectors: () => request<Connector[]>('/v1/connectors'),
  addItem: (id: string, item: ManualItem) => post<CaseDetail>(`/v1/cases/${id}/items`, item),
  dismissItem: (id: string, itemId: string) => request<CaseDetail>(`/v1/cases/${id}/items/${itemId}`, { method: 'DELETE' }),
  assign: (id: string, itemId: string, successor: string) =>
    request<CaseDetail>(`/v1/cases/${id}/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ successor }) }),
};
