/**
 * Prints a fresh VAPID key pair (runbook step O10). Generate once per environment and store in the
 * secret store: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY (API) and NEXT_PUBLIC_VAPID_PUBLIC_KEY (web build arg).
 *   node scripts/generate-vapid-keys.ts
 * Rotating keys invalidates every existing browser subscription.
 */
import { createRequire } from "node:module";

const webpush = createRequire(new URL("../apps/api/package.json", import.meta.url))("web-push");
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\nNEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
