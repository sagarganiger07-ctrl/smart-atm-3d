import React, { useEffect, useMemo, useRef, useState } from 'react';
import { asset } from '../utils/assets';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Float,
  Html,
  Lightformer,
  OrbitControls,
  RoundedBox,
  Text,
} from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ATMState, ATMSessionStage, CameraPreset, DPResult } from '../types/atm';
import { getDenomColor, sound } from '../utils/sound';

interface ATM3DSceneProps {
  atmState: ATMState;
  sessionStage: ATMSessionStage;
  pinInput: string;
  amountInput: string;
  cardInserted: boolean;
  xrayMode: boolean;
  cameraPreset: CameraPreset;
  lastResult: DPResult | null;
  statusMessage: string;
  selectedCartridge: number | null;
  onSelectCartridge: (idx: number | null) => void;
  onKeypadPress: (key: string) => void;
  onCardSlotClick: () => void;
  onSideKeyPress: (side: 'L' | 'R', row: number) => void;
  onReceiptClick: () => void;
  onHoveredPartChange: (label: string | null) => void;
}

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  front: { pos: [0, 0.5, 3.4], target: [0, 0.34, 0] },
  xray: { pos: [1.95, 0.18, 2.75], target: [0.02, -0.55, 0.02] },
  dispenser: { pos: [0.5, -0.22, 2.35], target: [0, -0.3, 0.35] },
  overview: { pos: [-2.2, 1.25, 3.9], target: [0, 0.18, 0] },
};

function CameraRig({ preset }: { preset: CameraPreset }) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const animating = useRef(false);
  const desiredPos = useRef(new THREE.Vector3(...CAMERA_TARGETS.front.pos));
  const desiredTarget = useRef(new THREE.Vector3(...CAMERA_TARGETS.front.target));

  useEffect(() => {
    const cfg = CAMERA_TARGETS[preset];
    desiredPos.current.set(...cfg.pos);
    desiredTarget.current.set(...cfg.target);
    animating.current = true;
  }, [preset]);

  useFrame((_, delta) => {
    if (!animating.current || !controlsRef.current) return;
    const step = 1 - Math.exp(-delta * 5.2);
    camera.position.lerp(desiredPos.current, step);
    controlsRef.current.target.lerp(desiredTarget.current, step);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.015 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.015
    ) {
      animating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.07}
      minDistance={1.9}
      maxDistance={7.5}
      maxPolarAngle={Math.PI / 1.85}
      minPolarAngle={0.25}
      onStart={() => {
        animating.current = false;
      }}
    />
  );
}

