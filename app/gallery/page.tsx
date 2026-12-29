import type { Metadata, Viewport } from "next";
import GalleryPreview from "@/src/components/gallery/GalleryPreview";
export const metadata: Metadata = {
  title: "The gallery — AZANIA",
  description: "Explore the first AZANIA 3D room preview.",
};
// The 3D room fills the whole screen, including behind notches and rounded
// corners; the interface keeps clear of them with env(safe-area-inset-*).
export const viewport: Viewport = {
  viewportFit: "cover",
};
export default function GalleryPage() {
  return <GalleryPreview />;
}
