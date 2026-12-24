import { asset } from '../utils/assets';
import React, { useEffect, useState } from 'react';
import { PackagePlus, RefreshCw, RotateCcw, Save } from 'lucide-react';
import type { ATMState } from '../types/atm';
import { getDenomColor } from '../utils/sound';

interface VaultPanelProps {
  atmState: ATMState;
  selectedCartridge: number | null;
  onRefillAll: () => void;
  onUpdateStock: (stock: number[]) => void;
  onApplyPreset: (preset: string) => void;
  onResetSystem: () => void;
}

export const VaultPanel: React.FC<VaultPanelProps> = ({
  atmState,
  selectedCartridge,
  onRefillAll,
  onUpdateStock,
  onApplyPreset,
  onResetSystem,
}) => {
  const [draftStock, setDraftStock] = useState<number[]>(atmState.stock);
  const hasTexture = (d: number) => d === 500 || d === 200 || d === 100 || d === 50;

  useEffect(() => {
    setDraftStock(atmState.stock);
  }, [atmState.stock]);

  const setCount = (idx: number, val: number) => {
    const next = [...draftStock];
    next[idx] = Math.max(0, Math.min(200, Math.floor(val || 0)));
    setDraftStock(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <PackagePlus size={17} color="#10b981" />
            Cartridge Vault Manager
          </div>
          <span className="tag tag-cyan mono">X-Ray Synced</span>
        </div>
        <p className="card-sub">
          Adjust finite cartridge note counts <code className="mono">C[i]</code> directly or load a test scenario. Toggle <strong>X-Ray Vault</strong> to watch physical note stacks resize live inside the 3D ATM.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          <button className="btn-secondary" onClick={() => onApplyPreset('default')}>
            Standard INR (500 / 200 / 100 / 50)
          </button>
          <button className="btn-secondary" onClick={() => onApplyPreset('pdf_greedy_trap')}>
            Greedy Failure Case
          </button>
          <button className="btn-secondary" onClick={() => onApplyPreset('suboptimal_greedy')}>
            Suboptimal Greedy Case
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
          {atmState.denominations.map((d, idx) => {
            const c = getDenomColor(d);
            const isSel = selectedCartridge === idx;
            const val = draftStock[idx] ?? 0;
            const max = atmState.maxCapacity[idx] ?? 200;
            return (
              <div
                key={`${d}-${idx}`}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: isSel ? 'rgba(249,115,22,0.12)' : 'rgba(7,11,22,0.65)',
                  border: `1px solid ${isSel ? '#fb923c' : 'rgba(148,163,184,0.15)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {hasTexture(d) && (
                      <img
                        src={asset(`${d}-front`)}
                        alt={`₹${d}`}
                        style={{
                          width: 68,
                          height: 34,
                          objectFit: 'cover',
                          borderRadius: 4,
                          border: `1px solid ${c.border}`,
                        }}
                      />
                    )}
                    <span className="mono" style={{ fontWeight: 700, color: c.border }}>
                      ₹{d} Cassette
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      className="btn-secondary mono"
                      style={{ padding: '2px 8px' }}
                      onClick={() => setCount(idx, 0)}
                    >
                      Empty
                    </button>
                    <input
                      type="number"
                      className="input-field mono"
                      style={{ width: 78, padding: '4px 8px', fontSize: 13 }}
                      value={val}
                      onChange={(e) => setCount(idx, Number(e.target.value))}
                    />
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(max, 200)}
                  value={val}
                  onChange={(e) => setCount(idx, Number(e.target.value))}
                  style={{ accentColor: c.hex, width: '100%' }}
                />
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button className="btn-primary" style={{ flex: 1 }} onClick={() => onUpdateStock(draftStock)}>
            <Save size={15} />
            Apply Stock
          </button>
          <button className="btn-secondary" onClick={onRefillAll}>
            <RefreshCw size={15} />
            Refill Max
          </button>
          <button className="btn-danger" onClick={onResetSystem}>
            <RotateCcw size={15} />
            Reset
          </button>
        </div>
      </div>
    </div>
  );
};
