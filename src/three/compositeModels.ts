import * as THREE from 'three';
import type { StudioTextures } from './proceduralTextures';

export interface ArenaMaterials {
  slateMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  violetMat: THREE.MeshStandardMaterial;
  blueMat: THREE.MeshStandardMaterial;
  emeraldMat: THREE.MeshStandardMaterial;
  roseMat: THREE.MeshStandardMaterial;
  glassOrbMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedArenaMaterials(textures: StudioTextures): ArenaMaterials {
  const slateMat = new THREE.MeshStandardMaterial({
    map: textures.tableAlbedo,
    roughness: 0.72,
    metalness: 0.12,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a75c,
    bumpMap: textures.metalBump,
    bumpScale: 0.015,
    roughness: 0.28,
    metalness: 0.86,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcfd9ee,
    bumpMap: textures.metalBump,
    bumpScale: 0.01,
    roughness: 0.24,
    metalness: 0.88,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    emissive: 0x2e1065,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.55,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x172554,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.55,
  });
  const emeraldMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x064e3b,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.45,
  });
  const roseMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0x4c0519,
    emissiveIntensity: 0.4,
    roughness: 0.32,
    metalness: 0.42,
  });
  const glassOrbMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.15,
    metalness: 0.1,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  return {
    slateMat,
    brassMat,
    chromeMat,
    violetMat,
    blueMat,
    emeraldMat,
    roseMat,
    glassOrbMat,
    dispose: () => {
      slateMat.dispose();
      brassMat.dispose();
      chromeMat.dispose();
      violetMat.dispose();
      blueMat.dispose();
      emeraldMat.dispose();
      roseMat.dispose();
      glassOrbMat.dispose();
    },
  };
}

export function addContactShadow(parent: THREE.Object3D, textures: StudioTextures, radius: number, y = 0.004): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.46,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

// 1. Arena Table Pedestal (6-part composite environment anchor, y=0 top deck)
export function createArenaTablePedestal(mats: ArenaMaterials, textures: StudioTextures): THREE.Group {
  const group = new THREE.Group();

  // Floor stage disc (seated at y = -0.36)
  const floorGeo = new THREE.CylinderGeometry(8.5, 8.8, 0.12, 48);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x0b1122, roughness: 0.88, metalness: 0.08 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.42;
  floor.receiveShadow = true;
  group.add(floor);

  // Turned lathe pedestal column
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(1.4, 0),
    new THREE.Vector2(1.3, 0.08),
    new THREE.Vector2(0.55, 0.22),
    new THREE.Vector2(0.45, 0.32),
    new THREE.Vector2(3.6, 0.34),
    new THREE.Vector2(3.75, 0.36),
    new THREE.Vector2(0, 0.36),
  ];
  const colGeo = new THREE.LatheGeometry(pts, 48);
  const col = new THREE.Mesh(colGeo, mats.slateMat);
  col.position.y = -0.36;
  col.receiveShadow = true;
  group.add(col);

  // Beveled top inlay deck
  const deckGeo = new THREE.CylinderGeometry(3.55, 3.65, 0.04, 56);
  const deck = new THREE.Mesh(deckGeo, mats.slateMat);
  deck.position.y = -0.02;
  deck.receiveShadow = true;
  group.add(deck);

  // Brushed brass perimeter bezel torus
  const rimGeo = new THREE.TorusGeometry(3.62, 0.055, 16, 72);
  const rim = new THREE.Mesh(rimGeo, mats.brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.005;
  rim.castShadow = true;
  group.add(rim);

  // Inner accent brass track ring
  const innerRingGeo = new THREE.RingGeometry(2.68, 2.74, 64);
  const innerRing = new THREE.Mesh(innerRingGeo, mats.brassMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.003;
  group.add(innerRing);

  // 24 Instanced perimeter brass studs
  const studGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.03, 12);
  const studs = new THREE.InstancedMesh(studGeo, mats.brassMat, 24);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 3.45, 0.015, Math.sin(a) * 3.45);
    dummy.updateMatrix();
    studs.setMatrixAt(i, dummy.matrix);
  }
  studs.instanceMatrix.needsUpdate = true;
  studs.computeBoundingSphere();
  group.add(studs);

  addContactShadow(group, textures, 4.1, -0.355);
  return group;
}

