import * as THREE from "three";
import { twoTone } from "./shade";
import { NOINK } from "./ink";
import {
  cedarPlankHD,
  clockFaceTex,
  kawaraRoofHD,
  newspaperTex,
  plazaBrickHD,
  shibuyaSignTex,
  stationWallHD,
  stoneHD,
  trainCarTex,
  rep,
} from "./paint";
import { STATUE_SPOT, TRAIN_Z, WORK_ORIGIN, YARD_GATE, YARD_ORIGIN } from "../story/timeline";

const shadowAll = (root: THREE.Object3D, cast = true, receive = true) => {
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
};

/** 1920s Shibuya Wooden-and-Stone Station + Ticket Gate + Clock Tower with animated hands */
export interface StationRig {
  group: THREE.Group;
  hourPivot: THREE.Group;
  minPivot: THREE.Group;
  lanternMats: THREE.MeshBasicMaterial[];
  gateGlow: THREE.MeshBasicMaterial;
}

export function buildShibuyaStation(): StationRig {
  const g = new THREE.Group();

  const stoneMat = twoTone(
    new THREE.MeshLambertMaterial({ map: rep(stoneHD("shibuyaStone"), 2.5, 1) }),
    1,
  );
  const wallMat = twoTone(
    new THREE.MeshLambertMaterial({ map: stationWallHD() }),
    0.8,
  );
  const cedarMat = twoTone(
    new THREE.MeshLambertMaterial({ map: rep(cedarPlankHD("stationCedar", "#7c4c2f"), 1.5, 1.5) }),
    0.8,
  );
  const darkWoodMat = twoTone(
    new THREE.MeshLambertMaterial({ color: "#4d2f1e" }),
    0.6,
  );
  const roofMat = twoTone(
    new THREE.MeshLambertMaterial({ map: rep(kawaraRoofHD("#424b5d"), 3, 2) }),
    0.7,
    0.95,
  );
  const brassMat = new THREE.MeshStandardMaterial({
    color: "#cfa04e",
    metalness: 0.85,
    roughness: 0.28,
  });

  // Main left and right stone-and-plaster wings flanking the central ticket hall
  for (const sx of [-1, 1]) {
    const wingBase = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.25, 4.4), stoneMat);
    wingBase.position.set(sx * 7.1, 0.625, -11.4);
    g.add(wingBase);

    const wingWall = new THREE.Mesh(new THREE.BoxGeometry(8.3, 4.0, 4.1), wallMat);
    wingWall.position.set(sx * 7.1, 3.25, -11.4);
    g.add(wingWall);

    // Gable pitched kawara roof over wing
    const wingRoof = new THREE.Mesh(new THREE.ConeGeometry(6.4, 2.2, 4), roofMat);
    wingRoof.rotation.y = Math.PI / 4;
    wingRoof.scale.set(1.38, 1, 0.78);
    wingRoof.position.set(sx * 7.1, 6.25, -11.4);
    g.add(wingRoof);
  }

  // Central Ticket Hall Arcade (open gateway to platform!)
  for (const sx of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, 4.9, 2.2), stoneMat);
    pier.position.set(sx * 2.55, 2.45, -10.5);
    g.add(pier);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.8, 10), cedarMat);
    col.position.set(sx * 2.1, 1.9, -9.2);
    g.add(col);
  }

  // Timber header fascia & portico canopy over ticket gate
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.15, 2.5), cedarMat);
  lintel.position.set(0, 4.75, -10.3);
  g.add(lintel);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.32, 3.2), roofMat);
  canopy.position.set(0, 4.45, -9.1);
  canopy.rotation.x = 0.16;
  g.add(canopy);

  // Ticket booths & brass/wood ticket wicket right at GATE_POS (z = -9.2)
  for (const sx of [-1.4, 1.4]) {
    const booth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.08, 1.5), cedarMat);
    booth.position.set(sx, 0.54, -9.2);
    g.add(booth);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 1.6), darkWoodMat);
    topCap.position.set(sx, 1.12, -9.2);
    g.add(topCap);
  }
  const brassRail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.55, 8), brassMat);
  brassRail.rotation.x = Math.PI / 2;
  brassRail.position.set(-0.88, 0.92, -9.2);
  g.add(brassRail);

  // Warm overhead ceiling lantern glow inside the open ticket hall corridor (does not block view to platform & train)
  const gateGlow = new THREE.MeshBasicMaterial({ color: "#ffe7a8", side: THREE.DoubleSide });
  const hallCeilingGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.8), gateGlow);
  hallCeilingGlow.rotation.x = Math.PI / 2;
  hallCeilingGlow.position.set(0, 4.15, -10.3);
  hallCeilingGlow.layers.set(NOINK);
  g.add(hallCeilingGlow);

  // Shibuya Station Kanji Signboard
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.9, 0.14),
    [darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, new THREE.MeshBasicMaterial({ map: shibuyaSignTex() }), darkWoodMat],
  );
  signMesh.position.set(0, 4.95, -8.98);
  g.add(signMesh);

  // Station Clock Tower rising above the portico (positioned at y=5.95 so it frames cleanly above gate)
  const towerBody = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.5, 2.5), wallMat);
  towerBody.position.set(0, 5.95, -10.95);
  g.add(towerBody);

  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(2.38, 1.9, 4), roofMat);
  towerRoof.rotation.y = Math.PI / 4;
  towerRoof.position.set(0, 8.15, -10.95);
  g.add(towerRoof);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.85, 8), brassMat);
  finial.position.set(0, 9.35, -10.95);
  g.add(finial);

  // Clock dial housing + face
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.24, 24), brassMat);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.set(0, 5.95, -9.62);
  g.add(bezel);

  const dial = new THREE.Mesh(
    new THREE.CircleGeometry(0.82, 32),
    new THREE.MeshBasicMaterial({ map: clockFaceTex() }),
  );
  dial.position.set(0, 5.95, -9.49);
  dial.layers.set(NOINK);
  g.add(dial);

  // Animated 3D Clock Hands (pivoted at dial center!)
  const handMat = new THREE.MeshBasicMaterial({ color: "#241726" });
  const hourPivot = new THREE.Group();
  hourPivot.position.set(0, 5.95, -9.46);
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.42, 0.03), handMat);
  hourHand.position.set(0, 0.19, 0);
  hourPivot.add(hourHand);
  g.add(hourPivot);

  const minPivot = new THREE.Group();
  minPivot.position.set(0, 5.95, -9.44);
  const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.64, 0.03), handMat);
  minHand.position.set(0, 0.29, 0);
  minPivot.add(minHand);
  const capDot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 12), brassMat);
  capDot.rotation.x = Math.PI / 2;
  minPivot.add(capDot);
  g.add(minPivot);

  // Warm Hanging Gate Lanterns
  const lanternMats: THREE.MeshBasicMaterial[] = [];
  for (const sx of [-1.85, 1.85]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), darkWoodMat);
    rod.position.set(sx, 3.85, -8.3);
    g.add(rod);
    const lMat = new THREE.MeshBasicMaterial({ color: "#ffe59a" });
    lanternMats.push(lMat);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), lMat);
    globe.scale.set(1, 1.25, 1);
    globe.position.set(sx, 3.5, -8.3);
    globe.layers.set(NOINK);
    g.add(globe);
  }

  shadowAll(g, true, true);
  return { group: g, hourPivot, minPivot, lanternMats, gateGlow };
}

