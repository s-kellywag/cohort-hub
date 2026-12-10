import { redirect } from "next/navigation";

// The login wall (proxy.ts) routes unauthenticated users to /login. Anyone who
// reaches here has a session, so send them to the dashboard.
export default function Home() {
  redirect("/dashboard");
}
