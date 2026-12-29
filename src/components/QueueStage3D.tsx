import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StandbySlotCode } from '../types/buddyQueue';
import { normalizePhotoUrl } from '../utils/photoUrl';

export interface Card3DSmtData {
  employeeId: string;
  smtName: string;
  photoUrl: string;
  queueRank: number;
  queueNumber: number;
  specialty: string;
  assignedSlot: string;
  isFront: boolean;
}

interface QueueStage3DProps {
  cards: Card3DSmtData[];
  selectedEmployeeId: string | null;
  occupiedSlots: StandbySlotCode[];
  nextSlot: StandbySlotCode | null;
  onSelectCard: (employeeId: string) => void;
}

interface CachedPhotoEntry {
  img: HTMLImageElement;
  status: 'loading' | 'loaded' | 'error';
  listeners: Set<(img: HTMLImageElement) => void>;
}

const globalPhotoCache = new Map<string, CachedPhotoEntry>();

function loadPhotoCached(url: string, onReady: (img: HTMLImageElement) => void): () => void {
  const existing = globalPhotoCache.get(url);
  if (existing) {
    if (existing.status === 'loaded' && existing.img.naturalWidth > 0) {
      onReady(existing.img);
      return () => {};
    }
    if (existing.status === 'error') {
      return () => {};
    }
    existing.listeners.add(onReady);
    return () => {
      existing.listeners.delete(onReady);
    };
  }

  const img = new Image();
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url, window.location.origin);
      if (parsed.origin !== window.location.origin) {
        img.crossOrigin = 'anonymous';
      }
    } catch {
      // keep default
    }
  }

  const entry: CachedPhotoEntry = {
    img,
    status: 'loading',
    listeners: new Set([onReady]),
  };
  globalPhotoCache.set(url, entry);

  img.onload = () => {
    entry.status = img.naturalWidth > 0 ? 'loaded' : 'error';
    if (entry.status === 'loaded') {
      for (const cb of Array.from(entry.listeners)) {
        cb(img);
      }
    }
    entry.listeners.clear();
  };
  img.onerror = () => {
    entry.status = 'error';
    entry.listeners.clear();
  };
  img.src = url;

  return () => {
    entry.listeners.delete(onReady);
  };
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

