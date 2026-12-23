import { parseTrace, scenarioMap, sectorAt, type Trace } from "@ecodrone/core";
import {
  BufferGeometry,
  Color,
  Fog,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type Mesh,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { headingToRotationY, toScene } from "./coords.js";
import { demoTrace } from "./demo.js";
import { Replay } from "./replay.js";
import { buildAnimal, buildDrone, buildWorld, SKY_COLOR } from "./world.js";

/** Trace player: loads a JSONL trace (or the built-in demo) and plays it back. */

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`missing #${id}`);
  return found;
}

const canvas = element("scene", HTMLCanvasElement);
const info = element("info", HTMLDivElement);
const playButton = element("play", HTMLButtonElement);
const cameraButton = element("camera", HTMLButtonElement);
const timeInput = element("time", HTMLInputElement);
const speedSelect = element("speed", HTMLSelectElement);
const fileInput = element("file", HTMLInputElement);

const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const camera = new PerspectiveCamera(50, 1, 1, 9000);
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI / 2 - 0.02;

interface Stage {
  readonly replay: Replay;
  readonly scene: Scene;
  readonly drone: Group;
  readonly animals: readonly Mesh[];
  /** Outline of the ground covered by each photo, shown once it has been taken. */
  readonly footprints: readonly LineLoop[];
}

let stage = createStage(demoTrace());
let timeMs = 0;
let playing = true;
let following = true;

function createStage(trace: Trace): Stage {
  const replay = new Replay(trace);
  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);
  scene.fog = new Fog(SKY_COLOR, 2500, 8000);
  scene.add(buildWorld(scenarioMap(trace.header.scenario)));
  const drone = buildDrone();
  // Animals are drawn larger than life: this view is a map, not a photo.
  const animals = trace.header.animals.map(({ species }) => buildAnimal(species, 5));
  const trail = new Line(
    new BufferGeometry().setFromPoints(replay.frames.map((f) => toScene(f, f.altitude))),
    new LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.7 }),
  );
  const footprints = replay.photos.map(
    ({ photo }) =>
      new LineLoop(
        new BufferGeometry().setFromPoints(photo.footprint.map((p) => toScene(p, 0.5))),
        new LineBasicMaterial({ color: "#ffe066" }),
      ),
  );
  scene.add(drone, trail, ...animals, ...footprints);
  timeInput.max = String(replay.durationMs);
  return { replay, scene, drone, animals, footprints };
}

function viewDrone(): void {
  const at = stage.drone.position;
  controls.target.copy(at);
  camera.position.copy(at).add(new Vector3(-120, 110, 160));
}

function viewTop(): void {
  controls.target.set(1500, 0, -1000);
  camera.position.set(1500, 2700, -999);
}

function update(): void {
  const { frame, animals, lastEvent } = stage.replay.at(timeMs);
  const before = stage.drone.position.clone();
  stage.drone.position.copy(toScene(frame, frame.altitude));
  stage.drone.rotation.y = headingToRotationY(frame.heading);
  if (following) {
    const moved = stage.drone.position.clone().sub(before);
    camera.position.add(moved);
    controls.target.add(moved);
  }
  animals.forEach(([x, y], i) => stage.animals[i]?.position.copy(toScene({ x, y }, 2)));

  const taken = stage.replay.photos.filter((p) => p.t <= timeMs);
  stage.footprints.forEach((outline, i) => (outline.visible = i < taken.length));
  const lastPhoto = taken.at(-1)?.photo;

  const { scenario, seed } = stage.replay.trace.header;
  info.textContent = [
    `${scenario.id} · seed ${String(seed)}`,
    `${(timeMs / 1000).toFixed(1)} s · ${frame.state}${frame.emergency === "none" ? "" : ` · ${frame.emergency}`}`,
    `sector ${sectorAt(scenarioMap(scenario), frame)?.id ?? "outside"} · altitude ${frame.altitude.toFixed(0)} m`,
    `battery ${frame.energyWh.toFixed(1)} Wh · wind ${Math.hypot(frame.windX, frame.windY).toFixed(1)} m/s`,
    ...(lastPhoto === undefined
      ? []
      : [`${lastPhoto.id}: ${String(lastPhoto.detections.length)} detections`]),
    ...(lastEvent === undefined ? [] : [`event: ${lastEvent.event.type}`]),
  ].join("\n");
  timeInput.value = String(timeMs);
}

function resize(): void {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}

function setPlaying(value: boolean): void {
  playing = value;
  playButton.textContent = playing ? "Pause" : "Play";
}

playButton.addEventListener("click", () => {
  if (!playing && timeMs >= stage.replay.durationMs) timeMs = 0;
  setPlaying(!playing);
});
cameraButton.addEventListener("click", () => {
  following = !following;
  cameraButton.textContent = following ? "Top view" : "Follow drone";
  if (following) viewDrone();
  else viewTop();
});
timeInput.addEventListener("input", () => {
  timeMs = Number(timeInput.value);
});
fileInput.addEventListener("change", () => {
  void loadFile(fileInput.files?.[0]);
});
window.addEventListener("resize", resize);

async function loadFile(file: File | undefined): Promise<void> {
  if (file === undefined) return;
  try {
    stage = createStage(parseTrace(await file.text()));
    timeMs = 0;
    update();
    viewDrone();
    setPlaying(true);
  } catch (error) {
    setPlaying(false);
    info.textContent = `Could not open ${file.name}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

resize();
update();
viewDrone();
let last: number | undefined;
renderer.setAnimationLoop((now) => {
  const elapsed = Math.min(100, now - (last ?? now));
  last = now;
  if (playing) {
    timeMs = Math.min(stage.replay.durationMs, timeMs + elapsed * Number(speedSelect.value));
    if (timeMs >= stage.replay.durationMs) setPlaying(false);
    update();
  } else if (Number(timeInput.value) !== timeMs || document.activeElement === timeInput) {
    update();
  }
  controls.update();
  renderer.render(stage.scene, camera);
});