// 2. Stylized Couple Companion Totem (7-part articulated figurine, y=0 grounded)
export interface CompanionTotemRig {
  group: THREE.Group;
  headGroup: THREE.Group;
  halo: THREE.Mesh;
  visorMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

export function createCompanionTotem(seat: 1 | 2, mats: ArenaMaterials, textures: StudioTextures): CompanionTotemRig {
  const group = new THREE.Group();
  const seatMat = seat === 1 ? mats.violetMat : mats.blueMat;

  // Part 1: Lathe plinth base
  const plinthPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.42, 0),
    new THREE.Vector2(0.42, 0.08),
    new THREE.Vector2(0.32, 0.14),
    new THREE.Vector2(0.32, 0.18),
    new THREE.Vector2(0, 0.18),
  ];
  const plinth = new THREE.Mesh(new THREE.LatheGeometry(plinthPts, 28), mats.slateMat);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Part 2: Brass collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 12, 32), mats.brassMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.18;
  collar.castShadow = true;
  group.add(collar);

  // Part 3: Sculpted faceted torso prism
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.29, 0.56, 8), seatMat);
  torso.position.y = 0.48;
  torso.castShadow = true;
  group.add(torso);

  // Part 4: Shoulder brass mantle
  const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.07, 16), mats.brassMat);
  mantle.position.y = 0.77;
  group.add(mantle);

  // Part 5-7: Head subgroup (head crest + visor + floating halo)
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.98;

  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 1), mats.chromeMat);
  head.castShadow = true;
  headGroup.add(head);

  const visorMat = new THREE.MeshStandardMaterial({
    color: seat === 1 ? 0xc4b5fd : 0x93c5fd,
    emissive: seat === 1 ? 0x8b5cf6 : 0x3b82f6,
    emissiveIntensity: 0.7,
    roughness: 0.18,
    metalness: 0.2,
  });
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.14), visorMat);
  visor.position.set(0, 0.02, 0.13);
  headGroup.add(visor);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 10, 32), mats.brassMat);
  halo.rotation.x = Math.PI * 0.42;
  halo.position.y = 0.26;
  headGroup.add(halo);

  group.add(headGroup);
  addContactShadow(group, textures, 0.52);

  return {
    group,
    headGroup,
    halo,
    visorMat,
    baseColor: new THREE.Color(seat === 1 ? 0x8b5cf6 : 0x3b82f6),
  };
}

// 3. Sculpted 3D Tic-Tac-Toe Board & Piece Builder
export interface TicTacToeRig {
  group: THREE.Group;
  hitPads: THREE.Mesh[];
  pieceSlots: THREE.Group[];
}

export function createTicTacToeStage(mats: ArenaMaterials, textures: StudioTextures): TicTacToeRig {
  const group = new THREE.Group();

  // Beveled extruded board base
  const boardShape = makeRoundedRectShape(2.9, 2.9, 0.2);
  const boardGeo = new THREE.ExtrudeGeometry(boardShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  boardGeo.rotateX(Math.PI / 2);
  const board = new THREE.Mesh(boardGeo, mats.slateMat);
  board.position.y = 0.16;
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  // 4 Brass divider rails
  const railGeo = new THREE.BoxGeometry(2.65, 0.06, 0.055);
  [-0.45, 0.45].forEach((offset) => {
    const hRail = new THREE.Mesh(railGeo, mats.brassMat);
    hRail.position.set(0, 0.21, offset);
    hRail.castShadow = true;
    group.add(hRail);

    const vRail = new THREE.Mesh(railGeo, mats.brassMat);
    vRail.rotation.y = Math.PI / 2;
    vRail.position.set(offset, 0.21, 0);
    vRail.castShadow = true;
    group.add(vRail);
  });

  const hitPads: THREE.Mesh[] = [];
  const pieceSlots: THREE.Group[] = [];
  const padGeo = new THREE.BoxGeometry(0.76, 0.04, 0.76);

  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    const x = (c - 1) * 0.9;
    const z = (r - 1) * 0.9;

    const padMat = new THREE.MeshStandardMaterial({
      color: 0x131d3b,
      roughness: 0.55,
      metalness: 0.15,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(x, 0.18, z);
    pad.receiveShadow = true;
    pad.userData = { interactKind: 'ttt_cell', index: i };
    group.add(pad);
    hitPads.push(pad);

    const slot = new THREE.Group();
    slot.position.set(x, 0.21, z);
    group.add(slot);
    pieceSlots.push(slot);
  }

  addContactShadow(group, textures, 2.05);
  return { group, hitPads, pieceSlots };
}

export function createTicTacToePieceMesh(seat: 1 | 2, mats: ArenaMaterials, isWin: boolean, isGhostNext: boolean): THREE.Group {
  const g = new THREE.Group();
  const mat = (isWin ? mats.emeraldMat : seat === 1 ? mats.violetMat : mats.blueMat).clone();
  if (isGhostNext) {
    mat.transparent = true;
    mat.opacity = 0.42;
  }

  if (seat === 1) {
    // 3-part sculpted X with brass core pin
    const barGeo = new THREE.BoxGeometry(0.62, 0.13, 0.14);
    const b1 = new THREE.Mesh(barGeo, mat);
    b1.rotation.y = Math.PI / 4;
    b1.position.y = 0.08;
    b1.castShadow = true;
    const b2 = new THREE.Mesh(barGeo, mat);
    b2.rotation.y = -Math.PI / 4;
    b2.position.y = 0.08;
    b2.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 16), mats.brassMat);
    cap.position.y = 0.085;
    g.add(b1, b2, cap);
  } else {
    // 3-part sculpted O ring with inner brass chamfer collar
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 16, 36), mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.085;
    ring.castShadow = true;
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.025, 10, 32), mats.brassMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.y = 0.09;
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 24), mats.slateMat);
    baseDisc.position.y = 0.025;
    g.add(ring, inner, baseDisc);
  }

  return g;
}

