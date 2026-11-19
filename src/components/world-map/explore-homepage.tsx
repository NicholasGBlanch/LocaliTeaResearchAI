import type { ReactNode } from "react";
import { WorldAtlasPage } from "./world-atlas-page";

// Keep existing page imports compatible while routing every world overview to
// the same six detailed atlases. The former SVG prop is no longer needed.
export function ExploreHomepage(_props: { map?: ReactNode } = {}) {
  void _props;
  return <WorldAtlasPage />;
}
