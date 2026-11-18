import { config } from "dotenv";
config({ path: ".env.local" });
import { seedThemes } from "../server/services/templates/themes";
import { seedTemplates } from "../server/services/templates/templates";
Promise.all([seedTemplates(), seedThemes()])
  .then(() => {
    console.log(
      "Bundled templates seeded without overwriting existing records",
    );
    process.exit(0);
  })
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
