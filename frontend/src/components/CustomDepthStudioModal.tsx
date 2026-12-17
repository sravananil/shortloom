import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Box,
  Camera,
  Check,
  Compass,
  Diamond,
  Eye,
  Grid,
  Loader2,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import type { Generated3DClip } from './Frame3DModal';

export interface CameraKeyframe {
  id: string;
  time: number;
  locX: number; // -1 .. +1 (left/right)
  locY: number; // -0.5 .. +0.8 (back/dolly forward)
  locZ: number; // -0.8 .. +0.8 (low/top)
  rotX: number; // -25 .. +25 deg (pitch)
  rotY: number; // -15 .. +15 deg (roll)
  rotZ: number; // -55 .. +55 deg (yaw clamped in 180° front hemisphere)
  fov: number;  // 24 .. 85 mm focal equivalent
}

interface CustomDepthStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  clipFilename: string;
  clipTimestamp: number;
  aspectRatio: string;
  capturedDataUrl: string | null;
  uploadedFile: File | null;
  depthDataUrl: string | null;
  engineLabel: string | null;
  onInsertClip: (clip: Generated3DClip) => void;
}

const PATH_TEMPLATES: Array<{
  id: string;
  label: string;
  build: (dur: number) => CameraKeyframe[];
}> = [
  {
    id: 'lr_pan',
    label: 'Left → Right Pan',
    build: (dur) => [
      { id: 'kf_1', time: 0, locX: -0.45, locY: 0.05, locZ: 0.05, rotX: 0, rotY: 0, rotZ: 14, fov: 36 },
      { id: 'kf_2', time: Number((dur * 0.5).toFixed(2)), locX: 0, locY: 0.18, locZ: 0.12, rotX: -3, rotY: 0, rotZ: 0, fov: 40 },
      { id: 'kf_3', time: dur, locX: 0.45, locY: 0.05, locZ: 0.05, rotX: 0, rotY: 0, rotZ: -14, fov: 36 },
    ],
  },
  {
    id: 'top_reveal',
    label: 'Top-Down Reveal',
    build: (dur) => [
      { id: 'kf_1', time: 0, locX: 0, locY: 0.1, locZ: 0.58, rotX: -18, rotY: 0, rotZ: 0, fov: 34 },
      { id: 'kf_2', time: Number((dur * 0.5).toFixed(2)), locX: 0.12, locY: 0.25, locZ: 0.22, rotX: -6, rotY: 0, rotZ: -6, fov: 40 },
      { id: 'kf_3', time: dur, locX: 0, locY: 0.35, locZ: 0.0, rotX: 0, rotY: 0, rotZ: 0, fov: 44 },
    ],
  },
  {
    id: 'hero_rise',
    label: 'Hero Low Rise',
    build: (dur) => [
      { id: 'kf_1', time: 0, locX: -0.15, locY: 0.15, locZ: -0.45, rotX: 14, rotY: -3, rotZ: 8, fov: 35 },
      { id: 'kf_2', time: dur, locX: 0.15, locY: 0.4, locZ: 0.15, rotX: -4, rotY: 0, rotZ: -8, fov: 46 },
    ],
  },
  {
    id: 'orbit_dolly',
    label: 'Orbit + Dolly',
    build: (dur) => [
      { id: 'kf_1', time: 0, locX: -0.4, locY: 0.0, locZ: 0.1, rotX: -2, rotY: 0, rotZ: 18, fov: 34 },
      { id: 'kf_2', time: Number((dur * 0.5).toFixed(2)), locX: 0.0, locY: 0.38, locZ: 0.05, rotX: 0, rotY: 0, rotZ: 0, fov: 45 },
      { id: 'kf_3', time: dur, locX: 0.4, locY: 0.55, locZ: 0.12, rotX: -3, rotY: 0, rotZ: -18, fov: 50 },
    ],
  },
];

function interpolateKeyframes(kfs: CameraKeyframe[], tSec: number, dur: number, easing: 'smooth' | 'linear'): CameraKeyframe {
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (sorted.length === 0) {
    return { id: 'default', time: 0, locX: 0, locY: 0, locZ: 0, rotX: 0, rotY: 0, rotZ: 0, fov: 36 };
  }
  if (sorted.length === 1 || tSec <= sorted[0].time) return sorted[0];
  if (tSec >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1];

  let k0 = sorted[0];
  let k1 = sorted[1];
  let u = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (tSec >= sorted[i].time && tSec <= sorted[i + 1].time) {
      k0 = sorted[i];
      k1 = sorted[i + 1];
      const span = Math.max(0.001, k1.time - k0.time);
      u = (tSec - k0.time) / span;
      break;
    }
  }
  const w = easing === 'smooth' ? 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, u))) : u;
  const lerp = (a: number, b: number) => a + (b - a) * w;
  return {
    id: 'interp',
    time: Number(Math.min(dur, Math.max(0, tSec)).toFixed(2)),
    locX: lerp(k0.locX, k1.locX),
    locY: lerp(k0.locY, k1.locY),
    locZ: lerp(k0.locZ, k1.locZ),
    rotX: lerp(k0.rotX, k1.rotX),
    rotY: lerp(k0.rotY, k1.rotY),
    rotZ: lerp(k0.rotZ, k1.rotZ),
    fov: lerp(k0.fov, k1.fov),
  };
}