/** 1920s Commuter Express Train + Platform + Animated Sliding Doors */
export interface ExpressTrainRig {
  train: THREE.Group;
  doorLeft: THREE.Mesh;
  doorRight: THREE.Mesh;
  headlight: THREE.PointLight;
}

export interface TrainRig extends ExpressTrainRig {
  platform: THREE.Group;
}

export function buildPlatform(): THREE.Group {
  const platform = new THREE.Group();
  const stoneMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(stoneHD("platStone"), 6, 1) }), 0.9);
  const cedarMat = twoTone(new THREE.MeshLambertMaterial({ color: "#68422b" }), 0.7);
  const roofMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(kawaraRoofHD("#424b5d"), 8, 1) }), 0.7, 0.95);
  const railMat = new THREE.MeshStandardMaterial({ color: "#5b626c", metalness: 0.75, roughness: 0.35 });

  // Station platform deck behind gate
  const deck = new THREE.Mesh(new THREE.BoxGeometry(56, 0.55, 3.4), stoneMat);
  deck.position.set(0, 0.275, -13.6);
  platform.add(deck);

  // Platform canopy pillars & roof
  for (let x = -20; x <= 20; x += 8) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.1, 8), cedarMat);
    col.position.set(x, 2.35, -13.6);
    platform.add(col);
  }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(46, 0.2, 3.6), roofMat);
  awning.position.set(0, 4.4, -13.8);
  awning.rotation.x = -0.1;
  platform.add(awning);

  // Steel tracks & wooden sleepers
  for (const rz of [TRAIN_Z - 0.72, TRAIN_Z + 0.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(110, 0.1, 0.08), railMat);
    rail.position.set(0, 0.14, rz);
    platform.add(rail);
  }
  for (let x = -48; x <= 48; x += 1.1) {
    const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 2.2), cedarMat);
    sleeper.position.set(x, 0.06, TRAIN_Z);
    platform.add(sleeper);
  }
  shadowAll(platform, true, true);
  return platform;
}