// 4. Connect Four 3D Gravity Rack (with InstancedMesh brass grommets & lathe tokens)
export interface ConnectFourRig {
  group: THREE.Group;
  colHitBoxes: THREE.Mesh[];
  discContainer: THREE.Group;
}

export function createConnectFourStage(mats: ArenaMaterials, textures: StudioTextures): ConnectFourRig {
  const group = new THREE.Group();

  // Base trough
  const baseShape = makeRoundedRectShape(3.55, 0.65, 0.14);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, mats.slateMat);
  baseMesh.position.y = 0.21;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Twin side pillars with brass finials
  const pillarGeo = new THREE.CylinderGeometry(0.085, 0.105, 2.6, 20);
  [-1.62, 1.62].forEach((px) => {
    const p = new THREE.Mesh(pillarGeo, mats.brassMat);
    p.position.set(px, 1.48, 0);
    p.castShadow = true;
    group.add(p);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), mats.chromeMat);
    finial.position.set(px, 2.82, 0);
    group.add(finial);
  });

  // Back frame rails
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.1, 0.18), mats.brassMat);
  topRail.position.set(0, 2.75, 0);
  group.add(topRail);

  // 42 Instanced brass slot rings on front & back face
  const ringGeo = new THREE.TorusGeometry(0.18, 0.022, 8, 24);
  const slotRings = new THREE.InstancedMesh(ringGeo, mats.brassMat, 42);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      const x = (c - 3) * 0.43;
      const y = 2.48 - r * 0.41;
      dummy.position.set(x, y, 0.09);
      dummy.updateMatrix();
      slotRings.setMatrixAt(idx++, dummy.matrix);
    }
  }
  slotRings.instanceMatrix.needsUpdate = true;
  slotRings.computeBoundingSphere();
  group.add(slotRings);

  // Semi-transparent architectural rack panel
  const rackMat = new THREE.MeshStandardMaterial({
    color: 0x162244,
    roughness: 0.45,
    metalness: 0.3,
    transparent: true,
    opacity: 0.55,
  });
  const rackWall = new THREE.Mesh(new THREE.BoxGeometry(3.12, 2.52, 0.15), rackMat);
  rackWall.position.set(0, 1.46, 0);
  group.add(rackWall);

  // 7 Raycastable column chutes
  const colHitBoxes: THREE.Mesh[] = [];
  const colMat = new THREE.MeshBasicMaterial({ visible: false });
  const colGeo = new THREE.BoxGeometry(0.41, 2.65, 0.35);
  for (let c = 0; c < 7; c++) {
    const hitbox = new THREE.Mesh(colGeo, colMat);
    hitbox.position.set((c - 3) * 0.43, 1.5, 0);
    hitbox.userData = { interactKind: 'c4_col', col: c };
    group.add(hitbox);
    colHitBoxes.push(hitbox);
  }

  const discContainer = new THREE.Group();
  group.add(discContainer);
  addContactShadow(group, textures, 2.15);

  return { group, colHitBoxes, discContainer };
}

