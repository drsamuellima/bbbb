import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { PublicRoomState } from '../../shared/types';
import {
  createArenaTablePedestal,
  createCompanionTotem,
  createSharedArenaMaterials,
  createWordBattleCryptexStage,
} from '../three/compositeModels';
import { createStudioTextures } from '../three/proceduralTextures';
import { afterDraw, createStudioScene } from '../three/studioSetup';

interface WordBattle3DSceneProps {
  room: PublicRoomState;
  className?: string;
}

export function WordBattle3DScene({ room, className }: WordBattle3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef(room);
  const syncRef = useRef<(() => void) | null>(null);

  roomRef.current = room;

  useEffect(() => {
    syncRef.current?.();
  }, [room]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioScene(container);
    studio.camera.position.set(0, 3.8, 7.2);
    studio.controls.target.set(0, 1.0, 0);
    studio.controls.update();

    const textures = createStudioTextures(studio.maxAnisotropy);
    const mats = createSharedArenaMaterials(textures);

    const pedestal = createArenaTablePedestal(mats, textures);
    studio.scene.add(pedestal);

    const p1Totem = createCompanionTotem(1, mats, textures);
    p1Totem.group.position.set(-2.55, 0, 0.55);
    p1Totem.group.rotation.y = 0.45;
    studio.scene.add(p1Totem.group);

    const p2Totem = createCompanionTotem(2, mats, textures);
    p2Totem.group.position.set(2.55, 0, 0.55);
    p2Totem.group.rotation.y = -0.45;
    studio.scene.add(p2Totem.group);

    const cryptex = createWordBattleCryptexStage(mats, textures);
    studio.scene.add(cryptex.group);

    let lastPatternSig = '';
    const boxGeo = new THREE.BoxGeometry(0.32, 0.36, 0.08);
    const faceGeo = new THREE.PlaneGeometry(0.28, 0.32);

    const syncTiles = () => {
      const r = roomRef.current;
      const cr = r.currentRound;
      if (!cr) return;
      const revealedWord = cr.revealedWord;
      const chars = revealedWord
        ? Array.from(revealedWord.toUpperCase()).slice(0, 12)
        : cr.wordPattern.slice(0, 12);
      const sig = `${chars.join('')}|${cr.status}|${cr.hintsRevealed}`;
      if (sig === lastPatternSig) return;
      lastPatternSig = sig;

      while (cryptex.tileRow.children.length > 0) {
        cryptex.tileRow.remove(cryptex.tileRow.children[0]);
      }

      const spacing = Math.min(0.38, 3.8 / Math.max(1, chars.length));
      const startX = -((chars.length - 1) * spacing) / 2;

      chars.forEach((ch, idx) => {
        if (ch === ' ') return;
        const state = revealedWord ? 'accent' : cr.hintsRevealed > 1 ? 'revealed' : 'hidden';
        const tileGroup = new THREE.Group();
        tileGroup.position.set(startX + idx * spacing, 0, 0);

        const body = new THREE.Mesh(boxGeo, mats.slateMat);
        body.castShadow = true;
        const faceTex = textures.getTileTexture(ch, state);
        const face = new THREE.Mesh(
          faceGeo,
          new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35, metalness: 0.1 })
        );
        face.position.z = 0.044;
        tileGroup.add(body, face);
        cryptex.tileRow.add(tileGroup);
      });
    };

    syncRef.current = syncTiles;
    syncTiles();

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
      const hints = r.currentRound?.hintsRevealed ?? 1;
      const ringSpeed = 0.35 + hints * 0.18;

      cryptex.outerRing.rotation.y = t * ringSpeed;
      cryptex.outerRing.rotation.x = Math.sin(t * 0.5) * 0.25;
      cryptex.innerRing.rotation.y = -t * ringSpeed * 1.25;
      cryptex.innerRing.rotation.z = t * 0.45;
      cryptex.coreCrystal.rotation.y = t * 0.85;
      cryptex.coreCrystal.position.y = 1.25 + Math.sin(t * 2) * 0.05;

      const p1 = r.players.find((p) => p.seat === 1);
      const p2 = r.players.find((p) => p.seat === 2);
      p1Totem.visorMat.emissiveIntensity = p1 && r.currentPlayerId === p1.id ? 1.45 : 0.55;
      p2Totem.visorMat.emissiveIntensity = p2 && r.currentPlayerId === p2.id ? 1.45 : 0.55;
      p1Totem.halo.rotation.z = t * 0.8;
      p2Totem.halo.rotation.z = -t * 0.8;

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
      mats.dispose();
      textures.dispose();
      studio.dispose();
    };
  }, []);

  return <div ref={mountRef} className={className ?? 'h-full w-full'} />;
}