export function buildExpressTrain(): ExpressTrainRig {
  // Express Train (centered so center sliding door aligns with x = 0 when train.x = 0)
  const train = new THREE.Group();
  const bodyMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(trainCarTex(), 2, 1) }), 0.75);
  const trimMat = twoTone(new THREE.MeshLambertMaterial({ color: "#2d4c39" }), 0.6);
  const roofTrainMat = twoTone(new THREE.MeshLambertMaterial({ color: "#3d424a" }), 0.7, 0.9);
  const darkMetal = twoTone(new THREE.MeshPhongMaterial({ color: "#2d3038", specular: "#888888", shininess: 40 }), 0.2);

  // Front locomotive/cab + 2 passenger cars
  const carOffsets = [-11.8, 0, 11.8];
  for (let idx = 0; idx < carOffsets.length; idx++) {
    const cx = carOffsets[idx];
    const car = new THREE.Group();
    car.position.set(cx, 0, TRAIN_Z);

    // Lower underframe & bogie wheels
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.42, 2.45), darkMetal);
    chassis.position.set(0, 0.58, 0);
    car.add(chassis);
    for (const wx of [-3.6, -2.2, 2.2, 3.6]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 2.15, 14), darkMetal);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.42, 0);
      car.add(wheel);
    }

    if (idx === 1) {
      // Hero center carriage with cutout center doorway + animated sliding doors!
      const leftHalf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.55, 2.55), bodyMat);
      leftHalf.position.set(-3.2, 2.05, 0);
      car.add(leftHalf);
      const rightHalf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.55, 2.55), bodyMat);
      rightHalf.position.set(3.2, 2.05, 0);
      car.add(rightHalf);
      const header = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.42, 2.55), trimMat);
      header.position.set(0, 3.12, 0);
      car.add(header);
      // Warm interior doorway glow
      const warmDoor = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 2.15),
        new THREE.MeshBasicMaterial({ color: "#ffe7a8" }),
      );
      warmDoor.position.set(0, 1.92, 0.9);
      warmDoor.layers.set(NOINK);
      car.add(warmDoor);
    } else {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(10.8, 2.55, 2.55), bodyMat);
      hull.position.set(0, 2.05, 0);
      car.add(hull);
    }

    // Clerestory roof
    const carRoof = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.34, 2.75), roofTrainMat);
    carRoof.position.set(0, 3.45, 0);
    car.add(carRoof);
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.25, 1.45), roofTrainMat);
    monitor.position.set(0, 3.72, 0);
    car.add(monitor);

    train.add(car);
  }

  // Animated center sliding doors on hero carriage facing the station plaza (+z)
  const doorMat = twoTone(new THREE.MeshLambertMaterial({ color: "#724328" }), 0.7);
  const doorLeft = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.12, 0.12), doorMat);
  doorLeft.position.set(-0.5, 1.9, TRAIN_Z + 1.24);
  const doorRight = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.12, 0.12), doorMat);
  doorRight.position.set(0.5, 1.9, TRAIN_Z + 1.24);
  train.add(doorLeft, doorRight);

  // Train front brass headlight on right nose (+x = +17.2)
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.3, 14),
    new THREE.MeshBasicMaterial({ color: "#fff3bd" }),
  );
  lamp.rotation.z = Math.PI / 2;
  lamp.position.set(17.25, 2.55, TRAIN_Z);
  lamp.layers.set(NOINK);
  train.add(lamp);

  const headlight = new THREE.PointLight("#ffd68a", 0, 16);
  headlight.position.set(17.8, 2.55, TRAIN_Z);
  train.add(headlight);

  shadowAll(train, true, true);
  return { train, doorLeft, doorRight, headlight };
}

