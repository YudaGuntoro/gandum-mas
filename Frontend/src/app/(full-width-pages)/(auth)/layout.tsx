import GridShape from "@/components/common/GridShape";
import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import GandumBrand from "@/components/brand/GandumBrand";

import { ThemeProvider } from "@/context/ThemeContext";
import React from "react";

const dashboardSubtitle = "Overall Equipment Effectiveness";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative z-1 min-h-screen bg-gray-50 dark:bg-gray-950">
      <ThemeProvider>
        <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[linear-gradient(135deg,#ffffff_0%,#fffaf5_45%,#fff1e2_100%)] dark:bg-[linear-gradient(135deg,#111923_0%,#192333_55%,#29221f_100%)] lg:flex-row">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(185,77,0,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(185,77,0,0.04)_1px,transparent_1px)] bg-[size:56px_56px] dark:opacity-30" />
          {children}
          <div className="relative hidden min-h-screen w-full items-center overflow-hidden bg-[#14243a] lg:grid lg:w-1/2">
            <div className="absolute inset-0 bg-[linear-gradient(145deg,#24364c_0%,#14243a_55%,#0b1626_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.09)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.07)_1px,transparent_1px)] bg-[size:64px_64px] opacity-40" />
            <div className="absolute -right-24 top-20 h-48 w-72 rotate-12 rounded-lg border border-white/15 bg-white/[0.06]" />
            <div className="absolute bottom-24 -left-16 h-40 w-60 -rotate-12 rounded-lg border border-white/15 bg-white/[0.05]" />

            <div className="relative z-1 flex items-center justify-center px-10">
              <GridShape />
              <div className="flex w-full max-w-xl flex-col items-center text-center">
                <GandumBrand size="large" showTitle={false} />
                <h2 className="mt-8 text-2xl font-semibold text-white">Dashboard</h2>
                <p aria-label={dashboardSubtitle} className="auth-moving-letters mt-3 text-base font-medium text-brand-300 xl:text-xl">
                  {Array.from(dashboardSubtitle).map((letter, index) => (
                    <span aria-hidden="true" className="auth-moving-letter" key={index} style={{ "--letter-index": index } as React.CSSProperties}>
                      {letter === " " ? "\u00a0" : letter}
                    </span>
                  ))}
                </p>
              </div>
            </div>
          </div>
          <div className="fixed bottom-6 right-6 z-50 hidden sm:block">
            <ThemeTogglerTwo />
          </div>
        </div>
      </ThemeProvider>
    </div>
  );
}
