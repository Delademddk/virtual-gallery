"use client";

import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Environment, useTexture } from "@react-three/drei";
import { EquirectangularReflectionMapping, SRGBColorSpace } from "three";
import { LOCAL_ASSETS } from "@/lib/assets";
import { GALLERY_LIGHTING } from "./lighting/lightingConfig";

// An optional backdrop must not prevent the room and walking controls loading.
class EnvironmentBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Skybox() {
  const source = useTexture(LOCAL_ASSETS.skybox);
  const panorama = useMemo(() => {
    const texture = source.clone();
    // This upload is a regular sRGB JPEG, not an HDR gain-map JPEG.
    texture.colorSpace = SRGBColorSpace;
    texture.mapping = EquirectangularReflectionMapping;
    texture.needsUpdate = true;
    return texture;
  }, [source]);
  useEffect(() => () => panorama.dispose(), [panorama]);

  return (
    <Environment
      map={panorama}
      background
      backgroundIntensity={GALLERY_LIGHTING.environment.backgroundIntensity}
      environmentIntensity={GALLERY_LIGHTING.environment.lightingIntensity}
    />
  );
}

export default function GalleryEnvironment() {
  return (
    <EnvironmentBoundary>
      <Suspense fallback={null}>
        <Skybox />
      </Suspense>
    </EnvironmentBoundary>
  );
}