export function createConnectFourDiscMesh(seat: 1 | 2, mats: ArenaMaterials, isWin: boolean): THREE.Group {
  const g = new THREE.Group();
  const baseMat = isWin ? mats.emeraldMat : seat === 1 ? mats.violetMat : mats.blueMat;

  // Turned lathe chamfered disc
  const pts = [
    new THREE.Vector2(0, -0.055),
    new THREE.Vector2(0.145, -0.055),
    new THREE.Vector2(0.17, -0.025),
    new THREE.Vector2(0.17, 0.025),
    new THREE.Vector2(0.145, 0.055),
    new THREE.Vector2(0, 0.055),
  ];
  const discGeo = new THREE.LatheGeometry(pts, 28);
  discGeo.rotateX(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, baseMat);
  disc.castShadow = true;

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 24), mats.brassMat);
  rim.position.z = 0.05;
  const rimBack = rim.clone();
  rimBack.position.z = -0.05;

  g.add(disc, rim, rimBack);
  return g;
}

// 5. Couple Memory Match 3D Flipping Card Grid
export interface MemoryCardNode {
  group: THREE.Group;
  faceMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  targetFlip: number;
  targetY: number;
}

export interface MemoryMatchRig {
  group: THREE.Group;
  cards: MemoryCardNode[];
}

export function createMemoryMatchStage(mats: ArenaMaterials, textures: StudioTextures): MemoryMatchRig {
  const group = new THREE.Group();

  // Slate tray under cards
  const trayShape = makeRoundedRectShape(3.4, 3.4, 0.18);
  const trayGeo = new THREE.ExtrudeGeometry(trayShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  trayGeo.rotateX(Math.PI / 2);
  const tray = new THREE.Mesh(trayGeo, mats.slateMat);
  tray.position.y = 0.09;
  tray.receiveShadow = true;
  group.add(tray);

  const cards: MemoryCardNode[] = [];
  const cardBodyGeo = new THREE.BoxGeometry(0.64, 0.05, 0.64);
  const planeGeo = new THREE.PlaneGeometry(0.58, 0.58);

  for (let i = 0; i < 16; i++) {
    const r = Math.floor(i / 4);
    const c = i % 4;
    const x = (c - 1.5) * 0.78;
    const z = (r - 1.5) * 0.78;

    const cardGroup = new THREE.Group();
    cardGroup.position.set(x, 0.18, z);

    const rimMesh = new THREE.Mesh(cardBodyGeo, mats.brassMat);
    rimMesh.castShadow = true;
    rimMesh.userData = { interactKind: 'memory_card', index: i };
    cardGroup.add(rimMesh);

    const backTex = textures.getCardTexture(null, false, null);
    const backPlane = new THREE.Mesh(
      planeGeo,
      new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.45, metalness: 0.15 })
    );
    backPlane.rotation.x = -Math.PI / 2;
    backPlane.position.y = 0.027;
    backPlane.userData = { interactKind: 'memory_card', index: i };
    cardGroup.add(backPlane);

    const facePlane = new THREE.Mesh(
      planeGeo,
      new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.32, metalness: 0.1 })
    );
    facePlane.rotation.x = Math.PI / 2;
    facePlane.position.y = -0.027;
    facePlane.userData = { interactKind: 'memory_card', index: i };
    cardGroup.add(facePlane);

    group.add(cardGroup);
    cards.push({ group: cardGroup, faceMesh: facePlane, hitMesh: rimMesh, targetFlip: 0, targetY: 0.18 });
  }

  addContactShadow(group, textures, 2.25);
  return { group, cards };
}

// 6. Wavelength 3D Semicircular Brass Dial & Target Arch
export interface WavelengthRig {
  group: THREE.Group;
  needleGroup: THREE.Group;
  targetWedge: THREE.Mesh;
  dialTrack: THREE.Mesh;
}

