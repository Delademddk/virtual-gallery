export const ASSET_BASE_URL =
  "https://pub-88143a0f276942df8ffa2728539467a4.r2.dev";

export const ASSETS = {
  gallery: `${ASSET_BASE_URL}/models/gallery/Virtual_Gallery_Final.glb`,
};

// Checked-in gallery export from development, used if the hosted asset fails.
export const LOCAL_ASSETS = {
  gallery: "/models/gallery.glb",
  skybox: "/environments/skybox/rural_asphalt_road_4k.jpg",
  /** Drop the MP3 in public/audio/ (see Lois-Member-8 background music handoff). */
  galleryMusic: "/audio/aexbeats-safe_free-afro-beat-485507.mp3",
};
