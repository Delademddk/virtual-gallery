// Previews rendered from the actual gallery artifact models.
export const studies = [
  {
    "id": "golden-stool",
    "title": "Golden stool",
    "category": "Stool",
    "image": "/images/artifacts/golden-stool.jpg",
    "description": "Golden stool, rendered from the artifact model displayed in the AZANIA gallery. Explore the gallery to see the object in its exhibition setting."
  },
  {
    "id": "kora",
    "title": "Kora",
    "category": "Musical instrument",
    "image": "/images/artifacts/kora.jpg",
    "description": "Kora, rendered from the artifact model displayed in the AZANIA gallery. Explore the gallery to see the object in its exhibition setting."
  },
  {
    "id": "akuaba",
    "title": "Akuaba doll",
    "category": "Figure",
    "image": "/images/artifacts/akuaba.jpg",
    "description": "Akuaba doll, rendered from the artifact model displayed in the AZANIA gallery. Explore the gallery to see the object in its exhibition setting."
  },
  {
    "id": "gye-nyame",
    "title": "Gye Nyame",
    "category": "Symbol",
    "image": "/images/artifacts/gye-nyame.jpg",
    "description": "Gye Nyame, rendered from the artifact model displayed in the AZANIA gallery. Explore the gallery to see the object in its exhibition setting."
  }
] as const;
export type Study = (typeof studies)[number];
