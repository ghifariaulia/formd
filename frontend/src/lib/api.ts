const DEFAULT_API_URL = import.meta.env.PROD ? '' : 'http://localhost:8082';
const API_URL = (import.meta.env.PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/+$/, '');

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(body.detail || res.statusText);
  }
  return res.json();
}

export async function sendMessage(
  message: string,
  history: Record<string, unknown>[],
): Promise<{ response: string; conversation_history: Record<string, unknown>[] }> {
  return request('/chat', {
    method: 'POST',
    body: JSON.stringify({ message, conversation_history: history }),
  });
}

export async function getStarterQuestions(): Promise<string[]> {
  return request('/chat/starters');
}

export interface Activity {
  id: number;
  name: string;
  date: string;
  distance_km: number;
  duration_min: number;
  pace_min_km: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  elevation_m: number | null;
  type: string;
}

export interface FitnessMetrics {
  current: { date: string; ctl: number; atl: number; form: number; tsb?: number };
  trend: Array<{ date: string; ctl: number; atl: number; form: number; tsb?: number }>;
  projection?: Array<{ date: string; ctl: number; atl: number; form: number; tsb?: number }>;
}

export interface Readiness {
  score: number;
  label: string;
}

export async function getActivities(count = 40): Promise<Activity[]> {
  return request(`/activities?count=${count}`);
}

export async function getFitness(): Promise<FitnessMetrics> {
  return request('/fitness-curve');
}

export async function getReadiness(): Promise<Readiness> {
  return request('/readiness');
}
