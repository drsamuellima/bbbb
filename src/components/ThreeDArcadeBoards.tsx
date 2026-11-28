import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from 'lucide-react';

interface ThreeDArcadeBoardProps {
  gameId: string;
  onScorePoints: (points: number, summary: string, wonRound?: boolean) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function ThreeDArcadeBoard({ gameId, onScorePoints }: ThreeDArcadeBoardProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onScoreRef = useRef(onScorePoints);
  onScoreRef.current = onScorePoints;

  // Shared HUD state (rendered in solid containers outside WebGL canvas, never backdrop-blur)
  const [hudTitle, setHudTitle] = useState('Ready');
  const [hudStat, setHudStat] = useState('0');
  const [aimAngle, setAimAngle] = useState(0); // degrees -45..45
  const [powerPct, setPowerPct] = useState(65); // 20..100
  const triggerActionRef = useRef<((type: string, payload?: number) => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E131A');
    scene.fog = new THREE.Fog('#0E131A', 16, 46);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.0);
    keyLight.position.set(7, 12, 8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.7);
    rimLight.position.set(-8, 6, -7);
    scene.add(rimLight);

    // Track geometries/materials for clean unmount disposal
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    let updateScene: (dt: number, elapsed: number) => void = () => {};

    // =========================================================================
    // 1. MINI GOLF 3D
    // =========================================================================
    if (gameId === 'mini_golf') {
      camera.position.set(0, 7.5, 9.5);
      camera.lookAt(0, 0, -1.5);
      setHudTitle('Drag aim & hit Putt!');
      setHudStat('Strokes: 0');

      const terrain = new THREE.Mesh(
        track(new THREE.PlaneGeometry(50, 50)),
        track(new THREE.MeshStandardMaterial({ color: 0x15231c, roughness: 0.95 }))
      );
      terrain.rotation.x = -Math.PI / 2;
      terrain.position.y = -0.08;
      terrain.receiveShadow = true;
      scene.add(terrain);

      // Fairway green
      const fairway = new THREE.Mesh(
        track(new THREE.BoxGeometry(4.4, 0.16, 12)),
        track(new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.78 }))
      );
      fairway.position.set(0, 0, -1);
      fairway.receiveShadow = true;
      scene.add(fairway);

