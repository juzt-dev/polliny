import { Suspense } from "react";
import { CampaignView } from "./CampaignView";

export default function CampaignPage({ params }: PageProps<"/research/[id]">) {
  return (
    <Suspense fallback={<p className="wrap muted rs-page">Loading study…</p>}>
      {params.then(({ id }) => (
        <CampaignView id={id} />
      ))}
    </Suspense>
  );
}