function useScreenTexture(
  atmState: ATMState,
  sessionStage: ATMSessionStage,
  pinInput: string,
  amountInput: string,
  lastResult: DPResult | null,
  statusMessage: string
) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 768;
    return c;
  }, []);

  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, [canvas]);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Matte off-white banking screen background (prevents glare & gives crisp card separation)
    const grad = ctx.createLinearGradient(0, 0, 1024, 768);
    grad.addColorStop(0, '#f1f5f9');
    grad.addColorStop(0.55, '#e8eef5');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 768);

    // Subtle crisp grid
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1024; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 768);
      ctx.stroke();
    }
    for (let y = 0; y <= 768; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }

    // Bank Header (Deep Burnt Orange bar with crisp white text)
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(0, 0, 1024, 84);
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(0, 81, 1024, 4);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 31px Inter, sans-serif';
    ctx.fillText('SMART BANK ATM', 34, 52);

    ctx.fillStyle = '#fef3c7';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('24×7 BANKING', 990, 50);
    ctx.textAlign = 'left';

    // High-contrast side menu pills aligned precisely to physical side bezel keys
    const drawSideLabel = (side: 'L' | 'R', row: number, text: string, accent = '#c2410c') => {
      ctx.save();
      const yCenters = [215, 339, 463, 587];
      const cy = yCenters[row] ?? 215;
      const w = 228;
      const h = 60;
      const y = cy - h / 2;
      const x = side === 'L' ? 16 : 1024 - 16 - w;

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();

      // Colored edge accent tab pointing toward physical side button
      ctx.fillStyle = accent;
      ctx.beginPath();
      if (side === 'L') {
        ctx.roundRect(x, y, 10, h, [10, 0, 0, 10]);
      } else {
        ctx.roundRect(x + w - 10, y, 10, h, [0, 10, 10, 0]);
      }
      ctx.fill();

      ctx.fillStyle = '#090d16';
      ctx.font = '800 20px Inter, sans-serif';
      ctx.textAlign = side === 'L' ? 'left' : 'right';
      const label = side === 'L' ? `◀ ${text}` : `${text} ▶`;
      ctx.fillText(label, side === 'L' ? x + 20 : x + w - 20, cy + 7);
      ctx.restore();
    };

    // Pure white elevated center ATM card
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(262, 126, 500, 540, 18);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';

    if (sessionStage === 'WELCOME') {
      ctx.fillStyle = '#9a3412';
      ctx.font = '800 32px Inter, sans-serif';
      ctx.fillText('WELCOME TO SMART BANK', 512, 245);

      ctx.fillStyle = '#090d16';
      ctx.font = '800 24px Inter, sans-serif';
      ctx.fillText('PLEASE INSERT YOUR CARD', 512, 315);

      ctx.fillStyle = '#ffedd5';
      ctx.strokeStyle = '#c2410c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(318, 375, 388, 102, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#7c2d12';
      ctx.font = '800 20px Inter, sans-serif';
      ctx.fillText('Click the glowing Card Slot below', 512, 418);
      ctx.fillStyle = '#1e293b';
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText('or press ENT on the keypad', 512, 452);
    } else if (sessionStage === 'READING_CARD') {
      ctx.fillStyle = '#9a3412';
      ctx.font = '800 32px Inter, sans-serif';
      ctx.fillText('READING CHIP...', 512, 345);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, sans-serif';
      ctx.fillText('Please wait. Do not remove your card.', 512, 405);
    } else if (sessionStage === 'PIN_ENTRY') {
      drawSideLabel('R', 3, 'CANCEL', '#be123c');

      ctx.fillStyle = '#9a3412';
      ctx.font = '800 32px Inter, sans-serif';
      ctx.fillText('ENTER YOUR PIN', 512, 230);

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(332, 280, 360, 88, 12);
      ctx.fill();
      ctx.stroke();

      const dots = '* '.repeat(pinInput.length).trim() || '_ _ _ _';
      ctx.fillStyle = pinInput.length ? '#047857' : '#64748b';
      ctx.font = '800 46px "JetBrains Mono", monospace';
      ctx.fillText(dots, 512, 340);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 20px Inter, sans-serif';
      ctx.fillText('Use 3D Keypad & press ENT', 512, 435);
      ctx.fillStyle = '#334155';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText('Default PIN: 1234', 512, 470);

      if (statusMessage) {
        ctx.fillStyle = '#be123c';
        ctx.font = '800 20px Inter, sans-serif';
        ctx.fillText(statusMessage.slice(0, 42), 512, 535);
      }
    } else if (sessionStage === 'MAIN_MENU') {
      drawSideLabel('L', 0, 'WITHDRAW', '#c2410c');
      drawSideLabel('L', 1, 'FAST CASH', '#c2410c');
      drawSideLabel('L', 2, 'BALANCE', '#0369a1');
      drawSideLabel('L', 3, 'STATEMENT', '#0369a1');
      drawSideLabel('R', 0, 'CHANGE PIN', '#6d28d9');
      drawSideLabel('R', 3, 'EJECT CARD', '#be123c');

      ctx.fillStyle = '#9a3412';
      ctx.font = '800 30px Inter, sans-serif';
      ctx.fillText('SELECT TRANSACTION', 512, 260);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 21px Inter, sans-serif';
      ctx.fillText('Press a side bezel button', 512, 330);
      ctx.fillText('to choose a service', 512, 365);

      ctx.fillStyle = '#047857';
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText('CARD VERIFIED • A/C **** 4361', 512, 470);
    } else if (sessionStage === 'FAST_CASH') {
      drawSideLabel('L', 0, '₹ 500', '#c2410c');
      drawSideLabel('L', 1, '₹ 600', '#c2410c');
      drawSideLabel('L', 2, '₹ 1250', '#c2410c');
      drawSideLabel('L', 3, '₹ 2000', '#c2410c');
      drawSideLabel('R', 0, '₹ 3000', '#c2410c');
      drawSideLabel('R', 1, '₹ 5000', '#c2410c');
      drawSideLabel('R', 2, 'OTHER AMT', '#0369a1');
      drawSideLabel('R', 3, 'BACK', '#be123c');

      ctx.fillStyle = '#9a3412';
      ctx.font = '800 30px Inter, sans-serif';
      ctx.fillText('FAST CASH', 512, 310);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 21px Inter, sans-serif';
      ctx.fillText('Press side key for instant cash', 512, 365);
    } else if (sessionStage === 'BALANCE_INQUIRY') {
      drawSideLabel('L', 3, 'WITHDRAW', '#047857');
      drawSideLabel('R', 2, 'MAIN MENU', '#0369a1');
      drawSideLabel('R', 3, 'EJECT CARD', '#be123c');

      ctx.fillStyle = '#0c4a6e';
      ctx.font = '800 28px Inter, sans-serif';
      ctx.fillText('AVAILABLE BALANCE', 512, 240);

      ctx.fillStyle = '#ecfdf5';
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(302, 290, 420, 110, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#065f46';
      ctx.font = '800 46px "JetBrains Mono", monospace';
      ctx.fillText(`₹${atmState.accountBalance.toLocaleString('en-IN')}`, 512, 360);

      ctx.fillStyle = '#1e293b';
      ctx.font = '700 19px Inter, sans-serif';
      ctx.fillText('Savings Account **** 4361', 512, 460);
    } else if (sessionStage === 'MINI_STATEMENT') {
      drawSideLabel('R', 2, 'MAIN MENU', '#0369a1');
      drawSideLabel('R', 3, 'EJECT CARD', '#be123c');

      ctx.fillStyle = '#0c4a6e';
      ctx.font = '800 28px Inter, sans-serif';
      ctx.fillText('MINI STATEMENT', 512, 200);

      const recent = atmState.history.slice(0, 5);
      if (recent.length === 0) {
        ctx.fillStyle = '#334155';
        ctx.font = '700 20px Inter, sans-serif';
        ctx.fillText('No recent transactions.', 512, 345);
      } else {
        let y = 265;
        recent.forEach((tx) => {
          ctx.fillStyle = tx.success ? '#065f46' : '#9f1239';
          ctx.font = '700 20px "JetBrains Mono", monospace';
          ctx.fillText(
            `${tx.timestamp}  •  ₹${tx.amount}  •  ${tx.success ? 'PAID' : 'DECLINED'}`,
            512,
            y
          );
          y += 48;
        });
      }
    } else if (sessionStage === 'CHANGE_PIN') {
      drawSideLabel('R', 2, 'CLEAR', '#b45309');
      drawSideLabel('R', 3, 'BACK', '#be123c');

      ctx.fillStyle = '#5b21b6';
      ctx.font = '800 28px Inter, sans-serif';
      ctx.fillText('ENTER NEW PIN', 512, 235);

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#5b21b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(332, 285, 360, 88, 12);
      ctx.fill();
      ctx.stroke();

      const dots = '* '.repeat(pinInput.length).trim() || '_ _ _ _';
      ctx.fillStyle = pinInput.length ? '#047857' : '#64748b';
      ctx.font = '800 46px "JetBrains Mono", monospace';
      ctx.fillText(dots, 512, 345);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 19px Inter, sans-serif';
      ctx.fillText('Press ENT on keypad to save', 512, 435);
      if (statusMessage) {
        ctx.fillStyle = '#047857';
        ctx.font = '800 19px Inter, sans-serif';
        ctx.fillText(statusMessage.slice(0, 40), 512, 495);
      }
    } else if (sessionStage === 'SELECT_AMOUNT') {
      drawSideLabel('L', 0, '₹ 500', '#c2410c');
      drawSideLabel('L', 1, '₹ 600', '#c2410c');
      drawSideLabel('L', 2, '₹ 1250', '#c2410c');
      drawSideLabel('L', 3, '₹ 2000', '#c2410c');
      drawSideLabel('R', 0, '₹ 3000', '#c2410c');
      drawSideLabel('R', 1, 'MAIN MENU', '#0369a1');
      drawSideLabel('R', 2, 'CLEAR', '#b45309');
      drawSideLabel('R', 3, 'ENTER', '#047857');

      ctx.fillStyle = '#9a3412';
      ctx.font = '800 28px Inter, sans-serif';
      ctx.fillText('ENTER AMOUNT', 512, 215);

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(307, 255, 410, 104, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#020617';
      ctx.font = '800 54px "JetBrains Mono", monospace';
      ctx.fillText(`₹ ${amountInput || '0'}`, 512, 326);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText('Type amount on keyboard/3D keypad & press ENT', 512, 425);
      ctx.fillStyle = '#1e293b';
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText(`Available: ₹${atmState.accountBalance.toLocaleString('en-IN')}`, 512, 465);
    } else if (sessionStage === 'DISPENSING') {
      ctx.fillStyle = '#9a3412';
      ctx.font = '800 32px Inter, sans-serif';
      ctx.fillText('PROCESSING...', 512, 310);
      ctx.fillStyle = '#047857';
      ctx.font = '800 28px "JetBrains Mono", monospace';
      ctx.fillText(`₹${amountInput}`, 512, 365);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 20px Inter, sans-serif';
      ctx.fillText('Counting notes, please wait...', 512, 425);
    } else if (sessionStage === 'RESULT' && lastResult) {
      drawSideLabel('L', 3, 'ANOTHER TX', '#047857');
      drawSideLabel('R', 3, 'EJECT CARD', '#b45309');

      ctx.fillStyle = '#065f46';
      ctx.font = '800 26px Inter, sans-serif';
      ctx.fillText('PLEASE COLLECT YOUR CASH', 512, 210);

      ctx.fillStyle = '#020617';
      ctx.font = '800 48px "JetBrains Mono", monospace';
      ctx.fillText(`₹${lastResult.requestedAmount.toLocaleString('en-IN')}`, 512, 275);

      let lineY = 340;
      lastResult.denominations.forEach((d, idx) => {
        const cnt = lastResult.dispensed[idx];
        if (cnt > 0) {
          ctx.fillStyle = '#0f172a';
          ctx.font = '800 22px "JetBrains Mono", monospace';
          ctx.fillText(`₹${d}  ×  ${cnt}`, 512, lineY);
          lineY += 36;
        }
      });

      ctx.fillStyle = '#1e293b';
      ctx.font = '700 18px Inter, sans-serif';
      ctx.fillText('Take cash & receipt below', 512, 515);
    } else if (sessionStage === 'ERROR') {
      drawSideLabel('L', 3, 'RETRY', '#0369a1');
      drawSideLabel('R', 3, 'EJECT CARD', '#be123c');

      ctx.fillStyle = '#9f1239';
      ctx.font = '800 30px Inter, sans-serif';
      ctx.fillText('TRANSACTION DECLINED', 512, 240);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 21px Inter, sans-serif';
      const msg = lastResult?.message || statusMessage || 'Unable to dispense requested amount.';
      const mid = Math.ceil(msg.length / 2);
      const splitIdx = msg.indexOf(' ', mid - 6);
      if (msg.length > 36 && splitIdx > 0) {
        ctx.fillText(msg.slice(0, splitIdx), 512, 320);
        ctx.fillText(msg.slice(splitIdx + 1), 512, 355);
      } else {
        ctx.fillText(msg, 512, 330);
      }
    } else if (sessionStage === 'THANK_YOU') {
      ctx.fillStyle = '#065f46';
      ctx.font = '800 32px Inter, sans-serif';
      ctx.fillText('PLEASE TAKE YOUR CARD', 512, 320);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, sans-serif';
      ctx.fillText('Thank you for banking with us', 512, 385);
    }

    // High-contrast light footer
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 706, 1024, 62);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 17px Inter, sans-serif';
    ctx.fillText('EMV CHIP SECURED', 34, 743);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9a3412';
    ctx.font = '800 17px Inter, sans-serif';
    ctx.fillText('USE SIDE KEYS & KEYPAD', 990, 743);
    ctx.textAlign = 'left';

    texture.needsUpdate = true;
  }, [canvas, texture, atmState, sessionStage, pinInput, amountInput, lastResult, statusMessage]);

  return texture;
}

