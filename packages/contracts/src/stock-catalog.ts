export const STOCK_PROVIDERS = [
  {
    id: "openverse",
    name: "Openverse",
    types: ["image", "audio"],
    key: false,
    home: "https://openverse.org/",
  },
  {
    id: "wikimedia",
    name: "Wikimedia Commons",
    types: ["image", "video", "audio"],
    key: false,
    home: "https://commons.wikimedia.org/",
  },
  {
    id: "pixabay",
    name: "Pixabay",
    types: ["image", "video"],
    key: true,
    home: "https://pixabay.com/api/docs/",
  },
  {
    id: "pexels",
    name: "Pexels",
    types: ["image", "video"],
    key: true,
    home: "https://www.pexels.com/api/",
  },
  {
    id: "coverr",
    name: "Coverr",
    types: ["video"],
    key: true,
    home: "https://coverr.co/developers",
  },
  {
    id: "jamendo",
    name: "Jamendo",
    types: ["audio"],
    key: true,
    home: "https://developer.jamendo.com/",
  },
  {
    id: "freesound",
    name: "Freesound",
    types: ["audio"],
    key: true,
    home: "https://freesound.org/apiv2/apply/",
  },
] as const;
export type StockProviderId = (typeof STOCK_PROVIDERS)[number]["id"];
export const STOCK_PROVIDER_IDS = [
  "openverse",
  "wikimedia",
  "pixabay",
  "pexels",
  "coverr",
  "jamendo",
  "freesound",
] as const;
export const STOCK_SOURCE_IDS = ["all", ...STOCK_PROVIDER_IDS] as const;
