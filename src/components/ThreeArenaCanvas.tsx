import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import type { CoupleActionPayload, CoupleGameId, PublicCoupleRoomState } from '../../shared/coupleGames';
import {
  createArenaTablePedestal,
  createCompanionTotem,
  createConnectFourDiscMesh,
  createConnectFourStage,
  createGalleryEaselStage,
  createHeartbeatStage,
  createMemoryMatchStage,
  createPromptVaultStage,
  createSharedArenaMaterials,
  createTicTacToePieceMesh,
  createTicTacToeStage,
  createWavelengthStage,
  type CompanionTotemRig,
  type ConnectFourRig,
  type GalleryEaselRig,
  type HeartbeatRig,
  type MemoryMatchRig,
  type PromptVaultRig,
  type TicTacToeRig,
  type WavelengthRig,
} from '../three/compositeModels';
import { createStudioTextures } from '../three/proceduralTextures';
import { afterDraw, createStudioScene, type StudioContext } from '../three/studioSetup';

export interface ThreeArenaHandle {
  setCameraView: (preset: 'default' | 'top' | 'side') => void;
}

interface ThreeArenaCanvasProps {
  room: PublicCoupleRoomState;
  currentUserId: string;
  dialPreview?: number;
  onAction: (action: CoupleActionPayload) => void;
  className?: string;
}

interface DropAnim {
  mesh: THREE.Object3D;
  targetY: number;
  velocityY: number;
}

