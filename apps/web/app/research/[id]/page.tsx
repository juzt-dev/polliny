import { Overview } from "./Overview";

/** Renders inside the console shell only once the sponsor session is known in the browser. */
export const instant = false;

/** A study's Overview tab; a draft shows step 3 of the wizard (see StudyFrame). */
export default function StudyOverviewPage() {
  return <Overview />;
}
