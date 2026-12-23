// =============================================================
// lib/categoryPictures.ts
// =============================================================
// Which 3D object stands for which category. Categories that are
// not here keep their emoji: a wrong picture is worse than none.
// Object names are the keys of `make` in lib/three/objects.js, and
// each has a ready picture in public/img/objects/.
// =============================================================

export const CATEGORY_PICTURE: Record<string, string> = {
  "plumber":            "plumber",
  "drainage":           "plumber",
  "electrician":        "electrician",
  "house-cleaning":     "cleaning",
  "office-cleaning":    "cleaning",
  "painter":            "painter",
  "gardening":          "gardener",
  "hvac":               "hvac",
  "nail-tech":          "nails",
  "makeup-artist":      "makeup",
  "hairdresser":        "hairdresser",
  "handyman":           "handyman",
  "furniture-assembly": "handyman",
  "moving":             "moving",
  "small-moving":       "moving",
  "renovation":         "renovation",
  "structural":         "renovation",
  "civil-engineer":     "renovation",
  "locksmith":          "key",
  "pest-control":       "pest",
  "solar-panels":       "solar",
};

/**
 * What turns around the lens on the homepage. The house comes first and
 * means "all services"; the rest are popular trades. Seven in all, so that
 * two of them stand on either side of the handle and none on top of it.
 */
export const LENS_RING: { categoryId: string; object: string }[] = [
  { categoryId: "",               object: "home" },
  { categoryId: "electrician",    object: "electrician" },
  { categoryId: "plumber",        object: "plumber" },
  { categoryId: "hairdresser",    object: "hairdresser" },
  { categoryId: "painter",        object: "painter" },
  { categoryId: "gardening",      object: "gardener" },
  { categoryId: "house-cleaning", object: "cleaning" },
];
