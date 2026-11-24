import { useEffect, useState } from "react";
import { note } from "../core/music";
import type { Settings as Preferences } from "../core/store";
export function Settings({
  s,
  update,
}: {
  s: Preferences;
  update: (v: Partial<Preferences>) => void;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    let live = true;
    const media = navigator.mediaDevices;
    const list = () =>
      void media
        ?.enumerateDevices()
        .then((d) => {
          if (live)
            setDevices(d.filter((x) => x.kind === "audioinput" && x.deviceId));
        })
        .catch(() => {});
    list();
    media?.addEventListener("devicechange", list);
    return () => {
      live = false;
      media?.removeEventListener("devicechange", list);
    };
  }, []);
  const range = Array.from({ length: 49 }, (_, i) => i + 36);
  const numeric = (
    label: string,
    key:
      | "low"
      | "high"
      | "tuning"
      | "confidence"
      | "hold"
      | "tolerance"
      | "volume",
    values: number[],
    format: (n: number) => string = String,
  ) => (
    <label className="setting">
      {label}
      <select
        value={s[key]}
        onChange={(e) => update({ [key]: Number(e.target.value) })}
      >
        {values.map((x) => (
          <option key={x} value={x}>
            {format(x)}
          </option>
        ))}
      </select>
    </label>
  );
  const toggle = (
    label: string,
    key: "flats" | "dark" | "auto" | "saveAudio",
  ) => (
    <label className="setting">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={s[key]}
        onChange={(e) => update({ [key]: e.target.checked })}
      />
    </label>
  );
  return (
    <div className="settings-grid">
      <section className="panel">
        <h2>Audio input & playback</h2>
        {toggle("Save exercise recordings on this device", "saveAudio")}
        <label className="setting">
          Microphone
          <select
            value={s.device}
            onChange={(e) => update({ device: e.target.value })}
          >
            <option value="">System default</option>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || "Microphone " + (i + 1)}
              </option>
            ))}
          </select>
        </label>
        {numeric(
          "Reference tuning",
          "tuning",
          [432, 438, 439, 440, 441, 442, 443, 444],
          (n) => n + " Hz",
        )}
        {numeric(
          "Detection confidence",
          "confidence",
          [0.85, 0.9, 0.93, 0.96, 0.98],
          (n) => Math.round(n * 100) + "%",
        )}
        {numeric(
          "Reference volume",
          "volume",
          [0.1, 0.25, 0.45, 0.65, 0.85, 1],
          (n) => Math.round(n * 100) + "%",
        )}
      </section>
      <section className="panel">
        <h2>Practice preferences</h2>
        {numeric(
          "Lowest target",
          "low",
          range.filter((n) => n <= s.high),
          (n) => note(n).name,
        )}
        {numeric(
          "Highest target",
          "high",
          range.filter((n) => n >= s.low),
          (n) => note(n).name,
        )}
        {numeric(
          "Pitch tolerance",
          "tolerance",
          [10, 15, 20, 25, 35, 50],
          (n) => "±" + n + " cents",
        )}
        {numeric(
          "Hold duration",
          "hold",
          [0.35, 0.5, 0.7, 1, 1.5, 2],
          (n) => n + " seconds",
        )}
        {toggle("Advance guided rounds automatically", "auto")}
      </section>
      <section className="panel">
        <h2>Appearance & notation</h2>
        {toggle("Dark theme", "dark")}
        {toggle("Use flat note names", "flats")}
      </section>
    </div>
  );
}