      // Wooden border rails
      const railMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 }));
      const sideRailGeo = track(new THREE.BoxGeometry(0.28, 0.45, 12.4));
      const endRailGeo = track(new THREE.BoxGeometry(4.96, 0.45, 0.28));
      [-2.34, 2.34].forEach((x) => {
        const rail = new THREE.Mesh(sideRailGeo, railMat);
        rail.position.set(x, 0.22, -1);
        rail.castShadow = true;
        scene.add(rail);
      });
      [-7.14, 5.14].forEach((z) => {
        const rail = new THREE.Mesh(endRailGeo, railMat);
        rail.position.set(0, 0.22, z);
        rail.castShadow = true;
        scene.add(rail);
      });

      // Moving bumper obstacle (composite 3-part arch)
      const bumperGroup = new THREE.Group();
      const pillarGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.7, 12));
      const bumperMat = track(new THREE.MeshStandardMaterial({ color: 0xff441f, roughness: 0.35 }));
      const leftP = new THREE.Mesh(pillarGeo, bumperMat);
      leftP.position.set(-0.6, 0.35, 0);
      const rightP = new THREE.Mesh(pillarGeo, bumperMat);
      rightP.position.set(0.6, 0.35, 0);
      const crossB = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.22, 0.28)), bumperMat);
      crossB.position.set(0, 0.72, 0);
      bumperGroup.add(leftP, rightP, crossB);
      bumperGroup.position.set(0, 0.08, -1.6);
      scene.add(bumperGroup);

      // Hole cup + flagstick group (composite)
      const holeGroup = new THREE.Group();
      const cup = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 20)),
        track(new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.9 }))
      );
      cup.position.y = 0.06;
      const pole = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 10)),
        track(new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.8, roughness: 0.2 }))
      );
      pole.position.y = 1.05;
      const flag = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.65, 0.38, 0.04)),
        track(new THREE.MeshStandardMaterial({ color: 0xff441f, roughness: 0.5 }))
      );
      flag.position.set(0.32, 1.88, 0);
      holeGroup.add(cup, pole, flag);
      holeGroup.position.set(0, 0.04, -5.2);
      scene.add(holeGroup);

      // Golf ball
      const ball = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.18, 20, 20)),
        track(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.8 }))
      );
      ball.castShadow = true;
      ball.position.set(0, 0.26, 3.6);
      scene.add(ball);

      // Aim guide arrow
      const aimArrow = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.12, 0.65, 12)),
        track(new THREE.MeshBasicMaterial({ color: 0xfacc15 }))
      );
      aimArrow.rotation.x = -Math.PI / 2;
      scene.add(aimArrow);

      let vx = 0;
      let vz = 0;
      let strokes = 0;
      let currentAim = 0;
      let currentPower = 65;
      let sunk = false;

      triggerActionRef.current = (type, payload) => {
        if (type === 'aim' && payload !== undefined) {
          currentAim = payload;
        } else if (type === 'power' && payload !== undefined) {
          currentPower = payload;
        } else if (type === 'putt') {
          if (Math.hypot(vx, vz) > 0.1 || sunk) return;
          const rad = THREE.MathUtils.degToRad(currentAim);
          const speed = 3.5 + (currentPower / 100) * 10.5;
          vx = Math.sin(rad) * speed;
          vz = -Math.cos(rad) * speed;
          strokes += 1;
          setHudStat(`Strokes: ${strokes}`);
        } else if (type === 'reset') {
          ball.position.set(0, 0.26, 3.6);
          vx = 0;
          vz = 0;
          strokes = 0;
          sunk = false;
          setHudTitle('Fresh hole · Aim & Putt!');
          setHudStat('Strokes: 0');
        }
      };

      updateScene = (dt, elapsed) => {
        bumperGroup.position.x = Math.sin(elapsed * 1.8) * 1.15;
        flag.rotation.y = Math.sin(elapsed * 3) * 0.12;

        if (!sunk && Math.hypot(vx, vz) > 0.05) {
          ball.position.x += vx * dt;
          ball.position.z += vz * dt;
          vx *= Math.exp(-1.55 * dt);
          vz *= Math.exp(-1.55 * dt);

          // Wall bounces
          if (ball.position.x < -2.02) {
            ball.position.x = -2.02;
            vx = Math.abs(vx) * 0.82;
          } else if (ball.position.x > 2.02) {
            ball.position.x = 2.02;
            vx = -Math.abs(vx) * 0.82;
          }
          if (ball.position.z < -6.8) {
            ball.position.z = -6.8;
            vz = Math.abs(vz) * 0.82;
          } else if (ball.position.z > 4.8) {
            ball.position.z = 4.8;
            vz = -Math.abs(vz) * 0.82;
          }

          // Bumper collision
          const dxB = ball.position.x - bumperGroup.position.x;
          const dzB = ball.position.z - bumperGroup.position.z;
          if (Math.abs(dxB) < 0.85 && Math.abs(dzB) < 0.35) {
            vz = -vz * 0.9;
            ball.position.z += vz > 0 ? 0.22 : -0.22;
          }

          // Hole sink check
          const distHole = Math.hypot(ball.position.x - holeGroup.position.x, ball.position.z - holeGroup.position.z);
          if (distHole < 0.36 && Math.hypot(vx, vz) < 8.5) {
            sunk = true;
            vx = 0;
            vz = 0;
            ball.position.set(holeGroup.position.x, 0.08, holeGroup.position.z);
            const pts = Math.max(1, 5 - strokes);
            setHudTitle(`Hole Sunk in ${strokes}! (+${pts} pts)`);
            onScoreRef.current(pts, `Sunk Mini Golf 3D hole in ${strokes} strokes!`, true);
          }
        } else {
          vx = 0;
          vz = 0;
        }

        const stationary = !sunk && Math.hypot(vx, vz) <= 0.05;
        aimArrow.visible = stationary;
        if (stationary) {
          const rad = THREE.MathUtils.degToRad(currentAim);
          aimArrow.position.set(ball.position.x + Math.sin(rad) * 0.85, 0.25, ball.position.z - Math.cos(rad) * 0.85);
          aimArrow.rotation.z = -rad;
        }
      };
    }
    // =========================================================================
    // 2. CROSSY HOP 3D
    // =========================================================================
    else if (gameId === 'crossy_hop') {
      camera.position.set(4.5, 8.5, 7.5);
      camera.lookAt(0, 0, -2);
      setHudTitle('Hop lanes without getting hit!');
      setHudStat('Distance: 0');

      const lanesGroup = new THREE.Group();
      scene.add(lanesGroup);

      const grassMat = track(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.9 }));
      const roadMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }));
      const laneGeo = track(new THREE.BoxGeometry(16, 0.3, 1.3));
      const cars: Array<{ group: THREE.Group; speed: number }> = [];

      for (let i = -2; i < 16; i++) {
        const isRoad = i > 0 && i % 3 !== 0;
        const lane = new THREE.Mesh(laneGeo, isRoad ? roadMat : grassMat);
        lane.position.set(0, -0.15, -i * 1.4);
        lane.receiveShadow = true;
        lanesGroup.add(lane);

        if (isRoad) {
          // Composite 4-part car
          const car = new THREE.Group();
          const body = new THREE.Mesh(
            track(new THREE.BoxGeometry(1.5, 0.5, 0.82)),
            track(
              new THREE.MeshStandardMaterial({
                color: i % 2 === 0 ? 0xff441f : 0x3b82f6,
                roughness: 0.4,
              })
            )
          );
          body.position.y = 0.35;
          const cabin = new THREE.Mesh(
            track(new THREE.BoxGeometry(0.85, 0.38, 0.72)),
            track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2 }))
          );
          cabin.position.set(-0.1, 0.72, 0);
          car.add(body, cabin);
          car.position.set((i % 2 === 0 ? -5 : 5), 0, -i * 1.4);
          lanesGroup.add(car);
          cars.push({ group: car, speed: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 4) * 0.7) });
        }
      }

      // Composite 3-part hopper character
      const hopper = new THREE.Group();
      const torso = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.62, 0.7, 0.62)),
        track(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 }))
      );
      torso.position.y = 0.35;
      const beak = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.24, 0.18, 0.24)),
        track(new THREE.MeshStandardMaterial({ color: 0xff441f, roughness: 0.4 }))
      );
      beak.position.set(0, 0.52, -0.38);
      const crest = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.2, 0.2, 0.35)),
        track(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }))
      );
      crest.position.set(0, 0.78, 0);
      hopper.add(torso, beak, crest);
      scene.add(hopper);

      let laneIdx = 0;
      let colX = 0;
      let bestLane = 0;
      let crashed = false;

      const doHop = (dx: number, dz: number) => {
        if (crashed) return;
        colX = THREE.MathUtils.clamp(colX + dx, -5, 5);
        laneIdx = Math.max(0, laneIdx + dz);
        if (laneIdx > bestLane) {
          bestLane = laneIdx;
          setHudStat(`Distance: ${bestLane}`);
          if (bestLane >= 12) {
            onScoreRef.current(5, `Crossed ${bestLane} lanes in Crossy Hop 3D!`, true);
            setHudTitle('Course Cleared! (+5 pts)');
          }
        }
      };

      triggerActionRef.current = (type) => {
        if (type === 'up') doHop(0, 1);
        else if (type === 'down') doHop(0, -1);
        else if (type === 'left') doHop(-1, 0);
        else if (type === 'right') doHop(1, 0);
        else if (type === 'reset') {
          laneIdx = 0;
          colX = 0;
          bestLane = 0;
          crashed = false;
          setHudTitle('Hop forward through traffic!');
          setHudStat('Distance: 0');
        }
      };

      updateScene = (dt) => {
        const targetZ = -laneIdx * 1.4;
        hopper.position.x = THREE.MathUtils.damp(hopper.position.x, colX, 14, dt);
        hopper.position.z = THREE.MathUtils.damp(hopper.position.z, targetZ, 14, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ + 7.5, 6, dt);
        camera.lookAt(hopper.position.x * 0.4, 0, hopper.position.z - 2);

        for (const c of cars) {
          c.group.position.x += c.speed * dt;
          if (c.group.position.x > 8) c.group.position.x = -8;
          if (c.group.position.x < -8) c.group.position.x = 8;

          if (
            !crashed &&
            Math.abs(c.group.position.z - hopper.position.z) < 0.65 &&
            Math.abs(c.group.position.x - hopper.position.x) < 0.95
          ) {
            crashed = true;
            setHudTitle(`Bumped at lane ${laneIdx}! Tap Reset`);
            if (bestLane > 0) {
              onScoreRef.current(Math.max(1, Math.floor(bestLane / 3)), `Hopped ${bestLane} lanes in Crossy Hop 3D`);
            }
          }
        }
      };
    }
    // =========================================================================
    // 3. TOWER STACK 3D / CUP PONG 3D / DICE DUEL 3D
    // =========================================================================
    else if (gameId === 'tower_stack') {
      camera.position.set(5, 6, 5);
      camera.lookAt(0, 1, 0);
      setHudTitle('Tap Drop when aligned!');
      setHudStat('Height: 1');

      const placedBlocks: THREE.Mesh[] = [];
      let stackHeight = 1;
      let widthX = 2.6;
      let depthZ = 2.6;
      let lastX = 0;
      let lastZ = 0;
      let dir = 1;

      const base = new THREE.Mesh(
        track(new THREE.BoxGeometry(widthX, 0.5, depthZ)),
        track(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 }))
      );
      base.position.set(0, 0.25, 0);
      scene.add(base);
      placedBlocks.push(base);

      const createMover = (y: number) =>
        new THREE.Mesh(
          track(new THREE.BoxGeometry(widthX, 0.5, depthZ)),
          track(
            new THREE.MeshStandardMaterial({
              color: new THREE.Color().setHSL((stackHeight * 0.08) % 1, 0.78, 0.55),
              roughness: 0.3,
              metalness: 0.15,
            })
          )
        );

      let mover = createMover(0.75);
      mover.position.set(-3, 0.75, 0);
      scene.add(mover);

      triggerActionRef.current = (type) => {
        if (type === 'drop') {
          const deltaX = mover.position.x - lastX;
          const overlap = widthX - Math.abs(deltaX);
          if (overlap <= 0.15) {
            setHudTitle(`Tower Toppled at ${stackHeight}!`);
            onScoreRef.current(Math.max(1, stackHeight), `Stacked ${stackHeight} floors in Tower Stack 3D`);
            return;
          }
          widthX = overlap;
          lastX = (mover.position.x + lastX) / 2;
          const settled = new THREE.Mesh(
            track(new THREE.BoxGeometry(widthX, 0.5, depthZ)),
            mover.material as THREE.Material
          );
          settled.position.set(lastX, mover.position.y, lastZ);
          scene.add(settled);
          placedBlocks.push(settled);
          scene.remove(mover);

          stackHeight += 1;
          setHudStat(`Height: ${stackHeight}`);
          mover = createMover(0.25 + stackHeight * 0.5);
          mover.position.set(-3, 0.25 + stackHeight * 0.5, lastZ);
          scene.add(mover);
        } else if (type === 'reset') {
          placedBlocks.slice(1).forEach((m) => scene.remove(m));
          placedBlocks.length = 1;
          scene.remove(mover);
          stackHeight = 1;
          widthX = 2.6;
          lastX = 0;
          mover = createMover(0.75);
          mover.position.set(-3, 0.75, 0);
          scene.add(mover);
          setHudTitle('Tap Drop when aligned!');
          setHudStat('Height: 1');
        }
      };

      updateScene = (dt) => {
        mover.position.x += dir * 3.4 * dt;
        if (mover.position.x > 3.2) dir = -1;
        if (mover.position.x < -3.2) dir = 1;
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.8 + stackHeight * 0.5, 6, dt);
        camera.lookAt(0, stackHeight * 0.45, 0);
      };
    } else if (gameId === 'cup_pong') {
      camera.position.set(0, 3.8, 6.2);
      camera.lookAt(0, 0.6, -2.5);
      setHudTitle('Aim & Toss into Cups!');
      setHudStat('Cups: 6 left');

      const table = new THREE.Mesh(
        track(new THREE.BoxGeometry(4.6, 0.3, 10)),
        track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }))
      );
      table.position.set(0, -0.15, -1);
      scene.add(table);

      const cups: Array<{ group: THREE.Group; active: boolean }> = [];
      const cupMat = track(new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35 }));
      const rimMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
      const positions = [
        [0, -2.2],
        [-0.55, -3.1],
        [0.55, -3.1],
        [-1.1, -4.0],
        [0, -4.0],
        [1.1, -4.0],
      ];
      for (const [cx, cz] of positions) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.22, 0.68, 16)), cupMat);
        body.position.y = 0.34;
        const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.03, 8, 20)), rimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.68;
        g.add(body, rim);
        g.position.set(cx, 0, cz);
        scene.add(g);
        cups.push({ group: g, active: true });
      }

      const ball = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.14, 16, 16)),
        track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }))
      );
      ball.position.set(0, 0.5, 3.2);
      scene.add(ball);

      let flying = false;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      let currentAim = 0;
      let currentPower = 65;

      triggerActionRef.current = (type, payload) => {
        if (type === 'aim' && payload !== undefined) currentAim = payload;
        else if (type === 'power' && payload !== undefined) currentPower = payload;
        else if (type === 'toss' && !flying) {
          const rad = THREE.MathUtils.degToRad(currentAim);
          const spd = 4.2 + (currentPower / 100) * 5.2;
          vx = Math.sin(rad) * spd * 0.5;
          vz = -Math.cos(rad) * spd;
          vy = 4.6;
          flying = true;
          ball.position.set(0, 0.5, 3.2);
        } else if (type === 'reset') {
          cups.forEach((c) => {
            c.active = true;
            c.group.visible = true;
          });
          flying = false;
          ball.position.set(0, 0.5, 3.2);
          setHudStat('Cups: 6 left');
          setHudTitle('Aim & Toss into Cups!');
        }
      };

      updateScene = (dt) => {
        if (!flying) return;
        ball.position.x += vx * dt;
        ball.position.y += vy * dt;
        ball.position.z += vz * dt;
        vy -= 9.8 * dt;

        for (const c of cups) {
          if (!c.active) continue;
          const dist = Math.hypot(ball.position.x - c.group.position.x, ball.position.z - c.group.position.z);
          if (dist < 0.38 && ball.position.y < 0.82 && ball.position.y > 0.2) {
            c.active = false;
            c.group.visible = false;
            flying = false;
            ball.position.set(0, 0.5, 3.2);
            const left = cups.filter((x) => x.active).length;
            setHudStat(`Cups: ${left} left`);
            setHudTitle(left === 0 ? 'All Cups Cleared!' : 'Splash! Sink another!');
            onScoreRef.current(2, 'Sunk a cup in Cup Pong 3D!', left === 0);
            break;
          }
        }

        if (ball.position.y < 0.1 || ball.position.z < -6.2) {
          flying = false;
          ball.position.set(0, 0.5, 3.2);
        }
      };
    } else {
      // DICE DUEL 3D
      camera.position.set(0, 5.2, 5.8);
      camera.lookAt(0, 0, 0);
      setHudTitle('Roll the 3D Dice!');
      setHudStat('Last Roll: -');

      const tray = new THREE.Mesh(
        track(new THREE.CylinderGeometry(3.2, 3.4, 0.35, 32)),
        track(new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.8 }))
      );
      tray.position.y = -0.18;
      scene.add(tray);

      const makeDie = (x: number) => {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          track(new THREE.BoxGeometry(1.1, 1.1, 1.1)),
          track(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, clearcoat: 0.9 }))
        );
        const pip = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.11, 12, 12)),
          track(new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.4 }))
        );
        pip.position.set(0, 0.56, 0);
        g.add(body, pip);
        g.position.set(x, 0.65, 0);
        scene.add(g);
        return g;
      };

      const dieA = makeDie(-1.0);
      const dieB = makeDie(1.0);
      let spinTimer = 0;

      triggerActionRef.current = (type) => {
        if (type === 'roll') {
          spinTimer = 0.85;
          const a = 1 + Math.floor(Math.random() * 6);
          const b = 1 + Math.floor(Math.random() * 6);
          const sum = a + b;
          window.setTimeout(() => {
            setHudStat(`Rolled ${a} + ${b} = ${sum}`);
            setHudTitle(sum >= 9 ? 'Huge Roll!' : 'Nice Roll!');
            onScoreRef.current(sum, `Rolled ${sum} in Dice Duel 3D`, sum >= 9);
          }, 820);
        }
      };

      updateScene = (dt) => {
        if (spinTimer > 0) {
          spinTimer = Math.max(0, spinTimer - dt);
          dieA.rotation.x += 14 * dt;
          dieA.rotation.y += 11 * dt;
          dieB.rotation.z += 15 * dt;
          dieB.rotation.x += 9 * dt;
          dieA.position.y = 0.65 + Math.sin(spinTimer * 10) * 0.45;
          dieB.position.y = 0.65 + Math.cos(spinTimer * 10) * 0.45;
        } else {
          dieA.position.y = THREE.MathUtils.damp(dieA.position.y, 0.6, 10, dt);
          dieB.position.y = THREE.MathUtils.damp(dieB.position.y, 0.6, 10, dt);
        }
      };
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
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
      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      updateScene(dt, elapsed);
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = window.requestAnimationFrame(tick);
    }
    tick();

    const onResize = () => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [gameId]);

  return (
    <div className="space-y-3">
      {/* Solid HUD Strip (no backdrop-blur over WebGL) */}
      <div className="bg-[#121316] text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
        <p className="font-display font-bold text-sm truncate">{hudTitle}</p>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-xs font-bold text-[#10B981] tabular-nums">{hudStat}</span>
          <button
            type="button"
            onClick={() => triggerActionRef.current?.('reset')}
            aria-label="Reset 3D stage"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-[#23252C] hover:bg-[#2E313B] flex items-center justify-center"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Isolated WebGL Container */}
      <div
        ref={mountRef}
        className="w-full h-[340px] sm:h-[400px] rounded-3xl overflow-hidden bg-[#0E131A] border border-[#23252C]"
      />

      {/* Ergonomic Bottom Controls */}
      {(gameId === 'mini_golf' || gameId === 'cup_pong') && (
        <div className="bg-white border border-[#E5E3DC] rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#64666E] mb-1">
                Aim ({aimAngle}°)
              </label>
              <input
                type="range"
                min={-45}
                max={45}
                value={aimAngle}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setAimAngle(val);
                  triggerActionRef.current?.('aim', val);
                }}
                className="w-full accent-[#FF441F]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#64666E] mb-1">
                Power ({powerPct}%)
              </label>
              <input
                type="range"
                min={20}
                max={100}
                value={powerPct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setPowerPct(val);
                  triggerActionRef.current?.('power', val);
                }}
                className="w-full accent-[#10B981]"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => triggerActionRef.current?.(gameId === 'mini_golf' ? 'putt' : 'toss')}
            className="w-full min-h-[48px] rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-bold text-sm"
          >
            {gameId === 'mini_golf' ? 'Putt Ball' : 'Toss Ball'}
          </button>
        </div>
      )}

      {gameId === 'crossy_hop' && (
        <div className="bg-white border border-[#E5E3DC] rounded-2xl p-4 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => triggerActionRef.current?.('up')}
            aria-label="Hop forward"
            className="min-w-[68px] min-h-[48px] rounded-2xl bg-[#121316] active:bg-[#FF441F] text-white flex items-center justify-center"
          >
            <ArrowUp className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => triggerActionRef.current?.('left')}
              aria-label="Hop left"
              className="min-w-[68px] min-h-[48px] rounded-2xl bg-[#F6F5F1] active:bg-[#FF441F] active:text-white text-[#121316] border border-[#E5E3DC] flex items-center justify-center"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => triggerActionRef.current?.('down')}
              aria-label="Hop back"
              className="min-w-[68px] min-h-[48px] rounded-2xl bg-[#F6F5F1] active:bg-[#FF441F] active:text-white text-[#121316] border border-[#E5E3DC] flex items-center justify-center"
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => triggerActionRef.current?.('right')}
              aria-label="Hop right"
              className="min-w-[68px] min-h-[48px] rounded-2xl bg-[#F6F5F1] active:bg-[#FF441F] active:text-white text-[#121316] border border-[#E5E3DC] flex items-center justify-center"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}

      {gameId === 'tower_stack' && (
        <button
          type="button"
          onClick={() => triggerActionRef.current?.('drop')}
          className="w-full min-h-[54px] rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-extrabold text-base"
        >
          DROP SLAB
        </button>
      )}

      {gameId === 'dice_duel' && (
        <button
          type="button"
          onClick={() => triggerActionRef.current?.('roll')}
          className="w-full min-h-[54px] rounded-2xl bg-[#FF441F] hover:bg-[#E63814] text-white font-display font-extrabold text-base"
        >
          ROLL 3D DICE
        </button>
      )}
    </div>
  );
}
