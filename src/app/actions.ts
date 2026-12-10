"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/** Ends the session and returns to the login screen. */
export async function signOut() {
  await auth.signOut();
  redirect("/login");
}