const CustomDepthStudioModal: React.FC<CustomDepthStudioModalProps> = ({
  isOpen,
  onClose,
  clipFilename,
  clipTimestamp,
  aspectRatio,
  capturedDataUrl,
  uploadedFile,
  depthDataUrl,
  engineLabel,
  onInsertClip,
}) => {
  const [stageTab, setStageTab] = useState<'stage' | 'camera' | 'depth'>('stage');
  const [toolMode, setToolMode] = useState<'orbit' | 'move' | 'rotate'>('orbit');
  const [selectedObject, setSelectedObject] = useState<'Camera' | 'Studio_180_Mesh' | 'Stage_Lighting'>('Camera');

  // Viewport overlays
  const [showGrid, setShowGrid] = useState(true);
  const [showWireframe, setShowWireframe] = useState(false);
  const [showPath, setShowPath] = useState(true);
  const [showSafeFrame, setShowSafeFrame] = useState(true);

  // Depth & Quality controls
  const [duration, setDuration] = useState(3.5);
  const [quality, setQuality] = useState<'1080p' | '720p'>('1080p');
  const [fps, setFps] = useState<60 | 30>(60);
  const [depthPop, setDepthPop] = useState(0.95);
  const [bokeh, setBokeh] = useState(0.0);
  const [clarity, setClarity] = useState(0.24);
  const [easing, setEasing] = useState<'smooth' | 'linear'>('smooth');
  const [targetRatio, setTargetRatio] = useState(aspectRatio || '16:9');
  const [insertMode, setInsertMode] = useState<'playhead' | 'append'>('playhead');

  // Keyframe Dope Sheet
  const [keyframes, setKeyframes] = useState<CameraKeyframe[]>(() => PATH_TEMPLATES[0].build(3.5));
  const [selectedKfId, setSelectedKfId] = useState<string>('kf_1');
  const [playTime, setPlayTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Free viewport camera orbit (clamped strictly in front 180° hemisphere)
  const viewOrbitRef = useRef({ azim: 0.42, polar: 1.28, dist: 5.2 });
  const [viewCameraTick, setViewCameraTick] = useState(0);

  // Render state
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedClip, setRenderedClip] = useState<Omit<Generated3DClip, 'insertMode'> | null>(null);

  const mountRef = useRef<HTMLDivElement>(null);
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    viewCam: THREE.PerspectiveCamera;
    virtualCam: THREE.PerspectiveCamera;
    camRig: THREE.Group;
    stageMesh: THREE.Mesh;
    grid: THREE.GridHelper;
    splineLine: THREE.Line;
    kfGroup: THREE.Group;
  } | null>(null);

  const currentPose = useMemo(
    () => interpolateKeyframes(keyframes, playTime, duration, easing),
    [keyframes, playTime, duration, easing]
  );

  // Initialize defaults whenever modal opens (only on false -> true transition)
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setTargetRatio(aspectRatio || '16:9');
    setRenderedClip(null);
    setRenderError(null);
    setPlayTime(0);
    setIsPlaying(false);
    setStageTab('stage');
    viewOrbitRef.current = { azim: 0.42, polar: 1.28, dist: 5.2 };
    setViewCameraTick((t) => t + 1);
  }, [isOpen, aspectRatio]);

  // Playback loop for Dope Sheet
  useEffect(() => {
    if (!isPlaying || !isOpen) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setPlayTime((prev) => {
        const next = prev + dt;
        return next >= duration ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isOpen, duration]);

  // Build Three.js Blender Scene
  useEffect(() => {
    if (!isOpen || !mountRef.current || renderedClip || stageTab === 'depth') return;
    const container = mountRef.current;
    const w = container.clientWidth || 720;
    const h = container.clientHeight || 420;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x1b1d22, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x1b1d22, 9, 22);

    const viewCam = new THREE.PerspectiveCamera(44, w / Math.max(1, h), 0.1, 60);
    const virtualCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 40);

    // Subtle studio lighting for 3D relief readability
    scene.add(new THREE.AmbientLight(0xffffff, 0.92));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.25);
    dirLight.position.set(2, 4, 4);
    scene.add(dirLight);

    // Blender Floor Grid + Axis Lines
    const grid = new THREE.GridHelper(14, 24, 0x3b404d, 0x262932);
    grid.position.y = -1.35;
    scene.add(grid);

    const xAxisGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-7, -1.345, 0),
      new THREE.Vector3(7, -1.345, 0),
    ]);
    scene.add(new THREE.Line(xAxisGeom, new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.5 })));

    const zAxisGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -1.345, -7),
      new THREE.Vector3(0, -1.345, 7),
    ]);
    scene.add(new THREE.Line(zAxisGeom, new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.45 })));

    // 3D Depth-Displaced Image Stage Plane
    const ratioNum = targetRatio === '9:16' ? 9 / 16 : targetRatio === '1:1' ? 1 : 16 / 9;
    const planeH = 2.5;
    const planeW = planeH * ratioNum;
    const planeGeom = new THREE.PlaneGeometry(planeW, planeH, 128, 128);

    let disposed = false;
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    const colorTex = capturedDataUrl
      ? texLoader.load(capturedDataUrl, () => {
          if (!disposed) setViewCameraTick((t) => t + 1);
        })
      : null;
    if (colorTex) colorTex.colorSpace = THREE.SRGBColorSpace;
    const depthTex = depthDataUrl
      ? texLoader.load(depthDataUrl, () => {
          if (!disposed) setViewCameraTick((t) => t + 1);
        })
      : null;

    const planeMat = new THREE.MeshStandardMaterial({
      map: colorTex || undefined,
      color: colorTex ? 0xffffff : 0x2a2d36,
      displacementMap: depthTex || undefined,
      displacementScale: depthTex ? depthPop * 0.65 : 0,
      roughness: 0.85,
      metalness: 0.02,
      wireframe: showWireframe,
      side: THREE.FrontSide,
    });
    const stageMesh = new THREE.Mesh(planeGeom, planeMat);
    stageMesh.position.set(0, -0.05, 0);
    scene.add(stageMesh);

    // Subtle dark backing slab so back border reads cleanly like Blender reference
    const backPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(planeW + 0.04, planeH + 0.04),
      new THREE.MeshBasicMaterial({ color: 0x0f1116, side: THREE.BackSide })
    );
    backPlane.position.set(0, -0.05, -0.01);
    scene.add(backPlane);

    // 3D Camera Frustum Rig (Wireframe Pyramid + Lens Ring, matching Blender icon!)
    const camRig = new THREE.Group();
    const fW = 0.42;
    const fH = 0.26;
    const fD = 0.55;
    const pts = [
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(-fW, fH, -fD),
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(fW, fH, -fD),
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(fW, -fH, -fD),
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(-fW, -fH, -fD),
      new THREE.Vector3(-fW, fH, -fD), new THREE.Vector3(fW, fH, -fD),
      new THREE.Vector3(fW, fH, -fD), new THREE.Vector3(fW, -fH, -fD),
      new THREE.Vector3(fW, -fH, -fD), new THREE.Vector3(-fW, -fH, -fD),
      new THREE.Vector3(-fW, -fH, -fD), new THREE.Vector3(-fW, fH, -fD),
      // Top indicator triangle
      new THREE.Vector3(-0.18, fH + 0.05, -fD), new THREE.Vector3(0.18, fH + 0.05, -fD),
      new THREE.Vector3(0.18, fH + 0.05, -fD), new THREE.Vector3(0, fH + 0.22, -fD),
      new THREE.Vector3(0, fH + 0.22, -fD), new THREE.Vector3(-0.18, fH + 0.05, -fD),
    ];
    const frustumGeom = new THREE.BufferGeometry().setFromPoints(pts);
    const frustumLines = new THREE.LineSegments(
      frustumGeom,
      new THREE.LineBasicMaterial({ color: 0xff5c35 })
    );
    camRig.add(frustumLines);
    scene.add(camRig);

    // Keyframe Spline + Nodes
    const splineLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xff5c35, transparent: true, opacity: 0.85 })
    );
    scene.add(splineLine);

    const kfGroup = new THREE.Group();
    scene.add(kfGroup);

    threeRef.current = {
      renderer,
      scene,
      viewCam,
      virtualCam,
      camRig,
      stageMesh,
      grid,
      splineLine,
      kfGroup,
    };

    const onResize = () => {
      if (!container || !threeRef.current) return;
      const nw = container.clientWidth || 720;
      const nh = container.clientHeight || 420;
      renderer.setSize(nw, nh);
      viewCam.aspect = nw / Math.max(1, nh);
      viewCam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    return () => {
      disposed = true;
      ro.disconnect();
      planeGeom.dispose();
      planeMat.dispose();
      frustumGeom.dispose();
      colorTex?.dispose();
      depthTex?.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, [isOpen, capturedDataUrl, depthDataUrl, targetRatio, renderedClip, stageTab]);

  // Sync Three.js scene state & render frame whenever pose, depth, overlays, or camera orbit updates
  useEffect(() => {
    const ctx3 = threeRef.current;
    if (!ctx3) return;
    const { renderer, scene, viewCam, virtualCam, camRig, stageMesh, grid, splineLine, kfGroup } = ctx3;

    grid.visible = showGrid;
    camRig.visible = stageTab === 'stage';
    splineLine.visible = stageTab === 'stage' && showPath;
    kfGroup.visible = stageTab === 'stage' && showPath;

    const mat = stageMesh.material as THREE.MeshStandardMaterial;
    mat.wireframe = showWireframe;
    if (mat.displacementMap) {
      mat.displacementScale = depthPop * 0.65;
    }

    // Position 3D virtual camera & frustum rig strictly inside front 180° hemisphere
    const camPos = new THREE.Vector3(
      currentPose.locX * 2.1,
      currentPose.locZ * 1.4 - 0.05,
      Math.max(1.25, 3.6 - currentPose.locY * 1.65)
    );
    camRig.position.copy(camPos);
    camRig.rotation.set(
      THREE.MathUtils.degToRad(currentPose.rotX),
      THREE.MathUtils.degToRad(currentPose.rotZ),
      THREE.MathUtils.degToRad(currentPose.rotY),
      'YXZ'
    );

    virtualCam.position.copy(camPos);
    virtualCam.rotation.copy(camRig.rotation);
    const targetFov = Math.max(18, Math.min(72, 62 - (currentPose.fov - 24) * 0.55));
    const ratioNum = targetRatio === '9:16' ? 9 / 16 : targetRatio === '1:1' ? 1 : 16 / 9;
    virtualCam.aspect = ratioNum;
    virtualCam.fov = targetFov;
    virtualCam.updateProjectionMatrix();

    // Update motion spline geometry across duration
    const curvePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const p = interpolateKeyframes(keyframes, (i / 40) * duration, duration, easing);
      curvePts.push(
        new THREE.Vector3(p.locX * 2.1, p.locZ * 1.4 - 0.05, Math.max(1.25, 3.6 - p.locY * 1.65))
      );
    }
    splineLine.geometry.dispose();
    splineLine.geometry = new THREE.BufferGeometry().setFromPoints(curvePts);

    // Update keyframe diamond markers in 3D space
    while (kfGroup.children.length > 0) {
      const ch = kfGroup.children[0] as THREE.Mesh;
      kfGroup.remove(ch);
      ch.geometry.dispose();
      if (Array.isArray(ch.material)) {
        ch.material.forEach((m) => m.dispose());
      } else if (ch.material) {
        (ch.material as THREE.Material).dispose();
      }
    }
    keyframes.forEach((kf) => {
      const g = new THREE.OctahedronGeometry(kf.id === selectedKfId ? 0.09 : 0.06, 0);
      const m = new THREE.MeshBasicMaterial({ color: kf.id === selectedKfId ? 0xff5c35 : 0xfacc15 });
      const node = new THREE.Mesh(g, m);
      node.position.set(kf.locX * 2.1, kf.locZ * 1.4 - 0.05, Math.max(1.25, 3.6 - kf.locY * 1.65));
      kfGroup.add(node);
    });

    // Update Blender orbit camera (180° clamped azimuth [-82°..+82°])
    const { azim, polar, dist } = viewOrbitRef.current;
    viewCam.position.set(
      dist * Math.sin(polar) * Math.sin(azim),
      dist * Math.cos(polar) - 0.05,
      dist * Math.sin(polar) * Math.cos(azim)
    );
    viewCam.lookAt(0, -0.05, 0.15);

    renderer.render(scene, stageTab === 'camera' ? virtualCam : viewCam);
  }, [
    currentPose,
    keyframes,
    selectedKfId,
    duration,
    easing,
    depthPop,
    showGrid,
    showWireframe,
    showPath,
    stageTab,
    targetRatio,
    viewCameraTick,
  ]);

  const activeKeyframe = useMemo(
    () => keyframes.find((k) => k.id === selectedKfId) || null,
    [keyframes, selectedKfId]
  );

  const patchSelectedOrAddKf = (patch: Partial<CameraKeyframe>) => {
    setKeyframes((prev) => {
      const exact = prev.find((k) => Math.abs(k.time - playTime) <= 0.12) || prev.find((k) => k.id === selectedKfId);
      if (exact) {
        return prev.map((k) => (k.id === exact.id ? { ...k, ...patch } : k));
      }
      const created: CameraKeyframe = { ...currentPose, ...patch, id: `kf_${Date.now().toString(36).slice(-4)}`, time: Number(playTime.toFixed(2)) };
      setSelectedKfId(created.id);
      return [...prev, created].sort((a, b) => a.time - b.time);
    });
  };

  const handleAddOrUpdateKeyframe = () => {
    const tRounded = Number(playTime.toFixed(2));
    const existing = keyframes.find((k) => Math.abs(k.time - tRounded) <= 0.12);
    if (existing) {
      setSelectedKfId(existing.id);
      return;
    }
    const created: CameraKeyframe = {
      ...currentPose,
      id: `kf_${Date.now().toString(36).slice(-4)}`,
      time: tRounded,
    };
    setKeyframes((prev) => [...prev, created].sort((a, b) => a.time - b.time));
    setSelectedKfId(created.id);
  };

  const handleDeleteKeyframe = () => {
    if (keyframes.length <= 1) return;
    const next = keyframes.filter((k) => k.id !== selectedKfId);
    setKeyframes(next);
    setSelectedKfId(next[0].id);
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageTab === 'depth' || renderedClip) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origOrbit = { ...viewOrbitRef.current };
    const origPose = { ...currentPose };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (toolMode === 'orbit') {
        // Clamp strictly within 180° front/top/left/right hemisphere
        viewOrbitRef.current.azim = Math.max(-1.42, Math.min(1.42, origOrbit.azim - dx * 0.008));
        viewOrbitRef.current.polar = Math.max(0.22, Math.min(1.52, origOrbit.polar - dy * 0.006));
        setViewCameraTick((t) => t + 1);
      } else if (toolMode === 'move') {
        patchSelectedOrAddKf({
          locX: Number(Math.max(-1, Math.min(1, origPose.locX + dx * 0.004)).toFixed(2)),
          locZ: Number(Math.max(-0.8, Math.min(0.8, origPose.locZ - dy * 0.004)).toFixed(2)),
        });
      } else {
        patchSelectedOrAddKf({
          rotZ: Number(Math.max(-55, Math.min(55, origPose.rotZ - dx * 0.25)).toFixed(1)),
          rotX: Number(Math.max(-25, Math.min(25, origPose.rotX - dy * 0.2)).toFixed(1)),
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRenderCustom3D = async () => {
    setIsRendering(true);
    setRenderError(null);
    try {
      const sorted = [...keyframes].sort((a, b) => a.time - b.time);
      let res: Response;
      if (uploadedFile) {
        const fd = new FormData();
        fd.append('image', uploadedFile);
        fd.append('mode', 'custom');
        fd.append('depth_strength', String(depthPop));
        fd.append('bokeh', String(bokeh));
        fd.append('clarity', String(clarity));
        fd.append('easing', easing);
        fd.append('duration', String(duration));
        fd.append('aspect_ratio', targetRatio);
        fd.append('quality', quality);
        fd.append('fps', String(fps));
        fd.append('custom_keyframes', JSON.stringify(sorted));
        res = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-3d-frame`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-3d-frame`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: clipFilename,
            timestamp: clipTimestamp,
            mode: 'custom',
            depth_strength: depthPop,
            bokeh,
            clarity,
            easing,
            duration,
            aspect_ratio: targetRatio,
            quality,
            fps,
            custom_keyframes: sorted,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to render custom 3D path');
      setRenderedClip({
        filename: data.filename,
        url: data.url,
        depth_url: data.depth_url || null,
        duration: data.duration || duration,
        mode: 'custom',
        engine: data.engine,
        resolution: data.resolution,
        fps: data.fps,
      });
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Custom 3D render failed');
    } finally {
      setIsRendering(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[60] bg-[#0B0C0F] text-[#E5E7EB] flex flex-col select-none"
    >
      {/* Blender-Style Top Workspace Header */}
      <header className="h-10 shrink-0 bg-[#15171C] border-b border-white/[0.08] px-3 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-[#FF5C35]/20 border border-[#FF5C35]/50 flex items-center justify-center">
            <Box className="w-3.5 h-3.5 text-[#FF5C35]" />
          </div>
          <span className="font-semibold text-white tracking-wide">Custom Depth Studio</span>
          {engineLabel && (
            <span className="hidden md:inline px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9px] font-mono text-emerald-300">
              {engineLabel}
            </span>
          )}

          <div className="flex items-center gap-1 ml-2 bg-[#0E1014] p-0.5 rounded-md border border-white/[0.07]">
            {[
              { id: 'stage', label: '180° Depth Stage' },
              { id: 'camera', label: 'Camera Lens POV' },
              { id: 'depth', label: 'Depth Map' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setRenderedClip(null);
                  setStageTab(t.id as typeof stageTab);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  stageTab === t.id && !renderedClip
                    ? 'bg-[#FF5C35] text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
            <span
              title="360° full-room synthesis is planned for a future update"
              className="px-2 py-1 text-[10px] text-gray-500 border-l border-white/[0.07] ml-0.5 cursor-not-allowed"
            >
              360° Depth (Soon)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {renderError && (
            <span className="text-[11px] text-red-400 max-w-[180px] truncate" title={renderError}>
              {renderError}
            </span>
          )}
          <div className="hidden xl:flex items-center gap-1 mr-1 text-[10px]">
            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              className={`px-2 py-1 rounded border ${showGrid ? 'border-[#FF5C35]/60 text-[#FF7D5C] bg-[#FF5C35]/10' : 'border-white/10 text-gray-400'}`}
            >
              <Grid className="w-3 h-3 inline mr-1" />Grid
            </button>
            <button
              type="button"
              onClick={() => setShowWireframe((w) => !w)}
              className={`px-2 py-1 rounded border ${showWireframe ? 'border-[#FF5C35]/60 text-[#FF7D5C] bg-[#FF5C35]/10' : 'border-white/10 text-gray-400'}`}
            >
              Mesh
            </button>
            <button
              type="button"
              onClick={() => setShowPath((p) => !p)}
              className={`px-2 py-1 rounded border ${showPath ? 'border-[#FF5C35]/60 text-[#FF7D5C] bg-[#FF5C35]/10' : 'border-white/10 text-gray-400'}`}
            >
              Path
            </button>
            <button
              type="button"
              onClick={() => setShowSafeFrame((s) => !s)}
              className={`px-2 py-1 rounded border ${showSafeFrame ? 'border-[#FF5C35]/60 text-[#FF7D5C] bg-[#FF5C35]/10' : 'border-white/10 text-gray-400'}`}
            >
              Safe
            </button>
          </div>

          <select
            value={targetRatio}
            onChange={(e) => setTargetRatio(e.target.value)}
            className="px-2 py-1 rounded bg-[#1D2028] border border-white/10 text-[11px] text-gray-200"
          >
            <option value="9:16">9:16</option>
            <option value="16:9">16:9</option>
            <option value="1:1">1:1</option>
          </select>
          <select
            value={quality}
            onChange={(e) => setQuality(e.target.value as '1080p' | '720p')}
            className="px-2 py-1 rounded bg-[#1D2028] border border-white/10 text-[11px] text-gray-200"
          >
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
          </select>

          <button
            type="button"
            onClick={handleRenderCustom3D}
            disabled={isRendering}
            className="px-3 py-1 rounded-md bg-[#FF5C35] hover:bg-[#FF6E4B] text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {isRendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{isRendering ? 'Rendering 60fps...' : 'Render 3D Clip'}</span>
          </button>

          {renderedClip && (
            <button
              type="button"
              onClick={() => {
                onInsertClip({ ...renderedClip, insertMode });
                onClose();
              }}
              className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Add to Timeline</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded bg-[#1D2028] hover:bg-[#272B36] text-gray-300"
            title="Close Custom Depth Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Blender 3-Area Workspace: Left Tool Rail + Center 3D Viewport + Right Stacked Outliner/Inspector */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Vertical Tool Strip */}
        <aside className="w-11 shrink-0 bg-[#15171C] border-r border-white/[0.07] py-2 flex flex-col items-center gap-1.5">
          {[
            { id: 'orbit', icon: Compass, title: 'Orbit 180° Viewport (Drag canvas)' },
            { id: 'move', icon: Move, title: 'Move Camera X/Z Position (Drag canvas)' },
            { id: 'rotate', icon: RotateCw, title: 'Rotate Camera Yaw/Pitch (Drag canvas)' },
          ].map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => setToolMode(tool.id as typeof toolMode)}
              title={tool.title}
              className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                toolMode === tool.id
                  ? 'bg-[#FF5C35] text-white shadow'
                  : 'text-gray-400 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <tool.icon className="w-4 h-4" />
            </button>
          ))}

          <span className="w-6 h-px bg-white/10 my-1" />

          <button
            type="button"
            onClick={handleAddOrUpdateKeyframe}
            title="Stamp Camera Keyframe at current time"
            className="w-8 h-8 rounded-md text-amber-400 hover:bg-amber-500/15 flex items-center justify-center"
          >
            <Diamond className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStageTab((s) => (s === 'camera' ? 'stage' : 'camera'))}
            title="Toggle Camera Lens POV vs 180° Stage"
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              stageTab === 'camera' ? 'bg-[#FF5C35]/20 text-[#FF7D5C]' : 'text-gray-400 hover:bg-white/[0.06]'
            }`}
          >
            <Video className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              viewOrbitRef.current = { azim: 0.42, polar: 1.28, dist: 5.2 };
              setViewCameraTick((t) => t + 1);
            }}
            title="Reset 3D Viewport View"
            className="w-8 h-8 rounded-md text-gray-400 hover:bg-white/[0.06] hover:text-white flex items-center justify-center"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </aside>

        {/* Center 3D WebGL Viewport */}
        <main className="flex-1 min-w-0 relative bg-[#1B1D22] overflow-hidden flex items-center justify-center">
          {renderedClip ? (
            <video
              src={`${API_BASE_URL}${renderedClip.url}`}
              controls
              autoPlay
              loop
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          ) : stageTab === 'depth' ? (
            depthDataUrl ? (
              <img src={depthDataUrl} alt="AI Depth Map" className="max-w-full max-h-full object-contain" />
            ) : (
              <div className="text-xs text-gray-500">Depth map unavailable for current frame.</div>
            )
          ) : (
            <div
              ref={mountRef}
              onPointerDown={handleViewportPointerDown}
              onWheel={(e) => {
                if (toolMode === 'move') {
                  patchSelectedOrAddKf({
                    locY: Number(Math.max(-0.5, Math.min(0.8, currentPose.locY - e.deltaY * 0.001)).toFixed(2)),
                  });
                } else {
                  viewOrbitRef.current.dist = Math.max(2.6, Math.min(9.5, viewOrbitRef.current.dist + e.deltaY * 0.003));
                  setViewCameraTick((t) => t + 1);
                }
              }}
              className="w-full h-full cursor-grab active:cursor-grabbing"
            />
          )}

          {/* Top-Left Blender Perspective Overlay Info */}
          {!renderedClip && stageTab !== 'depth' && (
            <div className="absolute top-2.5 left-3 pointer-events-none text-[11px] space-y-0.5">
              <div className="text-gray-200 font-medium">
                {stageTab === 'camera' ? 'Camera Lens POV (Exact Render Framing)' : 'User Perspective • 180° Depth Stage'}
              </div>
              <div className="text-[10px] text-gray-400 font-mono">
                ({selectedObject}) X:{currentPose.locX.toFixed(2)} Y:{currentPose.locY.toFixed(2)} Z:{currentPose.locZ.toFixed(2)} | Yaw:{currentPose.rotZ.toFixed(0)}°
              </div>
            </div>
          )}

          {/* Camera Lens Safe Frame Overlay */}
          {!renderedClip && stageTab === 'camera' && showSafeFrame && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
              <div
                style={{
                  aspectRatio: targetRatio === '9:16' ? '9 / 16' : targetRatio === '1:1' ? '1 / 1' : '16 / 9',
                }}
                className="h-full max-h-full max-w-full border-2 border-dashed border-[#FF5C35]/70 rounded shadow-2xl"
              />
            </div>
          )}

          {/* Top-Right XYZ Axis Gizmo & Quick 180° Camera Angle Snaps */}
          {!renderedClip && stageTab !== 'depth' && (
            <div className="absolute top-2.5 right-3 flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-1 bg-[#14161B]/90 backdrop-blur border border-white/10 rounded-lg px-2 py-1 text-[10px]">
                <span className="font-bold text-red-400">X</span>
                <span className="font-bold text-emerald-400">Y</span>
                <span className="font-bold text-sky-400 mr-1">Z</span>
                {[
                  { label: 'Front', azim: 0, polar: 1.5 },
                  { label: 'Top 35°', azim: 0, polar: 0.85 },
                  { label: 'Left', azim: -0.78, polar: 1.32 },
                  { label: 'Right', azim: 0.78, polar: 1.32 },
                ].map((snap) => (
                  <button
                    key={snap.label}
                    type="button"
                    onClick={() => {
                      setStageTab('stage');
                      viewOrbitRef.current = { ...viewOrbitRef.current, azim: snap.azim, polar: snap.polar };
                      setViewCameraTick((t) => t + 1);
                    }}
                    className="px-1.5 py-0.5 rounded hover:bg-white/10 text-gray-300"
                  >
                    {snap.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Right Blender Sidebar: Top Outliner + Bottom Transform/Motion Inspector */}
        <aside className="w-[300px] shrink-0 bg-[#15171C] border-l border-white/[0.08] flex flex-col min-h-0 text-xs">
          {/* Top Panel: Scene Collection Outliner */}
          <div className="p-2.5 border-b border-white/[0.08] bg-[#13151A]">
            <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold mb-1.5 flex items-center justify-between">
              <span>Scene Collection</span>
              <span className="text-[9px] text-[#FF7D5C]">180° Safe</span>
            </div>
            <div className="space-y-1">
              {[
                { id: 'Camera', label: 'Camera (Active Path)', icon: Camera },
                { id: 'Studio_180_Mesh', label: 'Studio_180_Mesh (Relief)', icon: Box },
                { id: 'Stage_Lighting', label: 'Stage_Optics & Clarity', icon: Sliders },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedObject(item.id as typeof selectedObject)}
                  className={`w-full px-2 py-1.5 rounded flex items-center justify-between text-[11px] transition-colors ${
                    selectedObject === item.id
                      ? 'bg-[#FF5C35]/20 text-white border border-[#FF5C35]/50'
                      : 'text-gray-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <item.icon className="w-3.5 h-3.5 text-[#FF5C35]" />
                    <span>{item.label}</span>
                  </span>
                  <Eye className="w-3 h-3 text-gray-500" />
                </button>
              ))}
            </div>
          </div>

          {/* Bottom Panel: Transform / Mesh / Optics Properties */}
          <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3">
            {selectedObject === 'Camera' && (
              <>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold mb-1.5">
                    180° Motion Templates
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {PATH_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          const kfs = tpl.build(duration);
                          setKeyframes(kfs);
                          setSelectedKfId(kfs[0].id);
                          setPlayTime(0);
                        }}
                        className="px-2 py-1.5 rounded bg-[#1B1E26] hover:bg-[#232732] border border-white/[0.07] text-[10px] text-gray-200 text-left truncate"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-gray-400 font-semibold uppercase">
                    <span>Location (X / Y / Z)</span>
                    <span className="text-[#FF7D5C] font-mono">
                      {activeKeyframe ? `${activeKeyframe.time}s` : `${playTime.toFixed(1)}s`}
                    </span>
                  </div>
                  {[
                    { key: 'locX', label: 'X (Left ↔ Right)', min: -1, max: 1, step: 0.05 },
                    { key: 'locY', label: 'Y (Back ↔ Dolly)', min: -0.5, max: 0.8, step: 0.05 },
                    { key: 'locZ', label: 'Z (Low ↔ Top)', min: -0.8, max: 0.8, step: 0.05 },
                  ].map((ctrl) => (
                    <div key={ctrl.key}>
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>{ctrl.label}</span>
                        <span className="font-mono text-gray-200">
                          {Number(currentPose[ctrl.key as keyof CameraKeyframe]).toFixed(2)} m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={Number(currentPose[ctrl.key as keyof CameraKeyframe])}
                        onChange={(e) => patchSelectedOrAddKf({ [ctrl.key]: Number(e.target.value) })}
                        className="w-full accent-[#FF5C35]"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="text-[10px] text-gray-400 font-semibold uppercase">Rotation &amp; Lens</div>
                  {[
                    { key: 'rotX', label: 'Pitch (Up / Down)', min: -25, max: 25, step: 1, unit: '°' },
                    { key: 'rotZ', label: 'Yaw (180° Pan)', min: -55, max: 55, step: 1, unit: '°' },
                    { key: 'rotY', label: 'Roll (Dutch Tilt)', min: -15, max: 15, step: 1, unit: '°' },
                    { key: 'fov', label: 'Focal Length', min: 24, max: 75, step: 1, unit: 'mm' },
                  ].map((ctrl) => (
                    <div key={ctrl.key}>
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>{ctrl.label}</span>
                        <span className="font-mono text-gray-200">
                          {Math.round(Number(currentPose[ctrl.key as keyof CameraKeyframe]))}{ctrl.unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={Number(currentPose[ctrl.key as keyof CameraKeyframe])}
                        onChange={(e) => patchSelectedOrAddKf({ [ctrl.key]: Number(e.target.value) })}
                        className="w-full accent-[#FF5C35]"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {selectedObject === 'Studio_180_Mesh' && (
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-white">180° Depth Relief Settings</div>
                <div>
                  <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                    <span>Depth Extrusion (Pop)</span>
                    <span className="font-mono text-[#FF7D5C]">{depthPop.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.4}
                    step={0.05}
                    value={depthPop}
                    onChange={(e) => setDepthPop(Number(e.target.value))}
                    className="w-full accent-[#FF5C35]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                    <span>Sharpness / Clarity Boost</span>
                    <span className="font-mono text-[#FF7D5C]">{Math.round(clarity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.02}
                    value={clarity}
                    onChange={(e) => setClarity(Number(e.target.value))}
                    className="w-full accent-[#FF5C35]"
                  />
                </div>
                <label className="flex items-center justify-between text-[11px] text-gray-300 cursor-pointer">
                  <span>Show 3D Mesh Wireframe</span>
                  <input
                    type="checkbox"
                    checked={showWireframe}
                    onChange={(e) => setShowWireframe(e.target.checked)}
                    className="accent-[#FF5C35]"
                  />
                </label>
              </div>
            )}

            {selectedObject === 'Stage_Lighting' && (
              <div className="space-y-3">
                <div className="text-[11px] font-semibold text-white">Optics &amp; Render Quality</div>
                <div>
                  <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                    <span>DoF Background Bokeh</span>
                    <span className="font-mono text-[#FF7D5C]">{Math.round(bokeh * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={bokeh}
                    onChange={(e) => setBokeh(Number(e.target.value))}
                    className="w-full accent-[#FF5C35]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">Keyframe Curve Easing</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['smooth', 'linear'] as const).map((ez) => (
                      <button
                        key={ez}
                        type="button"
                        onClick={() => setEasing(ez)}
                        className={`py-1.5 rounded border text-[11px] capitalize ${
                          easing === ez
                            ? 'border-[#FF5C35] bg-[#FF5C35]/15 text-[#FF7D5C]'
                            : 'border-white/10 bg-[#1B1E26] text-gray-300'
                        }`}
                      >
                        {ez}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">FPS</label>
                    <select
                      value={fps}
                      onChange={(e) => setFps(Number(e.target.value) as 60 | 30)}
                      className="w-full px-2 py-1 rounded bg-[#1B1E26] border border-white/10 text-[11px]"
                    >
                      <option value={60}>60 FPS</option>
                      <option value={30}>30 FPS</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Placement</label>
                    <select
                      value={insertMode}
                      onChange={(e) => setInsertMode(e.target.value as 'playhead' | 'append')}
                      className="w-full px-2 py-1 rounded bg-[#1B1E26] border border-white/10 text-[11px]"
                    >
                      <option value="playhead">At Playhead</option>
                      <option value="append">Append End</option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Blender Keyframe Timeline / Dope Sheet */}
      <footer className="h-32 shrink-0 bg-[#13151A] border-t border-white/[0.08] flex flex-col">
        <div className="h-9 px-3 border-b border-white/[0.06] flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setPlayTime(0);
              }}
              className="p-1 rounded hover:bg-white/10 text-gray-300"
              title="Jump to start"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="w-6 h-6 rounded-full bg-[#FF5C35] text-white flex items-center justify-center"
              title="Preview Keyframe Camera Path"
            >
              {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setPlayTime(duration);
              }}
              className="p-1 rounded hover:bg-white/10 text-gray-300"
              title="Jump to end"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-gray-200 ml-1">
              {playTime.toFixed(2)}s / {duration.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[10px] text-gray-400">
              Duration:
              <select
                value={duration}
                onChange={(e) => {
                  const nd = Number(e.target.value);
                  setDuration(nd);
                  setKeyframes((prev) =>
                    prev.map((k, idx) =>
                      idx === prev.length - 1 ? { ...k, time: nd } : { ...k, time: Math.min(nd, k.time) }
                    )
                  );
                }}
                className="ml-1.5 px-1.5 py-0.5 rounded bg-[#1C1F27] border border-white/10 text-gray-200"
              >
                {[2, 2.5, 3, 3.5, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>{d}s</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={handleAddOrUpdateKeyframe}
              className="px-2.5 py-1 rounded bg-[#1E222B] hover:bg-[#272C37] border border-amber-500/40 text-amber-300 text-[11px] flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Add Keyframe</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteKeyframe}
              disabled={keyframes.length <= 1}
              className="px-2 py-1 rounded bg-[#1E222B] hover:bg-red-500/15 text-gray-300 hover:text-red-300 text-[11px] flex items-center gap-1 disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Scrubber + Diamond Keyframe Markers */}
        <div className="flex-1 px-4 py-2 flex flex-col justify-center">
          <div
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const updateT = (cx: number) => {
                const ratio = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
                setPlayTime(Number((ratio * duration).toFixed(2)));
              };
              setIsPlaying(false);
              updateT(e.clientX);
              const onMove = (ev: PointerEvent) => updateT(ev.clientX);
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            className="relative h-14 bg-[#0D0E12] rounded-lg border border-white/[0.07] cursor-pointer"
          >
            {/* Seconds ticks */}
            <div className="absolute top-0 left-0 right-0 h-5 border-b border-white/[0.06] flex justify-between px-2 items-center text-[9px] font-mono text-gray-500 pointer-events-none">
              <span>0.0s</span>
              <span>{(duration * 0.25).toFixed(1)}s</span>
              <span>{(duration * 0.5).toFixed(1)}s</span>
              <span>{(duration * 0.75).toFixed(1)}s</span>
              <span>{duration.toFixed(1)}s</span>
            </div>

            {/* Keyframe diamonds */}
            {keyframes.map((kf) => {
              const leftPct = Math.max(1, Math.min(99, (kf.time / Math.max(0.1, duration)) * 100));
              const isSel = kf.id === selectedKfId;
              return (
                <button
                  key={kf.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setIsPlaying(false);
                    setSelectedKfId(kf.id);
                    setPlayTime(kf.time);
                  }}
                  style={{ left: `${leftPct}%` }}
                  title={`Keyframe at ${kf.time}s`}
                  className={`absolute top-8 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 border transition-transform ${
                    isSel
                      ? 'bg-[#FF5C35] border-white scale-125 shadow-lg shadow-[#FF5C35]/40'
                      : 'bg-amber-400 border-black hover:scale-110'
                  }`}
                />
              );
            })}

            {/* Coral Playhead Needle */}
            <div
              style={{ left: `${Math.max(0, Math.min(100, (playTime / Math.max(0.1, duration)) * 100))}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#FF5C35] pointer-events-none"
            />
          </div>
        </div>
      </footer>
    </div>
  );
};

export default CustomDepthStudioModal;
