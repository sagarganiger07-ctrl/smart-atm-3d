import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2, FlaskConical, Play, Sparkles } from 'lucide-react';
import { atmApi } from '../utils/api';
import type { DPResult } from '../types/atm';

interface GreedyLabPanelProps {
  onApplyPresetTo3D: (preset: string, amount: number) => void;
}

const SCENARIOS = [
  {
    id: 'pdf_greedy_trap',
    title: 'Greedy Failure Case',
    desc: 'ATM holds {500: 1, 200: 3, 100: 0}. Customer requests ₹600. Greedy picks 500 and fails on remainder 100!',
    denominations: [500, 200, 100],
    stock: [1, 3, 0],
    amount: 600,
  },
  {
    id: 'suboptimal_greedy',
    title: 'Greedy Suboptimal Note Count',
    desc: 'ATM holds {500: 1, 400: 2, 100: 3}. Customer requests ₹800. Greedy uses 4 notes (500+3×100) vs DP 2 notes (2×400)!',
    denominations: [500, 400, 100],
    stock: [1, 2, 3],
    amount: 800,
  },
  {
    id: 'pdf_worked_example',
    title: 'Standard Optimal Case (₹1,250)',
    desc: 'ATM holds {500: 2, 200: 5, 100: 10, 50: 10}. Customer requests ₹1,250 → 2×500 + 1×200 + 1×50 = 4 notes.',
    denominations: [500, 200, 100, 50],
    stock: [2, 5, 10, 10],
    amount: 1250,
  },
];

export const GreedyLabPanel: React.FC<GreedyLabPanelProps> = ({ onApplyPresetTo3D }) => {
  const [selected, setSelected] = useState(SCENARIOS[0]);
  const [customAmount, setCustomAmount] = useState(String(SCENARIOS[0].amount));
  const [simResult, setSimResult] = useState<DPResult | null>(null);
  const [running, setRunning] = useState(false);

  const runComparison = async (scenario = selected, amtOverride?: number) => {
    setRunning(true);
    try {
      const amt = amtOverride ?? Number(customAmount);
      const { result } = await atmApi.dispense(amt, false, {
        denominations: scenario.denominations,
        stock: scenario.stock,
      });
      setSimResult(result);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <FlaskConical size={17} color="#fb923c" />
            Greedy vs. Bounded DP Comparison
          </div>
          <span className="tag tag-amber">Interactive Lab</span>
        </div>
        <p className="card-sub">
          Test why simple Greedy fails under finite cartridge inventory, then compare it side-by-side against our C++ Bounded Dynamic Programming solver.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {SCENARIOS.map((sc) => {
            const active = selected.id === sc.id;
            return (
              <button
                key={sc.id}
                onClick={() => {
                  setSelected(sc);
                  setCustomAmount(String(sc.amount));
                  runComparison(sc, sc.amount);
                }}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${active ? 'rgba(249,115,22,0.55)' : 'rgba(255,255,255,0.08)'}`,
                  background: active ? 'rgba(249,115,22,0.12)' : 'rgba(10,11,17,0.72)',
                  color: '#f8fafc',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>{sc.title}</div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>{sc.desc}</div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <input
            type="number"
            className="input-field mono"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            placeholder="Amount W"
          />
          <button className="btn-primary" onClick={() => runComparison()} disabled={running}>
            <Play size={15} />
            Compare in C++
          </button>
          <button
            className="btn-secondary"
            onClick={() => onApplyPresetTo3D(selected.id, Number(customAmount))}
            title="Load this exact scenario onto the live 3D ATM Machine"
          >
            <Sparkles size={15} />
            Load to 3D ATM
          </button>
        </div>
      </div>

      {simResult && (
        <div className="grid-2">
          {/* Greedy Card */}
          <div
            className="card"
            style={{
              borderColor:
                simResult.greedy.status === 'OPTIMAL'
                  ? 'rgba(16,185,129,0.35)'
                  : simResult.greedy.status === 'SUBOPTIMAL'
                  ? 'rgba(245,158,11,0.45)'
                  : 'rgba(244,63,94,0.45)',
            }}
          >
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 13 }}>
                <AlertOctagon
                  size={16}
                  color={simResult.greedy.success ? '#fbbf24' : '#fb7185'}
                />
                Simple Greedy
              </div>
              <span
                className={`tag ${
                  simResult.greedy.status === 'OPTIMAL'
                    ? 'tag-emerald'
                    : simResult.greedy.status === 'SUBOPTIMAL'
                    ? 'tag-amber'
                    : 'tag-rose'
                } mono`}
              >
                {simResult.greedy.status}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#cbd5e1' }}>{simResult.greedy.message}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }} className="mono">
              {simResult.denominations.map((d, i) => (
                <div key={d} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: '#94a3b8' }}>₹{d}</span>
                  <span>{simResult.greedy.dispensed[i]} notes</span>
                </div>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 12, fontWeight: 700, marginTop: 'auto', color: simResult.greedy.success ? '#fbbf24' : '#fb7185' }}>
              {simResult.greedy.success
                ? `Total: ${simResult.greedy.totalNotes} notes`
                : `Stuck Remainder: ₹${simResult.greedy.remainder}`}
            </div>
          </div>

          {/* Bounded DP Card */}
          <div
            className="card"
            style={{
              borderColor: simResult.success ? 'rgba(16,185,129,0.5)' : 'rgba(244,63,94,0.45)',
            }}
          >
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 13 }}>
                <CheckCircle2 size={16} color={simResult.success ? '#34d399' : '#fb7185'} />
                C++ Bounded DP
              </div>
              <span className={`tag ${simResult.success ? 'tag-emerald' : 'tag-rose'} mono`}>
                {simResult.success ? 'OPTIMAL' : 'IMPOSSIBLE'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#cbd5e1' }}>{simResult.message}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }} className="mono">
              {simResult.denominations.map((d, i) => (
                <div key={d} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: '#94a3b8' }}>₹{d}</span>
                  <span style={{ color: simResult.dispensed[i] > 0 ? '#34d399' : '#64748b' }}>
                    {simResult.dispensed[i]} notes
                  </span>
                </div>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 12, fontWeight: 700, marginTop: 'auto', color: '#34d399' }}>
              {simResult.success
                ? `Optimal: ${simResult.totalNotesDispensed} notes (${simResult.executionTimeUs.toFixed(1)} μs)`
                : 'No valid subset exists'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
