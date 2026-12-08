"use client";

import { useTexture } from "@react-three/drei";
import { paintings } from "@/src/data/galleryExhibits";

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
      {paintings.map((painting, index) => (
        <Painting key={painting.id} index={index} onSelect={onSelect} />
      ))}
    </>
  );
}
