// Prepares the exhibit audio guides (first written 17 Dec 2026).
//
// The originals in public/audio/narration/ are never modified.
//
//   node scripts/process-narration.mjs level [id ...]
//     Cleans and levels narrations into public/audio/narration-levelled/: every
//     one, or only the ids given (e.g. maasai-warriors). Level only new or
//     changed recordings, so approved files (and their asset versions) stay put.
//
//   node scripts/process-narration.mjs sample <id> <music-file> <output-folder> [music-start-seconds]
//     Builds a review pair for one narration, e.g. mansa-musa:
//       <id>-narration-only.m4a   cleaned narration, same timing and format as the mix
//       <id>-with-music.m4a       the same narration over a subtle, ducked music bed
//     The two files have the same voice level, so they can be compared fairly.
//
// Processing, kept deliberately light so the speaker's voice is unchanged:
//   - steep high-pass at 80 Hz (removes room rumble at 55-80 Hz; the narrators'
//     voices sit around 175-210 Hz, so they are unaffected)
//   - mild noise reduction (6 dB)
//   - one fixed gain per file to TARGET_LUFS, then a peak limiter at CEILING_DBTP
//     that only catches brief peaks (the share of audio it touches is reported)
//
// Needs ffmpeg and ffprobe on the PATH (not a project dependency):
//   macOS: brew install ffmpeg    Windows: winget install ffmpeg

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

const SOURCE_DIR = "public/audio/narration";
const LEVELLED_DIR = "public/audio/narration-levelled";
const TARGET_LUFS = -18;
const CEILING_DBTP = -1.5;
const CLEAN = "highpass=f=80:poles=2,highpass=f=80:poles=2,afftdn=nr=6:nf=-60:tn=1";

// Music bed, relative to the voice (LU below the narration's loudness).
const BED_BELOW_VOICE = 12; // loudness of the bed on its own, before ducking (LU under the voice)
const LEAD_IN = 1.5; // seconds of music before the voice starts
const TAIL = 3; // seconds after the voice ends, faded out
const FADE_IN = 1.2;

