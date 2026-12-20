import { useState } from "react";

const PRESETS = [0, 10, 30, 60, 120] as const;

function isPositiveSeconds(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

interface TimerPickerProps {
  value: number;
  onChange(value: number): void;
  onValidityChange?(valid: boolean): void;
}

export function TimerPicker({ value, onChange, onValidityChange }: TimerPickerProps) {
  const [custom, setCustom] = useState(
    !PRESETS.includes(value as typeof PRESETS[number])
  );
  const [customText, setCustomText] = useState(
    custom ? String(value) : ""
  );
  const customValue = Number(customText);
  const customValid = isPositiveSeconds(customValue);

  const choosePreset = (seconds: number) => {
    setCustom(false);
    setCustomText("");
    onValidityChange?.(true);
    onChange(seconds);
  };

  const chooseCustom = () => {
    setCustom(true);
    onValidityChange?.(customValid);
    if (customValid) onChange(customValue);
  };

  return (
    <>
      <div className="difficulty" role="group" aria-label="Timer per move">
        {PRESETS.map((seconds) => (
          <button
            key={seconds}
            type="button"
            className={!custom && seconds === value ? "pill active" : "pill"}
            aria-pressed={!custom && seconds === value}
            onClick={() => choosePreset(seconds)}
          >
            {seconds === 0 ? "Off" : `${seconds}s`}
          </button>
        ))}
        <button
          type="button"
          className={custom ? "pill active" : "pill"}
          aria-pressed={custom}
          onClick={chooseCustom}
        >
          Custom
        </button>
      </div>
      {custom && (
        <label className="custom-timer">
          <span>Custom seconds</span>
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={customText}
            aria-invalid={!customValid}
            onChange={(event) => {
              const text = event.target.value;
              const seconds = Number(text);
              const valid = isPositiveSeconds(seconds);
              setCustomText(text);
              onValidityChange?.(valid);
              if (valid) onChange(seconds);
            }}
          />
          {!customValid && (
            <small className="field-error">Enter a positive whole number.</small>
          )}
        </label>
      )}
    </>
  );
}
