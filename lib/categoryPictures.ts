// =============================================================
// lib/categoryPictures.ts
// =============================================================
// Which 3D object stands for which category. Categories that are
// not here keep their emoji: a wrong picture is worse than none.
// Object names are the keys of `make` in lib/three/objects.js and
// lib/three/objects-more.js, and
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
  "structural":         "bricks",
  "civil-engineer":     "renovation",
  "locksmith":          "key",
  "pest-control":       "pest",
  "solar-panels":       "solar",
  "ironing":           "ironing",
  "pet-sitting":       "pet",
  "babysitting":       "baby",
  "elderly-care":      "care",
  "tutoring":          "books",
  "appliance-repair":  "washer",
  "windows-frames":    "window",
  "glass-glazing":     "glazing",
  "awnings":           "awning",
  "security-doors":    "safedoor",
  "drywall":           "drywall",
  "flooring":          "flooring",
  "tiles-marble":      "tiles",
  "plastering":        "plastering",
  "carpentry":         "carpentry",
  "railings":          "railing",
  "heating":           "heating",
  "wallpaper":         "wallpaper",
  "alarms-cctv":       "camera",
  "shutters":          "shutter",
  "lash-brow":         "lashes",
  "architect":         "architect",
  "interior-designer": "armchair",
  "smart-home":        "smart",
  "kitchen-bath":      "kitchen",
  "insulation":        "insulation",
  "fireplaces":        "fireplace",
  "elevators":         "elevator",
  "pools":             "pool",
  "fencing":           "fence",
  "excavation":        "digger",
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
