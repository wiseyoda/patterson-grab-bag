"use client";

/**
 * Last resort: shown only if the root layout itself fails, so it cannot rely on the layout's
 * fonts, styles or providers. Plain markup, system font.
 */
export default function GlobalError({ reset }: { readonly reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "2rem",
          fontFamily: "system-ui, sans-serif",
          background: "#f3f6f4",
          color: "#10231d",
        }}
      >
        <main style={{ maxWidth: "28rem" }}>
          <h1 style={{ fontSize: "1.75rem", margin: "0 0 0.75rem" }}>Grab Bag didn&rsquo;t load</h1>
          <p style={{ margin: "0 0 1.5rem", lineHeight: 1.55 }}>
            The problem is on our side. Trying again usually does it.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              font: "inherit",
              fontWeight: 500,
              padding: "0.7rem 1.1rem",
              border: 0,
              borderRadius: "0.625rem",
              background: "#1b4d3e",
              color: "#ffffff",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
