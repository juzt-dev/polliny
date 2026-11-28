import { Suspense } from "react";
import { NewStudy } from "./NewStudy";

/** Renders inside the console shell only once the sponsor session is known in the browser. */
export const instant = false;

export default function NewStudyPage() {
  // NewStudy reads `?snapshot=` with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <NewStudy />
    </Suspense>
  );
}
