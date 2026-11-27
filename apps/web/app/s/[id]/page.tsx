import { Suspense } from "react";
import { ParticipantPortal } from "./ParticipantPortal";

export default function StudyPage({ params }: PageProps<"/s/[id]">) {
  return (
    <Suspense fallback={<p className="wrap muted rs-page">Loading study…</p>}>
      {params.then(({ id }) => (
        <ParticipantPortal id={id} />
      ))}
    </Suspense>
  );
}