export function buildTrainAndPlatform(): TrainRig {
  const platform = buildPlatform();
  const trainRig = buildExpressTrain();
  return { platform, ...trainRig };
}

/** 1920s Suburban Japanese House & Wooden Yard Gate where Hachiko escapes */
export interface YardRig {
  group: THREE.Group;
  gatePivot: THREE.Group;
}

export function buildSuburbanYard(): YardRig {
  const g = new THREE.Group();
  const wallMat = twoTone(new THREE.MeshLambertMaterial({ color: "#efe3ca" }), 0.9);
  const woodMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(cedarPlankHD("yardWood", "#8c5b38"), 1, 1) }), 0.75);
  const roofMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(kawaraRoofHD("#4b5163"), 2, 2) }), 0.7, 0.9);
  const stoneMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(stoneHD("yardStone"), 1, 1) }), 0.85);
  const shojiMat = new THREE.MeshBasicMaterial({ color: "#fff5de" });

  // House behind yard at YARD_ORIGIN
  const house = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.1, 5.2), wallMat);
  house.position.set(YARD_ORIGIN[0] - 0.6, 1.55, YARD_ORIGIN[2] + 3.8);
  g.add(house);

  // Front shoji sliding veranda doors & timber framing
  const shojiFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.05, 0.14), woodMat);
  shojiFrame.position.set(YARD_ORIGIN[0] - 0.4, 1.38, YARD_ORIGIN[2] + 1.18);
  g.add(shojiFrame);
  for (const dx of [-0.72, 0.72]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 1.8), shojiMat);
    pane.position.set(YARD_ORIGIN[0] - 0.4 + dx, 1.38, YARD_ORIGIN[2] + 1.1);
    pane.rotation.y = Math.PI;
    pane.layers.set(NOINK);
    g.add(pane);
  }
  const eaves = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.18, 1.8), roofMat);
  eaves.position.set(YARD_ORIGIN[0] - 0.6, 2.95, YARD_ORIGIN[2] + 0.85);
  eaves.rotation.x = -0.14;
  g.add(eaves);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.8, 2.1, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.28, 1, 0.95);
  roof.position.set(YARD_ORIGIN[0] - 0.6, 4.1, YARD_ORIGIN[2] + 3.8);
  g.add(roof);

  // Engawa veranda
  const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 1.3), woodMat);
  deck.position.set(YARD_ORIGIN[0] - 0.6, 0.18, YARD_ORIGIN[2] + 0.65);
  g.add(deck);

  // Garden stepping stones leading straight from veranda through the wooden gate
  for (let i = 0; i < 6; i++) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 10), stoneMat);
    stone.scale.set(1.15, 1, 0.85);
    stone.position.set(YARD_GATE[0] + (i % 2 ? 0.12 : -0.12), 0.03, YARD_ORIGIN[2] - 0.45 - i * 1.15);
    g.add(stone);
  }

  // Wooden garden fence left and right of the gate opening
  for (const [fx, fw] of [
    [YARD_GATE[0] - 4.4, 6.4],
    [YARD_GATE[0] + 4.4, 6.4],
  ]) {
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.1, 0.1), woodMat);
    railTop.position.set(fx, 1.05, YARD_GATE[2]);
    const railBot = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.1, 0.1), woodMat);
    railBot.position.set(fx, 0.35, YARD_GATE[2]);
    g.add(railTop, railBot);
    const nSlats = Math.floor(fw / 0.32);
    for (let i = 0; i < nSlats; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.25, 0.07), woodMat);
      slat.position.set(fx - fw / 2 + 0.16 + i * 0.32, 0.64, YARD_GATE[2]);
      g.add(slat);
    }
  }

  // Gate posts framing clean 2.0m doorway
  for (const sx of [-1.14, 1.14]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.52, 0.22), woodMat);
    post.position.set(YARD_GATE[0] + sx, 0.76, YARD_GATE[2]);
    g.add(post);
  }

  // Hinged Wooden Gate Leaf (hinged at left post, swings cleanly OUTWARD -z!)
  const gatePivot = new THREE.Group();
  gatePivot.position.set(YARD_GATE[0] - 1.0, 0, YARD_GATE[2]);
  const crossTop = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.08), woodMat);
  crossTop.position.set(0.98, 1.0, 0);
  const crossBot = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.08), woodMat);
  crossBot.position.set(0.98, 0.35, 0);
  gatePivot.add(crossTop, crossBot);
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.07), woodMat);
    p.position.set(0.16 + i * 0.33, 0.62, 0);
    gatePivot.add(p);
  }
  g.add(gatePivot);

  shadowAll(g, true, true);
  return { group: g, gatePivot };
}

