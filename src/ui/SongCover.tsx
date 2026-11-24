import { useState } from "react";
import { Disc3 } from "lucide-react";
import type { LibraryEntry } from "../songs/storage";
export function SongCover({ entry }: { entry: LibraryEntry }) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = [entry.song.imageUrl, entry.artwork].find(
    (s) => s && !failed.includes(s),
  );
  const hue =
    Array.from(entry.id).reduce((n, c) => n + c.charCodeAt(0), 0) % 360;
  return (
    <span
      className="song-cover"
      style={{ backgroundColor: `hsl(${hue} 26% 31%)` }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed((old) => [...old, src])}
        />
      ) : (
        <Disc3 size={76} strokeWidth={1} />
      )}
    </span>
  );
}
