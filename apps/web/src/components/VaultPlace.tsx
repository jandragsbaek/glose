import { FolderClosed } from "lucide-react";

import { type FolderPlace, folderPlace } from "../domain/folderPlace.ts";
import { useT } from "../i18n/I18n.tsx";

export function usePlaceWords(): (path: string, home: string) => string {
  const t = useT();
  return (path, home) => {
    const place = folderPlace(path, home);
    return `${place.name}, ${withinWords(t, place)}`;
  };
}

export function usePlaceWithin(): (path: string, home: string) => string {
  const t = useT();
  return (path, home) => withinWords(t, folderPlace(path, home));
}

const withinWords = (t: ReturnType<typeof useT>, place: FolderPlace) => {
  if (place.within._tag === "Home") return t.setup.placeHome(place.within.home);
  if (place.within._tag === "InHome") return t.setup.placeIn(place.within.trail.join(" › "));
  return t.setup.placeIn(place.within.parent);
};

export function FolderShown({ path, home }: { readonly path: string; readonly home: string }) {
  const t = useT();
  if (path.trim() === "") return <span className="setup__unset">{t.setup.folderNotChosen}</span>;
  const place = folderPlace(path, home);
  const within = withinWords(t, place);
  return (
    <span className="setup__place">
      <span className="setup__place-name">
        <FolderClosed className="setup__place-icon" aria-hidden="true" />
        <strong>{place.name}</strong> <span className="setup__place-within">{within}</span>
      </span>
      <span className="setup__place-path">{path}</span>
    </span>
  );
}