function paintCardTexture(
  canvas: HTMLCanvasElement,
  card: Card3DSmtData,
  loadedImage: HTMLImageElement | null,
  isSelected: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  // Card background gradient (#233A2B -> #15241A)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, card.isFront ? '#2A4734' : '#203527');
  bg.addColorStop(1, '#142219');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Inner editorial frame border (#EADBBF or #FF3B1A when front/selected)
  ctx.strokeStyle = card.isFront || isSelected ? '#FF3B1A' : 'rgba(234, 219, 191, 0.42)';
  ctx.lineWidth = card.isFront || isSelected ? 10 : 5;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // Top Header Strip
  ctx.fillStyle = card.isFront ? '#FF3B1A' : 'rgba(234, 219, 191, 0.14)';
  ctx.fillRect(18, 18, w - 36, 70);

  ctx.fillStyle = card.isFront ? '#FFFFFF' : '#EADBBF';
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.isFront ? `GILIRAN #1 · ${card.assignedSlot}` : `ANTRIAN #${card.queueRank}`, 36, 54);

  ctx.textAlign = 'right';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(card.employeeId, w - 36, 54);

  // Portrait Photo Frame (centered upper-mid)
  const photoSize = 270;
  const photoX = (w - photoSize) / 2;
  const photoY = 114;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(photoX, photoY, photoSize, photoSize, 28);
  ctx.clip();

  if (loadedImage && loadedImage.complete && loadedImage.naturalWidth > 0) {
    // Cover-crop center portrait
    const ratio = Math.max(photoSize / loadedImage.naturalWidth, photoSize / loadedImage.naturalHeight);
    const drawW = loadedImage.naturalWidth * ratio;
    const drawH = loadedImage.naturalHeight * ratio;
    const dx = photoX + (photoSize - drawW) / 2;
    const dy = photoY + (photoSize - drawH) / 2;
    ctx.drawImage(loadedImage, dx, dy, drawW, drawH);
  } else {
    // Clean stylized monogram fallback
    const grad = ctx.createLinearGradient(photoX, photoY, photoX + photoSize, photoY + photoSize);
    grad.addColorStop(0, '#2E4B38');
    grad.addColorStop(1, '#16261B');
    ctx.fillStyle = grad;
    ctx.fillRect(photoX, photoY, photoSize, photoSize);

    const initials = card.smtName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase();
    ctx.fillStyle = '#EADBBF';
    ctx.font = '800 96px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, w / 2, photoY + photoSize / 2);
  }
  ctx.restore();

  // Photo border ring
  ctx.strokeStyle = card.isFront ? '#EADBBF' : 'rgba(234, 219, 191, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(photoX, photoY, photoSize, photoSize, 28);
  ctx.stroke();

  // SMT Name & Specialty
  ctx.textAlign = 'center';
  ctx.fillStyle = '#EADBBF';
  ctx.font = '800 36px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(card.smtName, w / 2, 434, w - 60);

  ctx.fillStyle = 'rgba(234, 219, 191, 0.78)';
  ctx.font = '500 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(card.specialty || 'Sales Marketing Team', w / 2, 476, w - 60);

  // Bottom Status Bar
  ctx.fillStyle = 'rgba(234, 219, 191, 0.1)';
  ctx.fillRect(32, 520, w - 64, 96);
  ctx.strokeStyle = 'rgba(234, 219, 191, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 520, w - 64, 96);

  ctx.fillStyle = card.isFront ? '#FF3B1A' : '#EADBBF';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    card.isFront ? `SIAP BERTUGAS · ${card.assignedSlot}` : `URUTAN FIFO #${card.queueNumber}`,
    w / 2,
    568,
  );
}

