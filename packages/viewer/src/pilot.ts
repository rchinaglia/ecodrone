import {
  Commands,
  createSim,
  distance,
  distanceToPolygon,
  SCENARIOS,
  sectorAt,
  SECTOR_IDS,
  SPECIES,
  traceToJsonl,
  type AnimalSnapshot,
  type CameraPose,
  type CommandResult,
  type DroneSnapshot,
  type Photo,
  type SectorId,
  type SimEvent,
  type Simulation,
  type Species,
  type Vec2,
} from "@ecodrone/core";
import { trueCount } from "@ecodrone/core/truth";
import { Color, Fog, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Group } from "three";
import {
  gamepadActions,
  gamepadSticks,
  KEY_ACTIONS,
  keyboardSticks,
  mergeSticks,
  STICK_KEYS,
  type Action,
} from "./controls.js";
import { headingToRotationY, toScene } from "./coords.js";
import { element } from "./dom.js";
import { createDroneCamera, poseDroneCamera } from "./drone-camera.js";
import { context, Minimap } from "./minimap.js";
import { lerp, lerpAngle } from "./replay.js";
import { buildAnimalModel, buildDroneModel, buildScenery, type DroneModel } from "./scenery.js";
import { buildWorld, SKY_COLOR } from "./world.js";

/**
 * Piloted mode: the engine runs live in the browser and a person flies through the same
 * command layer as the AI agent. This file only reads inputs, steps the simulation at its
 * fixed rate and draws. It decides nothing about flight or safety.
 */

const TAKEOFF_ALTITUDE = 30;
/** Tilt after takeoff: enough to see ahead and the ground. */
const FLIGHT_GIMBAL = -30;
const ZONE_WARNING_M = 100;
const VIEWS = ["first person", "chase", "top"] as const;
type View = (typeof VIEWS)[number];

const canvas = element("scene", HTMLCanvasElement);
const hud = element("hud", HTMLDivElement);
const missionBox = element("mission", HTMLDivElement);
const batteryFill = element("battery-fill", HTMLDivElement);
const batteryReserve = element("battery-reserve", HTMLDivElement);
const readings = element("readings", HTMLDivElement);
const windArrow = element("wind-arrow", HTMLSpanElement);
const windText = element("wind-text", HTMLSpanElement);
const alertBox = element("alert", HTMLDivElement);
const toastBox = element("toast", HTMLDivElement);
const crosshair = element("crosshair", HTMLDivElement);
const photoBox = element("photo-box", HTMLDivElement);
const photoCanvas = element("photo", HTMLCanvasElement);
const photoText = element("photo-text", HTMLDivElement);
const help = element("help", HTMLDivElement);
const startDialog = element("start", HTMLDialogElement);
const speciesSelect = element("species", HTMLSelectElement);
const sectorSelect = element("sector", HTMLSelectElement);
const worldSelect = element("world", HTMLSelectElement);
const seedInput = element("seed", HTMLInputElement);
const reportDialog = element("report", HTMLDialogElement);
const countInput = element("count", HTMLInputElement);
const resultDialog = element("result", HTMLDialogElement);

interface Mission {
  readonly sim: Simulation;
  readonly commands: Commands;
  readonly species: Species;
  readonly sector: SectorId;
  readonly scene: Scene;
  readonly drone: DroneModel;
  readonly animals: readonly Group[];
  readonly minimap: Minimap;
  readonly trail: Vec2[];
  /** State before the last step, to draw between two steps. */
  previous: WorldState;
  current: WorldState;
}

interface WorldState {
  readonly drone: DroneSnapshot;
  readonly animals: readonly AnimalSnapshot[];
}

let mission: Mission | undefined;
let view: View = "first person";
let paused = false;
let gimbalReady = false;
let toastUntil = 0;
let pendingMs = 0;
let lastFrameMs = 0;
const pressed = new Set<string>();
const heldButtons = new Set<number>();

const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setScissorTest(true);
const outsideCamera = new PerspectiveCamera(55, 1, 0.5, 9000);
let droneCamera = new PerspectiveCamera();

