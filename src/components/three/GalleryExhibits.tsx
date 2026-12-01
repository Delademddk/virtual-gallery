"use client";

import { useEffect, useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { artifacts, paintings } from "@/src/data/galleryExhibits";

function Artifact({ exhibit }: { exhibit: (typeof artifacts)[number] }) {
  const { scene } = useLoader(
    GLTFLoader,
    `/models/vg_artifacts/${exhibit.file}.glb`,
  );
  const object = useMemo(() => {
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    // Keep broad, low objects within their plinth instead of scaling by height alone.
    const scale = Math.min(
      exhibit.height / size.y,
      1.35 / Math.max(size.x, size.z),
    );
    clone.scale.multiplyScalar(scale);
    clone.position.set(
      -center.x * scale,
      -bounds.min.y * scale,
      -center.z * scale,
    );
    clone.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        if (exhibit.name === "Gye_Nyame") {
          node.material = new THREE.MeshStandardMaterial({
            color: node.name === "board" ? "#e2e0d7" : "#292822",
            roughness: 0.7,
            side: THREE.DoubleSide,
            polygonOffset: node.name !== "board",
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
        }
      }
    });
    return clone;
  }, [scene, exhibit]);
  useEffect(
    () => () => {
      if (exhibit.name !== "Gye_Nyame") return;
      object.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          const materials = Array.isArray(node.material)
            ? node.material
            : [node.material];
          materials.forEach((material) => material.dispose());
        }
      });
    },
    [object, exhibit.name],
  );
  const [x, y, z] = exhibit.position;
  const facing = x <= -14 ? Math.PI / 2 : x >= 13 ? -Math.PI / 2 : 0;
  return (
    <group
      name={exhibit.name}
      position={[x, y, z]}
      rotation={[0, facing, 0]}
      userData={{ exhibitTitle: exhibit.title }}
    >
      <primitive object={object} dispose={null} />
      <mesh position={[0, -y / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, y, 1.5]} />
        <meshStandardMaterial color="#e2e0d7" roughness={0.8} />
      </mesh>
    </group>
  );
}

const mounts: { position: [number, number, number]; rotation: number }[] = [
  ...[-15, -10.5, -5.1, 0.35, 6.05, 11.4].map((x) => ({
    position: [x, 2.7, -7.83] as [number, number, number],
    rotation: 0,
  })),
  ...[-15, -10.5, -5.1, 6.05, 11.4].map((x) => ({
    position: [x, 2.7, 7.83] as [number, number, number],
    rotation: Math.PI,
  })),
  ...[-5, 4.8].map((z) => ({
    position: [17.83, 2.7, z] as [number, number, number],
    rotation: -Math.PI / 2,
  })),
  ...[-1.8, 1.6].map((z) => ({
    position: [4.12, 2.5, z] as [number, number, number],
    rotation: -Math.PI / 2,
  })),
];

function Painting({
  index,
  onSelect,
}: {
  index: number;
  onSelect?: (index: number) => void;
}) {
  const image = useTexture(paintings[index].image);
  const bitmap = image.image as HTMLImageElement;
  const aspect = bitmap.width / bitmap.height;
  const width = Math.min(2.2, 2.35 * aspect);
  const height = width / aspect;
  const mount = mounts[index];
  return (
    <group
      position={mount.position}
      rotation={[0, mount.rotation, 0]}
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
        <boxGeometry args={[width + 0.18, height + 0.18, 0.08]} />
        <meshStandardMaterial color="#24231f" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0, 0.046]}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial map={image} toneMapped={false} />
      </mesh>
    </group>
  );
}

export default function GalleryExhibits({
  onSelect,
}: {
  onSelect?: (index: number) => void;
}) {
  return (
    <>
      {artifacts.map((exhibit) => (
        <Artifact key={exhibit.file} exhibit={exhibit} />
      ))}
      {paintings.map((painting, index) => (
        <Painting key={painting.id} index={index} onSelect={onSelect} />
      ))}
    </>
  );
}