const ffmpegLog = (args) => {
  try {
    execFileSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 64e6 });
  } catch (error) {
    throw new Error(String(error.stderr));
  }
};
// ffmpeg prints analysis to stderr; run it and capture stderr.
function analyse(input, filter) {
  const result = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "$1" -af "$2" -f null - 2>&1`, "sh", input, filter], { encoding: "utf8", maxBuffer: 64e6 });
  return result;
}

function loudness(input, preFilter = "anull") {
  const log = analyse(input, `${preFilter},ebur128=peak=true`);
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const integrated = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const truePeak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  return { integrated, truePeak };
}

function duration(input) {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input], { encoding: "utf8" }).trim());
}

// Share of 10 ms blocks whose peak exceeds the ceiling after gain (what the limiter touches).
function limitedShare(input, gainDb) {
  const log = analyse(input, `${CLEAN},volume=${gainDb}dB,asetnsamples=n=441:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level`);
  const peaks = [...log.matchAll(/Peak_level=(-?[\d.]+|-inf)/g)].map((m) => Number(m[1]));
  const over = peaks.filter((p) => p > CEILING_DBTP - 1).length;
  return peaks.length ? (100 * over) / peaks.length : 0;
}

// The voice chain for one file: clean, fixed gain, gentle peak limiter.
function voiceChain(input) {
  const before = loudness(input, CLEAN);
  const gain = +(TARGET_LUFS - before.integrated).toFixed(2);
  const ceiling = Math.pow(10, (CEILING_DBTP - 1) / 20).toFixed(4);
  const filter = `${CLEAN},volume=${gain}dB,aresample=176400,alimiter=limit=${ceiling}:attack=3:release=60:level=false,aresample=44100`;
  return { filter, gain, before };
}

function level(ids = []) {
  mkdirSync(LEVELLED_DIR, { recursive: true });
  const all = readdirSync(SOURCE_DIR).filter((f) => f.endsWith(".m4a")).sort();
  const missing = ids.filter((id) => !all.includes(`${id}.m4a`));
  if (missing.length) throw new Error(`No original in ${SOURCE_DIR} for: ${missing.join(", ")}`);
  const files = ids.length ? ids.map((id) => `${id}.m4a`) : all;
  console.log(`Target ${TARGET_LUFS} LUFS, ceiling ${CEILING_DBTP} dBTP\n`);
  console.log("file".padEnd(30) + "before    gain     after    peak     limiter touches");
  for (const file of files) {
    const input = join(SOURCE_DIR, file);
    const output = join(LEVELLED_DIR, file);
    const { filter, gain, before } = voiceChain(input);
    const share = limitedShare(input, gain);
    ffmpegLog(["-y", "-i", input, "-af", filter, "-ac", "1", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", output]);
    const after = loudness(output);
    console.log(
      basename(file, ".m4a").padEnd(30) +
        `${before.integrated.toFixed(1)}`.padEnd(10) +
        `${gain > 0 ? "+" : ""}${gain.toFixed(1)} dB`.padEnd(9) +
        `${after.integrated.toFixed(1)}`.padEnd(9) +
        `${after.truePeak.toFixed(1)}`.padEnd(9) +
        `${share.toFixed(2)}% of the time`,
    );
  }
}

function sample(id, music, outDir, musicStart = "0") {
  if (!id || !music || !outDir) throw new Error("usage: sample <id> <music-file> <output-folder>");
  mkdirSync(outDir, { recursive: true });
  const input = join(SOURCE_DIR, `${id}.m4a`);
  const { filter } = voiceChain(input);
  const total = +(duration(input) + LEAD_IN + TAIL).toFixed(2);
  const fadeOut = +(total - TAIL).toFixed(2);
  const lead = Math.round(LEAD_IN * 1000);

  // Bring the music to a known loudness first, so any track sits at the same depth.
  // Measured from the chosen start point, so a slow fade-in at the top of a track doesn't skew it.
  const musicLevel = loudness(music, `atrim=start=${Number(musicStart)},asetpts=PTS-STARTPTS`);
  const bedGain = +(TARGET_LUFS - BED_BELOW_VOICE - musicLevel.integrated).toFixed(2);
  const voice = `[0:a]${filter},adelay=${lead}:all=1,apad=whole_dur=${total},atrim=0:${total},pan=stereo|c0=c0|c1=c0`;
  const encode = ["-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-movflags", "+faststart"];
  const scratch = mkdtempSync(join(tmpdir(), "narration-"));
  const stem = join(scratch, "music-bed-only.wav"); // only used to measure the balance

  ffmpegLog(["-y", "-i", input, "-filter_complex", `${voice}[v]`, "-map", "[v]", ...encode, join(outDir, `${id}-narration-only.m4a`)]);
  ffmpegLog([
    "-y", "-i", input, "-i", music, "-filter_complex",
    `${voice},asplit=2[v][key];` +
      // Bed: gentle EQ to leave room for the voice, calibrated level, short fades.
      `[1:a]atrim=start=${Number(musicStart)},asetpts=PTS-STARTPTS,aresample=44100,aformat=channel_layouts=stereo,atrim=0:${total},highpass=f=120,equalizer=f=2500:t=q:w=1:g=-4,volume=${bedGain}dB,` +
      `afade=t=in:d=${FADE_IN},afade=t=out:st=${fadeOut}:d=${TAIL}[bed];` +
      // Duck the bed further while the narrator speaks.
      `[bed][key]sidechaincompress=threshold=0.02:ratio=2.5:attack=80:release=900:makeup=1,asplit=2[duck][stem];` +
      `[v][duck]amix=inputs=2:normalize=0,alimiter=limit=${Math.pow(10, (CEILING_DBTP - 1) / 20).toFixed(4)}:level=false[out]`,
    "-map", "[out]", ...encode, join(outDir, `${id}-with-music.m4a`),
    "-map", "[stem]", "-c:a", "pcm_s16le", stem,
  ]);

  // Report the balance: voice level over the bed while speaking, and the bed in pauses.
  const rms = (file, pre = "anull") =>
    [...analyse(file, `${pre},asetnsamples=n=22050:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`).matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === "-inf" ? -120 : Number(m[1])));
  const voiceRms = rms(join(outDir, `${id}-narration-only.m4a`));
  const bedRms = rms(stem);
  rmSync(scratch, { recursive: true, force: true });
  const n = Math.min(voiceRms.length, bedRms.length);
  const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const talking = [], pauseBed = [];
  for (let i = 0; i < n; i++) {
    if (voiceRms[i] > -30) talking.push(voiceRms[i] - bedRms[i]);
    else if (i * 0.5 > LEAD_IN && i * 0.5 < total - TAIL) pauseBed.push(bedRms[i]);
  }
  const speakingLevel = median(voiceRms.filter((v) => v > -30));
  const a = loudness(join(outDir, `${id}-narration-only.m4a`));
  const b = loudness(join(outDir, `${id}-with-music.m4a`));
  console.log(`music input ${musicLevel.integrated} LUFS -> gain ${bedGain} dB (bed ${BED_BELOW_VOICE} LU under the voice before ducking)`);
  console.log(`narration-only ${a.integrated} LUFS / ${a.truePeak} dBTP;  with music ${b.integrated} LUFS / ${b.truePeak} dBTP`);
  console.log(`voice above music while speaking: median ${median(talking).toFixed(0)} dB, closest ${Math.min(...talking).toFixed(0)} dB`);
  if (pauseBed.length) console.log(`music in pauses: median ${(speakingLevel - median(pauseBed)).toFixed(0)} dB below the speaking level`);
  console.log(`lead-in ${LEAD_IN} s, fade-out ${TAIL} s, total ${total} s`);
}

const [command, ...args] = process.argv.slice(2);
if (command === "level") level(args);
else if (command === "sample") sample(...args);
else {
  console.log("usage: node scripts/process-narration.mjs level [id ...] | sample <id> <music-file> <output-folder> [music-start-seconds]");
  process.exitCode = 1;
}