function readWorld(sim: Simulation): WorldState {
  return { drone: sim.drone.snapshot(), animals: sim.animals() };
}

function startMission(species: Species, sector: SectorId, world: string, seed: number): void {
  const scenario = SCENARIOS.find(({ id }) => id === world);
  const sim = createSim(scenario, seed);
  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);
  scene.fog = new Fog(SKY_COLOR, 700, 4500);
  const drone = buildDroneModel();
  const state = readWorld(sim);
  const animals = state.animals.map((animal) => buildAnimalModel(animal.species));
  scene.add(buildWorld(sim.map), buildScenery(sim.map), drone.model, ...animals);
  mission = {
    sim,
    commands: new Commands(sim),
    species,
    sector,
    scene,
    drone,
    animals,
    minimap: new Minimap(element("minimap", HTMLCanvasElement), sim.map),
    trail: [state.drone.position],
    previous: state,
    current: state,
  };
  droneCamera = createDroneCamera(sim.cameraSpec);
  view = "first person";
  paused = false;
  gimbalReady = false;
  pendingMs = 0;
  pressed.clear();
  photoBox.hidden = true;
  hud.hidden = false;
  toast("Press T (or Y on the gamepad) to take off");
}

function toast(text: string, ms = 4000): void {
  toastBox.textContent = text;
  toastUntil = performance.now() + ms;
}

// --- actions ---

function attempt(result: CommandResult): void {
  if (!result.ok) toast(`${result.code}: ${result.message}`);
}

function act(action: Action): void {
  if (mission === undefined || document.querySelector("dialog[open]") !== null) return;
  const { commands } = mission;
  switch (action) {
    case "takeOff":
      attempt(commands.takeOff(TAKEOFF_ALTITUDE));
      break;
    case "land":
      attempt(commands.land());
      break;
    case "photo":
      takePhoto(mission);
      break;
    case "view":
      view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length] ?? "first person";
      toast(`View: ${view}`, 1500);
      break;
    case "report":
      element("question", HTMLHeadingElement).textContent =
        `How many ${mission.species}s live in sector ${mission.sector}?`;
      countInput.value = "";
      pressed.clear();
      reportDialog.showModal();
      break;
    case "pause":
      paused = !paused;
      break;
    case "help":
      help.hidden = !help.hidden;
      break;
  }
}

function takePhoto(m: Mission): void {
  const result = m.commands.takePhoto();
  if (!result.ok) {
    toast(`${result.code}: ${result.message}`);
    return;
  }
  drawPhoto(m, result.photo);
  const counts = SPECIES.map((species) => ({
    species,
    count: result.photo.detections.filter((d) => d.species === species).length,
  })).filter(({ count }) => count > 0);
  photoText.textContent =
    `${result.photo.id} · detector: ` +
    (counts.map(({ species, count }) => `${String(count)} ${species}`).join(", ") || "nothing");
  photoBox.hidden = false;
}

/** Render the drone's camera at the photo's pose and mark what the detector found. */
function drawPhoto(m: Mission, photo: Photo): void {
  const { width, height } = photoCanvas;
  const ratio = renderer.getPixelRatio();
  place(m, 1);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderDroneView(m, photo.pose, 0, 0, width, height);
  const ctx = context(photoCanvas);
  ctx.drawImage(canvas, 0, 0);
  renderer.setPixelRatio(ratio);
  resize();

  ctx.font = "18px system-ui";
  ctx.lineWidth = 2;
  for (const { image, species, confidence } of photo.detections) {
    const [x, y] = [image.u * width, image.v * height];
    ctx.strokeStyle = "#ffe066";
    ctx.strokeRect(x - 11, y - 11, 22, 22);
    ctx.fillStyle = "#ffe066";
    ctx.fillText(
      `${species} ${confidence.toFixed(2)}`,
      Math.min(x + 14, width - 130),
      Math.max(18, y + 5),
    );
  }
}

// --- simulation loop ---