export const ThreeArenaCanvas = forwardRef<ThreeArenaHandle, ThreeArenaCanvasProps>(
  function ThreeArenaCanvas({ room, currentUserId, dialPreview, onAction, className }, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const studioRef = useRef<StudioContext | null>(null);
    const roomRef = useRef(room);
    const userIdRef = useRef(currentUserId);
    const dialPreviewRef = useRef(dialPreview ?? 50);
    const onActionRef = useRef(onAction);

    roomRef.current = room;
    userIdRef.current = currentUserId;
    dialPreviewRef.current = dialPreview ?? 50;
    onActionRef.current = onAction;

    // Trigger sync callback whenever room state updates cleanly without tearing down WebGL
    const syncSceneFnRef = useRef<(() => void) | null>(null);

    useImperativeHandle(ref, () => ({
      setCameraView(preset) {
        const s = studioRef.current;
        if (!s) return;
        if (preset === 'top') {
          s.setCameraPreset(new THREE.Vector3(0, 8.8, 1.4), new THREE.Vector3(0, 0.4, 0));
        } else if (preset === 'side') {
          s.setCameraPreset(new THREE.Vector3(6.8, 3.8, 5.4), new THREE.Vector3(0, 0.9, 0));
        } else {
          s.setCameraPreset(new THREE.Vector3(0, 5.2, 8.2), new THREE.Vector3(0, 0.9, 0));
        }
      },
    }));

    useEffect(() => {
      syncSceneFnRef.current?.();
    }, [room, dialPreview]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const studio = createStudioScene(container);
      studioRef.current = studio;
      const textures = createStudioTextures(studio.maxAnisotropy);
      const mats = createSharedArenaMaterials(textures);

      // Base Table + Companion Totems
      const pedestal = createArenaTablePedestal(mats, textures);
      studio.scene.add(pedestal);

      const totemLeft: CompanionTotemRig = createCompanionTotem(1, mats, textures);
      totemLeft.group.position.set(-2.95, 0, 0.6);
      totemLeft.group.rotation.y = 0.45;
      studio.scene.add(totemLeft.group);

      const totemRight: CompanionTotemRig = createCompanionTotem(2, mats, textures);
      totemRight.group.position.set(2.95, 0, 0.6);
      totemRight.group.rotation.y = -0.45;
      studio.scene.add(totemRight.group);

      // Active Stage Holder
      const stageAnchor = new THREE.Group();
      studio.scene.add(stageAnchor);

      let currentStageKind: CoupleGameId | null = null;
      let tttRig: TicTacToeRig | null = null;
      let c4Rig: ConnectFourRig | null = null;
      let memRig: MemoryMatchRig | null = null;
      let waveRig: WavelengthRig | null = null;
      let hbRig: HeartbeatRig | null = null;
      let promptRig: PromptVaultRig | null = null;
      let easelRig: GalleryEaselRig | null = null;

      let lastTttSig = '';
      let lastC4Sig = '';
      let lastEaselSig = '';
      let dropAnims: DropAnim[] = [];

      function disposeGroupChildren(grp: THREE.Group) {
        while (grp.children.length > 0) {
          const child = grp.children[0];
          grp.remove(child);
        }
      }

      function ensureStageForGame(gameId: CoupleGameId) {
        if (currentStageKind === gameId) return;
        currentStageKind = gameId;
        disposeGroupChildren(stageAnchor);
        tttRig = null;
        c4Rig = null;
        memRig = null;
        waveRig = null;
        hbRig = null;
        promptRig = null;
        easelRig = null;
        lastTttSig = '';
        lastC4Sig = '';
        lastEaselSig = '';
        dropAnims = [];

        if (gameId === 'tic_tac_toe') {
          tttRig = createTicTacToeStage(mats, textures);
          stageAnchor.add(tttRig.group);
        } else if (gameId === 'connect_four') {
          c4Rig = createConnectFourStage(mats, textures);
          stageAnchor.add(c4Rig.group);
        } else if (gameId === 'memory_match') {
          memRig = createMemoryMatchStage(mats, textures);
          stageAnchor.add(memRig.group);
        } else if (gameId === 'wavelength') {
          waveRig = createWavelengthStage(mats, textures);
          stageAnchor.add(waveRig.group);
        } else if (gameId === 'heartbeat_sync') {
          hbRig = createHeartbeatStage(mats, textures);
          stageAnchor.add(hbRig.group);
        } else if (gameId === 'sketch_guess' || gameId === 'emoji_charades' || gameId === 'partner_hangman') {
          easelRig = createGalleryEaselStage(mats, textures);
          stageAnchor.add(easelRig.group);
        } else {
          promptRig = createPromptVaultStage(mats, textures);
          stageAnchor.add(promptRig.group);
        }
      }

      const syncFromRoom = () => {
        const r = roomRef.current;
        ensureStageForGame(r.gameId);
        const rd = r.roundData;

        // Update companion totem glow states
        const p1 = r.players.find((p) => p.seat === 1);
        const p2 = r.players.find((p) => p.seat === 2);
        totemLeft.group.visible = Boolean(p1);
        totemRight.group.visible = Boolean(p2);
        totemLeft.visorMat.emissiveIntensity = p1 && rd?.actorPlayerId === p1.id ? 1.4 : 0.55;
        totemRight.visorMat.emissiveIntensity = p2 && rd?.actorPlayerId === p2.id ? 1.4 : 0.55;

        if (!rd) return;

        // 1. Tic-Tac-Toe pieces
        if (r.gameId === 'tic_tac_toe' && tttRig) {
          const board = (rd.board ?? []) as Array<number | null>;
          const winLine = (rd.winningCells ?? []) as number[];
          const ghost1 = rd.moveQueues?.[1]?.length === 3 ? rd.moveQueues[1][0] : -1;
          const ghost2 = rd.moveQueues?.[2]?.length === 3 ? rd.moveQueues[2][0] : -1;
          const sig = `${board.join(',')}|${winLine.join(',')}|${ghost1}|${ghost2}`;
          if (sig !== lastTttSig) {
            lastTttSig = sig;
            const winSet = new Set(winLine);
            for (let i = 0; i < 9; i++) {
              const slot = tttRig.pieceSlots[i];
              disposeGroupChildren(slot);
              const val = board[i];
              if (val === 1 || val === 2) {
                const isGhost = (val === 1 && ghost1 === i) || (val === 2 && ghost2 === i);
                const piece = createTicTacToePieceMesh(val, mats, winSet.has(i), isGhost);
                slot.add(piece);
              }
            }
          }
        }

        // 2. Connect Four discs
        if (r.gameId === 'connect_four' && c4Rig) {
          const grid = (rd.board ?? []) as Array<Array<number | null>>;
          const winCells = (rd.winningCells ?? []) as Array<[number, number]>;
          const sig = JSON.stringify({ grid, winCells });
          if (sig !== lastC4Sig) {
            lastC4Sig = sig;
            disposeGroupChildren(c4Rig.discContainer);
            dropAnims = [];
            const isWin = (rr: number, cc: number) => winCells.some(([wr, wc]) => wr === rr && wc === cc);
            const lastRow = rd.lastMove?.row;
            const lastCol = rd.lastMove?.col;

            for (let rr = 0; rr < 6; rr++) {
              for (let cc = 0; cc < 7; cc++) {
                const seat = grid[rr]?.[cc];
                if (seat !== 1 && seat !== 2) continue;
                const disc = createConnectFourDiscMesh(seat, mats, isWin(rr, cc));
                const targetX = (cc - 3) * 0.43;
                const targetY = 2.48 - rr * 0.41;
                if (rr === lastRow && cc === lastCol) {
                  disc.position.set(targetX, 3.35, 0);
                  dropAnims.push({ mesh: disc, targetY, velocityY: 0 });
                } else {
                  disc.position.set(targetX, targetY, 0);
                }
                c4Rig.discContainer.add(disc);
              }
            }
          }
        }

        // 3. Memory Match 3D cards
        if (r.gameId === 'memory_match' && memRig) {
          const cards = rd.cards ?? [];
          for (let i = 0; i < Math.min(16, cards.length); i++) {
            const c = cards[i];
            const node = memRig.cards[i];
            const matchedOwner = c.matchedBy ? r.players.find((p) => p.id === c.matchedBy) : null;
            const isUp = Boolean(c.revealed || c.matchedBy);
            node.targetFlip = isUp ? Math.PI : 0;
            node.targetY = c.matchedBy ? 0.24 : c.revealed ? 0.34 : 0.18;
            if (isUp) {
              const tex = textures.getCardTexture(c.symbol, true, matchedOwner?.seat ?? null);
              const faceMat = node.faceMesh.material as THREE.MeshStandardMaterial;
              if (faceMat.map !== tex) {
                faceMat.map = tex;
                faceMat.needsUpdate = true;
              }
            }
          }
        }

        // 4. Wavelength Target Wedge
        if (r.gameId === 'wavelength' && waveRig) {
          if (rd.secretTarget !== null && rd.secretTarget !== undefined) {
            waveRig.targetWedge.visible = true;
            // Map 0..100 to angle Math.PI..0 cleanly
            const centerAngle = Math.PI * (1 - rd.secretTarget / 100);
            waveRig.targetWedge.rotation.z = centerAngle;
          } else {
            waveRig.targetWedge.visible = false;
          }
        }

        // 5. Gallery Easel (Sketch / Emoji / Hangman)
        if ((r.gameId === 'sketch_guess' || r.gameId === 'emoji_charades' || r.gameId === 'partner_hangman') && easelRig) {
          const sig = JSON.stringify({
            strokes: rd.strokes?.length ?? 0,
            emojis: rd.clueEmojis,
            masked: rd.maskedWord,
            wrong: rd.wrongLetters?.length ?? 0,
          });
          if (sig !== lastEaselSig) {
            lastEaselSig = sig;
            const label =
              r.gameId === 'partner_hangman'
                ? (rd.maskedWord ?? []).join(' ') || 'LOCK SECRET WORD'
                : r.gameId === 'emoji_charades'
                  ? 'EMOJI CHARADES'
                  : 'LIVE SKETCH CANVAS';
            const tex = textures.drawSketchToTexture(rd.strokes ?? [], rd.clueEmojis, label);
            const cMat = easelRig.canvasMesh.material as THREE.MeshStandardMaterial;
            cMat.map = tex;
            cMat.needsUpdate = true;

            const wrong = rd.wrongLetters?.length ?? 0;
            for (let i = 0; i < easelRig.crystals.length; i++) {
              const cMesh = easelRig.crystals[i];
              const m = cMesh.material as THREE.MeshStandardMaterial;
              if (r.gameId === 'partner_hangman') {
                const damaged = i < wrong;
                m.color.setHex(damaged ? 0xf43f5e : 0x8b5cf6);
                m.emissive.setHex(damaged ? 0x881337 : 0x2e1065);
              } else {
                m.color.setHex(0x8b5cf6);
                m.emissive.setHex(0x2e1065);
              }
            }
          }
        }
      };

      syncSceneFnRef.current = syncFromRoom;
      syncFromRoom();

      // Raycasting click interactions on 3D boards
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      let downX = 0;
      let downY = 0;

      const onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
      };

      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return; // Ignore orbit drags
        const r = roomRef.current;
        if (r.status !== 'active') return;
        const rd = r.roundData;
        const me = r.players.find((p) => p.userId === userIdRef.current);
        if (!rd || !me) return;

        const rect = studio.renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, studio.camera);

        if (r.gameId === 'tic_tac_toe' && tttRig && rd.actorPlayerId === me.id) {
          const hits = raycaster.intersectObjects(tttRig.hitPads, false);
          if (hits.length > 0) {
            const idx = hits[0].object.userData.index as number;
            const board = (rd.board ?? []) as Array<number | null>;
            if (board[idx] === null) {
              onActionRef.current({ kind: 'place_mark', index: idx });
            }
          }
        } else if (r.gameId === 'connect_four' && c4Rig && rd.actorPlayerId === me.id) {
          const hits = raycaster.intersectObjects(c4Rig.colHitBoxes, false);
          if (hits.length > 0) {
            const col = hits[0].object.userData.col as number;
            onActionRef.current({ kind: 'drop_disc', col });
          }
        } else if (r.gameId === 'memory_match' && memRig && rd.actorPlayerId === me.id) {
          const hitTargets = memRig.cards.map((c) => c.hitMesh);
          const hits = raycaster.intersectObjects(hitTargets, false);
          if (hits.length > 0) {
            const idx = hits[0].object.userData.index as number;
            onActionRef.current({ kind: 'flip_card', index: idx });
          }
        }
      };

      studio.renderer.domElement.addEventListener('pointerdown', onPointerDown);
      studio.renderer.domElement.addEventListener('pointerup', onPointerUp);

      // Animation Loop with Software-WebGL Pacing
      let disposed = false;
      let cancelWait: (() => void) | null = null;
      let prevTime = performance.now();

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;
        const t = now * 0.001;

        const r = roomRef.current;
        const rd = r.roundData;

        // Animate companion totems gently
        const celebrate = r.status === 'round_complete' || r.status === 'completed';
        const p1 = r.players.find((p) => p.seat === 1);
        const p2 = r.players.find((p) => p.seat === 2);

        totemLeft.halo.rotation.z = t * 0.85;
        totemLeft.headGroup.position.y = 0.98 + Math.sin(t * 2.2) * 0.03 + (celebrate ? Math.abs(Math.sin(t * 5)) * 0.14 : 0);
        totemLeft.group.rotation.x = p1 && rd?.actorPlayerId === p1.id ? 0.08 : 0;

        totemRight.halo.rotation.z = -t * 0.85;
        totemRight.headGroup.position.y = 0.98 + Math.cos(t * 2.2) * 0.03 + (celebrate ? Math.abs(Math.cos(t * 5)) * 0.14 : 0);
        totemRight.group.rotation.x = p2 && rd?.actorPlayerId === p2.id ? 0.08 : 0;

        // Connect Four Gravity Drop Physics
        for (const anim of dropAnims) {
          if (anim.mesh.position.y > anim.targetY || Math.abs(anim.velocityY) > 0.04) {
            anim.velocityY -= 26 * dt;
            anim.mesh.position.y += anim.velocityY * dt;
            if (anim.mesh.position.y <= anim.targetY) {
              anim.mesh.position.y = anim.targetY;
              anim.velocityY = Math.abs(anim.velocityY) > 1.2 ? -anim.velocityY * 0.28 : 0;
            }
          }
        }

        // Memory Match Card Smooth 3D Flip + Lift
        if (memRig) {
          const flipAlpha = 1 - Math.exp(-10 * dt);
          for (const card of memRig.cards) {
            card.group.rotation.z += (card.targetFlip - card.group.rotation.z) * flipAlpha;
            card.group.position.y += (card.targetY - card.group.position.y) * flipAlpha;
          }
        }

        // Wavelength Needle Damped Sweep
        if (waveRig && rd) {
          const targetVal =
            rd.guessPosition !== null && rd.guessPosition !== undefined
              ? rd.guessPosition
              : dialPreviewRef.current;
          // 0 -> +PI/2 (left), 50 -> 0 (center), 100 -> -PI/2 (right)
          const targetAngle = ((50 - targetVal) / 50) * (Math.PI * 0.48);
          const alpha = 1 - Math.exp(-11 * dt);
          waveRig.needleGroup.rotation.z += (targetAngle - waveRig.needleGroup.rotation.z) * alpha;
        }

        // Heartbeat Chrono-Pendulum & Pulse Wave
        if (hbRig && rd) {
          const activePulse = rd.stage === 'running';
          hbRig.pendulumArm.rotation.z = Math.sin(t * Math.PI) * (activePulse ? 0.55 : 0.22);
          const beat = (t * (activePulse ? 1.4 : 0.7)) % 1;
          const pulseScale = 0.55 + beat * 0.85;
          hbRig.pulseRing.scale.set(pulseScale, pulseScale, 1);
          hbRig.coreCrystal.rotation.y = t * 0.9;
        }

        // Prompt Vault Core & Monoliths
        if (promptRig) {
          promptRig.centerCore.rotation.y = t * 0.7;
          promptRig.centerHalo.rotation.x = t * 0.55;
          promptRig.centerHalo.rotation.y = t * 0.4;
          promptRig.leftCard.position.y = 0.18 + Math.sin(t * 1.8) * 0.04;
          promptRig.rightCard.position.y = 0.18 + Math.cos(t * 1.8) * 0.04;
        }

        // Gallery Easel Crystals Orbit/Bob
        if (easelRig) {
          easelRig.crystals.forEach((c, idx) => {
            c.rotation.y = t * 1.1 + idx * 0.5;
            c.position.y = 0.42 + Math.sin(t * 2.2 + idx) * 0.04;
          });
        }

        studio.stepCameraTransition(dt);
        studio.controls.update();
        studio.renderer.render(studio.scene, studio.camera);

        if (studio.isSoftwareGl) {
          cancelWait = afterDraw(studio.renderer.getContext(), tick);
        } else {
          const id = requestAnimationFrame(tick);
          cancelWait = () => cancelAnimationFrame(id);
        }
      };

      const startId = requestAnimationFrame(tick);
      cancelWait = () => cancelAnimationFrame(startId);

      return () => {
        disposed = true;
        cancelWait?.();
        studio.renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        studio.renderer.domElement.removeEventListener('pointerup', onPointerUp);
        mats.dispose();
        textures.dispose();
        studio.dispose();
        studioRef.current = null;
      };
    }, []);

    return <div ref={mountRef} className={className ?? 'h-full w-full'} />;
  }
);
