import { asset } from '../utils/assets';
import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MonitorSmartphone,
  Receipt,
} from 'lucide-react';
import type { ATMState, ATMSessionStage, DPResult, TransactionRecord } from '../types/atm';
import { getDenomColor } from '../utils/sound';

interface SimulatorPanelProps {
  atmState: ATMState;
  sessionStage: ATMSessionStage;
  lastResult: DPResult | null;
  onViewReceipt: (tx?: TransactionRecord) => void;
}

const STAGE_LABEL: Record<ATMSessionStage, string> = {
  WELCOME: 'Click the glowing EMV Card Slot (or press ENT on 3D Keypad)',
  READING_CARD: 'Reading EMV Chip...',
  PIN_ENTRY: 'Enter PIN (1234) on keyboard or 3D Keypad & press ENT',
  MAIN_MENU: 'Press the physical Side Buttons beside the 3D ATM screen',
  FAST_CASH: 'Press a Side Button to dispense Fast Cash',
  SELECT_AMOUNT: 'Type any amount on keyboard/3D Keypad & press ENT',
  BALANCE_INQUIRY: 'Viewing Account Balance on the 3D ATM screen',
  MINI_STATEMENT: 'Viewing Mini Statement on the 3D ATM screen',
  CHANGE_PIN: 'Enter new 4-digit PIN & press ENT',
  DISPENSING: 'Optimizing notes & feeding cartridges...',
  RESULT: 'Click the 3D cash to fan notes or click the 3D Receipt to read it — Side Buttons continue or eject',
  ERROR: 'Transaction declined — press Side Buttons to Retry or Eject',
  THANK_YOU: 'Ejecting EMV card — session closing',
};

