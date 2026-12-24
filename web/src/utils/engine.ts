// In-browser port of backend/src/atm_algorithm.hpp + the /api handlers in main.cpp.
import type { ATMState, BacktrackStep, BundleItem, DPResult, GreedyResult, TransactionRecord } from '../types/atm';

const gcd = (a: number, b: number): number => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
};
const arrayGcd = (D: number[]) => (D.length ? D.slice(1).reduce(gcd, D[0]) || 1 : 1);
const totalCash = (D: number[], C: number[]) => D.reduce((s, d, i) => s + d * C[i], 0);

export function runGreedy(W: number, D: number[], C: number[]): GreedyResult {
  const dispensed = D.map(() => 0);
  if (W <= 0) {
    return { success: false, status: 'FAILED', message: 'Invalid amount (W <= 0)', totalNotes: 0, remainder: W, dispensed };
  }
  let rem = W;
  let totalNotes = 0;
  for (const i of D.map((_, i) => i).sort((a, b) => D[b] - D[a])) {
    if (D[i] <= 0 || C[i] <= 0) continue;
    const take = Math.min(C[i], Math.floor(rem / D[i]));
    dispensed[i] = take;
    totalNotes += take;
    rem -= take * D[i];
  }
  return rem === 0
    ? { success: true, status: 'SUCCEEDED', message: 'Greedy formed exact amount', totalNotes, remainder: 0, dispensed }
    : { success: false, status: 'FAILED', message: `Greedy stuck with remainder ${rem}`, totalNotes, remainder: rem, dispensed };
}

// Binary splitting: each cartridge count becomes bundles of 1, 2, 4, ... + remainder.
function splitBundles(D: number[], C: number[], g: number): BundleItem[] {
  const out: BundleItem[] = [];
  D.forEach((d, i) => {
    for (let rem = C[i], power = 1; rem > 0; power *= 2) {
      const take = Math.min(power, rem);
      out.push({ index: out.length, denomIdx: i, denomVal: d, count: take, scaledVal: (take * d) / g });
      rem -= take;
    }
  });
  return out;
}

// 0-1 DP over bundles. The original keeps only the last bundle per amount (choice[a]);
// a later bundle can overwrite an entry the path depends on, so the backtrack may reuse
// a bundle and exceed stock. One "was updated" bit per (bundle, amount) avoids that.
function solve(bundles: BundleItem[], W: number) {
  const best = new Float64Array(W + 1).fill(Infinity);
  best[0] = 0;
  const row = (W >> 3) + 1;
  const taken = new Uint8Array(row * bundles.length);
  let ops = 0;
  bundles.forEach((b, bi) => {
    const m = b.count;
    const v = b.scaledVal;
    const base = bi * row;
    for (let a = W; a >= v; --a) {
      ++ops;
      const c = best[a - v] + m;
      if (c < best[a]) {
        best[a] = c;
        taken[base + (a >> 3)] |= 1 << (a & 7);
      }
    }
  });
  return { best, ops, used: (bi: number, a: number) => (taken[bi * row + (a >> 3)] >> (a & 7)) & 1 };
}

export function dispenseNotes(W: number, D: number[], C: number[]): DPResult {
  const g = arrayGcd(D);
  const cash = totalCash(D, C);
  const res: DPResult = {
    success: false, flowStage: 'INVALID_AMOUNT', errorType: 'INVALID_AMOUNT', message: '',
    requestedAmount: W, gcdUnit: g, wScaled: 0, totalCashBefore: cash, totalCashAfter: cash,
    totalNotesDispensed: 0, bundleCountS: 0, dpOperations: 0, executionTimeUs: 0,
    denominations: [...D], stockBefore: [...C], stockAfter: [...C], dispensed: D.map(() => 0),
    bundles: [], backtrackSteps: [], dpSampleAmounts: [], dpSampleBest: [], greedy: runGreedy(W, D, C),
  };
  const fail = (message: string) => ({ ...res, message });

  if (W <= 0) return fail('Invalid Amount: Withdrawal amount must be positive (W > 0).');
  if (W % g !== 0) return fail(`Invalid Amount: ${W} is not a multiple of GCD(${g}).`);
  if (W > cash) return fail(`Invalid Amount: Requested ${W} exceeds total ATM vault cash (${cash}).`);
  const w = W / g;
  res.wScaled = w;
  if (w > 2000000) return fail('Amount exceeds single-transaction DP memory limit.');

  // Browser clocks are coarse, so repeat small solves and report the mean time.
  const t0 = performance.now();
  let runs = 0;
  let elapsed = 0;
  let bundles: BundleItem[];
  let dp: ReturnType<typeof solve>;
  do {
    bundles = splitBundles(D, C, g);
    dp = solve(bundles, w);
    runs++;
    elapsed = performance.now() - t0;
  } while (elapsed < 4 && runs < 2000);
  res.executionTimeUs = (elapsed * 1000) / runs;

  const { best } = dp;
  res.bundles = bundles;
  res.bundleCountS = bundles.length;
  res.dpOperations = dp.ops;

  const step = Math.max(1, Math.floor(w / 32));
  const sample = (a: number) => {
    res.dpSampleAmounts.push(a * g);
    res.dpSampleBest.push(best[a] === Infinity ? -1 : best[a]);
  };
  for (let a = 0; a <= w; a += step) sample(a);
  if (res.dpSampleAmounts[res.dpSampleAmounts.length - 1] !== W) sample(w);

  if (best[w] === Infinity) {
    res.flowStage = 'IMPOSSIBLE';
    res.errorType = 'CANNOT_DISPENSE';
    return fail(`Cannot Dispense Exact Amount: Remaining denominations cannot form ${W}.`);
  }

  const steps: BacktrackStep[] = res.backtrackSteps;
  for (let bi = bundles.length - 1, curr = w; bi >= 0 && curr > 0; --bi) {
    if (!dp.used(bi, curr)) continue;
    const b = bundles[bi];
    const next = curr - b.scaledVal;
    res.dispensed[b.denomIdx] += b.count;
    steps.push({
      fromScaled: curr, toScaled: next, fromAmount: curr * g, toAmount: next * g,
      bundleIdx: bi, denomIdx: b.denomIdx, denomVal: b.denomVal, notesTaken: b.count,
    });
    curr = next;
  }

  const n = best[w];
  res.totalNotesDispensed = n;
  const gr = res.greedy;
  if (gr.success) {
    if (gr.totalNotes === n) {
      gr.status = 'OPTIMAL';
      gr.message = `Greedy matched DP minimum (${n} notes)`;
    } else {
      gr.status = 'SUBOPTIMAL';
      gr.message = `Greedy used ${gr.totalNotes} notes vs DP optimal ${n} notes`;
    }
  }
  res.stockAfter = C.map((c, i) => c - res.dispensed[i]);
  res.totalCashAfter = totalCash(D, res.stockAfter);
  res.success = true;
  res.flowStage = 'OPTIMAL_DISPENSE';
  res.errorType = '';
  res.message = `Optimal solution found: ${n} notes dispensed.`;
  return res;
}