export function createWavelengthStage(mats: ArenaMaterials, textures: StudioTextures): WavelengthRig {
  const group = new THREE.Group();

  // Semicircular extruded pedestal arch
  const archShape = new THREE.Shape();
  archShape.absarc(0, 0, 2.05, 0, Math.PI, false);
  archShape.absarc(0, 0, 1.15, Math.PI, 0, true);
  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  const archMesh = new THREE.Mesh(archGeo, mats.slateMat);
  archMesh.position.set(0, 0.25, -0.09);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  // Brass base bar
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 0.65), mats.brassMat);
  plinth.position.y = 0.12;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Spectrum ribbon texture arc
  const dialTrackGeo = new THREE.RingGeometry(1.22, 1.96, 48, 1, 0, Math.PI);
  const dialTrack = new THREE.Mesh(
    dialTrackGeo,
    new THREE.MeshStandardMaterial({ map: textures.spectrumArc, roughness: 0.38, metalness: 0.1 })
  );
  dialTrack.position.set(0, 0.25, 0.13);
  dialTrack.userData = { interactKind: 'wavelength_arc' };
  group.add(dialTrack);

  // Bullseye emerald target wedge (shown to Clue Giver / after round)
  const targetGeo = new THREE.RingGeometry(1.24, 1.94, 16, 1, -0.11, 0.22);
  const targetWedge = new THREE.Mesh(targetGeo, mats.emeraldMat);
  targetWedge.position.set(0, 0.25, 0.145);
  targetWedge.visible = false;
  group.add(targetWedge);

  // Rotating brass hub + sculpted needle
  const needleGroup = new THREE.Group();
  needleGroup.position.set(0, 0.28, 0.16);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.16, 24), mats.brassMat);
  hub.rotation.x = Math.PI / 2;
  hub.castShadow = true;
  needleGroup.add(hub);

  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.075, 1.75, 16), mats.chromeMat);
  pointer.position.y = 0.88;
  pointer.castShadow = true;
  needleGroup.add(pointer);

  const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), mats.violetMat);
  jewel.position.z = 0.08;
  needleGroup.add(jewel);

  group.add(needleGroup);
  addContactShadow(group, textures, 2.35);

  return { group, needleGroup, targetWedge, dialTrack };
}

// 7. Heartbeat Sync 3D Chrono-Pendulum & Pulse Core
export interface HeartbeatRig {
  group: THREE.Group;
  pendulumArm: THREE.Group;
  pulseRing: THREE.Mesh;
  coreCrystal: THREE.Mesh;
}

export function createHeartbeatStage(mats: ArenaMaterials, textures: StudioTextures): HeartbeatRig {
  const group = new THREE.Group();

  // Stepped circular dial base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.9, 0.16, 48), mats.slateMat);
  base.position.y = 0.08;
  base.receiveShadow = true;
  group.add(base);

  const brassRim = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.045, 14, 64), mats.brassMat);
  brassRim.rotation.x = Math.PI / 2;
  brassRim.position.y = 0.17;
  group.add(brassRim);

  // Arch support cradle
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.065, 14, 48, Math.PI), mats.brassMat);
  arch.position.y = 0.18;
  arch.castShadow = true;
  group.add(arch);

  // Expanding heartbeat wave ring
  const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 12, 48), mats.roseMat);
  pulseRing.rotation.x = Math.PI / 2;
  pulseRing.position.y = 0.22;
  group.add(pulseRing);

  // Core crystal
  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), mats.roseMat);
  coreCrystal.position.y = 0.62;
  coreCrystal.castShadow = true;
  group.add(coreCrystal);

  // Swinging pendulum suspended from top of arch
  const pendulumArm = new THREE.Group();
  pendulumArm.position.set(0, 1.62, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.05, 12), mats.chromeMat);
  rod.position.y = -0.52;
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 20), mats.brassMat);
  bob.position.y = -1.04;
  bob.castShadow = true;
  pendulumArm.add(rod, bob);
  group.add(pendulumArm);

  addContactShadow(group, textures, 2.0);
  return { group, pendulumArm, pulseRing, coreCrystal };
}

// 8. Prompt / Sync / Deduction Vault Stage (Twin floating plinths + Central Resonance Core)
export interface PromptVaultRig {
  group: THREE.Group;
  leftCard: THREE.Group;
  rightCard: THREE.Group;
  centerCore: THREE.Mesh;
  centerHalo: THREE.Mesh;
}