/** 1920s Taisho University Campus Courtyard where Professor Ueno suffers his sudden stroke at work */
export function buildUniversityWork(): THREE.Group {
  const g = new THREE.Group();
  const brickMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(plazaBrickHD(), 4, 2) }), 0.75);
  const stoneMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(stoneHD("univStone"), 3, 1.5) }), 0.9);
  const roofMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(kawaraRoofHD("#3b4354"), 3, 2) }), 0.7);
  const woodMat = twoTone(new THREE.MeshLambertMaterial({ color: "#5e3b25" }), 0.7);
  const winMat = new THREE.MeshBasicMaterial({ color: "#ffdca0" });

  // Courtyard stone paving slab
  const patio = new THREE.Mesh(new THREE.BoxGeometry(22, 0.18, 16), stoneMat);
  patio.position.set(WORK_ORIGIN[0], 0.02, WORK_ORIGIN[2]);
  g.add(patio);

  // Brick university lecture hall facade behind courtyard (z = +4.4)
  const facade = new THREE.Mesh(new THREE.BoxGeometry(13.5, 5.2, 4.2), brickMat);
  facade.position.set(WORK_ORIGIN[0], 2.6, WORK_ORIGIN[2] + 4.4);
  g.add(facade);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 2.4, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.3, 1, 0.72);
  roof.position.set(WORK_ORIGIN[0], 6.4, WORK_ORIGIN[2] + 4.4);
  g.add(roof);

  // Stone portico pillars & sunlit windows facing -z toward camera
  for (const sx of [-2.4, 2.4]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 12), stoneMat);
    col.position.set(WORK_ORIGIN[0] + sx, 2.1, WORK_ORIGIN[2] + 2.1);
    g.add(col);
  }
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.5, 1.2), stoneMat);
  cornice.position.set(WORK_ORIGIN[0], 4.35, WORK_ORIGIN[2] + 2.25);
  g.add(cornice);

  for (const wx of [-4.6, 4.6]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.0), winMat);
    win.position.set(WORK_ORIGIN[0] + wx, 2.6, WORK_ORIGIN[2] + 2.28);
    win.rotation.y = Math.PI;
    win.layers.set(NOINK);
    g.add(win);
  }

  // Wooden campus bench on left side
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.6), woodMat);
  bench.position.set(WORK_ORIGIN[0] - 2.6, 0.52, WORK_ORIGIN[2] + 0.6);
  g.add(bench);

  shadowAll(g, true, true);
  return g;
}

