/**
 * Whether this password is in one of the big leaks, which is what people who guess try first. Have I Been Pwned only
 * hears the first five characters of its fingerprint, which hundreds of others share, and nothing about who asks.
 */
export async function hasLeaked(password: string): Promise<boolean> {
  const bytes = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  try {
    const answer = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "User-Agent": "password check" },
      signal: AbortSignal.timeout(3000),
    });
    if (!answer.ok) return false;
    // padding looks like a password that was seen 0 times
    return (await answer.text()).split("\n").some((line) => {
      const [rest, times] = line.trim().split(":");
      return rest === hash.slice(5) && Number(times) > 0;
    });
  } catch {
    return false; // out of reach: nobody should have to wait for that to sign up
  }
}
