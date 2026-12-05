import rawTimestamps from "../../trimmed_Generated Audio December 05, 2026 - 10_53AM_json.json";

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
  confidence: number;
  punctuated_word: string;
}

export interface TimestampData {
  transcript: string;
  duration: number;
  words: WordTimestamp[];
}

export const TIMESTAMPS = rawTimestamps as TimestampData;

/** Exact measured duration of trimmed_Generated Audio December 05, 2026 - 10_53AM.mp3 */
export const AUDIO_DURATION = 82.486;
export const FPS = 30;
export const TOTAL_FRAMES = Math.ceil(AUDIO_DURATION * FPS);

/** Key audio-locked cues directly anchored to word timestamps in the Deepgram JSON */
export const CUES = {
  CLOCK_STRIKE_1: 1.28,       // "three" (1.28..1.92)
  FLASH_TO_1924: 6.88,        // "In 1924" (6.88..8.24)
  PUPPY_REVEAL: 10.40,        // "golden puppy named Hachiko" (10.40..12.48)
  MORNING_WALK: 12.48,        // "Each morning" (12.48..14.96)
  TICKET_GATE: 14.56,         // "gate" (14.56..14.96)
  AFTERNOON_TRAIN: 16.115,    // "afternoon train" (16.115..17.155)
  SPRING_DAY: 17.155,         // "Then one spring day" (17.155..18.835)
  GOLDEN_STROKE: 19.155,      // "the professor suffered a sudden stroke" (19.155..22.755)
  STROKE_HIT: 20.675,         // "stroke" (20.675..20.995)
  MOVED_YARD: 22.755,         // "Relatives moved Hachiko across town" (22.755..25.155)
  YARD_ESCAPE: 25.315,        // "yet he escaped" (25.315..26.275)
  PLAZA_SLIDE: 27.45,         // "straight back to the station" (27.075..28.355)
  VIGIL_THREE: 29.02,         // "He still showed up at 03:00" (29.02..33.90)
  CLOCK_STRIKE_2: 30.14,      // "03:00" (30.14..30.70)
  WORKER_SHOO: 33.90,         // "Station workers tried chasing him away" (33.90..38.46)
  SHOO_BURST: 34.86,          // "chasing him away" (34.86..35.98)
  COMMUTER_WATCH: 39.02,      // "Soon, commuters realized..." (39.02..44.78)
  TIMETABLE_TRAIN: 43.34,     // "actual train timetable" (43.34..44.78)
  SUMMER_HEAT: 44.835,        // "through summer heat" (44.835..46.035)
  WINTER_SNOW: 46.115,        // "and winter snow" (46.115..47.395)
  NINE_YEARS: 47.715,         // "He sat on those same bricks for nine years" (47.715..50.755)
  TWILIGHT_START: 50.755,     // "You see, dogs don't track time on a wristwatch." (50.755..53.555)
  WRISTWATCH_CUE: 52.675,     // "wristwatch" (52.675..53.555)
  SCENT_TRAILS: 53.555,       // "Hachiko measured the day by fading street smells" (53.555..56.595)
  EXPRESS_RUMBLE: 56.675,     // "and the rumble of the afternoon express." (56.675..58.915)
  RUMBLE_KICK: 56.995,        // "rumble" (56.995..57.395)
  SLIDING_DOOR: 59.395,       // "To him, every sliding door meant..." (59.395..64.36)
  DOOR_OPEN: 60.68,           // "sliding door" (60.68..61.32)
  NEWSPAPER_DAY: 64.36,       // "Eventually, a newspaper shared his story" (64.36..66.76)
  NEWSPAPER_SPIN: 65.24,      // "newspaper" (65.24..65.72)
  STRANGERS_TREATS: 67.08,    // "and strangers traveled across Japan just to bring him treats" (67.08..70.28)
  STATUE_FUNDED: 70.44,       // "The very commuters who once shooed him away funded a bronze statue..." (70.44..75.93)
  BRONZE_MENTION: 73.61,      // "bronze statue" (73.61..74.57)
  UNVEILING_START: 75.93,     // "Hachiko attended his own unveiling" (75.93..78.01)
  CLOTH_DROP_START: 76.70,    // "own unveiling" drop begins
  CLOTH_DROP_END: 77.95,      // cloth settles on ground
  FINALE_HOLD: 78.01,         // "then sat beside that statue for another year, still watching the gate."
  END_GATE: 82.251,
} as const;

export interface ChapterMarker {
  id: number;
  label: string;
  time: number;
}

export const CHAPTERS: ChapterMarker[] = [
  { id: 1, label: "3:00 PM Hook", time: 0 },
  { id: 2, label: "1924 Adoption", time: 6.88 },
  { id: 3, label: "Golden Tragedy", time: 17.16 },
  { id: 4, label: "Yard Escape", time: 22.76 },
  { id: 5, label: "Station Shoo", time: 29.02 },
  { id: 6, label: "Pocket Watch", time: 39.02 },
  { id: 7, label: "Summer & Snow", time: 44.84 },
  { id: 8, label: "Twilight Scents", time: 50.76 },
  { id: 9, label: "Newspaper & Treats", time: 64.36 },
  { id: 10, label: "Statue Unveiling", time: 70.44 },
  { id: 11, label: "Beside the Gate", time: 78.01 },
];

export function activeWordAt(t: number): WordTimestamp | null {
  const words = TIMESTAMPS.words;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (t >= w.start && t <= w.end + 0.08) return w;
  }
  return null;
}

export function activeSentenceAt(t: number): string {
  const sentences: { start: number; end: number; text: string }[] = [
    { start: 0, end: 6.88, text: "Every afternoon at three, a dog walked to a Tokyo station for a man who never returned." },
    { start: 6.88, end: 12.48, text: "In 1924, a Tokyo professor adopted a golden puppy named Hachiko." },
    { start: 12.48, end: 17.155, text: "Each morning, Hachiko walked him to the gate and waited for his afternoon train." },
    { start: 17.155, end: 22.755, text: "Then one spring day, the professor suffered a sudden stroke at work and died." },
    { start: 22.755, end: 28.6, text: "Relatives moved Hachiko across town, yet he escaped and trotted straight back to the station." },
    { start: 28.6, end: 33.9, text: "He still showed up at 03:00 the next day, watching every passenger exit." },
    { start: 33.9, end: 38.8, text: "Station workers tried chasing him away, convinced a stray mutt couldn't read a schedule." },
    { start: 38.8, end: 47.5, text: "Soon, commuters realized his internal clock was more reliable than the actual train timetable through summer heat and winter snow." },
    { start: 47.5, end: 50.755, text: "He sat on those same bricks for nine years." },
    { start: 50.755, end: 53.555, text: "You see, dogs don't track time on a wristwatch." },
    { start: 53.555, end: 59.1, text: "Hachiko measured the day by fading street smells and the rumble of the afternoon express." },
    { start: 59.1, end: 64.36, text: "To him, every sliding door meant his best friend might finally step outside." },
    { start: 64.36, end: 70.35, text: "Eventually, a newspaper shared his story, and strangers traveled across Japan just to bring him treats." },
    { start: 70.35, end: 75.93, text: "The very commuters who once shooed him away funded a bronze statue right in his spot." },
    { start: 75.93, end: 82.49, text: "Hachiko attended his own unveiling, then sat beside that statue for another year, still watching the gate." },
  ];
  for (const s of sentences) {
    if (t >= s.start && t < s.end) return s.text;
  }
  return sentences[sentences.length - 1].text;
}
