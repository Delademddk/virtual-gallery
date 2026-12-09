"use client";

import {
  Component,
  useEffect,
  useMemo,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

export type ViewerApi = {
  zoom: (factor: number) => void;
  rotate: (radians: number) => void;
  reset: () => void;
};

const FOV = 35;

class ViewerBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Stage({
  object,
  api,
}: {
  object: THREE.Object3D;
  api: RefObject<ViewerApi | null>;
}) {
  const { camera, invalidate } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  // Centre the exhibit and scale it so its largest side is two units.
  // Pure, so it is safe when React runs it twice in development: it measures
  // and wraps its own copy (geometry and materials stay shared, nothing is
  // re-downloaded) and never moves the object it was given.
  const { pivot, distance, toward } = useMemo(() => {
    const copy = object.clone(true);
    copy.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(copy);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const centred = new THREE.Group();
    centred.position.copy(center).negate();
    centred.add(copy);
    const holder = new THREE.Group();
    holder.add(centred);
    holder.scale.setScalar(2 / Math.max(size.x, size.y, size.z, 1e-3));
    const toward = new THREE.Vector3().fromArray(
      (object.userData.viewDirection as number[] | undefined) ?? [0, 0, 1],
    );
    return {
      pivot: holder,
      toward,
      distance: 1.25 / Math.sin(THREE.MathUtils.degToRad(FOV / 2)),
    };
  }, [object]);

  useEffect(() => {
    // Open from the side the visitor was looking at in the room.
    camera.position
      .copy(toward)
      .multiplyScalar(distance)
      .setY(distance * 0.18);
    camera.lookAt(0, 0, 0);
    const orbit = controls.current;
    if (orbit) {
      orbit.target.set(0, 0, 0);
      orbit.update();
      orbit.saveState();
    }
    invalidate();
    const offset = new THREE.Vector3();
    api.current = {
      zoom(factor) {
        const orbitNow = controls.current;
        if (!orbitNow) return;
        offset.copy(camera.position).sub(orbitNow.target).multiplyScalar(factor);
        const length = THREE.MathUtils.clamp(
          offset.length(),
          distance * 0.45,
          distance * 2.2,
        );
        offset.setLength(length);
        camera.position.copy(orbitNow.target).add(offset);
        orbitNow.update();
        invalidate();
      },
      rotate(radians) {
        const orbitNow = controls.current;
        if (!orbitNow) return;
        offset
          .copy(camera.position)
          .sub(orbitNow.target)
          .applyAxisAngle(THREE.Object3D.DEFAULT_UP, radians);
        camera.position.copy(orbitNow.target).add(offset);
        orbitNow.update();
        invalidate();
      },
      reset() {
        controls.current?.reset();
        invalidate();
      },
    };
    return () => {
      api.current = null;
    };
  }, [api, camera, distance, toward, invalidate]);

  return (
    <>
      <ambientLight intensity={1.1} />
      <hemisphereLight args={["#fffaf0", "#8a8270", 1.1]} />
      <directionalLight position={[3, 5, 4]} intensity={2.4} />
      <directionalLight position={[-4, 2, -3]} intensity={0.9} />
      <primitive object={pivot} dispose={null} />
      <OrbitControls
        ref={controls}
        makeDefault
        enablePan={false}
        enableDamping={false}
        minDistance={distance * 0.45}
        maxDistance={distance * 2.2}
      />
    </>
  );
}

/**
 * Rotate and zoom a copy of an artifact. It renders on demand only, and its
 * gestures stay inside the viewer (touch-action is disabled on its canvas).
 */
export default function ArtifactViewer({
  object,
  api,
  onError,
  label,
}: {
  object: THREE.Object3D;
  api: RefObject<ViewerApi | null>;
  onError: () => void;
  label: string;
}) {
  return (
    <ViewerBoundary onError={onError}>
      <Canvas
        className="exhibit-viewer__canvas"
        frameloop="demand"
        dpr={[1, 1.75]}
        camera={{ fov: FOV, near: 0.05, far: 100 }}
        gl={{ antialias: true, alpha: true }}
        aria-label={label}
        role="img"
        fallback={<p className="exhibit-visual__message">3D view unavailable on this device.</p>}
      >
        <Stage object={object} api={api} />
      </Canvas>
    </ViewerBoundary>
  );
}
