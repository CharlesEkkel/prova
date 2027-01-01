// Sings notes with a plain synthesised voice, and has ffmpeg make an MP3 of it.
import { spawn } from 'node:child_process';
import type { Note } from './midi';

const sampleRate = 32_000;
const tableSize = 2048;
/** How loud each harmonic is: something between an organ and an "ooh". */
const harmonics = [1, 0.45, 0.28, 0.12, 0.06, 0.03];
const waveform = Float32Array.from({ length: tableSize + 1 }, (_, index) =>
  harmonics.reduce(
    (sum, level, n) => sum + level * Math.sin((2 * Math.PI * (n + 1) * index) / tableSize),
    0,
  ),
);

const attackSeconds = 0.05;
const releaseSeconds = 0.12;
const endingSeconds = 1;

/** How long a recording of these notes is. */
export const secondsOf = (voices: readonly (readonly Note[])[]): number =>
  Math.max(...voices.flat().map(({ end }) => end)) + endingSeconds;

/** One voice singing its notes, as samples. */
export const sing = (notes: readonly Note[], seconds: number): Float32Array => {
  const samples = new Float32Array(Math.ceil(seconds * sampleRate));
  for (const { start, end, pitch } of notes) {
    const frequency = 440 * 2 ** ((pitch - 69) / 12);
    const first = Math.round(start * sampleRate);
    const count = Math.round((end - start + releaseSeconds) * sampleRate);
    let phase = 0;
    let step = 0;
    for (let index = 0; index < count && first + index < samples.length; index += 1) {
      const at = index / sampleRate;
      // The vibrato is too slow to need working out for every sample.
      if (index % 64 === 0) {
        const vibrato = 1 + 0.003 * Math.min(1, at) * Math.sin(2 * Math.PI * 5 * at);
        step = (frequency * vibrato * tableSize) / sampleRate;
      }
      phase += step;
      if (phase >= tableSize) phase -= tableSize;
      const level = Math.min(1, at / attackSeconds, (count - index) / sampleRate / releaseSeconds);
      samples[first + index] =
        (samples[first + index] ?? 0) + (waveform[Math.floor(phase)] ?? 0) * level;
    }
  }
  return samples;
};

type Line = { readonly samples: Float32Array; readonly level: number };

/** The voices together, as loud as they go without distorting. */
export const mix = (lines: readonly Line[]): Float32Array<ArrayBuffer> => {
  const mixed = new Float32Array(Math.max(...lines.map(({ samples }) => samples.length)));
  for (const { samples, level } of lines.filter((line) => line.level > 0)) {
    for (let index = 0; index < samples.length; index += 1) {
      mixed[index] = (mixed[index] ?? 0) + (samples[index] ?? 0) * level;
    }
  }
  let loudest = 0;
  for (const sample of mixed) loudest = Math.max(loudest, Math.abs(sample));
  const gain = 0.7 / (loudest || 1);
  for (let index = 0; index < mixed.length; index += 1) mixed[index] = (mixed[index] ?? 0) * gain;
  return mixed;
};

/** An MP3 of these samples, with a little echo so it sounds sung in a room. */
export const mp3Of = (samples: Float32Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> =>
  new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      ...['-v', 'error', '-f', 'f32le', '-ar', sampleRate.toString(), '-ac', '1', '-i', 'pipe:0'],
      ...['-af', 'aecho=0.8:0.7:60|110:0.25|0.15', '-b:a', '64k', '-f', 'mp3', 'pipe:1'],
    ]);
    const made: Buffer[] = [];
    const said: Buffer[] = [];
    ffmpeg.stdout.on('data', (chunk: Buffer) => made.push(chunk));
    ffmpeg.stderr.on('data', (chunk: Buffer) => said.push(chunk));
    ffmpeg.on('error', () => {
      reject(new Error('the Practice Tracks are made with ffmpeg: install it and run this again'));
    });
    ffmpeg.on('close', (code) => {
      if (code === 0) resolve(new Uint8Array(Buffer.concat(made)));
      else reject(new Error(`ffmpeg failed: ${Buffer.concat(said).toString()}`));
    });
    // If ffmpeg stops early, its exit says why.
    ffmpeg.stdin.on('error', () => undefined);
    ffmpeg.stdin.end(Buffer.from(samples.buffer));
  });
