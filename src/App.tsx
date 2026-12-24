import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Binary,
  Camera,
  CreditCard,
  Eye,
  FlaskConical,
  Package,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ATM3DScene } from './components/ATM3DScene';
import { SimulatorPanel } from './components/SimulatorPanel';
import { AlgorithmLabPanel } from './components/AlgorithmLabPanel';
import { GreedyLabPanel } from './components/GreedyLabPanel';
import { VaultPanel } from './components/VaultPanel';
import { ReceiptModal, buildReceiptData, type ReceiptData } from './components/ReceiptModal';
import { atmApi } from './utils/api';
import { sound } from './utils/sound';
import type { ATMState, ATMSessionStage, ActiveTab, CameraPreset, DPResult } from './types/atm';

const FALLBACK_STATE: ATMState = {
  backend: 'Connecting to C++14 Engine...',
  activePreset: 'default',
  denominations: [500, 200, 100, 50],
  stock: [140, 100, 100, 100],
  maxCapacity: [200, 200, 200, 200],
  totalCash: 105000,
  gcdUnit: 50,
  accountBalance: 100000,
  cardLocked: false,
  failedPinAttempts: 0,
  history: [],
  lastResult: null,
};

export function App() {
  const [atmState, setAtmState] = useState<ATMState>(FALLBACK_STATE);
  const [backendOnline, setBackendOnline] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulator');
  // Boot in authentic Real ATM Mode (Card out -> Insert Card -> Reading Chip -> PIN 1234 -> Menu -> Cash)
  const [instantMode, setInstantMode] = useState(false);
  const [sessionStage, setSessionStage] = useState<ATMSessionStage>('WELCOME');
  const [cardInserted, setCardInserted] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState<DPResult | null>(null);

  const [xrayMode, setXrayMode] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('front');
  const [selectedCartridge, setSelectedCartridge] = useState<number | null>(null);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const s = await atmApi.getState();
      setAtmState(s);
      setBackendOnline(true);
      if (s.lastResult) setLastResult(s.lastResult);
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const toggleSound = () => {
    const next = !soundEnabled;
    sound.enabled = next;
    setSoundEnabled(next);
  };

  const toggleXray = () => {
    const next = !xrayMode;
    setXrayMode(next);
    setCameraPreset(next ? 'xray' : 'front');
    sound.beep();
  };

  const handleInsertCard = () => {
    sound.cardInsert();
    setCardInserted(true);
    setPinInput('');
    setStatusMessage('');
    if (instantMode) {
      setSessionStage('SELECT_AMOUNT');
      return;
    }
    setSessionStage('READING_CARD');
    setTimeout(() => {
      setSessionStage('PIN_ENTRY');
    }, 750);
  };

  const handleEjectCard = () => {
    sound.cardEject();
    setCardInserted(false);
    setPinInput('');
    setStatusMessage('');
    setSessionStage('THANK_YOU');
    setTimeout(() => {
      setSessionStage('WELCOME');
    }, 1300);
  };

  const handleUnlockCard = async () => {
    const s = await atmApi.unlockCard();
    setAtmState(s);
    setPinInput('');
    setStatusMessage('');
    sound.success();
  };

  const handleVerifyPin = async () => {
    if (pinInput.length < 4) return;
    setLoading(true);
    try {
      const res = await atmApi.verifyPin(pinInput);
      await refreshState();
      if (res.valid) {
        sound.success();
        setStatusMessage('');
        setPinInput('');
        setSessionStage('MAIN_MENU');
      } else {
        sound.error();
        setStatusMessage(res.message);
        setPinInput('');
      }
    } catch (e) {
      sound.error();
      setStatusMessage(e instanceof Error ? e.message : 'C++ Backend unreachable');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNewPin = async () => {
    if (pinInput.length !== 4) return;
    setLoading(true);
    try {
      const res = await atmApi.changePin(pinInput);
      sound.success();
      setStatusMessage(res.message);
      setPinInput('');
      setTimeout(() => {
        setStatusMessage('');
        setSessionStage('MAIN_MENU');
      }, 1000);
    } catch (e) {
      sound.error();
      setStatusMessage(e instanceof Error ? e.message : 'Failed to update PIN');
    } finally {
      setLoading(false);
    }
  };

  const handleDispense = async (overrideAmount?: number) => {
    const amt = overrideAmount ?? Number(amountInput);
    if (!Number.isFinite(amt)) return;

    setLoading(true);
    setStatusMessage('');
    setSessionStage('DISPENSING');
    sound.startCashCheck();

    try {
      const { result, state } = await atmApi.dispense(amt, true);
      setAtmState(state);
      setBackendOnline(true);
      setLastResult(result);

      // Realistic cash counting + mechanical feeder sound & delay
      if (result.success) {
        setTimeout(() => sound.dispenseCash(result.totalNotesDispensed), 220);
      }

      setTimeout(() => {
        if (result.success) {
          setSessionStage('RESULT');
          sound.printReceipt();
        } else {
          sound.error();
          setStatusMessage(result.message);
          setSessionStage('ERROR');
        }
        setLoading(false);
      }, 1050);
    } catch (e) {
      sound.error();
      setStatusMessage(e instanceof Error ? e.message : 'Failed to connect to C++ backend');
      setSessionStage('ERROR');
      setLoading(false);
    }
  };

  const handleKeypadPress = (key: string) => {
    sound.keyPress(key);

    if (sessionStage === 'WELCOME') {
      if (key === 'ENTER') handleInsertCard();
      return;
    }

    if (sessionStage === 'PIN_ENTRY') {
      if (/^\d$/.test(key) && pinInput.length < 4) {
        setPinInput((p) => p + key);
      } else if (key === 'BACK') {
        setPinInput((p) => p.slice(0, -1));
      } else if (key === 'CLEAR') {
        setPinInput('');
      } else if (key === 'CANCEL') {
        handleEjectCard();
      } else if (key === 'ENTER') {
        handleVerifyPin();
      }
      return;
    }

    if (sessionStage === 'CHANGE_PIN') {
      if (/^\d$/.test(key) && pinInput.length < 4) {
        setPinInput((p) => p + key);
      } else if (key === 'BACK') {
        setPinInput((p) => p.slice(0, -1));
      } else if (key === 'CLEAR') {
        setPinInput('');
      } else if (key === 'CANCEL') {
        setPinInput('');
        setSessionStage('MAIN_MENU');
      } else if (key === 'ENTER') {
        handleSaveNewPin();
      }
      return;
    }

    if (sessionStage === 'MAIN_MENU' || sessionStage === 'FAST_CASH' || sessionStage === 'BALANCE_INQUIRY' || sessionStage === 'MINI_STATEMENT') {
      if (key === 'CANCEL') {
        handleEjectCard();
      } else if (key === 'CLEAR' && sessionStage !== 'MAIN_MENU') {
        setSessionStage('MAIN_MENU');
      }
      return;
    }

    if (sessionStage === 'SELECT_AMOUNT') {
      if (/^\d$/.test(key) && amountInput.length < 7) {
        setAmountInput((a) => (a === '0' ? key : a + key));
      } else if (key === 'BACK') {
        setAmountInput((a) => a.slice(0, -1));
      } else if (key === 'CLEAR') {
        setAmountInput('');
      } else if (key === 'CANCEL') {
        setSessionStage(instantMode ? 'SELECT_AMOUNT' : 'MAIN_MENU');
      } else if (key === 'ENTER') {
        handleDispense();
      }
      return;
    }

    if (sessionStage === 'RESULT' || sessionStage === 'ERROR') {
      if (key === 'ENTER' || key === 'CLEAR') {
        setSessionStage(instantMode ? 'SELECT_AMOUNT' : 'MAIN_MENU');
        setStatusMessage('');
      } else if (key === 'CANCEL') {
        handleEjectCard();
      }
    }
  };

  const handleSideKeyPress = (side: 'L' | 'R', row: number) => {
    sound.sideKey();

    if (sessionStage === 'PIN_ENTRY') {
      if (side === 'R' && row === 3) handleEjectCard();
      return;
    }

    if (sessionStage === 'MAIN_MENU') {
      if (side === 'L' && row === 0) {
        setAmountInput('');
        setSessionStage('SELECT_AMOUNT');
      }
      if (side === 'L' && row === 1) setSessionStage('FAST_CASH');
      if (side === 'L' && row === 2) {
        setSessionStage('BALANCE_INQUIRY');
        sound.printReceipt();
      }
      if (side === 'L' && row === 3) {
        setSessionStage('MINI_STATEMENT');
        sound.printReceipt();
      }
      if (side === 'R' && row === 0) {
        setPinInput('');
        setStatusMessage('');
        setSessionStage('CHANGE_PIN');
      }
      if (side === 'R' && row === 3) handleEjectCard();
      return;
    }

    if (sessionStage === 'FAST_CASH') {
      const leftAmts = [500, 600, 1250, 2000];
      const rightAmts = [3000, 5000];
      if (side === 'L') {
        setAmountInput(String(leftAmts[row]));
        handleDispense(leftAmts[row]);
      } else if (row < 2) {
        setAmountInput(String(rightAmts[row]));
        handleDispense(rightAmts[row]);
      } else if (row === 2) {
        setAmountInput('');
        setSessionStage('SELECT_AMOUNT');
      } else if (row === 3) {
        setSessionStage('MAIN_MENU');
      }
      return;
    }

    if (sessionStage === 'BALANCE_INQUIRY') {
      if (side === 'L' && row === 3) {
        setAmountInput('');
        setSessionStage('SELECT_AMOUNT');
      }
      if (side === 'R' && row === 2) setSessionStage('MAIN_MENU');
      if (side === 'R' && row === 3) handleEjectCard();
      return;
    }

    if (sessionStage === 'MINI_STATEMENT') {
      if (side === 'R' && row === 2) setSessionStage('MAIN_MENU');
      if (side === 'R' && row === 3) handleEjectCard();
      return;
    }

    if (sessionStage === 'CHANGE_PIN') {
      if (side === 'R' && row === 2) setPinInput('');
      if (side === 'R' && row === 3) {
        setPinInput('');
        setSessionStage('MAIN_MENU');
      }
      return;
    }

    if (sessionStage === 'SELECT_AMOUNT') {
      const leftAmts = [500, 600, 1250, 2000];
      if (side === 'L') {
        setAmountInput(String(leftAmts[row]));
        handleDispense(leftAmts[row]);
      } else if (row === 0) {
        setAmountInput('3000');
        handleDispense(3000);
      } else if (row === 1) {
        setSessionStage(instantMode ? 'SELECT_AMOUNT' : 'MAIN_MENU');
      } else if (row === 2) {
        setAmountInput('');
      } else if (row === 3) {
        handleDispense();
      }
      return;
    }

    if (sessionStage === 'RESULT' || sessionStage === 'ERROR') {
      if (side === 'L' && row === 3) {
        setStatusMessage('');
        setAmountInput('');
        setSessionStage(instantMode ? 'SELECT_AMOUNT' : 'MAIN_MENU');
      }
      if (side === 'R' && row === 3) handleEjectCard();
    }
  };

  // Allow typing PIN & withdrawal amount directly on PC keyboard when on 3D ATM tab
  const keypadHandlerRef = useRef(handleKeypadPress);
  keypadHandlerRef.current = handleKeypadPress;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'simulator') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (/^[0-9]$/.test(e.key)) {
        keypadHandlerRef.current(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        keypadHandlerRef.current('BACK');
      } else if (e.key === 'Delete') {
        keypadHandlerRef.current('CLEAR');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        keypadHandlerRef.current('ENTER');
      } else if (e.key === 'Escape') {
        keypadHandlerRef.current('CANCEL');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  // Crisp UI click sound on any HTML button press across the website
  useEffect(() => {
    const onButtonClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) {
        sound.uiClick();
      }
    };
    document.addEventListener('click', onButtonClick);
    return () => document.removeEventListener('click', onButtonClick);
  }, []);

  const handleApplyPresetTo3D = async (preset: string, amount?: number) => {
    const s = await atmApi.applyPreset(preset);
    setAtmState(s);
    setBackendOnline(true);
    setCardInserted(true);
    setSessionStage('SELECT_AMOUNT');
    if (amount !== undefined) {
      setAmountInput(String(amount));
    }
    setActiveTab('simulator');
    sound.success();
  };

  const handleRunWorkedExample = async () => {
    await handleApplyPresetTo3D('pdf_worked_example', 1250);
    await handleDispense(1250);
  };

  const handleUpdateStock = async (stock: number[]) => {
    const s = await atmApi.refill(stock);
    setAtmState(s);
    sound.success();
  };

  const handleRefillAll = async () => {
    const s = await atmApi.refill();
    setAtmState(s);
    sound.success();
  };

  const handleResetSystem = async () => {
    const s = await atmApi.reset();
    setAtmState(s);
    setLastResult(null);
    setStatusMessage('');
    setCardInserted(instantMode);
    setSessionStage(instantMode ? 'SELECT_AMOUNT' : 'WELCOME');
    sound.beep();
  };

  const tabs: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'simulator', label: '3D ATM', icon: <CreditCard size={14} /> },
    { id: 'algorithm', label: 'DP Inspector', icon: <Binary size={14} /> },
    { id: 'greedy-lab', label: 'Greedy vs DP', icon: <FlaskConical size={14} /> },
    { id: 'vault', label: 'Vault Stock', icon: <Package size={14} /> },
  ];

  return (
    <div className="app-shell">
      {/* Top Navigation */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">₹</div>
          <div>
            <div className="brand-title">Smart ATM 3D</div>
            <div className="brand-sub">Cash Optimization &amp; Interactive Banking Terminal</div>
          </div>
        </div>

        <nav className="nav-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`nav-tab ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <button
            className={`icon-btn ${xrayMode ? 'active' : ''}`}
            onClick={toggleXray}
            title="Open Armored Vault Door & Inspect 3D Cartridges"
          >
            <Eye size={14} />
            {xrayMode ? 'X-Ray Vault: ON' : 'X-Ray Vault'}
          </button>

          <button className="icon-btn" onClick={toggleSound} title="Toggle ATM Audio Effects">
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>

          <div className={`status-pill ${backendOnline ? '' : 'offline'}`}>
            <span className="pulse-dot" />
            {backendOnline ? 'Online' : 'Offline'}
          </div>
        </div>
      </header>

      {/* Main Split Workspace: 3D ATM Viewport + Right Interactive Panel */}
      <main className="workspace">
        <section className="viewport-pane">
          <div className="viewport-hud-top">
            <div className="hud-group">
              <div className="hud-badge">
                Vault: <strong className="mono" style={{ color: '#34d399' }}>₹{atmState.totalCash.toLocaleString('en-IN')}</strong>
              </div>
              <div className="hud-badge">
                Balance: <strong className="mono" style={{ color: '#fb923c' }}>₹{atmState.accountBalance.toLocaleString('en-IN')}</strong>
              </div>
            </div>
          </div>

          <ATM3DScene
            atmState={atmState}
            sessionStage={sessionStage}
            pinInput={pinInput}
            amountInput={amountInput}
            cardInserted={cardInserted}
            xrayMode={xrayMode}
            cameraPreset={cameraPreset}
            lastResult={lastResult}
            statusMessage={statusMessage}
            selectedCartridge={selectedCartridge}
            onSelectCartridge={(idx) => {
              setSelectedCartridge(idx);
              if (idx !== null) setActiveTab('vault');
            }}
            onKeypadPress={handleKeypadPress}
            onCardSlotClick={() => (cardInserted ? handleEjectCard() : handleInsertCard())}
            onSideKeyPress={handleSideKeyPress}
            onReceiptClick={() => {
              sound.fanNotes();
              setActiveReceipt(buildReceiptData(atmState, sessionStage, lastResult));
            }}
            onHoveredPartChange={setHoveredPart}
          />

          <div className="viewport-hud-bottom">
            <div className="camera-bar">
              {(
                [
                  { id: 'front', label: 'Front' },
                  { id: 'xray', label: 'Cartridges' },
                  { id: 'dispenser', label: 'Dispenser' },
                  { id: 'overview', label: 'Studio' },
                ] as { id: CameraPreset; label: string }[]
              ).map((c) => (
                <button
                  key={c.id}
                  className={`cam-btn ${cameraPreset === c.id ? 'active' : ''}`}
                  onClick={() => {
                    setCameraPreset(c.id);
                    if (c.id === 'xray' && !xrayMode) setXrayMode(true);
                    if (c.id === 'front' && xrayMode) setXrayMode(false);
                  }}
                >
                  <Camera size={12} />
                  {c.label}
                </button>
              ))}
            </div>

            <div className="inspector-hint">
              {hoveredPart ? (
                <span style={{ color: '#fb923c', fontWeight: 600 }}>{hoveredPart}</span>
              ) : (
                <span>Click 3D Card Slot • Enter PIN 1234 • Use Side Keys & Keypad</span>
              )}
            </div>
          </div>
        </section>

        <aside className="panel-pane">
          {activeTab === 'simulator' && (
            <SimulatorPanel
              atmState={atmState}
              sessionStage={sessionStage}
              lastResult={lastResult}
              onViewReceipt={(tx) =>
                setActiveReceipt(buildReceiptData(atmState, sessionStage, lastResult, tx))
              }
            />
          )}

          {activeTab === 'algorithm' && (
            <AlgorithmLabPanel
              lastResult={lastResult}
              onRunWorkedExample={handleRunWorkedExample}
            />
          )}

          {activeTab === 'greedy-lab' && (
            <GreedyLabPanel onApplyPresetTo3D={handleApplyPresetTo3D} />
          )}

          {activeTab === 'vault' && (
            <VaultPanel
              atmState={atmState}
              selectedCartridge={selectedCartridge}
              onRefillAll={handleRefillAll}
              onUpdateStock={handleUpdateStock}
              onApplyPreset={(p) => handleApplyPresetTo3D(p)}
              onResetSystem={handleResetSystem}
            />
          )}
        </aside>
      </main>

      <ReceiptModal receipt={activeReceipt} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}

export default App;
