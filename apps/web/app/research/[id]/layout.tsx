import { Suspense } from "react";
import { StudyFrame } from "./StudyFrame";

/** One study: the header, tabs and data every tab shares (the fund page loads on its own). */
export default function StudyLayout({ params, children }: LayoutProps<"/research/[id]">) {
  return (
    <Suspense fallback={null}>
      {params.then(({ id }) => (
        <StudyFrame id={id}>{children}</StudyFrame>
      ))}
    </Suspense>
  );
}