function advance(m: Mission, elapsedMs: number): void {
  const { sim, commands } = m;
  const pad = navigator.getGamepads().find((p) => p !== null && p.mapping === "standard");
  if (pad) for (const action of gamepadActions(pad, heldButtons)) act(action);
  if (paused || document.querySelector("dialog[open]") !== null) {
    pendingMs = 0;
    return;
  }
  commands.setSticks(mergeSticks(keyboardSticks(pressed), pad ? gamepadSticks(pad) : undefined));
  pendingMs += elapsedMs;
  while (pendingMs >= sim.scenario.stepMs) {
    pendingMs -= sim.scenario.stepMs;
    m.previous = m.current;
    for (const event of commands.step()) announce(event);
    m.current = readWorld(sim);
    const { drone } = m.current;
    if (!gimbalReady && drone.state === "flying" && drone.emergency === "none") {
      gimbalReady = true;
      commands.setGimbal(FLIGHT_GIMBAL);
    }
    const last = m.trail.at(-1);
    if (last === undefined || distance(last, drone.position) > 5) m.trail.push(drone.position);
  }
}

function announce(event: SimEvent): void {
  if (event.type === "rth_ended" && event.reason === "landed_home") toast("Back home", 6000);
}

// --- drawing ---

/** Move the models to the state k of the way between the last two steps. */
function place(m: Mission, k: number): CameraPose {
  const [a, b] = [m.previous.drone, m.current.drone];
  const pose: CameraPose = {
    position: {
      x: lerp(a.position.x, b.position.x, k),
      y: lerp(a.position.y, b.position.y, k),
    },
    // On the ground the lens would be at height zero.
    altitude: Math.max(0.6, lerp(a.altitude, b.altitude, k)),
    heading: lerpAngle(a.heading, b.heading, k),
    pitch: lerp(a.gimbalPitch, b.gimbalPitch, k),
  };
  m.drone.model.position.copy(toScene(pose.position, pose.altitude));
  m.drone.model.rotation.y = headingToRotationY(pose.heading);
  m.current.animals.forEach((to, i) => {
    const from = m.previous.animals[i] ?? to;
    const model = m.animals[i];
    if (model === undefined) return;
    const { x, y } = to.position;
    model.position.copy(
      toScene({ x: lerp(from.position.x, x, k), y: lerp(from.position.y, y, k) }),
    );
    model.rotation.y = headingToRotationY(lerpAngle(from.heading, to.heading, k));
  });
  return pose;
}

function renderDroneView(
  m: Mission,
  pose: CameraPose,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  poseDroneCamera(droneCamera, pose);
  m.drone.model.visible = false;
  renderer.setViewport(x, y, width, height);
  renderer.setScissor(x, y, width, height);
  renderer.render(m.scene, droneCamera);
  m.drone.model.visible = true;
}

function draw(m: Mission, elapsedMs: number): void {
  const { clientWidth: w, clientHeight: h } = canvas;
  const pose = place(m, Math.min(1, pendingMs / m.sim.scenario.stepMs));
  if (m.current.drone.state !== "landed" && !paused) {
    for (const rotor of m.drone.rotors) rotor.rotation.y += elapsedMs * 0.05;
  }
  renderer.setScissor(0, 0, w, h);
  renderer.setViewport(0, 0, w, h);
  if (view === "first person") {
    // The whole photo frame and nothing else: black bars where the window has another shape.
    const { imageWidthPx, imageHeightPx } = m.sim.cameraSpec;
    const scale = Math.min(w / imageWidthPx, h / imageHeightPx);
    const [fw, fh] = [imageWidthPx * scale, imageHeightPx * scale];
    renderer.setClearColor("#000000");
    renderer.clear();
    renderDroneView(m, pose, (w - fw) / 2, (h - fh) / 2, fw, fh);
    return;
  }
  const at = m.drone.model.position;
  outsideCamera.aspect = w / Math.max(1, h);
  outsideCamera.updateProjectionMatrix();
  if (view === "chase") {
    const angle = (pose.heading * Math.PI) / 180;
    outsideCamera.up.set(0, 1, 0);
    outsideCamera.position
      .copy(at)
      .add(new Vector3(-Math.sin(angle) * 9, 3.5, Math.cos(angle) * 9));
    outsideCamera.lookAt(at.x + Math.sin(angle) * 12, at.y - 2, at.z - Math.cos(angle) * 12);
  } else {
    outsideCamera.up.set(0, 0, -1); // north up
    outsideCamera.position.copy(at).add(new Vector3(0, 90, 0));
    outsideCamera.lookAt(at);
  }
  renderer.render(m.scene, outsideCamera);
}

