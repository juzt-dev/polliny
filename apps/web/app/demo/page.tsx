import { redirect } from "next/navigation";

/** A redirect has no UI to validate for instant navigation. */
export const instant = false;

/** Old landing address: the landing now lives at /. */
export default function DemoRedirect() {
  redirect("/");
}