function KeypadButton({
  position,
  label,
  color = '#1e293b',
  textColor = '#f8fafc',
  size = [0.09, 0.065, 0.028],
  onPress,
  onHover,
}: {
  position: [number, number, number];
  label: string;
  color?: string;
  textColor?: string;
  size?: [number, number, number];
  onPress: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <group
      position={[position[0], position[1], position[2] - (pressed ? 0.011 : 0)]}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        onHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        onHover(false);
        setPressed(false);
        document.body.style.cursor = 'auto';
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        setPressed(true);
        onPress();
      }}
      onPointerUp={() => setPressed(false)}
    >
      <RoundedBox args={size} radius={0.008} smoothness={3}>
        <meshStandardMaterial
          color={hovered ? '#ea580c' : color}
          metalness={0.55}
          roughness={0.35}
          emissive={hovered ? '#fb923c' : '#000000'}
          emissiveIntensity={hovered ? 0.35 : 0}
        />
      </RoundedBox>
      <Text
        position={[0, 0, size[2] / 2 + 0.002]}
        fontSize={size[0] > 0.11 ? 0.022 : 0.028}
        color={textColor}
        anchorX="center"
        anchorY="middle"
      >
        {label}
      </Text>
    </group>
  );
}

const NOTE_TEXTURE_DENOMS = [500, 200, 100, 50] as const;

interface NoteTexturePair {
  front: THREE.Texture;
  back: THREE.Texture;
}

const cachedNoteTextures: Record<number, NoteTexturePair> = {};

function getNoteTextures(denom: number): NoteTexturePair | null {
  if (!NOTE_TEXTURE_DENOMS.includes(denom as (typeof NOTE_TEXTURE_DENOMS)[number])) {
    return null;
  }
  if (!cachedNoteTextures[denom]) {
    const loader = new THREE.TextureLoader();
    const front = loader.load(asset(`${denom}-front`));
    front.colorSpace = THREE.SRGBColorSpace;
    front.anisotropy = 8;

    const back = loader.load(asset(`${denom}-back`));
    back.colorSpace = THREE.SRGBColorSpace;
    back.anisotropy = 8;

    cachedNoteTextures[denom] = { front, back };
  }
  return cachedNoteTextures[denom];
}

let cachedCardTextures: NoteTexturePair | null = null;

function getCardTextures(): NoteTexturePair {
  if (!cachedCardTextures) {
    const loader = new THREE.TextureLoader();
    const front = loader.load(asset('card-front'));
    front.colorSpace = THREE.SRGBColorSpace;
    front.anisotropy = 8;

    const back = loader.load(asset('card-back'));
    back.colorSpace = THREE.SRGBColorSpace;
    back.anisotropy = 8;

    cachedCardTextures = { front, back };
  }
  return cachedCardTextures;
}

