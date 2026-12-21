import { expect, it, vi } from "vitest";
import { playSound, unlockSound } from "../sound";

it("resumes suspended browser audio when enabled and skips disabled effects", () => {
  const resume = vi.fn().mockResolvedValue(undefined);
  const frequency = { setValueAtTime: vi.fn() };
  const gain = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
  const oscillator = { frequency, connect: vi.fn().mockReturnValue({ connect: vi.fn() }), start: vi.fn(), stop: vi.fn() };
  const createOscillator = vi.fn().mockReturnValue(oscillator);
  const audio = { state: "suspended", resume, currentTime: 0, createOscillator, createGain: () => ({ gain }), destination: {} };
  const AudioContext = vi.fn(function () { return audio; });
  vi.stubGlobal("window", { AudioContext });
  try {
    unlockSound(false);
    playSound("move", false);
    expect(AudioContext).not.toHaveBeenCalled();
    unlockSound(true);
    expect(resume).toHaveBeenCalled();
    audio.state = "running";
    playSound("move", true);
    expect(createOscillator).toHaveBeenCalledTimes(1);
    expect(oscillator.start).toHaveBeenCalledTimes(1);
    playSound("move", false);
    expect(createOscillator).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
