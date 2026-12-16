import "dotenv/config";
import { app } from "./app";
import { ensureDatabaseReady } from "./bootstrap";

// `ensureDatabaseReady` also validates the production JWT secret: a copied
// dev .env fails loudly here rather than signing sessions with a known key.
ensureDatabaseReady()
  .then(() => {
    const port = process.env.PORT || 4000;
    app.listen(port, () => console.log(`Serveur pressing démarré sur http://localhost:${port}`));
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