export function QueueStage3D({
  cards,
  selectedEmployeeId,
  occupiedSlots,
  nextSlot,
  onSelectCard,
}: QueueStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    cards,
    selectedEmployeeId,
    occupiedSlots,
    nextSlot,
    onSelectCard,
  });
  const rebuildCardsRef = useRef<() => void>(() => {});
  const lastCardsSigRef = useRef<string>('');

  const cardsSignature =
    cards
      .slice(0, 5)
      .map((c) => `${c.employeeId}:${c.queueRank}:${c.queueNumber}:${c.assignedSlot}:${c.photoUrl}`)
      .join('|') +
    '::' +
    (selectedEmployeeId ?? '');

  useEffect(() => {
    propsRef.current = {
      cards,
      selectedEmployeeId,
      occupiedSlots,
      nextSlot,
      onSelectCard,
    };
    if (lastCardsSigRef.current !== cardsSignature) {
      lastCardsSigRef.current = cardsSignature;
      rebuildCardsRef.current();
    }
  }, [cards, cardsSignature, selectedEmployeeId, occupiedSlots, nextSlot, onSelectCard]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeadbbf);
    scene.fog = new THREE.FogExp2(0xeadbbf, 0.026);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    const applyCameraForViewport = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      if (aspect < 0.85) {
        // Portrait mobile: pull slightly back and nudge focus higher so cards stay framed beneath top bar
        camera.position.set(0, 2.35, 12.8);
        camera.lookAt(0, 1.55, 0);
      } else {
        camera.position.set(0, 2.05, 10.1);
        camera.lookAt(0, 1.38, 0);
      }
      camera.updateProjectionMatrix();
    };
    applyCameraForViewport(width, height);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'default',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      container.appendChild(renderer.domElement);
    } catch (err) {
      console.warn('[BUDDY QUEUE] Stage WebGL fallback:', err);
      return;
    }

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Proceed cleanly without environment reflections on constrained GPUs
    }

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0xcab693, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.3);
    keyLight.position.set(4, 9, 7);
    const rimLight = new THREE.PointLight(0xff3b1a, 2.0, 22, 1.4);
    rimLight.position.set(0, 3.8, -2.5);
    scene.add(hemi, keyLight, rimLight);

    const disposables: Array<{ dispose: () => void }> = [];

    // Showroom Floor & Architectural Ring (warm travertine cream)
    const floorGeo = new THREE.PlaneGeometry(42, 42);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe2d2b5,
      roughness: 0.45,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    disposables.push(floorGeo, floorMat);

    const grid = new THREE.GridHelper(32, 32, 0x233a2b, 0x233a2b);
    grid.position.y = 0.015;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.14;
    scene.add(grid);

    const spotlightRingGeo = new THREE.TorusGeometry(1.55, 0.04, 16, 64);
    const spotlightRingMat = new THREE.MeshStandardMaterial({
      color: 0xff3b1a,
      emissive: 0xff3b1a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.7,
    });
    const spotlightRing = new THREE.Mesh(spotlightRingGeo, spotlightRingMat);
    spotlightRing.rotation.x = Math.PI / 2;
    spotlightRing.position.set(0, 0.04, 0.8);
    scene.add(spotlightRing);
    disposables.push(spotlightRingGeo, spotlightRingMat);

    // 3 Standby Slot Beacons (L1-A, L1-B, L2-A)
    const slotCoords: Record<StandbySlotCode, [number, number, number]> = {
      'L1-A': [-3.6, 0, -2.2],
      'L1-B': [0, 0, -3.0],
      'L2-A': [3.6, 0, -2.2],
    };
    const slotMeshes = new Map<
      StandbySlotCode,
      { ringMat: THREE.MeshStandardMaterial; coreMat: THREE.MeshStandardMaterial }
    >();

    const pedBaseGeo = new THREE.CylinderGeometry(0.55, 0.68, 0.14, 24);
    const pedRingGeo = new THREE.TorusGeometry(0.62, 0.035, 12, 36);
    const pedCoreGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 24);
    const pedBaseMat = new THREE.MeshStandardMaterial({
      color: 0x233a2b,
      metalness: 0.65,
      roughness: 0.3,
    });
    disposables.push(pedBaseGeo, pedRingGeo, pedCoreGeo, pedBaseMat);

    (['L1-A', 'L1-B', 'L2-A'] as StandbySlotCode[]).forEach((code) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(pedBaseGeo, pedBaseMat);
      base.position.y = 0.07;

      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xeadbbf,
        emissive: 0xeadbbf,
        emissiveIntensity: 0.4,
        roughness: 0.25,
        metalness: 0.75,
      });
      const ring = new THREE.Mesh(pedRingGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.15;

      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xeadbbf,
        emissive: 0xeadbbf,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      const core = new THREE.Mesh(pedCoreGeo, coreMat);
      core.position.y = 0.16;

      g.add(base, ring, core);
      const [x, y, z] = slotCoords[code];
      g.position.set(x, y, z);
      scene.add(g);
      slotMeshes.set(code, { ringMat, coreMat });
      disposables.push(ringMat, coreMat);
    });

    // Interactive 3D Floating SMT Profile Cards Carousel Group
    const carouselGroup = new THREE.Group();
    carouselGroup.position.set(0, 1.85, 0.4);
    scene.add(carouselGroup);

    const cardBodyGeo = new THREE.BoxGeometry(1.75, 2.35, 0.08);
    const cardFaceGeo = new THREE.PlaneGeometry(1.68, 2.26);
    const cardRimGeo = new THREE.BoxGeometry(1.82, 2.42, 0.04);
    const cardBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x233a2b,
      roughness: 0.25,
      metalness: 0.55,
      clearcoat: 0.6,
    });
    const cardRimMatDefault = new THREE.MeshStandardMaterial({
      color: 0xeadbbf,
      metalness: 0.85,
      roughness: 0.22,
    });
    const cardRimMatFront = new THREE.MeshStandardMaterial({
      color: 0xff3b1a,
      emissive: 0xff3b1a,
      emissiveIntensity: 0.45,
      metalness: 0.65,
      roughness: 0.25,
    });
    disposables.push(cardBodyGeo, cardFaceGeo, cardRimGeo, cardBodyMat, cardRimMatDefault, cardRimMatFront);

    interface ActiveCardMesh {
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      employeeId: string;
      baseX: number;
      baseY: number;
      baseZ: number;
      baseRotY: number;
      phaseOffset: number;
      canvas: HTMLCanvasElement;
      texture: THREE.CanvasTexture;
      faceMat: THREE.MeshBasicMaterial;
    }

    let disposed = false;
    let cardMeshes: ActiveCardMesh[] = [];
    let cancelPhotoSubs: Array<() => void> = [];

    function clearCardMeshes() {
      for (const unsub of cancelPhotoSubs) unsub();
      cancelPhotoSubs = [];
      for (const cm of cardMeshes) {
        carouselGroup.remove(cm.group);
        cm.texture.dispose();
        cm.faceMat.dispose();
      }
      cardMeshes = [];
    }

    function buildCardMeshes() {
      clearCardMeshes();
      const { cards: currentCards, selectedEmployeeId: selId } = propsRef.current;
      const visibleCards = currentCards.slice(0, 5);

      const arcPositions: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [
        { x: 0, y: 0.12, z: 0.9, rotY: 0, scale: 1.12 },
        { x: -2.25, y: 0.0, z: -0.25, rotY: 0.34, scale: 0.9 },
        { x: 2.25, y: 0.0, z: -0.25, rotY: -0.34, scale: 0.9 },
        { x: -4.1, y: -0.1, z: -1.45, rotY: 0.52, scale: 0.78 },
        { x: 4.1, y: -0.1, z: -1.45, rotY: -0.52, scale: 0.78 },
      ];

      visibleCards.forEach((card, idx) => {
        const pos = arcPositions[idx] ?? arcPositions[arcPositions.length - 1];
        const group = new THREE.Group();
        group.position.set(pos.x, pos.y, pos.z);
        group.rotation.y = pos.rotY;
        group.scale.setScalar(pos.scale);

        const body = new THREE.Mesh(cardBodyGeo, cardBodyMat);
        const rim = new THREE.Mesh(
          cardRimGeo,
          card.isFront || card.employeeId === selId ? cardRimMatFront : cardRimMatDefault,
        );
        rim.position.z = -0.025;

        const texCanvas = document.createElement('canvas');
        texCanvas.width = 512;
        texCanvas.height = 688;
        const tex = new THREE.CanvasTexture(texCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

        const faceMat = new THREE.MeshBasicMaterial({ map: tex });
        const faceMesh = new THREE.Mesh(cardFaceGeo, faceMat);
        faceMesh.position.z = 0.044;
        faceMesh.userData.employeeId = card.employeeId;

        group.add(rim, body, faceMesh);
        carouselGroup.add(group);

        const resolvedPhoto = normalizePhotoUrl(card.photoUrl);
        paintCardTexture(texCanvas, card, null, card.employeeId === selId);
        tex.needsUpdate = true;

        if (resolvedPhoto) {
          const unsub = loadPhotoCached(resolvedPhoto, (loadedImg) => {
            if (!disposed && faceMat.map === tex) {
              paintCardTexture(
                texCanvas,
                card,
                loadedImg,
                propsRef.current.selectedEmployeeId === card.employeeId,
              );
              tex.needsUpdate = true;
              faceMat.needsUpdate = true;
            }
          });
          cancelPhotoSubs.push(unsub);
        }

        cardMeshes.push({
          group,
          hitMesh: faceMesh,
          employeeId: card.employeeId,
          baseX: pos.x,
          baseY: pos.y,
          baseZ: pos.z,
          baseRotY: pos.rotY,
          phaseOffset: idx * 1.15,
          canvas: texCanvas,
          texture: tex,
          faceMat,
        });
      });
    }

    rebuildCardsRef.current = buildCardMeshes;
    buildCardMeshes();

    // Interactive Pointer Drag, Hover Parallax & Raycast Click
    const pointer = new THREE.Vector2(0, 0);
    const raycaster = new THREE.Raycaster();
    let targetYaw = 0;
    let currentYaw = 0;
    let targetTiltX = 0;
    let currentTiltX = 0;
    let isDragging = false;
    let dragStartX = 0;
    let dragMoved = 0;
    let yawAtDragStart = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragStartX = e.clientX;
      dragMoved = 0;
      yawAtDragStart = targetYaw;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      pointer.set(nx, ny);
      targetTiltX = THREE.MathUtils.clamp(ny * 0.14, -0.18, 0.18);

      if (isDragging) {
        const dx = e.clientX - dragStartX;
        dragMoved = Math.max(dragMoved, Math.abs(dx));
        targetYaw = THREE.MathUtils.clamp(yawAtDragStart + dx * 0.0045, -0.85, 0.85);
      } else {
        targetYaw = THREE.MathUtils.clamp(nx * 0.18, -0.22, 0.22);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMoved < 8 && cardMeshes.length > 0) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -(((e.clientY - rect.top) / rect.height) * 2 - 1),
        );
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(
          cardMeshes.map((c) => c.hitMesh),
          false,
        );
        if (hits.length > 0) {
          const empId = hits[0].object.userData.employeeId as string | undefined;
          if (empId) {
            propsRef.current.onSelectCard(empId);
          }
        }
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    function applySlotMaterials() {
      const { occupiedSlots: occ, nextSlot: nxt } = propsRef.current;
      (['L1-A', 'L1-B', 'L2-A'] as StandbySlotCode[]).forEach((code) => {
        const entry = slotMeshes.get(code);
        if (!entry) return;
        const isOccupied = occ.includes(code);
        const isNext = nxt === code;
        if (isOccupied) {
          entry.ringMat.color.setHex(0xff3b1a);
          entry.ringMat.emissive.setHex(0xff3b1a);
          entry.ringMat.emissiveIntensity = 1.2;
          entry.coreMat.color.setHex(0xff3b1a);
          entry.coreMat.emissive.setHex(0xff3b1a);
        } else if (isNext) {
          entry.ringMat.color.setHex(0x233a2b);
          entry.ringMat.emissive.setHex(0x233a2b);
          entry.ringMat.emissiveIntensity = 0.55;
          entry.coreMat.color.setHex(0x233a2b);
          entry.coreMat.emissive.setHex(0x233a2b);
        } else {
          entry.ringMat.color.setHex(0x6b7f70);
          entry.ringMat.emissive.setHex(0x233a2b);
          entry.ringMat.emissiveIntensity = 0.1;
          entry.coreMat.color.setHex(0x88998c);
          entry.coreMat.emissive.setHex(0x233a2b);
        }
      });
    }

    let frameId = 0;
    let lastTime = performance.now();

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

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw, 6, dt);
      currentTiltX = THREE.MathUtils.damp(currentTiltX, targetTiltX, 6, dt);
      carouselGroup.rotation.y = currentYaw;
      carouselGroup.rotation.x = currentTiltX;

      for (const cm of cardMeshes) {
        cm.group.position.y = cm.baseY + Math.sin(t * 1.45 + cm.phaseOffset) * 0.085;
        cm.group.rotation.y = cm.baseRotY + Math.sin(t * 0.9 + cm.phaseOffset) * 0.06;
      }

      applySlotMaterials();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      applyCameraForViewport(w, h);
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    domEl.addEventListener('webglcontextlost', handleContextLost, false);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('webglcontextlost', handleContextLost);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearCardMeshes();
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="queue-stage-3d"
      className="fixed inset-0 z-0 cursor-grab active:cursor-grabbing"
    />
  );
}
