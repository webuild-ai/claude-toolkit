import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { ffmpeg, addCover } from "../lib/recorder.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rhp-cover-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function clip(name, source, seconds) {
  const file = path.join(dir, name);
  execFileSync(ffmpeg(), ["-y", "-loglevel", "error", "-f", "lavfi", "-i", `${source}:s=270x480:d=${seconds}`,
    "-f", "lavfi", "-i", "anullsrc", "-t", String(seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file]);
  return file;
}

function warnings(fn) {
  const seen = [];
  const original = console.warn;
  console.warn = (m) => seen.push(String(m));
  try { fn(); } finally { console.warn = original; }
  return seen;
}

function hasCover(file) {
  return /attached pic/.test(spawnSync(ffmpeg(), ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr);
}

test("a black title card gets a cover and a dark preview warning", () => {
  const file = clip("black.mp4", "color=c=black", 2);
  const seen = warnings(() => addCover(file));
  assert.ok(hasCover(file));
  assert.equal(seen.length, 1);
  assert.match(seen[0], /very dark/);
});

test("a bright title card gets a cover and no warning", () => {
  const file = clip("bright.mp4", "color=c=0xe0e0ff", 2);
  const seen = warnings(() => addCover(file));
  assert.ok(hasCover(file));
  assert.deepEqual(seen, []);
});

test("the dark warning switches on between average brightness 35 and 60", () => {
  const below = clip("below.mp4", "color=c=0x161616", 2);
  const above = clip("above.mp4", "color=c=0x333333", 2);
  assert.equal(warnings(() => addCover(below)).length, 1);
  assert.deepEqual(warnings(() => addCover(above)), []);
});

test("a clip shorter than the cover offset keeps its video and warns that no cover was embedded", () => {
  const file = clip("short.mp4", "color=c=0xe0e0ff", 0.2);
  const before = fs.readFileSync(file);
  const seen = warnings(() => addCover(file));
  assert.equal(seen.length, 1);
  assert.match(seen[0], /video is written, but its cover image was not embedded/);
  assert.ok(before.equals(fs.readFileSync(file)));
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes("cover")), []);
});

test("a path that is not an mp4 is refused before anything is overwritten", () => {
  assert.throws(() => addCover(path.join(dir, "clip.mov")), /needs an \.mp4 path/);
});
