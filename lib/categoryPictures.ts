// =============================================================
// lib/categoryPictures.ts
// =============================================================
// Which 3D object stands for which category, and which objects an
// admin can pick for a new one (tab "Κατηγορίες").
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
  "boiler-service":    "boiler",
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

/** The objects in lib/three/objects.js, which the lens can show without loading more */
export const LENS_OBJECTS = [
  "electrician", "plumber", "hairdresser", "painter", "gardener", "cleaning", "makeup",
  "renovation", "hvac", "nails", "handyman", "moving", "pest", "solar", "key",
];

/** What an admin can pick from, with the word that finds it. The names are stored in categories.icon. */
export const PICTURES: Record<string, string> = {
  car: "Αυτοκίνητο", carlift: "Συνεργείο", bodywork: "Φανοποιείο, βαφή", battery: "Μπαταρία", tyre: "Λάστιχο",
  carwash: "Πλύσιμο αυτοκινήτου", motorbike: "Μηχανή", laptop: "Υπολογιστής", photo: "Φωτογραφική", dumbbell: "Γυμναστική",
  handyman: "Σφυρί", toolbox: "Εργαλειοθήκη", plumber: "Βρύση", electrician: "Λάμπα", painter: "Ρολό βαφής", key: "Κλειδί",
  renovation: "Κράνος", bricks: "Τούβλα", digger: "Εκσκαφέας", cone: "Κώνος", moving: "Φορτηγό", cleaning: "Καθαριστικό",
  gardener: "Φυτό", fence: "Φράχτης", pool: "Πισίνα", solar: "Φωτοβολταϊκό", hvac: "Κλιματιστικό", heating: "Θέρμανση", boiler: "Λέβητας",
  fireplace: "Τζάκι", insulation: "Μόνωση", washer: "Πλυντήριο", ironing: "Σίδερο", kitchen: "Κουζίνα", armchair: "Πολυθρόνα",
  carpentry: "Πριόνι", flooring: "Πάτωμα", tiles: "Πλακάκια", plastering: "Σοβάς", drywall: "Γυψοσανίδα", wallpaper: "Ταπετσαρία",
  window: "Παράθυρο", glazing: "Τζάμι", shutter: "Ρολό παραθύρου", awning: "Τέντα", safedoor: "Πόρτα ασφαλείας",
  railing: "Κάγκελο", elevator: "Ανελκυστήρας", camera: "Κάμερα ασφαλείας", smart: "Κινητό", pest: "Έντομο", architect: "Σχέδιο",
  hairdresser: "Ψαλίδι", makeup: "Κραγιόν", nails: "Βερνίκι", lashes: "Βλεφαρίδες", pet: "Ζώο", baby: "Μωρό", care: "Φροντίδα",
  books: "Βιβλία", heart: "Καρδιά", gift: "Δώρο", bag: "Τσάντα", phone: "Τηλέφωνο", clock: "Ρολόι", star: "Αστέρι", home: "Σπίτι",
};
