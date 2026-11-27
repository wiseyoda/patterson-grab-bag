/** The tablecloth, shown while a participant's page loads. */
export default function Loading() {
  return (
    <div role="status" className="on-table grid min-h-dvh place-items-center">
      <span className="sr-only">Loading your slip</span>
      <div className="slip slip-outside h-27 w-72 max-w-[80vw] -rotate-2 animate-pulse" />
    </div>
  );
}
