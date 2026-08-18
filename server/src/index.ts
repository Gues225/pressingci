import "dotenv/config";
import { app } from "./app";

if (
  process.env.NODE_ENV === "production" &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET === "dev-only-change-this-secret")
) {
  throw new Error(
    "JWT_SECRET is unset or still the example value from .env.example — set a real secret before running in production."
  );
}

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Serveur pressing démarré sur http://localhost:${port}`));
