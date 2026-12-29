"use client";

import { Suspense, useEffect, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import RibbonSculpture from "./RibbonSculpture";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { SceneBoundary } from "./GalleryScene";

function Ready({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}

function Choreography({
  progressRef,
  reduced,
}: {
  progressRef: RefObject<number>;
  reduced: boolean;
}) {
  const { camera, size, invalidate } = useThree();
  const sculpture = useRef<THREE.Mesh>(null);
  const elapsed = useRef(0);
  const turn = useRef(0);
  useFrame((_, delta) => {
    elapsed.current = Math.min(
      1,
      elapsed.current + Math.min(delta, 0.05) / 1.1,
    );
    const arrive = reduced ? 1 : 1 - Math.pow(1 - elapsed.current, 3);
    const target = reduced ? 0 : progressRef.current * 0.65;
    turn.current = THREE.MathUtils.damp(
      turn.current,
      target,
      9,
      Math.min(delta, 0.05),
    );
    const mobile = size.width < 600;
    camera.position.set(1.5, 2.2, mobile ? 5.9 : 4.7);
    camera.lookAt(mobile ? 1.5 : 0.6, 2.05, -0.5);
    if (sculpture.current) {
      sculpture.current.rotation.set(
        0.08,
        -0.65 + arrive * 0.45 + turn.current,
        -0.08,
      );
      sculpture.current.scale.setScalar(
        (mobile ? 1.55 : size.width < 1000 ? 1.6 : 1.9) *
          (0.92 + arrive * 0.08),
      );
    }
    if (
      (!reduced && elapsed.current < 1) ||
      Math.abs(turn.current - target) > 0.0005
    )
      invalidate();
  });
  return (
    <>
      <ambientLight intensity={0.13} />
      <spotLight
        position={[2, 5, 3]}
        intensity={60}
        angle={0.55}
        penumbra={1}
        color="#eeeeee"
      />
      <pointLight position={[-2, 2, -2]} intensity={18} color="#bdc9d1" />
      <Environment resolution={128} frames={1}>
        <Lightformer position={[0, 4, 2]} scale={[4, 1, 1]} intensity={4} />
        <Lightformer
          position={[-4, 0, 1]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[1, 5, 1]}
          intensity={3}
        />
        <Lightformer
          position={[4, 1, -2]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[2, 4, 1]}
          intensity={2}
        />
      </Environment>
      <mesh ref={sculpture} position={[1.5, 1.95, -0.5]}>
        <RibbonSculpture />
      </mesh>
    </>
  );
}

export default function IntroScene({
  progressRef,
  invalidateRef,
  active,
  reduced,
  onReady,
  onFailure,
}: {
  progressRef: RefObject<number>;
  invalidateRef: RefObject<(() => void) | null>;
  active: boolean;
  reduced: boolean;
  onReady: () => void;
  onFailure: () => void;
}) {
  useEffect(() => {
    if (active) invalidateRef.current?.();
  }, [active, invalidateRef]);

  return (
    <SceneBoundary onFailure={onFailure}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.25]}
        frameloop={active ? "demand" : "never"}
        camera={{ position: [1.5, 2.2, 4.7], fov: 50, near: 0.1, far: 80 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
          stencil: false,
        }}
        onCreated={(state) => {
          invalidateRef.current = () => state.invalidate();
          state.invalidate();
        }}
        fallback={
          <p>
            AZANIA sculpture and gallery introduction.{" "}
            <a href="#collection">Skip to the collection.</a>
          </p>
        }
      >
        <color attach="background" args={["#080a09"]} />
        <Suspense fallback={null}>
          <Choreography progressRef={progressRef} reduced={reduced} />
          <Ready onReady={onReady} />
        </Suspense>
      </Canvas>
    </SceneBoundary>
  );
}
