import { redirect } from "next/navigation";

/** A redirect has no UI to validate for instant navigation. */
export const instant = false;

/** The site opens on the landing page at /demo; sponsors go to /research from there. */
export default function Home() {
  redirect("/demo");
}