/** Stylized Sakura / Oak Tree (composite Group of trunk + 5 soft painterly canopy spheres) */
export function buildTree(sakura = true, scale = 1, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = twoTone(new THREE.MeshLambertMaterial({ color: "#684632" }), 0.7);
  const leafCol = sakura ? (seed % 2 ? "#f6b7c8" : "#fad0dc") : seed % 2 ? "#599b3d" : "#68ad46";
  const leafMat = twoTone(new THREE.MeshLambertMaterial({ color: leafCol }), 0.85, 0.8);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 2.4, 8), trunkMat);
  trunk.position.set(0, 1.2, 0);
  g.add(trunk);

  const puffs: [number, number, number, number][] = [
    [0, 3.1, 0, 1.35],
    [-0.95, 2.65, 0.35, 0.95],
    [0.92, 2.75, -0.3, 1.0],
    [0.25, 2.7, 0.85, 0.88],
    [-0.35, 3.65, -0.25, 0.92],
  ];
  for (const [x, y, z, r] of puffs) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), leafMat);
    ball.scale.set(1.12, 0.86, 1.08);
    ball.position.set(x, y, z);
    g.add(ball);
  }
  g.scale.setScalar(scale);
  shadowAll(g, true, true);
  return g;
}

/** Bronze Hachiko Statue on Stone Pedestal + Animated Red Velvet Cloth */
export interface StatueRig {
  group: THREE.Group;
  clothMesh: THREE.Mesh;
  clothRestPos: Float32Array;
}

