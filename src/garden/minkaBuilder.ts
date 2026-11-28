import * as THREE from 'three';
import type { ProceduralTexturePack } from './proceduralTextures';
import { groundHeightAt } from './terrainMath';

export interface MinkaRig {
  group: THREE.Group;
  update: (elapsed: number, timeOfDay: number) => void;
  dispose: () => void;
}

/**
 * Creates a curved Japanese kawara tile roof slope with subtle concave sag
 * and upturned eaves corners (irimoya / kirizuma silhouette).
 */
function createCurvedRoofSlopeGeometry(
  width: number,
  slopeLen: number,
  curveDrop: number,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, slopeLen, 16, 10);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i); // -slopeLen/2 (ridge) -> +slopeLen/2 (eaves)
    const t = Math.max(0, Math.min(1, (z + slopeLen * 0.5) / slopeLen)); // 0 ridge -> 1 eaves
    const xNorm = Math.max(0, Math.min(1, Math.abs(x) / (width * 0.5)));
    // Concave downward curve along pitch + slight corner lift at outer eaves
    const sag = -Math.sin(t * Math.PI) * curveDrop;
    const cornerLift = Math.pow(xNorm, 2.2) * Math.pow(t, 1.8) * 0.14;
    pos.setY(i, sag + cornerLift);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Traditional Japanese wooden tea house / minka nestled in the background garden:
 * dark timber frame, gray curved kawara tile roof with deep eaves, glowing shoji screens,
 * and raised wooden veranda (engawa), partially veiled by background trees and mist.
 */
