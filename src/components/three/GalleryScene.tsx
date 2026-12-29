"use client";
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { markGallery, timeGallery } from "@/lib/galleryTiming";
import type { TourStop, TravelRequest } from "./controls/tourStops";
import GalleryEnvironment from "./GalleryEnvironment";
import GalleryExhibits from "./GalleryExhibits";
import { FirstPerson, type NavigationInput } from "./controls/FirstPerson";
import GalleryLighting, {
  FloorFinish,
  prepareImportedLighting,
} from "./lighting/GalleryLighting";
import { applyArtifactFinishes } from "./materials/artifactFinishes";
import { applyColourPools } from "./lighting/colourPools";
import AccentLight from "./lighting/AccentLight";
import { applyMountFinish, removeBoards } from "./materials/mounts";
import {
  GALLERY_LIGHTING,
  detectLightingQuality,
  type LightingQuality,
} from "./lighting/lightingConfig";
import { studies } from "@/src/data/studies";

export const galleryView: [number, number, number] = [2.7, 2.8, 6.6];
export const galleryTarget: [number, number, number] = [-1.5, 2, -3];

function withMeshopt(loader: GLTFLoader) {
  loader.setMeshoptDecoder(MeshoptDecoder);
}

function GalleryModel({
  source,
  quality,
  accent,
}: {
  source: string;
  quality: LightingQuality;
  /** Animated accent prototype: "off", "still" (reduced motion) or "moving". */
  accent: "off" | "still" | "moving";
}) {
  // Meshopt-compressed models (EXT_meshopt_compression) decode with Three's
  // bundled decoder; uncompressed models load exactly as before.
  const { scene } = useLoader(GLTFLoader, source, withMeshopt);
  markGallery("model-parsed");
  const prepared = useMemo(() => timeGallery("materials", () => {
    const clone = scene.clone(true);
    clone.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      // Clone materials so the homepage fade cannot mutate the loader cache.
      const cloneMaterial = (material: THREE.Material) => material.clone();
      node.material = Array.isArray(node.material)
        ? node.material.map(cloneMaterial)
        : cloneMaterial(node.material);
      const materials = Array.isArray(node.material)
        ? node.material
        : [node.material];
      node.castShadow = !materials.some(
        (material) =>
          material instanceof THREE.MeshPhysicalMaterial &&
          material.transmission > 0,
      );
      node.receiveShadow = true;
    });
    // Blender lights and glass, calibrated in lighting/galleryLighting.ts.
    prepareImportedLighting(clone, quality);
    // Wood, clay and metal surface detail (materials/artifactFinishes.ts).
    applyArtifactFinishes(clone);
    // Pedestal paint and coloured pools of light (lighting/colourPools.ts).
    const pools = applyColourPools(clone);
    // Remove two unwanted boards, then finish the painting mounts
    // (materials/mounts.ts). Runs before collision is built from the room.
    removeBoards(clone);
    applyMountFinish(clone);
    return { clone, pools };
  }), [scene, quality]);
  const model = prepared.clone;
  useEffect(
    () => () => {
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const materials = Array.isArray(node.material)
          ? node.material
          : [node.material];
        materials.forEach((material) => material.dispose());
      });
    },
    [model],
  );
  return (
    <>
      <primitive object={model} dispose={null} />
      {accent !== "off" && (
        <AccentLight uniforms={prepared.pools} quality={quality} still={accent === "still"} />
      )}
    </>
  );
}
function FramedStudy({
  index,
  position,
  rotation = [0, 0, 0],
  onSelect,
}: {
  index: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  onSelect?: (index: number) => void;
}) {
  const texture = useTexture(studies[index].image);
  return (
    <group
      position={position}
      rotation={rotation}
      userData={{ studyIndex: index }}
      onClick={
        onSelect
          ? (event) => {
              event.stopPropagation();
              onSelect(index);
            }
          : undefined
      }
    >
      <mesh castShadow>
        <boxGeometry args={[2.15, 2.65, 0.1]} />
        <meshStandardMaterial color="#24231f" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0, 0.065]}>
        <planeGeometry args={[1.97, 2.47]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
export function SceneContents({
  source,
  onSelect,
  intro = false,
  quality = "desktop",
  accent = "off",
}: {
  source: string;
  onSelect?: (index: number) => void;
  intro?: boolean;
  quality?: LightingQuality;
  accent?: "off" | "still" | "moving";
}) {
  return (
    <>
      <GalleryModel source={source} quality={quality} accent={accent} />
      {intro ? (
        <>
          <FramedStudy
            index={0}
            position={[-13, 2.25, -7.92]}
            onSelect={onSelect}
          />
          <FramedStudy
            index={1}
            position={[-0.8, 2.25, -7.92]}
            onSelect={onSelect}
          />
          <FramedStudy
            index={2}
            position={[8, 2.25, -7.92]}
            onSelect={onSelect}
          />
          <FramedStudy
            index={3}
            position={[4.16, 2.25, -0.5]}
            rotation={[0, -Math.PI / 2, 0]}
            onSelect={onSelect}
          />
        </>
      ) : (
        <GalleryExhibits />
      )}
    </>
  );
}
function CameraPath({ progress }: { progress: number }) {
  const { camera } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    target.set(
      galleryView[0] - progress * 1.4,
      galleryView[1] - progress * 0.9,
      galleryView[2] - progress * 2.7,
    );
    camera.position.lerp(target, 1 - Math.exp(-delta * 4));
    camera.lookAt(...galleryTarget);
  });
  return null;
}
export class SceneBoundary extends Component<
  { children: ReactNode; onFailure?: (error: unknown) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onFailure?.(error);
  }
  render() {
    return this.state.failed ? (
      <div className="scene-fallback">
        <p>The 3D preview couldn’t load.</p>
        <button onClick={() => location.reload()}>Try again</button>
        <a href="/#collection">Browse the collection</a>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Loaded({ onReady }: { onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);
  return null;
}
export default function GalleryScene({
  source,
  progress = 0,
  active = true,
  interactive = false,
  onReady,
  onSelect,
  onFailure,
  walking = false,
  input,
  onPause,
  onPointerLockChange,
  onPointerLockError,
  resetKey = 0,
  travel,
  touring,
  onCatalog,
  onArrive,
  onTravelError,
  onPosition,
  onHover,
  onExhibits,
  fov = 65,
  sway = false,
  stableCamera = false,
  onFootstep,
  onActivity,
}: {
  source: string;
  progress?: number;
  active?: boolean;
  interactive?: boolean;
  onReady?: () => void;
  /** Called with an exhibit id from src/data/exhibits.ts. */
  onSelect?: (id: string) => void;
  onHover?: (id: string | null) => void;
  onExhibits?: (ids: string[]) => void;
  onFailure?: (error: unknown) => void;
  walking?: boolean;
  input?: RefObject<NavigationInput>;
  onPause?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onPointerLockError?: () => void;
  resetKey?: number;
  travel?: TravelRequest | null;
  touring?: boolean;
  onCatalog?: (stops: TourStop[]) => void;
  onArrive?: (stopId: string, kind: TravelRequest["kind"]) => void;
  onTravelError?: (message: string) => void;
  onPosition?: (position: [number, number, number]) => void;
  fov?: number;
  sway?: boolean;
  /** Stable camera or reduced motion: no sway, guided moves cut, lighting holds still. */
  stableCamera?: boolean;
  onFootstep?: (strength: number) => void;
  onActivity?: (kind: "move" | "look") => void;
}) {
  const world = useRef<THREE.Group>(null);
  // Chosen once per visit so lights and shaders never change mid-walk.
  const [quality] = useState(detectLightingQuality);
  return (
    <SceneBoundary onFailure={onFailure}>
      <Canvas
        shadows="percentage"
        dpr={GALLERY_LIGHTING.quality[quality].dpr}
        frameloop={active ? "always" : "demand"}
        camera={{ position: galleryView, fov, near: 0.1, far: 80 }}
        gl={{
          antialias: true,
          alpha: false,
          toneMapping: THREE.NeutralToneMapping,
          toneMappingExposure: GALLERY_LIGHTING.exposure,
        }}
        // The canvas is opaque and the panorama always covers it, so clearing
        // to transparent changes nothing on screen; it lets offscreen passes
        // (the contact shadows) start from "no shadow" instead of black.
        onCreated={({ gl }) => gl.setClearAlpha(0)}
        fallback={
          <div>
            <p>AZANIA 3D room preview.</p>
            <a href="/#collection">
              Browse artwork descriptions in the collection
            </a>
          </div>
        }
      >
        <color attach="background" args={["#e6e5df"]} />
        <GalleryEnvironment />
        <GalleryLighting quality={quality} />
        <Suspense fallback={null}>
          <group ref={world}>
            {/* Exhibit selection is handled by FirstPerson (onSelect below). */}
            <SceneContents
              source={source}
              quality={quality}
              accent={interactive ? (stableCamera ? "still" : "moving") : "off"}
            />
          </group>
          {/* Contact shadows and floor accents; outside the room group so
              collision and exhibit picking never see them. */}
          <FloorFinish quality={quality} />
          {interactive && input && onPause ? (
            <FirstPerson
              world={world}
              input={input}
              walking={walking && active}
              onPause={onPause}
              onPointerLockChange={onPointerLockChange}
              onPointerLockError={onPointerLockError}
              onReady={onReady}
              onSelect={active ? onSelect : undefined}
              onHover={onHover}
              onExhibits={onExhibits}
              resetKey={resetKey}
              travel={travel}
              touring={touring}
              onCatalog={onCatalog}
              onArrive={onArrive}
              onTravelError={onTravelError}
              onPosition={onPosition}
              fov={fov}
              sway={sway}
              stableTravel={stableCamera}
              onFootstep={onFootstep}
              onActivity={onActivity}
            />
          ) : (
            <Loaded onReady={onReady} />
          )}
        </Suspense>
        {!interactive && <CameraPath progress={progress} />}
      </Canvas>
    </SceneBoundary>
  );
}