export function buildBronzeStatue(): StatueRig {
  const group = new THREE.Group();
  group.position.set(...STATUE_SPOT);

  const graniteMat = twoTone(new THREE.MeshLambertMaterial({ map: rep(stoneHD("pedestalStone"), 1, 1) }), 0.9);
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: "#9e6835",
    emissive: "#2b1606",
    emissiveIntensity: 0.25,
    metalness: 0.45,
    roughness: 0.36,
  });
  const darkBronzeMat = new THREE.MeshStandardMaterial({
    color: "#2a1b12",
    emissive: "#140b06",
    emissiveIntensity: 0.15,
    metalness: 0.35,
    roughness: 0.45,
  });
  const plaqueGoldMat = new THREE.MeshStandardMaterial({
    color: "#d9aa52",
    metalness: 0.72,
    roughness: 0.28,
  });

  // Pedestal steps (compact so the bronze Akita statue stands proudly visible beside Hachiko)
  const base1 = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), graniteMat);
  base1.position.set(0, 0.07, 0);
  const base2 = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.48, 0.94), graniteMat);
  base2.position.set(0, 0.38, 0);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 1.06), graniteMat);
  cap.position.set(0, 0.67, 0);
  group.add(base1, base2, cap);

  // Bronze inscription plaque on the pedestal front-right
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.04), plaqueGoldMat);
  plaque.position.set(0, 0.38, 0.48);
  group.add(plaque);

  // Sculpted Metallic Bronze Akita Hachiko in clear 3/4 side profile facing Hachiko & the gate
  const dog = new THREE.Group();
  dog.position.set(0, 0.72, 0);
  dog.rotation.y = Math.PI * 0.44;
  dog.scale.setScalar(1.14);

  // Sloped seated torso (broad chest tapering toward planted hindquarters)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.56, 16), bronzeMat);
  torso.rotation.x = 0.62;
  torso.scale.set(0.92, 1, 1.02);
  torso.position.set(0, 0.33, 0.04);
  dog.add(torso);

  // Proud fluffy Akita chest & shoulder ruff
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), bronzeMat);
  chest.scale.set(0.92, 1.15, 0.96);
  chest.position.set(0, 0.45, -0.11);
  dog.add(chest);

  const neckRuff = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.195, 0.2, 14), bronzeMat);
  neckRuff.rotation.x = -0.16;
  neckRuff.position.set(0, 0.62, -0.15);
  dog.add(neckRuff);

  // Collar + hanging round bronze tag
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.024, 10, 20), darkBronzeMat);
  collar.rotation.x = Math.PI / 2 - 0.18;
  collar.position.set(0, 0.61, -0.16);
  dog.add(collar);
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.014, 12), plaqueGoldMat);
  tag.rotation.x = Math.PI / 2;
  tag.position.set(0, 0.55, -0.32);
  dog.add(tag);

  // Broad Akita skull & cheek tufts
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 16), bronzeMat);
  head.scale.set(1.06, 0.95, 1.04);
  head.position.set(0, 0.77, -0.18);
  dog.add(head);

  for (const sx of [-0.125, 0.125]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), bronzeMat);
    cheek.scale.set(1.05, 0.85, 0.9);
    cheek.position.set(sx, 0.74, -0.2);
    dog.add(cheek);
  }

  // Sculpted Akita muzzle bridge + jaw + clear black-bronze nose tip
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.098, 0.22, 14), bronzeMat);
  muzzle.rotation.x = Math.PI / 2 + 0.08;
  muzzle.scale.set(1.08, 1, 0.88);
  muzzle.position.set(0, 0.74, -0.35);
  dog.add(muzzle);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.16), bronzeMat);
  jaw.position.set(0, 0.695, -0.33);
  dog.add(jaw);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), darkBronzeMat);
  nose.scale.set(1.1, 0.85, 1.0);
  nose.position.set(0, 0.75, -0.455);
  dog.add(nose);

  // Expressive sculpted eyes
  for (const sx of [-0.072, 0.072]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), darkBronzeMat);
    eye.position.set(sx, 0.8, -0.315);
    dog.add(eye);
  }

  // Prominent triangular Akita ears: left upright, right characteristically tilted forward/down
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.21, 4), bronzeMat);
  earL.scale.set(1.0, 1.0, 0.42);
  earL.position.set(-0.105, 0.96, -0.15);
  earL.rotation.set(0.24, -0.18, 0.24);
  dog.add(earL);

  const earR = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.19, 4), bronzeMat);
  earR.scale.set(1.0, 1.0, 0.42);
  earR.position.set(0.11, 0.92, -0.17);
  earR.rotation.set(0.55, 0.15, -0.52);
  dog.add(earR);

  // Straight planted front legs & front paws
  for (const sx of [-0.105, 0.105]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.46, 12), bronzeMat);
    leg.rotation.x = -0.08;
    leg.position.set(sx, 0.23, -0.16);
    dog.add(leg);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), bronzeMat);
    paw.scale.set(1.0, 0.6, 1.45);
    paw.position.set(sx, 0.032, -0.21);
    dog.add(paw);
  }

  // Muscular folded seated hind thighs, hocks & hind paws
  for (const sx of [-0.145, 0.145]) {
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), bronzeMat);
    thigh.scale.set(0.75, 1.15, 1.35);
    thigh.position.set(sx, 0.17, 0.14);
    dog.add(thigh);
    const hindPaw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), bronzeMat);
    hindPaw.scale.set(0.95, 0.55, 1.5);
    hindPaw.position.set(sx, 0.028, 0.01);
    dog.add(hindPaw);
  }

  // Thick iconic curled Akita tail arching cleanly over the back hip
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.054, 12, 20, Math.PI * 1.55), bronzeMat);
  tail.rotation.y = Math.PI / 2;
  tail.rotation.z = -0.35;
  tail.position.set(0.02, 0.32, 0.31);
  dog.add(tail);

  group.add(dog);

  // Animated Red Velvet Unveiling Cloth (vertex-deformed bell over the bronze statue)
  const clothGeo = new THREE.CylinderGeometry(0.28, 0.68, 1.28, 28, 16, true);
  clothGeo.translate(0, 1.38, 0);
  const posAttr = clothGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const a = Math.atan2(z, x);
    const fold = 1 + 0.075 * Math.sin(a * 7) * Math.max(0, (1.95 - y) * 0.9);
    posAttr.setXYZ(i, x * fold, y, z * fold);
  }
  clothGeo.computeVertexNormals();
  const clothRestPos = Float32Array.from(posAttr.array as Float32Array);

  const clothMat = new THREE.MeshLambertMaterial({
    color: "#b41f2c",
    emissive: "#2c0609",
    side: THREE.DoubleSide,
  });
  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  group.add(clothMesh);

  shadowAll(group, true, true);
  return { group, clothMesh, clothRestPos };
}