function CashCartridge({
  index,
  denom,
  count,
  maxCap,
  dispensedCount,
  isDispensing,
  isSelected,
  xrayMode,
  totalCount,
  onSelect,
  onHover,
}: {
  index: number;
  denom: number;
  count: number;
  maxCap: number;
  dispensedCount: number;
  isDispensing: boolean;
  isSelected: boolean;
  xrayMode: boolean;
  totalCount: number;
  onSelect: () => void;
  onHover: (label: string | null) => void;
}) {
  const rollerRef = useRef<THREE.Mesh>(null);
  const stackRef = useRef<THREE.Mesh>(null);
  const { hex } = getDenomColor(denom);
  const noteTextures = useMemo(() => getNoteTextures(denom), [denom]);

  const spacing = 0.96 / Math.max(totalCount, 1);
  const yPos = 0.04 - index * spacing;
  const fillRatio = Math.min(1, Math.max(0, count / Math.max(maxCap, 1)));
  const maxStackH = spacing * 0.56;
  const active = isDispensing && dispensedCount > 0;

  useFrame((_, delta) => {
    if (rollerRef.current && active) {
      rollerRef.current.rotation.x += delta * 14;
    }
    if (stackRef.current) {
      const targetScaleY = Math.max(0.06, fillRatio);
      stackRef.current.scale.y = THREE.MathUtils.lerp(stackRef.current.scale.y, targetScaleY, delta * 8);
      const currentH = stackRef.current.scale.y * maxStackH;
      stackRef.current.position.y = -spacing * 0.28 + currentH / 2 + 0.014;
    }
  });

  const ledColor = count === 0 ? '#f43f5e' : fillRatio < 0.25 ? '#f59e0b' : '#10b981';

  return (
    <group
      position={[0, yPos, 0.02]}
      onClick={(e) => {
        if (!xrayMode) return;
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={(e) => {
        if (!xrayMode) return;
        e.stopPropagation();
        onHover(`Cartridge ₹${denom}: ${count}/${maxCap} notes`);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Open-top & open-front cassette bottom tray */}
      <RoundedBox args={[0.92, 0.026, 0.56]} position={[0, -spacing * 0.28, 0]} radius={0.008} smoothness={2}>
        <meshStandardMaterial
          color={isSelected ? '#2563eb' : '#1e293b'}
          metalness={0.78}
          roughness={0.28}
          emissive={active ? hex : isSelected ? '#fb923c' : '#000000'}
          emissiveIntensity={active ? 0.35 : isSelected ? 0.25 : 0}
        />
      </RoundedBox>
      {/* Thin back wall of tray */}
      <mesh position={[0, -spacing * 0.08, -0.27]}>
        <boxGeometry args={[0.92, spacing * 0.44, 0.02]} />
        <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
      </mesh>
      {/* Thin left & right side guide rails */}
      <mesh position={[-0.45, -spacing * 0.14, 0]}>
        <boxGeometry args={[0.02, spacing * 0.3, 0.56]} />
        <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0.45, -spacing * 0.14, 0]}>
        <boxGeometry args={[0.02, spacing * 0.3, 0.56]} />
        <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
      </mesh>

      {/* Real Currency Note Bundle sitting openly inside tray */}
      {count > 0 && (
        <mesh ref={stackRef} position={[-0.02, -spacing * 0.28 + (fillRatio * maxStackH) / 2 + 0.014, 0.02]}>
          <boxGeometry args={[0.78, maxStackH, 0.44]} />
          {noteTextures ? (
            <>
              <meshStandardMaterial attach="material-0" color="#e7dfd0" roughness={0.65} />
              <meshStandardMaterial attach="material-1" color="#e7dfd0" roughness={0.65} />
              <meshStandardMaterial
                attach="material-2"
                map={noteTextures.front}
                roughness={0.38}
                emissive={active ? hex : '#ffffff'}
                emissiveMap={noteTextures.front}
                emissiveIntensity={active ? 0.35 : 0.14}
              />
              <meshStandardMaterial attach="material-3" map={noteTextures.back} roughness={0.45} />
              <meshStandardMaterial
                attach="material-4"
                map={noteTextures.front}
                color="#f5efe4"
                roughness={0.55}
              />
              <meshStandardMaterial attach="material-5" color="#dcd3c2" roughness={0.65} />
            </>
          ) : (
            <meshStandardMaterial
              color={hex}
              roughness={0.55}
              metalness={0.1}
              emissive={active ? hex : '#000000'}
              emissiveIntensity={active ? 0.45 : 0}
            />
          )}
        </mesh>
      )}

      {/* Mechanical Feeder Roller on right */}
      <mesh ref={rollerRef} position={[0.41, -spacing * 0.06, 0.02]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.024, 0.024, 0.46, 16]} />
        <meshStandardMaterial
          color={active ? '#fb923c' : '#94a3b8'}
          metalness={0.85}
          roughness={0.2}
          emissive={active ? '#fb923c' : '#000000'}
          emissiveIntensity={active ? 0.8 : 0}
        />
      </mesh>

      {/* Front status LED bar */}
      <mesh position={[0.46, -spacing * 0.18, 0.24]}>
        <boxGeometry args={[0.018, spacing * 0.28, 0.05]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.6} />
      </mesh>

      {xrayMode && (
        <Html position={[-0.58, -spacing * 0.08, 0.28]} center distanceFactor={5} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: 'rgba(5, 10, 22, 0.9)',
              border: `1px solid ${active ? hex : 'rgba(251,146,60,0.45)'}`,
              color: '#f8fafc',
              padding: '2px 7px',
              borderRadius: 6,
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              whiteSpace: 'nowrap',
              boxShadow: active ? `0 0 12px ${hex}` : 'none',
            }}
          >
            ₹{denom} • <b>{count}</b>
            {active ? ` (-${dispensedCount})` : ''}
          </div>
        </Html>
      )}
    </group>
  );
}