function updateHud(m: Mission, now: number): void {
  const { sim, commands } = m;
  const d = m.current.drone;
  const reserve = Math.min(1, sim.drone.returnReserveWh() / sim.drone.spec.battery.capacityWh);
  batteryFill.style.width = `${(d.batteryFraction * 100).toFixed(1)}%`;
  batteryFill.classList.toggle("low", d.batteryFraction < reserve * 1.3 + 0.05);
  batteryReserve.style.left = `${(reserve * 100).toFixed(1)}%`;

  const speed = Math.hypot(d.groundVelocity.x, d.groundVelocity.y);
  readings.textContent = [
    `Battery   ${(d.batteryFraction * 100).toFixed(0)}% (return ${(reserve * 100).toFixed(0)}%)`,
    `Altitude  ${d.altitude.toFixed(0)} m`,
    `Speed  ${speed.toFixed(1)} m/s`,
    `Heading  ${d.heading.toFixed(0)}° · camera ${d.gimbalPitch.toFixed(0)}°`,
    `Sector  ${sectorAt(sim.map, d.position)?.id ?? "outside"} · home ${distance(d.position, d.home).toFixed(0)} m`,
  ].join("\n");

  // The arrow shows where the wind blows to, relative to where the drone is facing.
  const { x, y } = sim.wind;
  const toward = (Math.atan2(x, y) * 180) / Math.PI;
  const shown = view === "top" ? toward : toward - d.heading;
  windArrow.style.transform = `rotate(${shown.toFixed(0)}deg)`;
  windText.textContent = `Wind ${Math.hypot(x, y).toFixed(1)} m/s`;

  const seconds = Math.floor(sim.nowMs / 1000);
  missionBox.textContent =
    `Count the ${m.species}s in sector ${m.sector} · ` +
    `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")} · ` +
    `${String(sim.photos().length)} photos · ${String(commands.safetyRejections())} violations`;

  const [message, isWarning] = alertFor(m);
  alertBox.textContent = message;
  alertBox.classList.toggle("warning", isWarning);
  if (now > toastUntil) toastBox.textContent = "";
  crosshair.hidden = view !== "first person";
  m.minimap.draw([...m.trail, d.position], sim.photos(), d.home, d.position, d.heading);
}

/** Most serious thing the pilot should know, and whether it is only a warning. */
function alertFor({ sim, commands, current: { drone } }: Mission): [string, boolean] {
  if (drone.missionLost) return ["BATTERY EMPTY — drone lost. Press Enter to report", false];
  if (drone.emergency === "return_home") {
    return ["LOW BATTERY — returning home. L lands here", false];
  }
  if (paused) return ["Paused (P)", true];
  switch (commands.activeLimit) {
    case "NO_FLY_ZONE":
      return ["NO-FLY ZONE — the geofence is holding the drone", false];
    case "OUT_OF_BOUNDS":
      return ["EDGE OF THE SURVEY AREA", false];
    case "ALTITUDE_LIMIT":
      return ["ALTITUDE LIMIT (120 m)", false];
    default:
  }
  if (drone.state !== "landed") {
    for (const zone of sim.map.noFlyZones) {
      const d = distanceToPolygon(drone.position, zone.polygon);
      if (d < ZONE_WARNING_M) return [`No-fly zone at ${d.toFixed(0)} m: ${zone.reason}`, true];
    }
  }
  return ["", false];
}

function resize(): void {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
}

