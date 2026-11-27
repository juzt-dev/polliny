import { Suspense } from "react";
import { CampaignView } from "./CampaignView";

export default function CampaignPage({ params }: PageProps<"/research/[id]">) {
  return (
    <Suspense fallback={<p className="pl-wrap t-body muted">Loading study…</p>}>
      {params.then(({ id }) => (
        <CampaignView id={id} />
      ))}
    </Suspense>
  );
}
