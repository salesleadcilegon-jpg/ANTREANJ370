import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button3D } from './Button3D';

interface ShowroomIntro3DProps {
  onComplete: () => void;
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

function createFasciaSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#182A1E';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#EADBBF';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

  ctx.fillStyle = '#EADBBF';
  ctx.font = '700 64px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('INFORMA · CILEGON CENTER', canvas.width / 2, 102);

  ctx.fillStyle = '#FF3B1A';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText('BUDDY QUEUE SHOWROOM', canvas.width / 2, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrazzoFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#16261B';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(234, 219, 191, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  for (let i = 0; i < 180; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillStyle = i % 4 === 0 ? 'rgba(255, 59, 26, 0.08)' : 'rgba(234, 219, 191, 0.06)';
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export function ShowroomIntro3D({ onComplete }: ShowroomIntro3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const [phase, setPhase] = useState<'lighting' | 'opening' | 'brand' | 'ready'>('lighting');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111e15);
    scene.fog = new THREE.FogExp2(0x111e15, 0.032);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 120);
    camera.position.set(0, 2.2, 13.5);
    camera.lookAt(0, 1.8, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xeadbbf, 0x16261b, 0.5);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xeadbbf, 0.25);
    keyLight.position.set(6, 10, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const interiorWarmA = new THREE.PointLight(0xeadbbf, 0, 18, 1.6);
    interiorWarmA.position.set(-3, 4.2, -3.5);
    scene.add(interiorWarmA);

    const interiorWarmB = new THREE.PointLight(0xff3b1a, 0, 16, 1.8);
    interiorWarmB.position.set(3, 3.8, -5.5);
    scene.add(interiorWarmB);

    const disposables: Array<{ dispose: () => void }> = [];

    const floorTex = createTerrazzoFloorTexture();
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    disposables.push(floorTex);

    const floorGeo = new THREE.PlaneGeometry(40, 40);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.28,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    disposables.push(floorGeo, floorMat);

    const runnerGeo = new THREE.BoxGeometry(3.4, 0.02, 18);
    const runnerMat = new THREE.MeshStandardMaterial({
      color: 0x233a2b,
      roughness: 0.72,
      metalness: 0.1,
    });
    const runner = new THREE.Mesh(runnerGeo, runnerMat);
    runner.position.set(0, 0.012, 0);
    scene.add(runner);
    disposables.push(runnerGeo, runnerMat);

    const bronzeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeadbbf,
      metalness: 0.85,
      roughness: 0.24,
      clearcoat: 0.4,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1d3124,
      roughness: 0.75,
      metalness: 0.12,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeadbbf,
      metalness: 0.05,
      roughness: 0.08,
      transparent: true,
      opacity: isSoftwareGl ? 0.3 : 0.38,
      transmission: isSoftwareGl ? 0 : 0.75,
      ior: 1.5,
      depthWrite: false,
    });
    disposables.push(bronzeMat, wallMat, glassMat);

    const sideWallGeo = new THREE.BoxGeometry(8, 5.2, 0.5);
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-6.4, 2.6, 2);
    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(6.4, 2.6, 2);
    scene.add(leftWall, rightWall);
    disposables.push(sideWallGeo);

    const headerGeo = new THREE.BoxGeometry(20.8, 1.4, 0.65);
    const headerMesh = new THREE.Mesh(headerGeo, wallMat);
    headerMesh.position.set(0, 4.7, 2);
    scene.add(headerMesh);

    const signTex = createFasciaSignTexture();
    signTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const signGeo = new THREE.PlaneGeometry(7.2, 1.35);
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: 0xeadbbf,
      emissiveMap: signTex,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(0, 4.7, 2.34);
    scene.add(signMesh);
    disposables.push(headerGeo, signTex, signGeo, signMat);

    const createDoorLeaf = (side: -1 | 1) => {
      const group = new THREE.Group();
      const glassGeo = new THREE.BoxGeometry(2.35, 3.85, 0.06);
      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.set(0, 1.95, 0);

      const frameVGeo = new THREE.BoxGeometry(0.1, 3.95, 0.12);
      const outerFrame = new THREE.Mesh(frameVGeo, bronzeMat);
      outerFrame.position.set(side * 1.18, 1.98, 0);
      const innerFrame = new THREE.Mesh(frameVGeo, bronzeMat);
      innerFrame.position.set(-side * 1.18, 1.98, 0);

      const handleGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 12);
      const handle = new THREE.Mesh(handleGeo, bronzeMat);
      handle.position.set(-side * 0.95, 1.5, 0.09);

      group.add(glass, outerFrame, innerFrame, handle);
      disposables.push(glassGeo, frameVGeo, handleGeo);
      return group;
    };

    const leftDoor = createDoorLeaf(-1);
    leftDoor.position.set(-1.2, 0, 2);
    const rightDoor = createDoorLeaf(1);
    rightDoor.position.set(1.2, 0, 2);
    scene.add(leftDoor, rightDoor);

    const sofaGroup = new THREE.Group();
    const fabricMat = new THREE.MeshStandardMaterial({ color: 0xeadbbf, roughness: 0.85, metalness: 0.05 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0xff3b1a, roughness: 0.78, metalness: 0.05 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.55, metalness: 0.08 });
    const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xeadbbf, metalness: 0.9, roughness: 0.2 });
    disposables.push(fabricMat, cushionMat, woodMat, brassMat);

    const sofaBaseGeo = new THREE.BoxGeometry(3.8, 0.35, 1.4);
    const sofaBase = new THREE.Mesh(sofaBaseGeo, woodMat);
    sofaBase.position.set(0, 0.35, 0);
    const sofaSeatGeo = new THREE.BoxGeometry(3.6, 0.35, 1.25);
    const sofaSeat = new THREE.Mesh(sofaSeatGeo, fabricMat);
    sofaSeat.position.set(0, 0.65, 0.05);
    const sofaBackGeo = new THREE.BoxGeometry(3.6, 0.8, 0.28);
    const sofaBack = new THREE.Mesh(sofaBackGeo, fabricMat);
    sofaBack.position.set(0, 1.05, -0.45);
    const pillowGeo = new THREE.BoxGeometry(0.55, 0.45, 0.2);
    const pillowL = new THREE.Mesh(pillowGeo, cushionMat);
    pillowL.position.set(-1.1, 0.95, -0.18);
    pillowL.rotation.z = 0.14;
    const pillowR = new THREE.Mesh(pillowGeo, cushionMat);
    pillowR.position.set(1.1, 0.95, -0.18);
    pillowR.rotation.z = -0.14;

    const legGeo = new THREE.CylinderGeometry(0.04, 0.025, 0.2, 10);
    for (const lx of [-1.7, 1.7]) {
      for (const lz of [-0.55, 0.55]) {
        const leg = new THREE.Mesh(legGeo, brassMat);
        leg.position.set(lx, 0.1, lz);
        sofaGroup.add(leg);
      }
    }
    sofaGroup.add(sofaBase, sofaSeat, sofaBack, pillowL, pillowR);
    sofaGroup.position.set(-2.5, 0, -4.5);
    sofaGroup.rotation.y = 0.42;
    scene.add(sofaGroup);
    disposables.push(sofaBaseGeo, sofaSeatGeo, sofaBackGeo, pillowGeo, legGeo);

    const tableGroup = new THREE.Group();
    const tableTopGeo = new THREE.CylinderGeometry(1.25, 1.25, 0.08, 28);
    const tableTop = new THREE.Mesh(tableTopGeo, woodMat);
    tableTop.position.set(0, 0.78, 0);
    const tablePedestalGeo = new THREE.CylinderGeometry(0.18, 0.45, 0.76, 20);
    const tablePedestal = new THREE.Mesh(tablePedestalGeo, brassMat);
    tablePedestal.position.set(0, 0.38, 0);
    const lampShadeGeo = new THREE.ConeGeometry(0.48, 0.35, 24, 1, true);
    const lampShadeMat = new THREE.MeshStandardMaterial({
      color: 0xff3b1a,
      emissive: 0xff3b1a,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    const lampShade = new THREE.Mesh(lampShadeGeo, lampShadeMat);
    lampShade.position.set(0, 2.85, 0);
    const lampCordGeo = new THREE.CylinderGeometry(0.015, 0.015, 2.0, 8);
    const lampCord = new THREE.Mesh(lampCordGeo, bronzeMat);
    lampCord.position.set(0, 3.85, 0);

    tableGroup.add(tableTop, tablePedestal, lampShade, lampCord);
    tableGroup.position.set(2.4, 0, -4.8);
    scene.add(tableGroup);
    disposables.push(tableTopGeo, tablePedestalGeo, lampShadeGeo, lampShadeMat, lampCordGeo);

    const backWallGeo = new THREE.BoxGeometry(18, 6, 0.4);
    const backWall = new THREE.Mesh(backWallGeo, wallMat);
    backWall.position.set(0, 3, -9.5);
    scene.add(backWall);
    disposables.push(backWallGeo);

    const startTime = performance.now();
    const totalDuration = 4.2;
    let frameId = 0;
    let disposed = false;
    let lastPhase = 'lighting';

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function renderFrame() {
      if (disposed) return;
      const elapsed = (performance.now() - startTime) / 1000;
      const t = Math.min(1, elapsed / totalDuration);

      const lightProgress = THREE.MathUtils.smoothstep(t, 0.0, 0.3);
      keyLight.intensity = 0.25 + lightProgress * 1.4;
      interiorWarmA.intensity = lightProgress * 3.8;
      interiorWarmB.intensity = lightProgress * 2.6;
      signMat.emissiveIntensity = 0.3 + lightProgress * 0.7;

      const doorProgress = THREE.MathUtils.smoothstep(t, 0.22, 0.58);
      leftDoor.position.x = -1.2 - doorProgress * 2.15;
      rightDoor.position.x = 1.2 + doorProgress * 2.15;

      const camProgress = THREE.MathUtils.smoothstep(t, 0.18, 0.88);
      camera.position.z = THREE.MathUtils.lerp(13.5, 0.8, camProgress);
      camera.position.y = THREE.MathUtils.lerp(2.2, 1.85, camProgress);
      camera.lookAt(0, 1.75, -5.5);

      if (t >= 0.88 && lastPhase !== 'ready') {
        lastPhase = 'ready';
        setPhase('ready');
      } else if (t >= 0.52 && t < 0.88 && lastPhase !== 'brand') {
        lastPhase = 'brand';
        setPhase('brand');
      } else if (t >= 0.22 && t < 0.52 && lastPhase !== 'opening') {
        lastPhase = 'opening';
        setPhase('opening');
      }

      renderer.render(scene, camera);

      if (t < 1) {
        if (isSoftwareGl) {
          afterDraw(renderFrame);
        } else {
          frameId = requestAnimationFrame(renderFrame);
        }
      } else if (!completedRef.current) {
        completedRef.current = true;
        window.setTimeout(() => {
          if (!disposed) onComplete();
        }, 800);
      }
    }

    renderFrame();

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
  }, [onComplete]);

  return (
    <div
      data-testid="showroom-intro-3d"
      className="fixed inset-0 z-50 bg-[#111E15] overflow-hidden select-none"
    >
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      <div className="relative z-10 flex items-center justify-between px-6 py-5">
        <div className="text-xs font-mono-tabular tracking-widest text-[#EADBBF] uppercase">
          Informa Cilegon Center Mall
        </div>
        <Button3D
          variant="amber"
          size="sm"
          onClick={() => {
            completedRef.current = true;
            onComplete();
          }}
          icon={<ArrowRight className="w-3.5 h-3.5" />}
          aria-label="Skip Intro"
        >
          Skip Intro
        </Button3D>
      </div>

      <div className="relative z-10 h-[calc(100%-80px)] flex flex-col items-center justify-center px-6 text-center pointer-events-none">
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.94 }}
          animate={{
            opacity: phase === 'brand' || phase === 'ready' ? 1 : 0,
            y: phase === 'brand' || phase === 'ready' ? 0 : 24,
            scale: phase === 'brand' || phase === 'ready' ? 1 : 0.94,
          }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="px-8 py-7 rounded-3xl border border-[#EADBBF]/30 bg-[#16261B]/90 shadow-2xl max-w-2xl"
        >
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.22em] text-[#FF3B1A] uppercase mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Smart Retail Service Management</span>
          </div>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-[#EADBBF]">
            BUDDY QUEUE
          </h1>
          <p className="mt-3 text-base sm:text-xl font-semibold tracking-[0.18em] text-white">
            SMARTER QUEUE. BETTER SERVICE.
          </p>
        </motion.div>
      </div>
    </div>
  );
}
