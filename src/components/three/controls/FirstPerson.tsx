"use client";
import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { buildCollisionWorld } from "../collision/world";
import { markGallery, timeGallery } from "@/lib/galleryTiming";
import { createRoutePlanner } from "./routes";
import {
  resolveTourStops,
  captureStopThumbnails,
  type TourStop,
  type TravelRequest,
} from "./tourStops";
import {
  exhibitIdOf,
  raycastTargets,
  registerExhibits,
  rememberViewpoint,
  setHighlight,
} from "../exhibitRegistry";

/**
 * Development only: `/gallery?nohover` turns off hover highlights and labels,
 * so screenshots show true materials. Ignored in production builds.
 */
/**
 * Development only: `/gallery?view=x,y,z,lookX,lookY,lookZ` places the camera
 * once the room is ready, for repeatable screenshots. Ignored in production.
 */
const DEV_VIEW: number[] | null = (() => {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined")
    return null;
  const raw = new URLSearchParams(window.location.search).get("view");
  const values = raw?.split(",").map(Number) ?? [];
  return values.length === 6 && values.every(Number.isFinite) ? values : null;
})();

const HOVER_DISABLED =
  process.env.NODE_ENV !== "production" &&
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("nohover");

/** Exhibits further away than this are not hovered or selected. */
const EXHIBIT_REACH = 8;
/** A press that moves further than this (px) is a drag to look, not a click. */
const CLICK_SLOP = 6;

export type NavigationInput = {
  move: { x: number; y: number };
  look: { x: number; y: number };
};

const FINE_POINTER_QUERY = "(pointer: fine)";
const TOUCH_CONTROLS_QUERY = "(hover: none) and (pointer: coarse)";

function prefersPointerLock() {
  return (
    matchMedia(FINE_POINTER_QUERY).matches &&
    !matchMedia(TOUCH_CONTROLS_QUERY).matches
  );
}

