import "dotenv/config";
import { app } from "./app";

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Serveur pressing démarré sur http://localhost:${port}`));
