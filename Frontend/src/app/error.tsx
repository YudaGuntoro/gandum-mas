"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div role="alert" className="mx-auto max-w-xl space-y-4 p-8 text-gray-800 dark:text-white">
    <h1 className="text-xl font-semibold">Unable to display this page</h1>
    <p>Try loading the page again. If the problem continues, contact your administrator.</p>
    <button type="button" onClick={reset} className="rounded-lg bg-brand-600 px-5 py-3 text-white">Try again</button>
  </div>;
}
