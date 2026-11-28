import { Suspense } from "react";
import { Interviews } from "./Interviews";

/** Renders inside the console shell only once the sponsor session is known in the browser. */
export const instant = false;

export default function StudyInterviewsPage() {
  return (
    <Suspense fallback={null}>
      <Interviews />
    </Suspense>
  );
}
