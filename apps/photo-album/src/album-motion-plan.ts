import type { AlbumTheme } from "./types";

// Each sprite occupies one cell of the four-by-four painted sheet, in reading order.
export const actorNames = [
  "rocket", "butterfly", "fish", "maple", "firefly", "hummingbird", "bee", "apple",
  "book", "satellite", "balloon", "plane", "snow", "notes", "petal", "star",
] as const;
export type ActorName = typeof actorNames[number];

// Native page ambience, painted subject, path, particle effect.
export const families = {
  stars: ["constellation", "rocket", "orbit", "stardust"],
  sky: ["constellation", "satellite", "orbit", "stardust"],
  orchard: ["harvest", "apple", "bob", "leaves"],
  autumn: ["harvest", "maple", "tumble", "leaves"],
  meadow: ["garden", "butterfly", "flutter", "petals"],
  flowers: ["garden", "hummingbird", "hover", "petals"],
  pollen: ["garden", "bee", "hover", "pollen"],
  spores: ["woodland", "firefly", "firefly", "spores"],
  woods: ["woodland", "butterfly", "flutter", "spores"],
  reef: ["memory", "fish", "swim", "bubbles"],
  lab: ["discovery", "satellite", "orbit", "scan"],
  discovery: ["discovery", "star", "turn", "scan"],
  expedition: ["memory", "balloon", "rise", "clouds"],
  flight: ["memory", "plane", "fly", "clouds"],
  music: ["memory", "notes", "waltz", "melody"],
  award: ["memory", "star", "turn", "stardust"],
  winter: ["memory", "snow", "fall", "snowfall"],
  story: ["memory", "book", "bob", "embers"],
  festival: ["memory", "balloon", "rise", "confetti"],
  cheers: ["memory", "star", "turn", "confetti"],
  day: ["memory", "plane", "fly", "confetti"],
  glow: ["memory", "star", "bob", "embers"],
} as const satisfies Record<string, readonly [AlbumTheme, ActorName, string, string]>;

export type AlbumMotion = keyof typeof families;

// Keyed by the original theme plan's stable IDs. Album titles and teachers' text are independent.
export const themeMotions = {
  "100th-day-of-school": "cheers",
  "apple-orchard": "orchard",
  "art-studio": "day",
  "autumn-harvest": "autumn",
  "awards-achievement": "award",
  "back-to-school": "flight",
  "birthday-friendship": "festival",
  "book-fair": "story",
  "botanical-garden-greenhouse": "flowers",
  "butterflies-bugs": "meadow",
  "classic-classroom-memories": "flight",
  "classroom-celebration": "cheers",
  "community-helpers": "award",
  "coral-reef": "reef",
  "cultural-celebration": "festival",
  "dinosaurs-fossils": "glow",
  "discovery": "discovery",
  "end-of-year-memories": "cheers",
  "fall-festival": "autumn",
  "farm-agriculture": "pollen",
  "field-day-sports": "cheers",
  "field-trip-adventure": "expedition",
  "history-heritage": "story",
  "library-reading": "story",
  "memory-gallery": "glow",
  "museum-adventure": "discovery",
  "music-performance": "music",
  "natural-history-museum": "woods",
  "night-sky-constellations": "sky",
  "ocean-aquarium": "reef",
  "park-outdoor-adventure": "woods",
  "plants-pollinators": "pollen",
  "pumpkin-patch": "autumn",
  "safari-adventure": "expedition",
  "school-bus-adventure": "flight",
  "school-carnival": "festival",
  "science-lab": "lab",
  "science-museum": "discovery",
  "space-planetarium": "stars",
  "spirit-week": "cheers",
  "spring-garden": "meadow",
  "stem-makerspace": "lab",
  "summer-send-off": "day",
  "theater-stage": "music",
  "weather-earth-science": "expedition",
  "winter-celebration": "winter",
  "winter-wonderland": "winter",
  "woodland-fungi": "spores",
  "woodland-nature-center": "spores",
  "zoo-wildlife": "woods",
} as const satisfies Record<string, AlbumMotion>;

const assignments: ReadonlyMap<string, AlbumMotion> = new Map(Object.entries(themeMotions));

// Project this only for a complete, ready catalog revision. All future themes
// get motion immediately, without changing the owner's hashed recipe or adding
// a teacher step. A named assignment can replace the gentle default later.
export function motionForTheme(themeId: string): AlbumMotion {
  return assignments.get(themeId) ?? "glow";
}
