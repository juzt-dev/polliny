import { Suspense } from "react";
import { ParticipantPortal } from "./ParticipantPortal";

export default function StudyPage({ params }: PageProps<"/s/[id]">) {
  return (
    <Suspense fallback={<p className="pl-wrap t-body muted">Loading study…</p>}>
      {params.then(({ id }) => (
        <ParticipantPortal id={id} />
      ))}
    </Suspense>
  );
}