function DispensedNotesFan({
  lastResult,
  visible,
  onHover,
}: {
  lastResult: DPResult | null;
  visible: boolean;
  onHover: (label: string | null) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const billRefs = useRef<(THREE.Group | null)[]>([]);
  const progress = useRef(0);
  const fanProgress = useRef(0);
  const [fannedOut, setFannedOut] = useState(false);

  useEffect(() => {
    if (visible) {
      progress.current = 0;
      setFannedOut(false);
    }
  }, [visible, lastResult]);

  const bills = useMemo(() => {
    if (!lastResult || !lastResult.success) return [];
    const activeDenoms = lastResult.denominations
      .map((d, idx) => ({ denom: d, count: lastResult.dispensed[idx] }))
      .filter((x) => x.count > 0);

    const total = activeDenoms.reduce((acc, x) => acc + x.count, 0);
    const list: { denom: number; hex: string; textures: NoteTexturePair | null }[] = [];

    if (total <= 12) {
      activeDenoms.forEach(({ denom, count }) => {
        const textures = getNoteTextures(denom);
        for (let i = 0; i < count; i++) {
          list.push({ denom, hex: getDenomColor(denom).hex, textures });
        }
      });
    } else {
      // Guarantee at least 1 visual bill per dispensed denomination, capped cleanly at 12
      const maxVisual = 12;
      const counts = activeDenoms.map((x) => Math.max(1, Math.round((x.count / total) * maxVisual)));
      while (counts.reduce((a, b) => a + b, 0) > maxVisual) {
        const maxIdx = counts.reduce((best, v, idx, arr) => (v > arr[best] ? idx : best), 0);
        if (counts[maxIdx] > 1) counts[maxIdx]--;
        else break;
      }
      activeDenoms.forEach(({ denom }, idx) => {
        const textures = getNoteTextures(denom);
        for (let i = 0; i < counts[idx]; i++) {
          list.push({ denom, hex: getDenomColor(denom).hex, textures });
        }
      });
    }
    return list;
  }, [lastResult]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const target = visible ? 1 : 0;
    progress.current = THREE.MathUtils.lerp(progress.current, target, delta * 5.5);
    fanProgress.current = THREE.MathUtils.lerp(fanProgress.current, fannedOut ? 1 : 0, delta * 7.5);

    const f = fanProgress.current;
    groupRef.current.position.y = THREE.MathUtils.lerp(-0.31, -0.22, f);
    groupRef.current.position.z = 0.28 + progress.current * 0.34 + f * 0.24;
    groupRef.current.rotation.x = THREE.MathUtils.lerp(0.18, 0.92, f);
    groupRef.current.visible = progress.current > 0.03;

    const n = bills.length;
    const totalArc = Math.min(1.65, Math.max(0.7, (n - 1) * 0.23));

    for (let i = 0; i < n; i++) {
      const b = billRefs.current[i];
      if (!b) continue;
      const norm = n > 1 ? i / (n - 1) - 0.5 : 0;
      const angle = norm * totalArc;

      // Stacked pose -> Circular hand-held fan pose
      const stackX = norm * 0.04;
      const stackY = i * 0.005;
      const stackZ = i * 0.004;
      const stackRotY = norm * 0.06;

      const fanRadius = 0.18;
      const fanX = Math.sin(angle) * fanRadius;
      const fanY = i * 0.0045;
      const fanZ = 0.16 - Math.cos(angle) * fanRadius;
      // Rotate note long axis outward radially around wrist pivot
      const fanRotY = Math.PI / 2 - angle;

      b.position.x = THREE.MathUtils.lerp(stackX, fanX, f);
      b.position.y = THREE.MathUtils.lerp(stackY, fanY, f);
      b.position.z = THREE.MathUtils.lerp(stackZ, fanZ, f);
      b.rotation.y = THREE.MathUtils.lerp(stackRotY, fanRotY, f);
    }
  });

  return (
    <group
      ref={groupRef}
      position={[0, -0.31, 0.28]}
      onClick={(e) => {
        if (!visible) return;
        e.stopPropagation();
        sound.fanNotes();
        setFannedOut((v) => !v);
      }}
      onPointerOver={(e) => {
        if (!visible) return;
        e.stopPropagation();
        onHover(fannedOut ? 'Click cash to fold stack' : 'Click cash to fan notes in circular hand view');
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = 'auto';
      }}
    >
      {bills.map((b, i) => (
        <group
          key={`${b.denom}-${i}`}
          ref={(el) => {
            billRefs.current[i] = el;
          }}
        >
          <mesh>
            <boxGeometry args={[0.42, 0.0035, 0.2]} />
            {b.textures ? (
              <>
                <meshStandardMaterial attach="material-0" color={b.hex} roughness={0.55} />
                <meshStandardMaterial attach="material-1" color={b.hex} roughness={0.55} />
                <meshStandardMaterial attach="material-2" map={b.textures.front} roughness={0.42} metalness={0.04} />
                <meshStandardMaterial attach="material-3" map={b.textures.back} roughness={0.42} metalness={0.04} />
                <meshStandardMaterial attach="material-4" color={b.hex} roughness={0.55} />
                <meshStandardMaterial attach="material-5" color={b.hex} roughness={0.55} />
              </>
            ) : (
              <meshStandardMaterial color={b.hex} roughness={0.45} metalness={0.08} />
            )}
          </mesh>
          {!b.textures && (
            <Text
              position={[0.11, 0.003, 0.04]}
              rotation={[-Math.PI / 2, 0, 0]}
              fontSize={0.032}
              color="#ffffff"
              anchorX="center"
              anchorY="middle"
            >
              {`₹${b.denom}`}
            </Text>
          )}
        </group>
      ))}
    </group>
  );
}

function useReceiptTexture(
  atmState: ATMState,
  sessionStage: ATMSessionStage,
  lastResult: DPResult | null
) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 384;
    c.height = 576;
    return c;
  }, []);

  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, [canvas]);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(0, 0, 384, 576);

    ctx.fillStyle = '#18181b';
    ctx.textAlign = 'center';
    ctx.font = '800 26px "JetBrains Mono", monospace';
    ctx.fillText('SMART BANK ATM', 192, 46);
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#52525b';
    ctx.fillText('TRANSACTION RECEIPT', 192, 70);

    ctx.strokeStyle = '#71717a';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(22, 88);
    ctx.lineTo(362, 88);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#18181b';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    const latest = atmState.history[0];
    ctx.fillText(`CARD: **** 4361`, 24, 118);
    ctx.fillText(`TXN : #${latest?.id ?? 1001}`, 24, 144);
    ctx.fillText(`TIME: ${latest?.timestamp ?? '--:--:--'}`, 24, 170);

    ctx.beginPath();
    ctx.moveTo(22, 190);
    ctx.lineTo(362, 190);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    if (sessionStage === 'BALANCE_INQUIRY') {
      ctx.fillText('BALANCE INQUIRY', 192, 224);
      ctx.font = '800 28px "JetBrains Mono", monospace';
      ctx.fillText(`₹${atmState.accountBalance.toLocaleString('en-IN')}`, 192, 272);
    } else if (sessionStage === 'MINI_STATEMENT') {
      ctx.fillText('MINI STATEMENT', 192, 224);
      ctx.textAlign = 'left';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      atmState.history.slice(0, 5).forEach((tx, idx) => {
        ctx.fillText(`#${tx.id}  ₹${tx.amount}  ${tx.success ? 'DR' : 'FAIL'}`, 28, 260 + idx * 28);
      });
    } else if (lastResult?.success) {
      ctx.fillText('CASH WITHDRAWAL', 192, 224);
      ctx.font = '800 32px "JetBrains Mono", monospace';
      ctx.fillText(`₹${lastResult.requestedAmount.toLocaleString('en-IN')}`, 192, 268);
      ctx.textAlign = 'left';
      ctx.font = '600 15px "JetBrains Mono", monospace';
      let y = 306;
      lastResult.denominations.forEach((d, idx) => {
        const cnt = lastResult.dispensed[idx];
        if (cnt > 0) {
          ctx.fillText(`₹${d} x ${cnt}`, 34, y);
          ctx.textAlign = 'right';
          ctx.fillText(`₹${(d * cnt).toLocaleString('en-IN')}`, 350, y);
          ctx.textAlign = 'left';
          y += 24;
        }
      });
    }

    ctx.textAlign = 'left';
    ctx.beginPath();
    ctx.moveTo(22, 424);
    ctx.lineTo(362, 424);
    ctx.stroke();

    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(`BAL: ₹${atmState.accountBalance.toLocaleString('en-IN')}`, 24, 456);

    // Barcode bars
    ctx.setLineDash([]);
    ctx.fillStyle = '#18181b';
    for (let x = 54; x < 330; x += 6) {
      const w = ((x * 7) % 3) + 1;
      ctx.fillRect(x, 478, w, 34);
    }
    ctx.textAlign = 'center';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('CLICK TO VIEW FULL RECEIPT', 192, 540);

    texture.needsUpdate = true;
  }, [canvas, texture, atmState, sessionStage, lastResult]);

  return texture;
}

