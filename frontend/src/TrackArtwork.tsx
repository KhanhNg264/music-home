import { useState } from "react";
import { Icon } from "./Icon";
import artworkPlaceholder from "./assets/artwork-placeholder.jpg";

export function TrackArtwork({ trackId, className }: { trackId?: number; className: string }) {
  const [failedTrackId, setFailedTrackId] = useState<number>();
  const showPlaceholder = failedTrackId === trackId;

  return (
    <span className={`track-artwork ${className}`}>
      {trackId === undefined ? <Icon name="music" /> : (
        <img
          key={trackId}
          src={showPlaceholder ? artworkPlaceholder : `/api/tracks/${trackId}/artwork`}
          alt=""
          loading="lazy"
          data-placeholder={showPlaceholder || undefined}
          onError={showPlaceholder ? undefined : () => setFailedTrackId(trackId)}
        />
      )}
    </span>
  );
}
