// =============================================================
// lib/related-trades.ts
// =============================================================
// Trades that the same person often does. As soon as a professional picks
// one, components/professional/MoreTrades.tsx offers these for one press.
// They are never ticked for them: only the professional knows what they do.
//
// Our own choice of pairs, two or three each, nearest first. A trade with
// no honest pair is not here, and neither are those an admin adds later:
// for them the full list is enough. A pair need not work both ways.
// =============================================================

export const RELATED_TRADES: Record<string, string[]> = {
  // Home
  "house-cleaning":     ["office-cleaning", "ironing"],
  "office-cleaning":    ["house-cleaning"],
  "ironing":            ["house-cleaning"],
  "babysitting":        ["tutoring", "house-cleaning"],
  "elderly-care":       ["house-cleaning", "ironing"],
  "small-moving":       ["moving", "furniture-assembly"],
  "moving":             ["small-moving", "furniture-assembly"],
  "furniture-assembly": ["handyman", "carpentry", "small-moving"],
  "handyman":           ["furniture-assembly", "painter", "shutters"],

  // Water, heat, electricity
  "plumber":            ["drainage", "heating", "boiler-service"],
  "drainage":           ["plumber"],
  "heating":            ["boiler-service", "plumber"],
  "boiler-service":     ["heating", "plumber"],
  "hvac":               ["appliance-repair", "electrician"],
  "electrician":        ["alarms-cctv", "smart-home", "solar-panels"],
  "alarms-cctv":        ["electrician", "smart-home"],
  "smart-home":         ["electrician", "alarms-cctv"],
  "solar-panels":       ["electrician"],

  // Walls and floors
  "painter":            ["wallpaper", "drywall", "plastering"],
  "wallpaper":          ["painter"],
  "drywall":            ["painter", "plastering", "insulation"],
  "plastering":         ["painter", "drywall", "tiles-marble"],
  "tiles-marble":       ["flooring", "plastering", "drywall"],
  "flooring":           ["tiles-marble", "carpentry"],
  "insulation":         ["drywall", "painter", "plastering"],

  // Openings, wood and metal
  "carpentry":          ["flooring", "furniture-assembly", "kitchen-bath"],
  "windows-frames":     ["shutters", "glass-glazing", "awnings"],
  "shutters":           ["windows-frames", "awnings"],
  "glass-glazing":      ["windows-frames"],
  "awnings":            ["shutters", "windows-frames"],
  "security-doors":     ["locksmith", "windows-frames"],
  "locksmith":          ["security-doors"],
  "railings":           ["fencing", "awnings"],
  "fencing":            ["railings"],

  // Large jobs and plans
  "renovation":         ["kitchen-bath", "structural", "insulation"],
  "kitchen-bath":       ["renovation", "carpentry"],
  "structural":         ["renovation", "excavation"],
  "excavation":         ["structural"],
  "architect":          ["interior-designer", "renovation"],
  "interior-designer":  ["renovation", "kitchen-bath"],
  "civil-engineer":     ["renovation", "structural"],

  // Beauty
  "makeup-artist":      ["lash-brow", "hairdresser"],
  "lash-brow":          ["makeup-artist", "nail-tech"],
  "nail-tech":          ["lash-brow"],
  "hairdresser":        ["makeup-artist"],
};
