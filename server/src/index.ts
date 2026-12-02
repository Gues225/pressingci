import "dotenv/config";
import { app } from "./app";

if (process.env.NODE_ENV === "production") {
  const secret = process.env.JWT_SECRET ?? "";
  if (!secret || secret === "dev-only-change-this-secret") {
    throw new Error(
      "JWT_SECRET is unset or still the example value from .env.example — set a real secret before running in production."
    );
  }
  // A short/guessable secret makes every session forged-able. 32 chars is the
  // minimum output length of a 256-bit random value in base64/hex-ish form.
  if (secret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production.");
  }
}

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Serveur pressing démarré sur http://localhost:${port}`));
