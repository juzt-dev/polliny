import { Suspense } from "react";
import { FundStudy } from "./FundStudy";

/** Renders inside the console shell only once the sponsor session is known in the browser. */
export const instant = false;

export default function FundStudyPage({ params }: PageProps<"/research/[id]/fund">) {
  return (
    <Suspense fallback={null}>
      {params.then(({ id }) => (
        <FundStudy id={id} />
      ))}
    </Suspense>
  );
}
