import { redirect } from "next/navigation";

/** A redirect has no UI to validate for instant navigation. */
export const instant = false;

/** The live link opens on the public demo shop; shops go to /dashboard from there. */
export default function Home() {
  redirect("/demo");
}
