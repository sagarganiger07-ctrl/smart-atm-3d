import React from 'react';
import { Printer, X } from 'lucide-react';
import type { ATMState, ATMSessionStage, DPResult, TransactionRecord } from '../types/atm';

export interface ReceiptData {
  txId: number;
  timestamp: string;
  dateStr: string;
  type: 'CASH WITHDRAWAL' | 'BALANCE INQUIRY' | 'MINI STATEMENT';
  amount?: number;
  totalNotes?: number;
  denominations?: number[];
  dispensed?: number[];
  accountBalance: number;
  recentHistory?: TransactionRecord[];
}

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
}

export function buildReceiptData(
  atmState: ATMState,
  sessionStage: ATMSessionStage,
  lastResult: DPResult | null,
  overrideTx?: TransactionRecord
): ReceiptData {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (overrideTx) {
    return {
      txId: overrideTx.id,
      timestamp: overrideTx.timestamp,
      dateStr,
      type: 'CASH WITHDRAWAL',
      amount: overrideTx.amount,
      totalNotes: overrideTx.totalNotes,
      denominations: overrideTx.denominations,
      dispensed: overrideTx.dispensed,
      accountBalance: atmState.accountBalance,
    };
  }

  if (sessionStage === 'BALANCE_INQUIRY') {
    return {
      txId: (atmState.history[0]?.id ?? 1000) + 1,
      timestamp: now.toTimeString().slice(0, 8),
      dateStr,
      type: 'BALANCE INQUIRY',
      accountBalance: atmState.accountBalance,
    };
  }

  if (sessionStage === 'MINI_STATEMENT') {
    return {
      txId: (atmState.history[0]?.id ?? 1000) + 1,
      timestamp: now.toTimeString().slice(0, 8),
      dateStr,
      type: 'MINI STATEMENT',
      accountBalance: atmState.accountBalance,
      recentHistory: atmState.history.slice(0, 5),
    };
  }

  const latest = atmState.history[0];
  return {
    txId: latest?.id ?? 1001,
    timestamp: latest?.timestamp ?? now.toTimeString().slice(0, 8),
    dateStr,
    type: 'CASH WITHDRAWAL',
    amount: lastResult?.requestedAmount ?? latest?.amount ?? 0,
    totalNotes: lastResult?.totalNotesDispensed ?? latest?.totalNotes ?? 0,
    denominations: lastResult?.denominations ?? latest?.denominations ?? [],
    dispensed: lastResult?.dispensed ?? latest?.dispensed ?? [],
    accountBalance: atmState.accountBalance,
  };
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ receipt, onClose }) => {
  if (!receipt) return null;

  const serratedTop = {
    background:
      'linear-gradient(-45deg, #f6f4ee 6px, transparent 0), linear-gradient(45deg, #f6f4ee 6px, transparent 0)',
    backgroundSize: '12px 12px',
    height: 10,
    width: '100%',
  };

  const serratedBottom = {
    background:
      'linear-gradient(135deg, #f6f4ee 6px, transparent 0), linear-gradient(-135deg, #f6f4ee 6px, transparent 0)',
    backgroundSize: '12px 12px',
    height: 10,
    width: '100%',
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        overflowY: 'auto',
        inset: 0,
        background: 'rgba(4, 6, 12, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'safe center',
        justifyContent: 'center',
        zIndex: 100,
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 360,
          maxWidth: '94vw',
          display: 'flex',
          flexDirection: 'column',
          filter: 'drop-shadow(0 25px 45px rgba(0,0,0,0.65))',
        }}
      >
        <div style={serratedTop} />

        <div
          className="mono"
          style={{
            background: '#f6f4ee',
            color: '#18181b',
            padding: '18px 22px 20px',
            fontSize: 12,
            lineHeight: 1.55,
          }}
        >
          {/* Bank Receipt Header */}
          <div style={{ textAlign: 'center', borderBottom: '1.5px dashed #71717a', paddingBottom: 10, marginBottom: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '0.06em' }}>SMART BANK ATM</div>
            <div style={{ fontSize: 10.5, color: '#52525b' }}>CUSTOMER TRANSACTION ADVICE</div>
            <div style={{ fontSize: 10, color: '#71717a', marginTop: 2 }}>ATM ID: SB-KLE-042 • TERMINAL 01</div>
          </div>

          {/* Metadata */}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <span>DATE: {receipt.dateStr}</span>
            <span>TIME: {receipt.timestamp}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <span>TXN NO: #{receipt.txId}</span>
            <span>CARD: **** 4361</span>
          </div>

          <div style={{ borderTop: '1.5px dashed #71717a', margin: '10px 0', paddingTop: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 12.5, textAlign: 'center', marginBottom: 6 }}>
              {receipt.type}
            </div>

            {receipt.type === 'CASH WITHDRAWAL' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 800, marginBottom: 6 }}>
                  <span>AMOUNT DISPENSED:</span>
                  <span>₹{(receipt.amount ?? 0).toLocaleString('en-IN')}.00</span>
                </div>

                {receipt.denominations && receipt.dispensed && (
                  <div style={{ background: 'rgba(0,0,0,0.04)', padding: '6px 8px', borderRadius: 4, marginBottom: 8 }}>
                    <div style={{ fontSize: 10.5, color: '#52525b', marginBottom: 3 }}>NOTE BREAKDOWN ({receipt.totalNotes} NOTES):</div>
                    {receipt.denominations.map((d, idx) => {
                      const cnt = receipt.dispensed?.[idx] ?? 0;
                      if (cnt <= 0) return null;
                      return (
                        <div key={d} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span>₹{d} × {cnt}</span>
                          <span>₹{(d * cnt).toLocaleString('en-IN')}.00</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {receipt.type === 'MINI STATEMENT' && (
              <div style={{ marginBottom: 8 }}>
                {receipt.recentHistory && receipt.recentHistory.length > 0 ? (
                  receipt.recentHistory.map((tx) => (
                    <div key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span>{tx.timestamp} #{tx.id}</span>
                      <span>₹{tx.amount.toLocaleString('en-IN')} ({tx.success ? 'DR' : 'FAIL'})</span>
                    </div>
                  ))
                ) : (
                  <div style={{ textAlign: 'center', fontSize: 11, color: '#52525b' }}>NO RECENT TRANSACTIONS</div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 12.5, borderTop: '1px solid #d4d4d8', paddingTop: 6 }}>
              <span>AVAIL BALANCE:</span>
              <span>₹{receipt.accountBalance.toLocaleString('en-IN')}.00</span>
            </div>
          </div>

          {/* Barcode & Footer */}
          <div style={{ borderTop: '1.5px dashed #71717a', paddingTop: 10, textAlign: 'center' }}>
            <div style={{ fontSize: 10, color: '#52525b', marginBottom: 6 }}>
              RESPONSE CODE: 000 (APPROVED)
            </div>
            <div
              style={{
                height: 26,
                width: '78%',
                margin: '0 auto 6px',
                background:
                  'repeating-linear-gradient(90deg, #18181b 0px, #18181b 2px, transparent 2px, transparent 4px, #18181b 4px, #18181b 5px, transparent 5px, transparent 8px)',
              }}
            />
            <div style={{ fontSize: 10.5, fontWeight: 700 }}>THANK YOU FOR BANKING WITH US</div>
            <div style={{ fontSize: 9.5, color: '#71717a' }}>PLEASE RETAIN FOR YOUR RECORDS</div>
          </div>

          {/* Modal Action Buttons */}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button
              onClick={() => window.print()}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: 7,
                border: '1px solid #27272a',
                background: '#18181b',
                color: '#f4f4f5',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Printer size={14} /> Print
            </button>
            <button
              onClick={onClose}
              style={{
                padding: '8px 14px',
                borderRadius: 7,
                border: '1px solid #a1a1aa',
                background: '#e4e4e7',
                color: '#18181b',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <X size={14} /> Close
            </button>
          </div>
        </div>

        <div style={serratedBottom} />
      </div>
    </div>
  );
};