function ATMModel(props: ATM3DSceneProps) {
  const {
    atmState,
    sessionStage,
    pinInput,
    amountInput,
    cardInserted,
    xrayMode,
    lastResult,
    statusMessage,
    selectedCartridge,
    onSelectCartridge,
    onKeypadPress,
    onCardSlotClick,
    onSideKeyPress,
    onReceiptClick,
    onHoveredPartChange,
  } = props;

  const vaultDoorRef = useRef<THREE.Group>(null);
  const cardRef = useRef<THREE.Mesh>(null);
  const shutterRef = useRef<THREE.Mesh>(null);
  const receiptRef = useRef<THREE.Group>(null);

  const screenTex = useScreenTexture(
    atmState,
    sessionStage,
    pinInput,
    amountInput,
    lastResult,
    statusMessage
  );
  const receiptTex = useReceiptTexture(atmState, sessionStage, lastResult);
  const cardTex = useMemo(() => getCardTextures(), []);

  const isDispensing = sessionStage === 'DISPENSING';
  const showCash = (sessionStage === 'DISPENSING' || sessionStage === 'RESULT') && Boolean(lastResult?.success);
  const showReceipt =
    (sessionStage === 'RESULT' && Boolean(lastResult?.success)) ||
    sessionStage === 'BALANCE_INQUIRY' ||
    sessionStage === 'MINI_STATEMENT';

  useFrame((_, delta) => {
    if (vaultDoorRef.current) {
      const targetAngle = xrayMode ? -Math.PI * 0.48 : 0;
      vaultDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        vaultDoorRef.current.rotation.y,
        targetAngle,
        delta * 5
      );
    }

    if (cardRef.current) {
      const targetZ = cardInserted ? 0.04 : 0.285;
      cardRef.current.position.z = THREE.MathUtils.lerp(cardRef.current.position.z, targetZ, delta * 7);
    }

    if (shutterRef.current) {
      const targetY = showCash ? -0.22 : -0.31;
      shutterRef.current.position.y = THREE.MathUtils.lerp(shutterRef.current.position.y, targetY, delta * 8);
    }

    if (receiptRef.current) {
      const targetZ = showReceipt ? 0.28 : 0.04;
      receiptRef.current.position.z = THREE.MathUtils.lerp(receiptRef.current.position.z, targetZ, delta * 5.5);
      receiptRef.current.visible = receiptRef.current.position.z > 0.08;
    }
  });

  const keypadRows = [
    ['1', '2', '3', 'CANCEL'],
    ['4', '5', '6', 'CLEAR'],
    ['7', '8', '9', 'BACK'],
    ['*', '0', '#', 'ENTER'],
  ];

  return (
    <group position={[0, 0.1, 0]}>
      {/* Ground Plinth */}
      <mesh position={[0, -1.38, 0]} receiveShadow>
        <cylinderGeometry args={[1.45, 1.55, 0.08, 48]} />
        <meshStandardMaterial color="#1c120c" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0, -1.335, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.44, 64]} />
        <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={1.4} />
      </mesh>

      {/* Main Lower Vault Chassis */}
      <group position={[0, -0.58, -0.05]}>
        {xrayMode && (
          <pointLight position={[0.1, 0.25, 0.65]} intensity={2.8} distance={3.5} color="#fff7ed" />
        )}
        <mesh position={[0, 0, -0.45]} castShadow receiveShadow>
          <boxGeometry args={[1.28, 1.52, 0.08]} />
          <meshStandardMaterial color="#9a3412" metalness={0.55} roughness={0.32} />
        </mesh>
        <mesh position={[-0.6, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 1.52, 0.98]} />
          <meshStandardMaterial color="#c2410c" metalness={0.55} roughness={0.32} />
        </mesh>
        <mesh position={[0.6, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.08, 1.52, 0.98]} />
          <meshStandardMaterial color="#c2410c" metalness={0.55} roughness={0.32} />
        </mesh>
        <mesh position={[0, -0.72, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.28, 0.08, 0.98]} />
          <meshStandardMaterial color="#7c2d12" metalness={0.65} roughness={0.28} />
        </mesh>

        {atmState.denominations.map((d, idx) => (
          <CashCartridge
            key={`${d}-${idx}`}
            index={idx}
            denom={d}
            count={atmState.stock[idx] ?? 0}
            maxCap={atmState.maxCapacity[idx] ?? 50}
            dispensedCount={lastResult?.dispensed[idx] ?? 0}
            isDispensing={isDispensing || sessionStage === 'RESULT'}
            isSelected={selectedCartridge === idx}
            xrayMode={xrayMode}
            totalCount={atmState.denominations.length}
            onSelect={() => onSelectCartridge(selectedCartridge === idx ? null : idx)}
            onHover={onHoveredPartChange}
          />
        ))}
      </group>

      {/* Hinged Armored Front Vault Door */}
      <group ref={vaultDoorRef} position={[-0.6, -0.62, 0.43]}>
        <group position={[0.6, 0, 0]}>
          <RoundedBox args={[1.22, 1.42, 0.08]} radius={0.02} smoothness={4} castShadow receiveShadow>
            <meshStandardMaterial
              color="#ea580c"
              metalness={0.5}
              roughness={0.3}
              transparent={xrayMode}
              opacity={xrayMode ? 0.35 : 1}
            />
          </RoundedBox>
          <mesh position={[-0.55, 0, 0.045]}>
            <boxGeometry args={[0.018, 1.25, 0.01]} />
            <meshStandardMaterial color="#fb923c" emissive="#fb923c" emissiveIntensity={1.4} />
          </mesh>
          <mesh position={[0.55, 0, 0.045]}>
            <boxGeometry args={[0.018, 1.25, 0.01]} />
            <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.3} />
          </mesh>
          <Text position={[0, -0.45, 0.05]} fontSize={0.042} color="#ffedd5" anchorX="center" anchorY="middle">
            ARMORED CASSETTE VAULT
          </Text>
        </group>
      </group>

      {/* Upper Terminal Head Housing */}
      <RoundedBox args={[1.3, 1.38, 0.96]} position={[0, 0.78, -0.02]} radius={0.04} smoothness={4} castShadow>
        <meshStandardMaterial color="#f97316" metalness={0.48} roughness={0.28} />
      </RoundedBox>

      {/* Top Illuminated Header Marquee */}
      <RoundedBox args={[1.22, 0.16, 0.22]} position={[0, 1.38, 0.38]} radius={0.025} smoothness={3}>
        <meshStandardMaterial color="#431407" metalness={0.55} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 1.38, 0.492]}>
        <planeGeometry args={[1.14, 0.11]} />
        <meshStandardMaterial color="#7c2d12" emissive="#f97316" emissiveIntensity={0.65} />
      </mesh>
      <Text position={[0, 1.38, 0.498]} fontSize={0.052} color="#fff7ed" anchorX="center" anchorY="middle">
        SMART BANK ATM
      </Text>

      {/* Recessed Screen Hood & Pure WebGL 3D Display */}
      <RoundedBox args={[1.12, 0.76, 0.06]} position={[0, 0.86, 0.45]} radius={0.02} smoothness={3}>
        <meshStandardMaterial color="#1c1410" metalness={0.75} roughness={0.22} />
      </RoundedBox>
      <mesh
        position={[0, 0.86, 0.483]}
        onPointerOver={() => onHoveredPartChange('ATM Display Screen (Operate via Side Keys & Keypad)')}
        onPointerOut={() => onHoveredPartChange(null)}
      >
        <planeGeometry args={[0.92, 0.68]} />
        <meshBasicMaterial map={screenTex} toneMapped={false} />
      </mesh>

      {/* 8 Physical Side Bezel Buttons (Aligned to 4 Left + 4 Right screen rows) */}
      {[0, 1, 2, 3].map((i) => (
        <KeypadButton
          key={`L-${i}`}
          position={[-0.51, 1.01 - i * 0.11, 0.48]}
          label="▶"
          size={[0.072, 0.048, 0.024]}
          color="#1c1917"
          textColor="#fb923c"
          onPress={() => onSideKeyPress('L', i)}
          onHover={(h) => onHoveredPartChange(h ? `Left ATM Button ${i + 1}` : null)}
        />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <KeypadButton
          key={`R-${i}`}
          position={[0.51, 1.01 - i * 0.11, 0.48]}
          label="◀"
          size={[0.072, 0.048, 0.024]}
          color="#1c1917"
          textColor="#fb923c"
          onPress={() => onSideKeyPress('R', i)}
          onHover={(h) => onHoveredPartChange(h ? `Right ATM Button ${i + 1}` : null)}
        />
      ))}

      {/* Slanted Control Deck (Keypad + Card Reader + Receipt) */}
      <group position={[0, 0.25, 0.56]} rotation={[-0.45, 0, 0]}>
        <RoundedBox args={[1.22, 0.44, 0.28]} radius={0.025} smoothness={3} castShadow>
          <meshStandardMaterial color="#c2410c" metalness={0.52} roughness={0.3} />
        </RoundedBox>

        <RoundedBox args={[0.52, 0.34, 0.03]} position={[-0.14, 0, 0.14]} radius={0.01} smoothness={3}>
          <meshStandardMaterial color="#1c1917" metalness={0.8} roughness={0.25} />
        </RoundedBox>

        {keypadRows.map((row, rIdx) =>
          row.map((key, cIdx) => {
            const isAction = key.length > 1;
            const x = -0.32 + cIdx * 0.105 + (isAction ? 0.02 : 0);
            const y = 0.105 - rIdx * 0.07;
            const btnColor =
              key === 'ENTER'
                ? '#059669'
                : key === 'CANCEL'
                ? '#be123c'
                : key === 'CLEAR'
                ? '#b45309'
                : key === 'BACK'
                ? '#334155'
                : '#1e293b';
            return (
              <KeypadButton
                key={key}
                position={[x, y, 0.165]}
                label={key === 'BACK' ? '⌫' : key === 'ENTER' ? 'ENT' : key === 'CANCEL' ? 'CNC' : key === 'CLEAR' ? 'CLR' : key}
                size={[isAction ? 0.11 : 0.082, 0.052, 0.022]}
                color={btnColor}
                onPress={() => onKeypadPress(key)}
                onHover={(h) => onHoveredPartChange(h ? `EPP Key: ${key}` : null)}
              />
            );
          })
        )}

        {/* Motorized EMV Card Reader Slot */}
        <group
          position={[0.35, 0.07, 0.15]}
          onClick={(e) => {
            e.stopPropagation();
            onCardSlotClick();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHoveredPartChange(cardInserted ? 'EMV Card Reader (Click to Eject)' : 'EMV Card Reader (Click to Insert Card)');
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            onHoveredPartChange(null);
            document.body.style.cursor = 'auto';
          }}
        >
          <RoundedBox args={[0.28, 0.11, 0.04]} radius={0.01} smoothness={3}>
            <meshStandardMaterial color="#0b1322" metalness={0.85} roughness={0.2} />
          </RoundedBox>
          <mesh position={[0, 0, 0.022]}>
            <boxGeometry args={[0.2, 0.018, 0.01]} />
            <meshStandardMaterial color="#020617" />
          </mesh>
          <mesh position={[0, 0.036, 0.022]}>
            <boxGeometry args={[0.18, 0.01, 0.008]} />
            <meshStandardMaterial
              color={cardInserted ? '#10b981' : '#f97316'}
              emissive={cardInserted ? '#10b981' : '#f97316'}
              emissiveIntensity={1.8}
            />
          </mesh>
          <Text position={[0, -0.034, 0.023]} fontSize={0.018} color="#94a3b8" anchorX="center" anchorY="middle">
            {cardInserted ? 'CARD IN' : 'INSERT CARD'}
          </Text>
        </group>

        {/* Thermal Receipt Printer Slot */}
        <group position={[0.35, -0.1, 0.15]}>
          <RoundedBox args={[0.28, 0.09, 0.03]} radius={0.01} smoothness={3}>
            <meshStandardMaterial color="#0b1322" metalness={0.8} roughness={0.25} />
          </RoundedBox>
          <mesh position={[0, 0.008, 0.018]}>
            <boxGeometry args={[0.2, 0.016, 0.008]} />
            <meshStandardMaterial color="#020617" />
          </mesh>
          <mesh position={[0, 0.03, 0.018]}>
            <boxGeometry args={[0.16, 0.008, 0.008]} />
            <meshStandardMaterial
              color={showReceipt ? '#10b981' : '#334155'}
              emissive={showReceipt ? '#10b981' : '#000000'}
              emissiveIntensity={showReceipt ? 1.8 : 0}
            />
          </mesh>
          <Text position={[0, -0.026, 0.018]} fontSize={0.017} color="#94a3b8" anchorX="center" anchorY="middle">
            RECEIPT
          </Text>
        </group>

        {/* Animated Real Thermal Paper Receipt emerging directly from Receipt Slot */}
        <group
          ref={receiptRef}
          position={[0.35, -0.09, 0.04]}
          onClick={(e) => {
            if (!showReceipt) return;
            e.stopPropagation();
            onReceiptClick();
          }}
          onPointerOver={(e) => {
            if (!showReceipt) return;
            e.stopPropagation();
            onHoveredPartChange('Printed Receipt (Click to open full receipt)');
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            onHoveredPartChange(null);
            document.body.style.cursor = 'auto';
          }}
        >
          <mesh>
            <boxGeometry args={[0.165, 0.003, 0.25]} />
            <meshStandardMaterial attach="material-0" color="#e4e4e7" roughness={0.85} />
            <meshStandardMaterial attach="material-1" color="#e4e4e7" roughness={0.85} />
            <meshStandardMaterial attach="material-2" map={receiptTex} roughness={0.7} />
            <meshStandardMaterial attach="material-3" color="#f4f4f5" roughness={0.85} />
            <meshStandardMaterial attach="material-4" color="#e4e4e7" roughness={0.85} />
            <meshStandardMaterial attach="material-5" color="#e4e4e7" roughness={0.85} />
          </mesh>
        </group>
        {/* Animated Real 3D EMV Bank Card sliding straight into Card Slot */}
        <mesh
          ref={cardRef}
          position={[0.35, 0.07, 0.285]}
          rotation={[0, -Math.PI / 2, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onCardSlotClick();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHoveredPartChange(cardInserted ? 'EMV Bank Card (Click to Eject)' : 'EMV Bank Card (Click to Insert)');
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            onHoveredPartChange(null);
            document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[0.27, 0.005, 0.17]} />
          <meshStandardMaterial attach="material-0" color="#0b3b8c" metalness={0.5} roughness={0.3} />
          <meshStandardMaterial attach="material-1" color="#0b3b8c" metalness={0.5} roughness={0.3} />
          <meshStandardMaterial attach="material-2" map={cardTex.front} roughness={0.28} metalness={0.2} />
          <meshStandardMaterial attach="material-3" map={cardTex.back} roughness={0.35} metalness={0.15} />
          <meshStandardMaterial attach="material-4" color="#0b3b8c" metalness={0.5} roughness={0.3} />
          <meshStandardMaterial attach="material-5" color="#0b3b8c" metalness={0.5} roughness={0.3} />
        </mesh>
      </group>

      {/* Motorized Cash Dispenser Bay */}
      <group
        position={[0, -0.31, 0.48]}
        onPointerOver={() => onHoveredPartChange('Motorized Cash Dispenser Slot')}
        onPointerOut={() => onHoveredPartChange(null)}
      >
        <RoundedBox args={[0.68, 0.16, 0.08]} radius={0.015} smoothness={3}>
          <meshStandardMaterial color="#09101f" metalness={0.85} roughness={0.22} />
        </RoundedBox>
        <mesh position={[0, 0, 0.035]}>
          <boxGeometry args={[0.56, 0.085, 0.03]} />
          <meshStandardMaterial color="#020409" />
        </mesh>
        <mesh ref={shutterRef} position={[0, -0.31, 0.045]}>
          <boxGeometry args={[0.55, 0.08, 0.012]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.06, 0.045]}>
          <boxGeometry args={[0.42, 0.012, 0.008]} />
          <meshStandardMaterial
            color={showCash ? '#10b981' : sessionStage === 'ERROR' ? '#f43f5e' : '#f97316'}
            emissive={showCash ? '#10b981' : sessionStage === 'ERROR' ? '#f43f5e' : '#f97316'}
            emissiveIntensity={showCash ? 2.2 : 1.0}
          />
        </mesh>
        <Text position={[0, -0.06, 0.045]} fontSize={0.02} color="#94a3b8" anchorX="center" anchorY="middle">
          CASH DISPENSER
        </Text>
      </group>

      {/* Dispensed 3D Currency Bills */}
      <DispensedNotesFan lastResult={lastResult} visible={showCash} onHover={onHoveredPartChange} />
    </group>
  );
}

