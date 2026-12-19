import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import * as THREE from 'three';
import {
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  Lock,
  MonitorPlay,
  Repeat2,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { PublicQueueSnapshot } from '../types/buddyQueue';
import { calculateCrPercent } from '../utils/weeklyInsights';
import { formatIdr } from '../utils/wibTime';
import { Button3D } from './Button3D';

interface ShowroomIntro3DProps {
  snapshot?: PublicQueueSnapshot | null;
  onComplete: () => void;
}

const TEASER_DURATION_MS = 12000;

interface RecapCardItem {
  id: string;
  tag: string;
  title: string;
  metric: string;
  subtitle: string;
  icon: typeof MonitorPlay;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function formatSecondsMMSS(ms: number): string {
  const sec = Math.min(12, Math.max(0, Math.floor(ms / 1000)));
  return `00:${String(sec).padStart(2, '0')}`;
}

export function ShowroomIntro3D({ snapshot, onComplete }: ShowroomIntro3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [elapsedMs, setElapsedMs] = useState(0);
  const [orbitAngle, setOrbitAngle] = useState(0);

  const cards = useMemo<RecapCardItem[]>(() => {
    const totalWaiting = snapshot?.waitingQueue.length ?? 8;
    const activeCount = snapshot?.activeSessions.length ?? 0;
    const totalSmt = snapshot?.smtMaster.filter((s) => s.activeStatus === 'ACTIVE').length ?? 8;
    const firstSmt = snapshot?.waitingQueue[0]?.smtName ?? 'Rizky Pratama';

    const completed = (snapshot?.allSessions ?? []).filter((s) => s.sessionStatus === 'COMPLETED');
    const successCount = completed.filter((s) => s.transactionStatus === 'SUCCESS').length;
    const failCount = completed.filter((s) => s.transactionStatus === 'NO_TRANSACTION').length;
    const crPercent = calculateCrPercent(successCount, completed.length);
    const totalSales = (snapshot?.allTransactions ?? []).reduce(
      (sum, t) => sum + t.transactionValue,
      0,
    );

    return [
      {
        id: 'fifo',
        tag: 'MODUL 01 · ANTRIAN 3D',
        title: 'Antrian FIFO 3D',
        metric: `${totalWaiting} SMT`,
        subtitle: `Giliran #1: ${firstSmt} · Kartu profil bergerak interaktif`,
        icon: MonitorPlay,
      },
      {
        id: 'rotation',
        tag: 'MODUL 02 · ENTRANCE',
        title: 'Rotasi Standby',
        metric: `${activeCount} / 3 Slot`,
        subtitle: 'Urutan L1-A → L1-B → L2-A · Floor 1 & Floor 2',
        icon: Repeat2,
      },
      {
        id: 'panel',
        tag: 'MODUL 03 · KONTROL',
        title: 'Panel SMT Pribadi',
        metric: `${totalSmt} Akun`,
        subtitle: 'Terkunci per Employee ID & PIN masing-masing user SMT',
        icon: Lock,
      },
      {
        id: 'dashboard',
        tag: 'MODUL 04 · ANALITIK',
        title: 'Dashboard & CR',
        metric: `${crPercent}% CR`,
        subtitle: `${successCount} berhasil · ${failCount} gagal · ${formatIdr(totalSales)}`,
        icon: BarChart3,
      },
      {
        id: 'insight',
        tag: 'MODUL 05 · WEEKLY',
        title: 'Insight Mingguan',
        metric: '7 Hari',
        subtitle: 'Gaya bahasa santai berdasarkan karakteristik & CR tiap SMT',
        icon: Sparkles,
      },
      {
        id: 'voice-sheets',
        tag: 'MODUL 06 · AUDIO & DATA',
        title: 'Voice Bandara & Sheets',
        metric: 'A–F Live',
        subtitle: 'Pengumuman terminal Indonesia & sync SMT_MASTER A–F',
        icon: Volume2,
      },
    ];
  }, [snapshot]);

  // Master 12-second timeline driver
  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const step = () => {
      const now = performance.now();
      const elapsed = Math.min(TEASER_DURATION_MS, now - start);
      const progress = elapsed / TEASER_DURATION_MS;

      setElapsedMs(elapsed);
      // Exactly 1 full graceful 360-degree orbital sweep over 12 seconds
      setOrbitAngle(progress * Math.PI * 2);

      if (elapsed >= TEASER_DURATION_MS) {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current();
        }
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Lightweight Three.js orbital rings & ambient particle backdrop (#233A2B / #EADBBF / #FF3B1A)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeadbbf);
    scene.fog = new THREE.FogExp2(0xeadbbf, 0.032);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 80);
    camera.position.set(0, 1.4, 11.5);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const disposables: Array<{ dispose: () => void }> = [];

    const ringGroup = new THREE.Group();
    scene.add(ringGroup);

    const ringSpecs = [
      { radius: 4.1, tube: 0.025, color: 0x233a2b, opacity: 0.28, rx: Math.PI / 2.25, ry: 0.18 },
      { radius: 5.3, tube: 0.024, color: 0xff3b1a, opacity: 0.62, rx: Math.PI / 2.05, ry: -0.22 },
      { radius: 6.4, tube: 0.018, color: 0x233a2b, opacity: 0.16, rx: Math.PI / 1.85, ry: 0.1 },
    ];

    for (const spec of ringSpecs) {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 10, 88);
      const mat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = spec.rx;
      mesh.rotation.y = spec.ry;
      ringGroup.add(mesh);
      disposables.push(geo, mat);
    }

    // Subtle floating nodes around orbital rings
    const nodeGeo = new THREE.SphereGeometry(0.09, 12, 12);
    const creamNodeMat = new THREE.MeshBasicMaterial({ color: 0x233a2b });
    const vermilionNodeMat = new THREE.MeshBasicMaterial({ color: 0xff3b1a });
    disposables.push(nodeGeo, creamNodeMat, vermilionNodeMat);

    const particleCount = 120;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const pine = new THREE.Color(0x233a2b);
    const vermilion = new THREE.Color(0xff3b1a);
    const sand = new THREE.Color(0xb69e74);

    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * Math.PI * 2 * 3;
      const dist = 3.2 + (i % 7) * 0.9;
      positions[i * 3] = Math.cos(angle) * dist;
      positions[i * 3 + 1] = ((i % 11) - 5) * 0.55;
      positions[i * 3 + 2] = Math.sin(angle) * dist * 0.7;

      const c = i % 5 === 0 ? vermilion : i % 3 === 0 ? pine : sand;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const ptMat = new THREE.PointsMaterial({
      size: 0.09,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    const particles = new THREE.Points(ptGeo, ptMat);
    scene.add(particles);
    disposables.push(ptGeo, ptMat);

    const orbitNodes: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(nodeGeo, i % 2 === 0 ? vermilionNodeMat : creamNodeMat);
      scene.add(mesh);
      orbitNodes.push(mesh);
    }

    const startTime = performance.now();
    let frameId = 0;
    let disposed = false;

    const render = () => {
      if (disposed) return;
      const t = (performance.now() - startTime) / 1000;
      const progress = Math.min(1, t / 12);

      ringGroup.rotation.y = t * 0.16;
      ringGroup.rotation.z = Math.sin(t * 0.35) * 0.06;
      particles.rotation.y = -t * 0.09;

      for (let i = 0; i < orbitNodes.length; i++) {
        const a = progress * Math.PI * 2 + (i / orbitNodes.length) * Math.PI * 2;
        orbitNodes[i].position.set(
          Math.cos(a) * 5.3,
          Math.sin(a * 2) * 0.7,
          Math.sin(a) * 2.2,
        );
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        frameId = window.setTimeout(render, 110);
      } else {
        frameId = requestAnimationFrame(render);
      }
    };

    render();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const progressPct = Math.min(100, (elapsedMs / TEASER_DURATION_MS) * 100);
  const activeIdx = Math.min(cards.length - 1, Math.floor((elapsedMs / TEASER_DURATION_MS) * cards.length));
  const spotlightCard = cards[activeIdx];
  const SpotlightIcon = spotlightCard.icon;

  return (
    <div
      data-testid="showroom-intro-3d"
      className="fixed inset-0 z-50 bg-[#EADBBF] overflow-hidden select-none flex flex-col justify-between"
    >
      {/* Atmospheric Warm Cream Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 teaser-backdrop"
      />

      {/* Three.js Orbital Rings & Particles */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full opacity-95" />

      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-5 sm:px-8 py-5">
        <div className="flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FF3B1A] shadow-[0_0_12px_rgba(255,59,26,0.55)]" />
          <div className="text-xs font-mono-tabular font-bold tracking-[0.2em] text-[#233A2B] uppercase">
            Informa Cilegon Center Mall · Recap Teaser 12s
          </div>
        </div>

        <Button3D
          variant="navy"
          size="sm"
          onClick={() => {
            if (!completedRef.current) {
              completedRef.current = true;
              onComplete();
            }
          }}
          icon={<ArrowRight className="w-3.5 h-3.5" />}
          aria-label="Skip Teaser"
        >
          Lewati Teaser
        </Button3D>
      </div>

      {/* Center Orbit Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 overflow-hidden">
        {/* Core Title Hub */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="relative z-40 text-center max-w-sm px-6 py-5 rounded-3xl bg-[#233A2B]/92 border border-[#EADBBF]/35 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.72)] backdrop-blur-md"
        >
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular font-bold tracking-[0.2em] text-[#FF3B1A] uppercase mb-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>BUDDY QUEUE RECAP</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-[#EADBBF]">
            SMARTER QUEUE.
          </h1>
          <p className="text-xs sm:text-sm font-semibold tracking-[0.16em] text-[#FF3B1A] mt-0.5 uppercase">
            {spotlightCard.title}
          </p>

          {/* Compact mobile spotlight read-out */}
          <div className="sm:hidden mt-3 pt-3 border-t border-[#EADBBF]/15 text-left">
            <div className="flex items-center justify-between text-xs text-[#EADBBF]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <SpotlightIcon className="w-3.5 h-3.5 text-[#FF3B1A]" />
                {spotlightCard.tag}
              </span>
              <span className="font-mono-tabular font-bold text-[#FF3B1A]">
                {spotlightCard.metric}
              </span>
            </div>
            <p className="text-[11px] text-[#EADBBF]/75 mt-1">{spotlightCard.subtitle}</p>
          </div>
        </motion.div>

        {/* 6 Orbiting Floating Tool Recap Cards (desktop / tablet orbital ellipse) */}
        <div className="hidden sm:block pointer-events-none absolute inset-0">
          {cards.map((card, idx) => {
            const Icon = card.icon;
            const angle = orbitAngle + (idx / cards.length) * Math.PI * 2;
            const rxPct = 34;
            const ryPct = 31;
            const xPct = Math.max(15, Math.min(85, 50 + Math.cos(angle) * rxPct));
            const yPct = Math.max(16, Math.min(84, 50 + Math.sin(angle) * ryPct));
            // Depth factor: front when sin(angle) is near +1
            const depth = (Math.sin(angle) + 1) / 2;
            const scale = 0.84 + depth * 0.18;
            const opacity = 0.72 + depth * 0.28;
            const isSpotlight = idx === activeIdx;

            return (
              <div
                key={card.id}
                className="absolute w-52 -translate-x-1/2 -translate-y-1/2 transition-colors duration-200"
                style={{
                  left: `${xPct}%`,
                  top: `${yPct}%`,
                  transform: `translate(-50%, -50%) scale(${scale})`,
                  opacity,
                  zIndex: isSpotlight ? 32 : Math.round(depth * 18) + 1,
                }}
              >
                <div
                  className={`rounded-2xl p-3.5 backdrop-blur-md shadow-xl border ${
                    isSpotlight
                      ? 'bg-[#233A2B] border-[#FF3B1A] shadow-[0_18px_40px_-10px_rgba(255,59,26,0.38)]'
                      : 'bg-[#FAF4E9]/95 border-[#233A2B]/18'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[10px] font-mono-tabular font-bold tracking-wider uppercase truncate ${
                        isSpotlight ? 'text-[#EADBBF]/90' : 'text-[#233A2B]/75'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${isSpotlight ? 'text-[#FF3B1A]' : 'text-[#233A2B]'}`} />
                      <span className="truncate">{card.tag}</span>
                    </span>
                  </div>
                  <div className="text-lg font-mono-tabular font-extrabold text-[#FF3B1A]">
                    {card.metric}
                  </div>
                  <div className={`text-sm font-bold mt-0.5 ${isSpotlight ? 'text-[#EADBBF]' : 'text-[#233A2B]'}`}>
                    {card.title}
                  </div>
                  <p className={`text-[11px] mt-1 leading-snug ${isSpotlight ? 'text-[#EADBBF]/80' : 'text-[#233A2B]/75'}`}>
                    {card.subtitle}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom 12-Second Timeline Progress Bar */}
      <div className="relative z-20 px-5 sm:px-8 pb-6 pt-3">
        <div className="max-w-3xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono-tabular text-[#233A2B]/80">
            <span className="font-bold text-[#233A2B]">
              {activeIdx + 1} / {cards.length} · {spotlightCard.title}
            </span>
            <span className="font-semibold">
              {formatSecondsMMSS(elapsedMs)} / 00:12
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#233A2B]/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#FF3B1A]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-1.5 pt-0.5">
            {cards.map((c, idx) => (
              <div
                key={c.id}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  idx <= activeIdx ? 'bg-[#233A2B]' : 'bg-[#233A2B]/18'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
