import type { ATMState, DPResult } from '../types/atm';

const BASE = '';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export const atmApi = {
  getState: () => request<ATMState>('/api/state'),

  verifyPin: (pin: string) =>
    request<{ valid: boolean; locked: boolean; attemptsLeft: number; message: string }>(
      '/api/verify-pin',
      {
        method: 'POST',
        body: JSON.stringify({ pin }),
      }
    ),

  changePin: (newPin: string) =>
    request<{ success: boolean; message: string }>('/api/change-pin', {
      method: 'POST',
      body: JSON.stringify({ newPin }),
    }),

  unlockCard: () =>
    request<ATMState>('/api/unlock-card', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  dispense: (
    amount: number,
    commit = true,
    override?: { denominations: number[]; stock: number[] }
  ) =>
    request<{ result: DPResult; state: ATMState }>('/api/dispense', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        commit,
        ...(override ? override : {}),
      }),
    }),

  refill: (stock?: number[], denominations?: number[]) =>
    request<ATMState>('/api/refill', {
      method: 'POST',
      body: JSON.stringify({
        ...(stock ? { stock } : {}),
        ...(denominations ? { denominations } : {}),
      }),
    }),

  applyPreset: (preset: string) =>
    request<ATMState>('/api/preset', {
      method: 'POST',
      body: JSON.stringify({ preset }),
    }),

  reset: () =>
    request<ATMState>('/api/reset', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
};