export const SimulatorPanel: React.FC<SimulatorPanelProps> = ({
  atmState,
  sessionStage,
  lastResult,
  onViewReceipt,
}) => {
  const [flippedDispensed, setFlippedDispensed] = useState<Record<number, boolean>>({});
  const [flippedCartridge, setFlippedCartridge] = useState<Record<number, boolean>>({});
  const hasTexture = (d: number) => d === 500 || d === 200 || d === 100 || d === 50;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Live Account & Vault Status */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <MonitorSmartphone size={17} color="#fb923c" />
            ATM Status
          </div>
          <span className="tag tag-emerald mono">READY</span>
        </div>

        <div
          style={{
            padding: '9px 12px',
            borderRadius: 10,
            background: 'rgba(249, 115, 22, 0.1)',
            border: '1px solid rgba(251, 146, 60, 0.32)',
            fontSize: 12,
            color: '#fed7aa',
            lineHeight: 1.45,
          }}
        >
          {STAGE_LABEL[sessionStage]}
        </div>

        <div className="grid-2">
          <div className="stat-box">
            <div className="stat-label">Vault Cash</div>
            <div className="stat-value mono" style={{ color: '#34d399' }}>
              ₹{atmState.totalCash.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Account Balance</div>
            <div className="stat-value mono" style={{ color: '#38bdf8' }}>
              ₹{atmState.accountBalance.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* Dispensed Real Currency Note Breakdown */}
      {lastResult && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              {lastResult.success ? (
                <CheckCircle2 size={17} color="#34d399" />
              ) : (
                <AlertTriangle size={17} color="#fb7185" />
              )}
              {lastResult.success
                ? `Dispensed: ₹${lastResult.requestedAmount.toLocaleString('en-IN')}`
                : 'Transaction Declined'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`tag ${lastResult.success ? 'tag-emerald' : 'tag-rose'} mono`}>
                {lastResult.success ? `${lastResult.totalNotesDispensed} notes` : 'FAILED'}
              </span>
              {lastResult.success && (
                <button
                  className="btn-secondary"
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                  onClick={() => onViewReceipt()}
                >
                  <Receipt size={13} /> Receipt
                </button>
              )}
            </div>
          </div>

          {!lastResult.success && (
            <div style={{ fontSize: 12, color: '#fecdd3' }}>{lastResult.message}</div>
          )}

          {lastResult.success && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))', gap: 8 }}>
              {lastResult.denominations.map((d, idx) => {
                const cnt = lastResult.dispensed[idx];
                if (cnt <= 0) return null;
                const c = getDenomColor(d);
                const showBack = Boolean(flippedDispensed[d]);
                return (
                  <div
                    key={`${d}-${idx}`}
                    onClick={() =>
                      hasTexture(d) && setFlippedDispensed((prev) => ({ ...prev, [d]: !prev[d] }))
                    }
                    style={{
                      background: c.bg,
                      border: `1px solid ${c.border}`,
                      borderRadius: 10,
                      padding: 8,
                      cursor: hasTexture(d) ? 'pointer' : 'default',
                    }}
                    title={hasTexture(d) ? 'Click to flip Front / Back' : undefined}
                  >
                    {hasTexture(d) && (
                      <img
                        src={asset(`${d}-${showBack ? 'back' : 'front'}`)}
                        alt={`₹${d} ${showBack ? 'Back' : 'Front'}`}
                        style={{
                          width: '100%',
                          height: 62,
                          objectFit: 'cover',
                          borderRadius: 5,
                          marginBottom: 6,
                          border: '1px solid rgba(255,255,255,0.22)',
                        }}
                      />
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="mono" style={{ fontSize: 13, fontWeight: 700 }}>
                        ₹{d} × {cnt}
                      </div>
                      {hasTexture(d) && (
                        <span className="mono" style={{ fontSize: 10, color: '#cbd5e1' }}>
                          {showBack ? 'BACK' : 'FRONT'} ↻
                        </span>
                      )}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: '#cbd5e1' }}>
                      = ₹{(d * cnt).toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Cartridge Inventory with Real Note Photos */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">Cash Cartridges</div>
          <span className="card-sub">Click note to flip Front/Back</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {atmState.denominations.map((d, idx) => {
            const count = atmState.stock[idx] ?? 0;
            const max = atmState.maxCapacity[idx] ?? 200;
            const pct = Math.min(100, Math.round((count / Math.max(max, 1)) * 100));
            const color = getDenomColor(d);
            const showBack = Boolean(flippedCartridge[d]);
            return (
              <div
                key={`${d}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 11,
                  padding: '7px 9px',
                  borderRadius: 10,
                  background: 'rgba(7, 11, 22, 0.72)',
                  border: '1px solid rgba(148, 163, 184, 0.14)',
                }}
              >
                {hasTexture(d) ? (
                  <img
                    src={asset(`${d}-${showBack ? 'back' : 'front'}`)}
                    alt={`₹${d} ${showBack ? 'Back' : 'Front'}`}
                    onClick={() =>
                      setFlippedCartridge((prev) => ({ ...prev, [d]: !prev[d] }))
                    }
                    title="Click to flip Front / Back"
                    style={{
                      width: 82,
                      height: 40,
                      objectFit: 'cover',
                      borderRadius: 5,
                      border: `1px solid ${color.border}`,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    className="mono"
                    style={{
                      width: 82,
                      height: 40,
                      borderRadius: 5,
                      background: color.bg,
                      border: `1px solid ${color.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 13,
                      flexShrink: 0,
                    }}
                  >
                    ₹{d}
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: color.border }}>
                      ₹{d}
                    </span>
                    <span className="mono" style={{ fontSize: 12, color: '#e2e8f0', whiteSpace: 'nowrap' }}>
                      {count} notes • ₹{(count * d).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: 7,
                      background: 'rgba(15, 23, 42, 0.95)',
                      borderRadius: 999,
                      overflow: 'hidden',
                      border: '1px solid rgba(148,163,184,0.14)',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: count === 0 ? '#f43f5e' : color.hex,
                        transition: 'width 0.35s ease',
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Transaction Audit Log */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">Recent Transactions</div>
          <span className="card-sub">{atmState.history.length} total</span>
        </div>
        {atmState.history.length === 0 ? (
          <div className="card-sub">No transactions yet. Insert your card on the 3D ATM to begin.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 190, overflowY: 'auto' }}>
            {atmState.history.map((tx) => (
              <div
                key={tx.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: 'rgba(7, 11, 22, 0.65)',
                  border: '1px solid rgba(148,163,184,0.12)',
                  fontSize: 12,
                }}
              >
                <div>
                  <span className="mono" style={{ fontWeight: 700, color: tx.success ? '#34d399' : '#fb7185' }}>
                    #{tx.id} • ₹{tx.amount.toLocaleString('en-IN')}
                  </span>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{tx.message}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div className="mono" style={{ fontSize: 11.5, color: '#fb923c' }}>
                      {tx.success ? `${tx.totalNotes} notes` : 'REJECTED'}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: '#71717a' }}>
                      {tx.timestamp}
                    </div>
                  </div>
                  {tx.success && (
                    <button
                      className="btn-secondary"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => onViewReceipt(tx)}
                      title="View Receipt"
                    >
                      <Receipt size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
