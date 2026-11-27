import { Wordmark } from "@/components/brand/wordmark";

/** The organizer page's outline, shown while its data loads. */
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 sm:px-8">
      <header className="py-6">
        <Wordmark />
      </header>
      <div role="status" className="flex animate-pulse flex-col gap-8 pt-2">
        <span className="sr-only">Loading your exchange</span>
        <div className="h-12 w-3/4 rounded-control bg-sunken" />
        <div className="h-5 w-1/2 rounded-control bg-sunken" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((step) => (
            <div key={step} className="h-10 rounded-control bg-sunken" />
          ))}
        </div>
        <div className="h-24 rounded-panel bg-sunken" />
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="h-14 rounded-control bg-sunken" />
          ))}
        </div>
      </div>
    </div>
  );
}
