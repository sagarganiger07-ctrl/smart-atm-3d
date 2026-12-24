import { engine } from './engine';

// Same interface as the original fetch-based client, answered by the in-page engine.
export const atmApi = {
  getState: async () => engine.state(),
  verifyPin: async (pin: string) => engine.verifyPin(pin),
  changePin: async (newPin: string) => engine.changePin(newPin),
  unlockCard: async () => engine.unlock(),
  dispense: async (
    amount: number,
    commit = true,
    override?: { denominations: number[]; stock: number[] }
  ) => engine.dispense(amount, commit, override),
  refill: async (stock?: number[]) => engine.refill(stock),
  applyPreset: async (preset: string) => engine.applyPreset(preset),
  reset: async () => engine.reset(),
};