export const ATM3DScene: React.FC<ATM3DSceneProps> = (props) => {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: CAMERA_TARGETS.front.pos, fov: 40, near: 0.1, far: 50 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#060e22']} />
      <fog attach="fog" args={['#060e22', 6.5, 14]} />

      <ambientLight intensity={0.5} />
      <directionalLight position={[4, 6, 5]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
      <pointLight position={[-3.5, 2.5, 3]} intensity={1.4} color="#fb923c" />
      <pointLight position={[3.5, -0.5, 2.5]} intensity={1.2} color="#f59e0b" />
      <spotLight position={[0, 5, 2]} angle={0.45} penumbra={0.8} intensity={1.5} color="#fff7ed" />

      <Environment resolution={256}>
        <Lightformer form="rect" intensity={2.2} position={[0, 5, 3]} scale={[8, 4, 1]} color="#fff7ed" />
        <Lightformer form="rect" intensity={1.8} position={[-5, 2, 2]} scale={[5, 6, 1]} color="#fb923c" />
        <Lightformer form="rect" intensity={1.5} position={[5, 1, 2]} scale={[5, 6, 1]} color="#f59e0b" />
      </Environment>

      <Float speed={0} rotationIntensity={0} floatIntensity={0}>
        <ATMModel {...props} />
      </Float>

      <ContactShadows position={[0, -1.33, 0]} opacity={0.55} scale={8} blur={2.4} far={3} />
      <CameraRig preset={props.cameraPreset} />
    </Canvas>
  );
};