const PRESETS: Record<string, [number[], number[], number]> = {
  default: [[500, 200, 100, 50], [140, 100, 100, 100], 200],
  pdf_worked_example: [[500, 200, 100, 50], [2, 5, 10, 10], 20],
  pdf_greedy_trap: [[500, 200, 100], [1, 3, 0], 20],
  suboptimal_greedy: [[500, 400, 100], [1, 2, 3], 20],
};

class Engine {
  private preset = 'default';
  private D: number[] = [];
  private C: number[] = [];
  private cap: number[] = [];
  private balance = 100000;
  private pin = '1234';
  private failed = 0;
  private locked = false;
  private nextId = 1001;
  private history: TransactionRecord[] = [];
  private last: DPResult | null = null;

  constructor() {
    this.applyPreset('default');
  }

  state(): ATMState {
    return structuredClone({
      backend: 'In-browser engine', activePreset: this.preset, denominations: this.D, stock: this.C,
      maxCapacity: this.cap, totalCash: totalCash(this.D, this.C), gcdUnit: arrayGcd(this.D),
      accountBalance: this.balance, cardLocked: this.locked, failedPinAttempts: this.failed,
      history: this.history, lastResult: this.last,
    });
  }

  applyPreset(name: string) {
    this.preset = name in PRESETS ? name : 'default';
    const [d, c, cap] = PRESETS[this.preset];
    this.D = [...d];
    this.C = [...c];
    this.cap = d.map(() => cap);
    this.last = null;
    return this.unlock();
  }

  unlock() {
    this.locked = false;
    this.failed = 0;
    return this.state();
  }

  verifyPin(pin: string) {
    const bad = (message: string) => ({
      valid: false, locked: this.locked, attemptsLeft: this.locked ? 0 : 3 - this.failed, message,
    });
    if (this.locked) return bad('Card locked after 3 invalid attempts. Reset session.');
    if (pin === this.pin) {
      this.failed = 0;
      return { valid: true, locked: false, attemptsLeft: 3, message: 'PIN verified' };
    }
    if (++this.failed >= 3) {
      this.locked = true;
      return bad('3 incorrect attempts. Card locked for security.');
    }
    return bad(this.pin === '1234' ? 'Incorrect PIN. Try 1234.' : 'Incorrect PIN. Use your new PIN.');
  }

  changePin(pin: string) {
    if (!/^\d{4}$/.test(pin)) throw new Error('New PIN must be exactly 4 digits.');
    this.pin = pin;
    this.failed = 0;
    return { success: true, message: 'PIN updated.' };
  }

  dispense(amount: number, commit: boolean, override?: { denominations: number[]; stock: number[] }) {
    if (!Number.isFinite(amount)) throw new Error("Missing or invalid 'amount'");
    amount = Math.trunc(amount);
    const res = override
      ? dispenseNotes(amount, override.denominations, override.stock)
      : dispenseNotes(amount, this.D, this.C);
    if (!override && commit) {
      if (amount > this.balance) {
        res.success = false;
        res.flowStage = 'INVALID_AMOUNT';
        res.errorType = 'INSUFFICIENT_BALANCE';
        res.message = `Insufficient account balance (Available: ${this.balance}).`;
      } else if (res.success) {
        this.C = [...res.stockAfter];
        this.balance -= amount;
      }
      this.history.unshift({
        id: this.nextId++, timestamp: new Date().toLocaleTimeString('en-GB'), amount, success: res.success,
        totalNotes: res.totalNotesDispensed, message: res.message, greedyStatus: res.greedy.status,
        greedyNotes: res.greedy.totalNotes, executionTimeUs: res.executionTimeUs,
        denominations: res.denominations, dispensed: res.dispensed,
      });
      this.history.length = Math.min(this.history.length, 30);
    }
    this.last = res;
    return { result: structuredClone(res), state: this.state() };
  }

  refill(stock?: number[]) {
    if (stock) {
      if (stock.length !== this.D.length) throw new Error('Stock array length must match current denominations');
      this.C = stock.map((n) => Math.max(0, Math.trunc(n) || 0));
      this.cap = this.cap.map((m, i) => Math.max(m, this.C[i]));
    } else {
      this.C = [...this.cap];
    }
    return this.state();
  }

  reset() {
    this.balance = 100000;
    this.pin = '1234';
    this.nextId = 1001;
    this.history = [];
    return this.applyPreset('default');
  }
}

export const engine = new Engine();