export function createPromptVaultStage(mats: ArenaMaterials, textures: StudioTextures): PromptVaultRig {
  const group = new THREE.Group();

  const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.22, 32), mats.slateMat);
  altar.position.y = 0.11;
  altar.receiveShadow = true;
  group.add(altar);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.04, 12, 48), mats.brassMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.22;
  group.add(collar);

  const centerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), mats.violetMat);
  centerCore.position.y = 0.95;
  centerCore.castShadow = true;
  group.add(centerCore);

  const centerHalo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 12, 48), mats.brassMat);
  centerHalo.position.y = 0.95;
  group.add(centerHalo);

  const buildChoiceMonolith = (x: number, accent: THREE.MeshStandardMaterial) => {
    const cg = new THREE.Group();
    cg.position.set(x, 0.18, 0);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.32, 0.12), mats.slateMat);
    frame.position.y = 0.72;
    frame.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.38, 0.06), mats.brassMat);
    trim.position.y = 0.72;
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), accent);
    emblem.position.set(0, 0.72, 0.08);
    cg.add(frame, trim, emblem);
    addContactShadow(cg, textures, 0.65, -0.175);
    return cg;
  };

  const leftCard = buildChoiceMonolith(-1.55, mats.violetMat);
  const rightCard = buildChoiceMonolith(1.55, mats.blueMat);
  group.add(leftCard, rightCard);

  return { group, leftCard, rightCard, centerCore, centerHalo };
}

// 9. Creative Gallery Easel + Tension Totem (Sketch, Emoji Charades, Partner Hangman)
export interface GalleryEaselRig {
  group: THREE.Group;
  canvasMesh: THREE.Mesh;
  crystals: THREE.Mesh[];
}

export function createGalleryEaselStage(mats: ArenaMaterials, textures: StudioTextures): GalleryEaselRig {
  const group = new THREE.Group();

  // 3-legged tripod easel
  const legGeo = new THREE.CylinderGeometry(0.04, 0.055, 2.35, 12);
  const legL = new THREE.Mesh(legGeo, mats.brassMat);
  legL.position.set(-0.78, 1.1, 0.25);
  legL.rotation.z = -0.14;
  legL.rotation.x = -0.1;

  const legR = new THREE.Mesh(legGeo, mats.brassMat);
  legR.position.set(0.78, 1.1, 0.25);
  legR.rotation.z = 0.14;
  legR.rotation.x = -0.1;

  const legBack = new THREE.Mesh(legGeo, mats.brassMat);
  legBack.position.set(0, 1.08, -0.58);
  legBack.rotation.x = 0.26;
  group.add(legL, legR, legBack);

  // Canvas frame + live texture face
  const backing = new THREE.Mesh(new THREE.BoxGeometry(2.68, 1.72, 0.1), mats.slateMat);
  backing.position.set(0, 1.48, 0.02);
  backing.castShadow = true;
  group.add(backing);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(2.78, 1.82, 0.06), mats.brassMat);
  bezel.position.set(0, 1.48, 0);
  group.add(bezel);

  const tex = textures.drawSketchToTexture([]);
  const canvasMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.52, 1.56),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.05 })
  );
  canvasMesh.position.set(0, 1.48, 0.075);
  group.add(canvasMesh);

  // 6 Floating tension / hint crystals along the easel shelf
  const crystals: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      mats.violetMat.clone()
    );
    c.position.set((i - 2.5) * 0.4, 0.42, 0.55);
    c.castShadow = true;
    group.add(c);
    crystals.push(c);
  }

  addContactShadow(group, textures, 1.8);
  return { group, canvasMesh, crystals };
}

// 10. WORD BATTLE 3D Cryptex Vault Stage
export interface WordBattleRig {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  coreCrystal: THREE.Mesh;
  tileRow: THREE.Group;
}

export function createWordBattleCryptexStage(mats: ArenaMaterials, textures: StudioTextures): WordBattleRig {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.75, 0.2, 36), mats.slateMat);
  plinth.position.y = 0.1;
  plinth.receiveShadow = true;
  group.add(plinth);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.075, 14, 48), mats.brassMat);
  outerRing.position.y = 1.25;
  outerRing.castShadow = true;
  group.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.055, 14, 48), mats.violetMat);
  innerRing.position.y = 1.25;
  innerRing.castShadow = true;
  group.add(innerRing);

  const coreCrystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), mats.blueMat);
  coreCrystal.position.y = 1.25;
  coreCrystal.castShadow = true;
  group.add(coreCrystal);

  const tileRow = new THREE.Group();
  tileRow.position.set(0, 0.34, 1.28);
  group.add(tileRow);

  addContactShadow(group, textures, 1.85);
  return { group, outerRing, innerRing, coreCrystal, tileRow };
}