/** Smoothly deform the red velvet cloth off the bronze statue */
export function updateVelvetCloth(rig: StatueRig, drop: number) {
  rig.clothMesh.visible = drop < 0.96;
  if (!rig.clothMesh.visible) return;
  const pos = rig.clothMesh.geometry.attributes.position as THREE.BufferAttribute;
  const rest = rig.clothRestPos;
  const dropY = drop * 1.32;
  const spread = 1 + drop * 0.68;
  for (let i = 0; i < pos.count; i++) {
    const rx = rest[i * 3];
    const ry = rest[i * 3 + 1];
    const rz = rest[i * 3 + 2];
    const normH = Math.max(0, (ry - 0.78) / 1.18);
    const ny = Math.max(0.06, ry - dropY * (0.65 + 0.35 * normH));
    const flare = 1 + (spread - 1) * (1 - normH * 0.45);
    const wave = drop * 0.07 * Math.sin(i * 0.8 + drop * 8);
    pos.setXYZ(i, rx * flare + wave, ny, rz * flare);
  }
  pos.needsUpdate = true;
  rig.clothMesh.geometry.computeVertexNormals();
}

/** Hero Brass Pocket Watch for Shot 6 ("internal clock was more reliable...") */
export function buildPocketWatch(): THREE.Group {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: "#e0b14d", metalness: 0.9, roughness: 0.22 });
  const dial = new THREE.MeshBasicMaterial({ map: clockFaceTex() });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 12, 28), brass);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 24), brass);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.022;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.165, 24), dial);
  face.position.z = 0.005;
  face.layers.set(NOINK);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.11, 0.01), new THREE.MeshBasicMaterial({ color: "#241726" }));
  hand.position.set(0, 0.045, 0.012);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 10), brass);
  crown.position.set(0, 0.21, 0);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 16), brass);
  bow.position.set(0, 0.25, 0);
  g.add(rim, back, face, hand, crown, bow);
  return g;
}

/** Hero Wristwatch for Shot 8 ("dogs don't track time on a wristwatch") */
export function buildWristWatch(): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: "#c8ccd4", metalness: 0.85, roughness: 0.26 });
  const leather = twoTone(new THREE.MeshLambertMaterial({ color: "#583524" }), 0.7);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.62, 0.022), leather);
  const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.036, 20), steel);
  casing.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.072, 20), new THREE.MeshBasicMaterial({ map: clockFaceTex() }));
  face.position.z = 0.021;
  face.layers.set(NOINK);
  g.add(strap, casing, face);
  return g;
}

/** Hero Spinning Newspaper Card for Shot 9 ("Eventually, a newspaper shared his story") */
export function buildNewspaperCard(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(0.76, 1.02, 10, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, 0.035 * Math.sin(x * 4.5) + 0.02 * Math.cos(y * 3.0));
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    map: newspaperTex(),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.layers.set(NOINK);
  return mesh;
}