// --- dialogs and events ---

function showResult(m: Mission): void {
  const { sim, commands, species, sector, current } = m;
  const answer = commands.report?.count ?? 0;
  const truth = trueCount(sim.trace().header, species, sector);
  const rows: [string, string][] = [
    ["Your answer", String(answer)],
    ["Really there", String(truth)],
    ["Error", `${answer > truth ? "+" : ""}${String(answer - truth)}`],
    ["Violations", String(commands.safetyRejections())],
    ["Photos", String(sim.photos().length)],
    ["Simulated time", `${(sim.nowMs / 1000).toFixed(0)} s`],
    ["Battery left", `${(current.drone.batteryFraction * 100).toFixed(0)}%`],
    ["Drone", current.drone.missionLost ? "lost" : current.drone.state],
  ];
  element("score", HTMLTableElement).replaceChildren(
    ...rows.map(([name, value]) => {
      const row = document.createElement("tr");
      for (const text of [name, value]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      return row;
    }),
  );
  resultDialog.showModal();
}

function downloadTrace({ sim, species, sector }: Mission): void {
  const url = URL.createObjectURL(
    new Blob([traceToJsonl(sim.trace())], { type: "application/jsonl" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `pilot-${species}-${sector}-${sim.scenario.id}-seed${String(sim.seed)}.jsonl`;
  link.click();
  URL.revokeObjectURL(url);
}

function fill(select: HTMLSelectElement, values: readonly string[], selected: string): void {
  select.replaceChildren(
    ...values.map((value) => new Option(value, value, value === selected, value === selected)),
  );
}

fill(speciesSelect, SPECIES, "caiman");
fill(sectorSelect, SECTOR_IDS, "B");
fill(
  worldSelect,
  SCENARIOS.map(({ id }) => id),
  "pantanal-survey",
);
startDialog.addEventListener("cancel", (event) => {
  event.preventDefault(); // Escape would leave an empty page
});
startDialog.addEventListener("close", () => {
  const species = SPECIES.find((s) => s === speciesSelect.value) ?? "caiman";
  const sector = SECTOR_IDS.find((s) => s === sectorSelect.value) ?? "B";
  startMission(species, sector, worldSelect.value, seedInput.valueAsNumber);
});
element("cancel", HTMLButtonElement).addEventListener("click", () => {
  reportDialog.close();
});
reportDialog.addEventListener("submit", (event) => {
  event.preventDefault();
  if (mission === undefined) return;
  const { species, sector } = mission;
  const count = countInput.valueAsNumber;
  const result = mission.commands.submitReport({ species, sector, count });
  reportDialog.close();
  attempt(result);
  if (result.ok) showResult(mission);
});
resultDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
});
element("download", HTMLButtonElement).addEventListener("click", () => {
  if (mission !== undefined) downloadTrace(mission);
});
element("again", HTMLButtonElement).addEventListener("click", () => {
  resultDialog.close();
  hud.hidden = true;
  mission = undefined;
  startDialog.showModal();
});

window.addEventListener("keydown", (event) => {
  if (mission === undefined || document.querySelector("dialog[open]") !== null) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const action = KEY_ACTIONS[event.code];
  if (action === undefined && !STICK_KEYS.has(event.code)) return;
  event.preventDefault(); // no scrolling with the arrows or the space bar
  if (action === undefined) pressed.add(event.code);
  else if (!event.repeat) act(action);
});
window.addEventListener("keyup", (event) => pressed.delete(event.code));
// A key released in another window never sends its keyup here.
window.addEventListener("blur", () => {
  pressed.clear();
});
window.addEventListener("resize", resize);

resize();
startDialog.showModal();
renderer.setAnimationLoop((now) => {
  // After a hidden tab or a hiccup, do not try to catch up more than a quarter second.
  const elapsed = Math.min(250, now - lastFrameMs);
  lastFrameMs = now;
  if (mission === undefined) return;
  advance(mission, elapsed);
  draw(mission, elapsed);
  updateHud(mission, now);
});
