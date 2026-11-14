import { config } from "dotenv";
config({ path: ".env.local" });
import { startCollaboration } from "./server";
startCollaboration()
  .then((service) => {
    console.log("MOGE collaboration ready");
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => {
        void service.stop().finally(() => process.exit(0));
      });
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