export function createMinkaRig(textures: ProceduralTexturePack): MinkaRig {
  const group = new THREE.Group();
  group.name = 'JapaneseMinkaHouse';

  const houseX = 1.05;
  const houseZ = -9.2;
  const baseGroundY = groundHeightAt(houseX, houseZ) - 0.08;

  const houseRoot = new THREE.Group();
  houseRoot.position.set(houseX, baseGroundY, houseZ);
  houseRoot.rotation.y = -0.18;
  group.add(houseRoot);

  const disposables: Array<{ dispose: () => void }> = [];

  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x2e231c),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.15,
  });

  const engawaWoodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6e5642),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });

  const plasterWallMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xbcae95),
    bumpMap: textures.earthBump,
    bumpScale: 0.015,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  const roofTileMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x52575e),
    map: textures.roofTileAlbedo,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.04,
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
    envMapIntensity: 0.22,
  });

  const shojiMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf6dec0),
    map: textures.shojiAlbedo,
    emissive: new THREE.Color(0xffb562),
    emissiveMap: textures.shojiEmissive,
    emissiveIntensity: 2.1,
    roughness: 0.7,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });

  const stonePlinthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6b6a61),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.15,
  });

  disposables.push(
    darkTimberMat,
    engawaWoodMat,
    plasterWallMat,
    roofTileMat,
    shojiMat,
    stonePlinthMat,
  );

  const addPart = (
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true,
  ) => {
    disposables.push(geom);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    houseRoot.add(mesh);
    return mesh;
  };

  const w = 4.6;
  const d = 3.1;
  const wallH = 1.72;
  const deckY = 0.42;

  // 1. Stone foundation skirting (extends deep so sloping terrain never leaves gaps)
  addPart(new THREE.BoxGeometry(w + 0.9, 0.85, d + 0.95), stonePlinthMat, -0.12, 0.0, 0.15);

  // 2. Raised wooden veranda (engawa) wrapping front (+Z) and left (-X)
  const engawaMesh = addPart(
    new THREE.BoxGeometry(w + 0.95, 0.11, d + 1.05),
    engawaWoodMat,
    -0.14,
    deckY,
    0.22,
  );
  engawaMesh.userData.surfaceType = 'floor';
  // Veranda step stone (kutsunugi-ishi) in front center
  const stepStoneMesh = addPart(
    new THREE.BoxGeometry(0.92, 0.18, 0.46),
    stonePlinthMat,
    -0.1,
    0.2,
    d * 0.5 + 0.88,
  );
  stepStoneMesh.userData.surfaceType = 'surface';

  // 3. Main interior core walls (earthen plaster) + warm glowing front/left shoji screens
  const coreWallMesh = addPart(
    new THREE.BoxGeometry(w, wallH, d),
    plasterWallMat,
    0,
    deckY + wallH * 0.5,
    0,
  );
  coreWallMesh.userData.surfaceType = 'wall';

  // Front shoji panels (3 bays across front +Z face)
  const panelW = 1.24;
  const panelH = 1.42;
  for (let i = 0; i < 3; i++) {
    const px = (i - 1) * 1.28;
    addPart(
      new THREE.PlaneGeometry(panelW, panelH),
      shojiMat,
      px,
      deckY + panelH * 0.5 + 0.04,
      d * 0.5 + 0.015,
      0,
      0,
      0,
      false,
    );
  }
  // Left side shoji panels (facing toward pond & camera)
  for (let i = 0; i < 2; i++) {
    const pz = (i - 0.5) * 1.22;
    addPart(
      new THREE.PlaneGeometry(1.14, panelH),
      shojiMat,
      -w * 0.5 - 0.015,
      deckY + panelH * 0.5 + 0.04,
      pz,
      0,
      -Math.PI / 2,
      0,
      false,
    );
  }

  // 4. Dark timber post-and-beam frame (hashira, veranda posts, lintels)
  const postXs = [-w * 0.5, -w * 0.17, w * 0.17, w * 0.5];
  const postZs = [-d * 0.5, d * 0.5];
  const postGeom = new THREE.BoxGeometry(0.11, wallH + 0.12, 0.11);
  disposables.push(postGeom);
  for (const px of postXs) {
    for (const pz of postZs) {
      const m = new THREE.Mesh(postGeom, darkTimberMat);
      m.position.set(px, deckY + wallH * 0.5, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      houseRoot.add(m);
    }
  }
  // Veranda outer eaves support posts + low engawa rail
  for (const px of [-w * 0.5 - 0.42, w * 0.5 + 0.18]) {
    const vp = new THREE.Mesh(postGeom, darkTimberMat);
    vp.position.set(px, deckY + wallH * 0.5, d * 0.5 + 0.62);
    vp.castShadow = true;
    houseRoot.add(vp);
  }
  // Horizontal lintel & sill beams
  addPart(new THREE.BoxGeometry(w + 0.3, 0.12, 0.14), darkTimberMat, 0, deckY + wallH - 0.2, d * 0.5 + 0.02);
  addPart(new THREE.BoxGeometry(w + 0.3, 0.12, 0.14), darkTimberMat, 0, deckY + 0.05, d * 0.5 + 0.02);
  // Low veranda balustrade on far-left corner
  addPart(new THREE.BoxGeometry(1.5, 0.06, 0.06), darkTimberMat, -w * 0.5 + 0.32, deckY + 0.46, d * 0.5 + 0.62);

  // 5. Gray curved kawara tile roof with deep overhanging eaves
  const roofCenterY = deckY + wallH + 0.55;
  const roofPitch = 0.46;
  const roofWidth = w + 2.25;
  const slopeLen = 2.95;

  const frontSlope = createCurvedRoofSlopeGeometry(roofWidth, slopeLen, 0.18);
  const backSlope = createCurvedRoofSlopeGeometry(roofWidth, slopeLen, 0.18);
  disposables.push(frontSlope, backSlope);

  const frontRoofMesh = new THREE.Mesh(frontSlope, roofTileMat);
  frontRoofMesh.position.set(-0.08, roofCenterY - 0.14, 1.08);
  frontRoofMesh.rotation.x = roofPitch;
  frontRoofMesh.castShadow = true;
  frontRoofMesh.receiveShadow = true;

  const backRoofMesh = new THREE.Mesh(backSlope, roofTileMat);
  backRoofMesh.position.set(-0.08, roofCenterY - 0.14, -1.08);
  backRoofMesh.rotation.x = -roofPitch;
  backRoofMesh.rotation.y = Math.PI;
  backRoofMesh.castShadow = true;
  backRoofMesh.receiveShadow = true;
  houseRoot.add(frontRoofMesh, backRoofMesh);

  // Lower veranda eaves extension roof (hisashi) on front
  const hisashiGeom = createCurvedRoofSlopeGeometry(w + 1.4, 1.25, 0.06);
  disposables.push(hisashiGeom);
  const hisashiMesh = new THREE.Mesh(hisashiGeom, roofTileMat);
  hisashiMesh.position.set(-0.1, deckY + wallH - 0.08, d * 0.5 + 0.55);
  hisashiMesh.rotation.x = 0.24;
  hisashiMesh.castShadow = true;
  hisashiMesh.receiveShadow = true;
  houseRoot.add(hisashiMesh);

  // Gable triangle infill & ridge beam (mune) with ornamental end caps (onigawara)
  addPart(new THREE.BoxGeometry(roofWidth + 0.18, 0.16, 0.22), roofTileMat, -0.08, roofCenterY + 0.52, 0);
  addPart(new THREE.BoxGeometry(0.16, 0.28, 0.30), roofTileMat, -0.08 - roofWidth * 0.5, roofCenterY + 0.58, 0);
  addPart(new THREE.BoxGeometry(0.16, 0.28, 0.30), roofTileMat, -0.08 + roofWidth * 0.5, roofCenterY + 0.58, 0);

  // Gable end timber/plaster wall triangles
  for (const sideX of [-w * 0.5, w * 0.5]) {
    addPart(new THREE.BoxGeometry(0.12, 0.72, d * 0.72), plasterWallMat, sideX, deckY + wallH + 0.28, 0);
  }

  // Exposed dark timber rafters under deep front eaves
  const rafterGeom = new THREE.BoxGeometry(0.065, 0.075, slopeLen * 0.96);
  disposables.push(rafterGeom);
  const rafterCount = 11;
  const rafterInst = new THREE.InstancedMesh(rafterGeom, darkTimberMat, rafterCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rafterCount; i++) {
    const rx = -0.08 + ((i / (rafterCount - 1)) - 0.5) * (roofWidth - 0.5);
    dummy.position.set(rx, roofCenterY - 0.21, 1.05);
    dummy.rotation.set(roofPitch, 0, 0);
    dummy.updateMatrix();
    rafterInst.setMatrixAt(i, dummy.matrix);
  }
  rafterInst.instanceMatrix.needsUpdate = true;
  rafterInst.computeBoundingSphere();
  houseRoot.add(rafterInst);

  // Subtle warm interior light spilling across the engawa veranda
  const verandaLight = new THREE.PointLight(0xffb45c, 1.4, 7.5, 1.7);
  verandaLight.position.set(-0.2, deckY + 1.15, d * 0.5 + 0.65);
  houseRoot.add(verandaLight);

  return {
    group,
    update: (elapsed: number, timeOfDay: number) => {
      const twilightBoost = Math.max(0.55, Math.min(1.5, (timeOfDay - 14.2) * 0.24 + 0.6));
      const subtleBreath = 1.0 + Math.sin(elapsed * 0.9) * 0.03;
      shojiMat.emissiveIntensity = 1.95 * twilightBoost * subtleBreath;
      verandaLight.intensity = 1.25 * twilightBoost * subtleBreath;
    },
    dispose: () => {
      for (const dItem of disposables) dItem.dispose();
    },
  };
}
