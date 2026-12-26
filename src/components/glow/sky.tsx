const GULLS = ["0.795,132,0.3,1", "0.865,104,1.1,0.74", "0.885,164,2.0,0.56"];

/** Above the landfill: a sun, and gulls that keep away from the pointer. */
export function Sky() {
  return (
    <>
      <div className="sun" data-sun="1" aria-hidden="true" />
      <div aria-hidden="true">
        {GULLS.map((gull) => (
          <svg
            key={gull}
            className="gull"
            data-gull={gull}
            aria-hidden="true"
            viewBox="0 0 100 44"
            fill="none"
            stroke="#2a1622"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 30C20 12 38 12 48 28C58 10 78 8 94 22" />
          </svg>
        ))}
      </div>
    </>
  );
}
