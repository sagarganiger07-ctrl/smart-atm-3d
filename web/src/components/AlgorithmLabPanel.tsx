import React from 'react';
import { Activity, Binary, GitBranch, Layers } from 'lucide-react';
import type { DPResult } from '../types/atm';
import { getDenomColor } from '../utils/sound';

interface AlgorithmLabPanelProps {
  lastResult: DPResult | null;
  onRunWorkedExample: () => void;
}

export const AlgorithmLabPanel: React.FC<AlgorithmLabPanelProps> = ({
  lastResult,
  onRunWorkedExample,
}) => {
  if (!lastResult) {
    return (
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Binary size={17} color="#fb923c" />
            Bounded DP Execution Inspector
          </div>
        </div>
        <p className="card-sub">
          Perform a withdrawal or click below to test a sample withdrawal (<code className="mono">₹1,250</code>) and inspect GCD scaling, Binary-Split bundles, 1D DP transitions, and backtracking steps.
        </p>
        <button className="btn-primary" onClick={onRunWorkedExample}>
          Run Sample Withdrawal (₹1,250)
        </button>
      </div>
    );
  }

  const flowStage = lastResult.flowStage;

  const flowNodes = [
    { id: 'START', label: '1. Read W and ATM Stock C[]', active: true },
    {
      id: 'VALID',
      label: `2. Valid? W > 0, W % ${lastResult.gcdUnit} == 0, W ≤ ₹${lastResult.totalCashBefore}`,
      active: true,
      branch: flowStage === 'INVALID_AMOUNT' ? 'NO -> Invalid Amount' : 'YES',
      isError: flowStage === 'INVALID_AMOUNT',
    },
    {
      id: 'SPLIT_DP',
      label: `3. Binary Split (${lastResult.bundleCountS} bundles) + 0-1 DP (${lastResult.dpOperations.toLocaleString()} ops)`,
      active: flowStage !== 'INVALID_AMOUNT',
    },
    {
      id: 'CHECK_INF',
      label: '4. Is best[W/g] == ∞ ?',
      active: flowStage !== 'INVALID_AMOUNT',
      branch: flowStage === 'IMPOSSIBLE' ? 'YES -> Cannot Dispense' : flowStage === 'OPTIMAL_DISPENSE' ? 'NO -> Feasible' : '',
      isError: flowStage === 'IMPOSSIBLE',
    },
    {
      id: 'BACKTRACK',
      label: `5. Backtrack choice[] & Update C[] (${lastResult.totalNotesDispensed} notes)`,
      active: flowStage === 'OPTIMAL_DISPENSE',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Complexity & Scaling Telemetry */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Activity size={17} color="#fb923c" />
            Optimization Telemetry
          </div>
          <span className="tag tag-emerald mono">{lastResult.executionTimeUs.toFixed(2)} μs</span>
        </div>

        <div className="grid-3">
          <div className="stat-box">
            <div className="stat-label">GCD Scale (g)</div>
            <div className="stat-value mono">₹{lastResult.gcdUnit}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Scaled Target W/g</div>
            <div className="stat-value mono" style={{ color: '#22d3ee' }}>
              {lastResult.wScaled}
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Bundles (S)</div>
            <div className="stat-value mono" style={{ color: '#a78bfa' }}>
              {lastResult.bundleCountS}
            </div>
          </div>
        </div>

        <div style={{ fontSize: 11.5, color: '#94a3b8' }} className="mono">
          Time Complexity: O((W / g) × S) = {lastResult.wScaled} × {lastResult.bundleCountS} • Actual transitions: {lastResult.dpOperations.toLocaleString()}
        </div>
      </div>

      {/* Interactive PDF Figure 1 Flow Diagram */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <GitBranch size={17} color="#34d399" />
            Algorithm Execution Flow
          </div>
          <span className={`tag ${lastResult.success ? 'tag-emerald' : 'tag-rose'} mono`}>
            {flowStage}
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {flowNodes.map((n) => (
            <div
              key={n.id}
              style={{
                padding: '8px 11px',
                borderRadius: 9,
                border: `1px solid ${
                  !n.active
                    ? 'rgba(148,163,184,0.1)'
                    : n.isError
                    ? 'rgba(244,63,94,0.5)'
                    : 'rgba(16,185,129,0.45)'
                }`,
                background: !n.active
                  ? 'rgba(15,23,42,0.35)'
                  : n.isError
                  ? 'rgba(244,63,94,0.12)'
                  : 'rgba(16,185,129,0.1)',
                opacity: n.active ? 1 : 0.45,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
              }}
            >
              <span>{n.label}</span>
              {n.branch && (
                <span className={`tag ${n.isError ? 'tag-rose' : 'tag-cyan'} mono`}>{n.branch}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Binary Splitting Bundles */}
      {lastResult.bundles.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Layers size={17} color="#a78bfa" />
              Binary-Split Bundles[] (Powers of 2)
            </div>
            <span className="card-sub">{lastResult.bundles.length} 0-1 items</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
            {lastResult.bundles.map((b) => {
              const used = lastResult.backtrackSteps.some((s) => s.bundleIdx === b.index);
              const color = getDenomColor(b.denomVal);
              return (
                <div
                  key={b.index}
                  className="mono"
                  style={{
                    padding: '5px 8px',
                    borderRadius: 7,
                    fontSize: 11,
                    background: used ? color.bg : 'rgba(7, 11, 22, 0.7)',
                    border: `1px solid ${used ? color.border : 'rgba(148,163,184,0.16)'}`,
                    color: used ? '#f8fafc' : '#94a3b8',
                  }}
                >
                  #{b.index}: {b.count}×₹{b.denomVal} (v={b.scaledVal})
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Backtracking Path */}
      {lastResult.backtrackSteps.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Backtracking choice[] Reconstruction</div>
            <span className="tag tag-emerald mono">{lastResult.totalNotesDispensed} notes min</span>
          </div>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>From</th>
                <th>Bundle Picked</th>
                <th>Notes</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {lastResult.backtrackSteps.map((s, i) => (
                <tr key={i}>
                  <td>₹{s.fromAmount} ({s.fromScaled})</td>
                  <td style={{ color: getDenomColor(s.denomVal).border }}>
                    #{s.bundleIdx} (₹{s.denomVal})
                  </td>
                  <td>+{s.notesTaken}</td>
                  <td>₹{s.toAmount} ({s.toScaled})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Sampled 1D DP Table */}
      {lastResult.dpSampleAmounts.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">1D DP Table best[0..W/g] (Sampled States)</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {lastResult.dpSampleAmounts.map((amt, i) => {
              const val = lastResult.dpSampleBest[i];
              return (
                <div
                  key={amt}
                  className="mono"
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: 11,
                    background: amt === lastResult.requestedAmount ? 'rgba(16,185,129,0.2)' : 'rgba(7,11,22,0.7)',
                    border: `1px solid ${amt === lastResult.requestedAmount ? '#34d399' : 'rgba(148,163,184,0.14)'}`,
                  }}
                >
                  <span style={{ color: '#94a3b8' }}>₹{amt}: </span>
                  <strong style={{ color: val < 0 ? '#fb7185' : '#f8fafc' }}>
                    {val < 0 ? '∞' : val}
                  </strong>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
