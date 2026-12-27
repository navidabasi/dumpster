// A new pair of keys for notifications, in the form `wrangler secret bulk` takes. Pipe it, so the private half is
// never on screen: node scripts/push-keys.mjs | npx wrangler secret bulk
// Only once: with a new pair, everyone has to turn their reminder on again.
import { exportJWK, generateKeyPair } from "jose";

const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
const { x, y } = await exportJWK(publicKey);
const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, "base64url"), Buffer.from(y, "base64url")]);
console.log(
  JSON.stringify({
    PUSH_KEY: point.toString("base64url"),
    PUSH_SECRET: JSON.stringify(await exportJWK(privateKey)),
  }),
);