export function FirstPerson({
  world,
  input,
  walking,
  dragLookOnly = false,
  onPause,
  onPointerLockChange,
  onPointerLockError,
  onReady,
  onSelect,
  onHover,
  onExhibits,
  resetKey,
  travel,
  touring = false,
  onCatalog,
  onArrive,
  onTravelError,
  onPosition,
}: {
  world: RefObject<THREE.Group | null>;
  input: RefObject<NavigationInput>;
  walking: boolean;
  dragLookOnly?: boolean;
  onPause: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onPointerLockError?: () => void;
  onReady?: () => void;
  onSelect?: (exhibitId: string) => void;
  onHover?: (exhibitId: string | null) => void;
  onExhibits?: (exhibitIds: string[]) => void;
  resetKey: number;
  travel?: TravelRequest | null;
  touring?: boolean;
  onCatalog?: (stops: TourStop[]) => void;
  onArrive?: (stopId: string, kind: TravelRequest["kind"]) => void;
  onTravelError?: (message: string) => void;
  onPosition?: (position: [number, number, number]) => void;
}) {
  const { camera, gl, scene } = useThree();
  const collision = useRef<ReturnType<typeof buildCollisionWorld> | null>(null);
  const planner = useRef<ReturnType<typeof createRoutePlanner> | null>(null);
  const catalog = useRef<TourStop[]>([]);
  const autopilot = useRef<{
    stop: TourStop;
    path: THREE.Vector3[];
    index: number;
    stall: number;
  } | null>(null);
  const reportElapsed = useRef(0);
  const lastPosition = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));
  const desiredLook = useRef(new THREE.Quaternion());
  const lookMatrix = useRef(new THREE.Matrix4());
  const lookEuler = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const keys = useRef(new Set<string>());
  const orientation = useRef({ yaw: 0, pitch: 0 });
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const wasLocked = useRef(false);
  const direction = useRef(new THREE.Vector3());
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef<{ x: number; y: number; time: number } | null>(null);
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  const hovered = useRef<string | null>(null);
  const hoverElapsed = useRef(0);
  const ndc = useRef(new THREE.Vector2());

  /** The exhibit under a screen point (normalised device coordinates), if any. */
  function pickExhibit(point: THREE.Vector2) {
    raycaster.current.setFromCamera(point, camera);
    raycaster.current.far = EXHIBIT_REACH;
    const hit = raycaster.current.intersectObjects(raycastTargets(), false)[0];
    // A wall in front of an exhibit hides it: walls are not exhibits.
    return hit ? exhibitIdOf(hit.object) : null;
  }
  function setHovered(id: string | null) {
    if (id === hovered.current) return;
    hovered.current = id;
    setHighlight(id);
    onHover?.(id);
  }

  useEffect(() => {
    if (!world.current) return;
    const room = world.current;
    collision.current = timeGallery("collision", () => buildCollisionWorld(room));
    const walls = collision.current;
    planner.current = timeGallery("routes", () => createRoutePlanner(walls));
    catalog.current = timeGallery("tour-stops", () => resolveTourStops(room, walls));
    onExhibits?.(timeGallery("exhibits", () => registerExhibits(room)));
    try {
      const stops = catalog.current;
      catalog.current = timeGallery("thumbnails", () =>
        captureStopThumbnails(gl, scene, stops),
      );
    } catch {
      /* Navigation still works when a device cannot capture thumbnails. */
    }
    markGallery("walk-ready");
    onCatalog?.(catalog.current);
    camera.position.copy(collision.current.findSpawn());
    orientation.current = { yaw: 0, pitch: 0 };
    camera.rotation.set(0, 0, 0, "YXZ");
    if (DEV_VIEW) {
      camera.position.set(DEV_VIEW[0], DEV_VIEW[1], DEV_VIEW[2]);
      camera.lookAt(DEV_VIEW[3], DEV_VIEW[4], DEV_VIEW[5]);
      syncOrientation();
    }
    onPosition?.(camera.position.toArray() as [number, number, number]);
    onReady?.();
  }, [camera, world, gl, scene, onCatalog, onPosition, onReady, onExhibits]);

  useEffect(() => {
    if (!collision.current) return;
    autopilot.current = null;
    camera.position.copy(collision.current.findSpawn());
    orientation.current = { yaw: 0, pitch: 0 };
    camera.rotation.set(0, 0, 0, "YXZ");
    if (DEV_VIEW) {
      camera.position.set(DEV_VIEW[0], DEV_VIEW[1], DEV_VIEW[2]);
      camera.lookAt(DEV_VIEW[3], DEV_VIEW[4], DEV_VIEW[5]);
      syncOrientation();
    }
    onPosition?.(camera.position.toArray() as [number, number, number]);
  }, [camera, resetKey, onPosition]);

  function syncOrientation() {
    lookEuler.current.setFromQuaternion(camera.quaternion, "YXZ");
    orientation.current.yaw = lookEuler.current.y;
    orientation.current.pitch = lookEuler.current.x;
  }

  useEffect(() => {
    autopilot.current = null;
    if (!travel || !collision.current || !planner.current) return;
    const stop = catalog.current.find((item) => item.id === travel.stopId);
    if (
      !stop ||
      !collision.current.isClear(new THREE.Vector3(...stop.position))
    ) {
      onTravelError?.(
        "This viewing position is unavailable. Choose another stop.",
      );
      return;
    }
    if (
      travel.kind === "jump" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      camera.position.set(...stop.position);
      camera.lookAt(...stop.target);
      syncOrientation();
      onPosition?.(stop.position);
      onArrive?.(stop.id, travel.kind);
      return;
    }
    const path = planner.current.route(
      camera.position,
      new THREE.Vector3(...stop.position),
    );
    if (!path) {
      onTravelError?.(
        "There isn’t a clear walking route to this stop. You can still visit it from the map.",
      );
      return;
    }
    autopilot.current = { stop, path, index: 0, stall: 0 };
  }, [camera, travel, onArrive, onTravelError, onPosition]);

  useEffect(() => {
    const canvas = gl.domElement;
    canvas.tabIndex = walking ? 0 : -1;
    if (walking) {
      canvas.focus();
      wasLocked.current = document.pointerLockElement === canvas;
    }
    canvas.setAttribute(
      "aria-label",
      "First-person gallery. Use WASD or arrow keys to walk and move the mouse to look. Escape pauses.",
    );
    let pauseRequested = false;
    function clear() {
      keys.current.clear();
      drag.current = null;
      input.current.move.x = input.current.move.y = 0;
      input.current.look.x = input.current.look.y = 0;
    }
    function pause() {
      if (pauseRequested) return;
      pauseRequested = true;
      clear();
      if (document.pointerLockElement === canvas) {
        wasLocked.current = false;
        document.exitPointerLock();
      }
      onPause();
    }
    function keydown(e: KeyboardEvent) {
      if (
        (!walking && !touring) ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.code === "Escape") {
        // Browsers consume Escape to release pointer lock. The resulting
        // pointerlockchange is the authoritative pause signal.
        if (document.pointerLockElement !== canvas) pause();
        return;
      }
      if (!walking) return;
      if (
        (e.code === "Enter" || e.code === "NumpadEnter") &&
        hovered.current &&
        (e.target === canvas || e.target === document.body)
      ) {
        e.preventDefault();
        onSelect?.(hovered.current);
        return;
      }
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
        keys.current.add(e.code);
      }
    }
    function keyup(e: KeyboardEvent) {
      keys.current.delete(e.code);
    }
    function lockChange() {
      const locked = document.pointerLockElement === canvas;
      onPointerLockChange?.(locked);
      if (wasLocked.current && !locked && !pauseRequested) {
        pauseRequested = true;
        clear();
        onPause();
      }
      wasLocked.current = locked;
    }
    function lockError() {
      clear();
      wasLocked.current = false;
      onPointerLockError?.();
    }
    function visibility() {
      if (document.hidden) pause();
    }
    function beginDragLook(e: PointerEvent) {
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    }
    function down(e: PointerEvent) {
      pressedAt.current = { x: e.clientX, y: e.clientY };
      if (!walking || document.pointerLockElement === canvas || e.button !== 0)
        return;
      // A press on an exhibit is a request to open it, not to capture the
      // mouse: let the click that follows open the exhibit view.
      const box = canvas.getBoundingClientRect();
      const underPointer = pickExhibit(
        new THREE.Vector2(
          ((e.clientX - box.left) / box.width) * 2 - 1,
          -((e.clientY - box.top) / box.height) * 2 + 1,
        ),
      );
      if (underPointer && e.pointerType === "mouse") return;
      if (
        !dragLookOnly &&
        e.pointerType === "mouse" &&
        prefersPointerLock() &&
        canvas.requestPointerLock
      ) {
        void canvas.requestPointerLock().catch(() => {
          onPointerLockError?.();
          beginDragLook(e);
        });
        return;
      }
      beginDragLook(e);
    }
    function mouseLook(e: MouseEvent) {
      if (!walking || document.pointerLockElement !== canvas) return;
      input.current.look.x += e.movementX;
      input.current.look.y += e.movementY;
    }
    function trackPointer(e: PointerEvent) {
      if (e.pointerType === "mouse")
        pointer.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    }
    function leave() {
      pointer.current = null;
    }
    function dragLook(e: PointerEvent) {
      if (!walking || document.pointerLockElement === canvas) return;
      if (drag.current?.id !== e.pointerId) return;
      input.current.look.x += e.clientX - drag.current.x;
      input.current.look.y += e.clientY - drag.current.y;
      drag.current.x = e.clientX;
      drag.current.y = e.clientY;
    }
    function up(e: PointerEvent) {
      if (drag.current?.id === e.pointerId) drag.current = null;
    }
    function interact(e: MouseEvent) {
      if (!walking || !onSelect) return;
      const point = new THREE.Vector2(0, 0);
      if (document.pointerLockElement !== canvas) {
        // Ignore the click that ends a drag to look around.
        const start = pressedAt.current;
        if (
          !start ||
          Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_SLOP
        )
          return;
        const box = canvas.getBoundingClientRect();
        point.set(
          ((e.clientX - box.left) / box.width) * 2 - 1,
          -((e.clientY - box.top) / box.height) * 2 + 1,
        );
      }
      const id = pickExhibit(point);
      if (id) onSelect(id);
    }
    if (!walking) {
      clear();
      setHovered(null);
      // Switching to a map or tour deliberately releases the pointer; it must
      // not be mistaken for a visitor pressing Escape to pause the new mode.
      wasLocked.current = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("pointerlockchange", lockChange);
    document.addEventListener("pointerlockerror", lockError);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", dragLook);
    canvas.addEventListener("pointermove", trackPointer);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("click", interact);
    document.addEventListener("mousemove", mouseLook);
    return () => {
      clear();
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("pointerlockchange", lockChange);
      document.removeEventListener("pointerlockerror", lockError);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", dragLook);
      canvas.removeEventListener("pointermove", trackPointer);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("click", interact);
      document.removeEventListener("mousemove", mouseLook);
    };
    // pickExhibit and setHovered only read refs and the stable camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    camera,
    gl,
    walking,
    touring,
    dragLookOnly,
    input,
    onPause,
    onPointerLockChange,
    onPointerLockError,
    onSelect,
  ]);

  useEffect(
    () => () => {
      setHighlight(null);
      if (document.pointerLockElement === gl.domElement)
        document.exitPointerLock();
    },
    [gl],
  );

  useFrame((_, delta) => {
    if (!collision.current) return;
    // Hover: the mouse position while it is over the canvas, otherwise the
    // centre of the view (keyboard walking, touch and mouse lock).
    hoverElapsed.current += delta;
    if (walking && !HOVER_DISABLED && hoverElapsed.current > 0.1) {
      hoverElapsed.current = 0;
      rememberViewpoint(camera.position);
      const recent =
        pointer.current &&
        !drag.current &&
        document.pointerLockElement !== gl.domElement &&
        performance.now() - pointer.current.time < 4000;
      if (recent && pointer.current) {
        const box = gl.domElement.getBoundingClientRect();
        ndc.current.set(
          ((pointer.current.x - box.left) / box.width) * 2 - 1,
          -((pointer.current.y - box.top) / box.height) * 2 + 1,
        );
      } else ndc.current.set(0, 0);
      setHovered(pickExhibit(ndc.current));
    }
    reportElapsed.current += delta;
    if (
      reportElapsed.current > 0.25 &&
      camera.position.distanceToSquared(lastPosition.current) > 0.04
    ) {
      reportElapsed.current = 0;
      lastPosition.current.copy(camera.position);
      onPosition?.(camera.position.toArray() as [number, number, number]);
    }
    const auto = autopilot.current;
    if (auto && touring) {
      const point = auto.path[auto.index];
      const before = camera.position.distanceTo(point);
      const step = Math.min(2.8 * Math.min(delta, 0.05), before);
      direction.current
        .copy(point)
        .sub(camera.position)
        .normalize()
        .multiplyScalar(step);
      collision.current.move(camera.position, direction.current);
      const remaining = camera.position.distanceTo(point);
      if (step > 0 && before - remaining < step * 0.1)
        auto.stall += Math.min(delta, 0.05);
      else auto.stall = 0;
      if (auto.stall > 2) {
        autopilot.current = null;
        onTravelError?.(
          "The route is blocked. Choose a viewing position from the map.",
        );
        return;
      }
      const atLast = auto.index === auto.path.length - 1;
      if (remaining < 0.025 && !atLast) auto.index++;
      const finalDistance = camera.position.distanceTo(
        new THREE.Vector3(...auto.stop.position),
      );
      const aim =
        atLast && finalDistance < 1.2
          ? new THREE.Vector3(...auto.stop.target)
          : auto.path[auto.index].clone().setY(camera.position.y);
      if (aim.distanceToSquared(camera.position) > 1e-6) {
        lookMatrix.current.lookAt(
          camera.position,
          aim,
          THREE.Object3D.DEFAULT_UP,
        );
        desiredLook.current.setFromRotationMatrix(lookMatrix.current);
        camera.quaternion.slerp(
          desiredLook.current,
          1 - Math.exp(-Math.min(delta, 0.05) * 5),
        );
        syncOrientation();
      }
      if (
        atLast &&
        remaining < 0.025 &&
        camera.quaternion.angleTo(desiredLook.current) < 0.015
      ) {
        autopilot.current = null;
        onArrive?.(auto.stop.id, "tour");
      }
      return;
    }
    if (!walking) return;
    const look = input.current.look;
    orientation.current.yaw -= look.x * 0.0025;
    orientation.current.pitch = THREE.MathUtils.clamp(
      orientation.current.pitch - look.y * 0.0025,
      -Math.PI / 2 + 0.08,
      Math.PI / 2 - 0.08,
    );
    look.x = look.y = 0;
    camera.rotation.set(
      orientation.current.pitch,
      orientation.current.yaw,
      0,
      "YXZ",
    );
    const held = keys.current;
    let x =
      Number(held.has("KeyD") || held.has("ArrowRight")) -
      Number(held.has("KeyA") || held.has("ArrowLeft")) +
      input.current.move.x;
    let z =
      Number(held.has("KeyS") || held.has("ArrowDown")) -
      Number(held.has("KeyW") || held.has("ArrowUp")) +
      input.current.move.y;
    const magnitude = Math.hypot(x, z);
    if (magnitude > 1) {
      x /= magnitude;
      z /= magnitude;
    }
    direction.current
      .set(x, 0, z)
      .applyAxisAngle(THREE.Object3D.DEFAULT_UP, orientation.current.yaw)
      .multiplyScalar(2.6 * Math.min(delta, 0.05));
    collision.current.move(camera.position, direction.current);
  });
  return null;
}
