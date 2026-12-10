import Image from "next/image";
import type { Metadata } from "next";
import { Globe } from "@/components/Globe";
import { LoginForm } from "./LoginForm";
import { SITE } from "@/config/site";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/email-domain";
import { isDemoMode } from "@/lib/demo/mode";

export const metadata: Metadata = {
  title: "Sign in",
};

const PINS = [
  { left: "10%", top: "22%", size: 11, color: "#9FC1D9", delay: "0s", dur: "5s" },
  { left: "28%", top: "34%", size: 9, color: "#E8B475", delay: ".4s", dur: "6.5s" },
  { left: "18%", top: "72%", size: 10, color: "#9FC1D9", delay: ".2s", dur: "5.8s" },
  { left: "38%", top: "60%", size: 8, color: "#ffffff", delay: ".8s", dur: "7s" },
  { left: "6%", top: "56%", size: 8, color: "#E8B475", delay: ".1s", dur: "6s" },
];

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-[#02214A] p-4 sm:p-8">
      <div
        className="relative flex w-full max-w-5xl flex-col items-stretch gap-10 overflow-hidden rounded-[22px] bg-[#02214A] p-8 sm:flex-row sm:items-center sm:p-12"
        style={{ minHeight: 560, boxShadow: "0 24px 60px -28px rgba(2,20,40,.5)" }}
      >
        {/* Rotating globe */}
        <div
          className="pointer-events-none absolute hidden sm:block"
          style={{
            left: -150,
            top: "50%",
            transform: "translateY(-50%)",
            width: 620,
            height: 620,
            opacity: 0.16,
            animation: "spin360 90s linear infinite",
          }}
        >
          <Globe dense stroke="#ffffff" strokeWidth={0.9} />
        </div>

        {/* Floating location pins */}
        {PINS.map((p, i) => (
          <span
            key={i}
            className="pointer-events-none absolute hidden sm:block rounded-full"
            style={{
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              background: p.color,
              boxShadow: `0 0 0 5px ${p.color}33`,
              animation: `floaty ${p.dur} ease-in-out infinite`,
              animationDelay: p.delay,
            }}
          />
        ))}

        {/* Left lockup */}
        <div className="relative z-10 flex-1 text-white sm:pl-6">
          <div className="mb-8 flex items-center gap-3.5">
            <Image
              src={SITE.logoPath}
              alt=""
              width={54}
              height={54}
              className="rounded-full"
              style={{ boxShadow: "0 0 0 4px rgba(255,255,255,.12)" }}
            />
            <div className="text-[11px] font-bold uppercase leading-tight tracking-[0.2em] text-white/70">
              {SITE.appName}
            </div>
          </div>
          <div className="font-display text-[56px] font-semibold leading-[0.94] text-white sm:text-[74px]">
            {SITE.cohortName}
          </div>
          <p className="mt-6 max-w-[360px] font-display text-[17px] italic leading-snug text-white/80">
            {SITE.tagline}
          </p>
        </div>

        {/* Sign-in card */}
        <div
          className="relative z-10 w-full flex-none rounded-[20px] bg-white p-8 sm:mr-8 sm:w-[440px] sm:p-10"
          style={{ boxShadow: "0 30px 70px -24px rgba(0,0,0,.5)" }}
        >
          <h1 className="font-display text-[27px] font-semibold text-[#0E151B]">
            Sign in
          </h1>
          <p className="mt-2 mb-7 text-sm leading-relaxed text-[#5A656B]">
            Private to members of {SITE.cohortName}. No password needed: we&apos;ll
            email you a one-time code.
          </p>
          <LoginForm domain={ALLOWED_EMAIL_DOMAIN} demo={isDemoMode()} />
          <div className="mt-6 flex items-center gap-2 text-xs leading-snug text-[#9AA2A6]">
            <span className="h-[7px] w-[7px] flex-none rounded-full bg-[#023069]" />
            Verified cohort members only.
          </div>
        </div>
      </div>
    </main>
  );
}
