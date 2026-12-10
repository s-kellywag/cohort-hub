import type { NextConfig } from "next";
import { parseAllowedDomain } from "./src/lib/email-domain.ts";

// Validated here too, so a malformed value fails `next build` / `next dev` at startup.
const ALLOWED_EMAIL_DOMAIN = parseAllowedDomain(process.env.ALLOWED_EMAIL_DOMAIN);

const nextConfig: NextConfig = {
  // Inline the sign-in domain into server and browser bundles alike.
  env: { ALLOWED_EMAIL_DOMAIN },
  // node-ical is a Node library (pulls in rrule/luxon); keep it external so it's
  // required at runtime rather than bundled, which avoids server-bundle errors.
  serverExternalPackages: ["node-ical"],
  experimental: {
    // Feedback screenshots and any file uploads you add are capped around 15MB. A Server Action POST passes
    // through TWO body limits that BOTH default below that, so both are raised —
    // keep them > MAX_BYTES + multipart overhead if you change the cap:
    //   • serverActions.bodySizeLimit  — default 1MB (rejects the body)
    //   • proxyClientMaxBodySize       — default 10MB. We ship src/proxy.ts, and
    //     when a proxy runs Next buffers the body to this size and SILENTLY
    //     truncates anything larger (no error) — which would corrupt 10–15MB
    //     uploads. This must be ≥ the file cap, not just the serverActions limit.
    // Oversize files themselves get a friendly message from the form's client-side
    // pre-check before the body is ever sent (a transport-level limit can't be
    // caught inside the action).
    serverActions: {
      bodySizeLimit: "16mb",
    },
    proxyClientMaxBodySize: "16mb",
  },
};

export default nextConfig;
