export interface BundleItem {
  index: number;
  denomIdx: number;
  denomVal: number;
  count: number;
  scaledVal: number;
}

export interface BacktrackStep {
  fromScaled: number;
  toScaled: number;
  fromAmount: number;
  toAmount: number;
  bundleIdx: number;
  denomIdx: number;
  denomVal: number;
  notesTaken: number;
}

export interface GreedyResult {
  success: boolean;
  status: 'OPTIMAL' | 'SUBOPTIMAL' | 'FAILED' | 'SUCCEEDED' | string;
  message: string;
  totalNotes: number;
  remainder: number;
  dispensed: number[];
}

export interface DPResult {
  success: boolean;
  flowStage: 'INVALID_AMOUNT' | 'IMPOSSIBLE' | 'OPTIMAL_DISPENSE' | string;
  errorType: string;
  message: string;
  requestedAmount: number;
  gcdUnit: number;
  wScaled: number;
  totalCashBefore: number;
  totalCashAfter: number;
  totalNotesDispensed: number;
  bundleCountS: number;
  dpOperations: number;
  executionTimeUs: number;
  denominations: number[];
  stockBefore: number[];
  stockAfter: number[];
  dispensed: number[];
  bundles: BundleItem[];
  backtrackSteps: BacktrackStep[];
  dpSampleAmounts: number[];
  dpSampleBest: number[];
  greedy: GreedyResult;
}

export interface TransactionRecord {
  id: number;
  timestamp: string;
  amount: number;
  success: boolean;
  totalNotes: number;
  message: string;
  greedyStatus: string;
  greedyNotes: number;
  executionTimeUs: number;
  denominations: number[];
  dispensed: number[];
}

export interface ATMState {
  backend: string;
  activePreset: string;
  denominations: number[];
  stock: number[];
  maxCapacity: number[];
  totalCash: number;
  gcdUnit: number;
  accountBalance: number;
  cardLocked: boolean;
  failedPinAttempts: number;
  history: TransactionRecord[];
  lastResult: DPResult | null;
}

export type ATMSessionStage =
  | 'WELCOME'
  | 'READING_CARD'
  | 'PIN_ENTRY'
  | 'MAIN_MENU'
  | 'FAST_CASH'
  | 'SELECT_AMOUNT'
  | 'BALANCE_INQUIRY'
  | 'MINI_STATEMENT'
  | 'CHANGE_PIN'
  | 'DISPENSING'
  | 'RESULT'
  | 'ERROR'
  | 'THANK_YOU';

export type CameraPreset = 'front' | 'xray' | 'dispenser' | 'overview';

export type ActiveTab = 'simulator' | 'algorithm' | 'greedy-lab' | 'vault';
