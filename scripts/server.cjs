/* Keep the old launch path pointing to the same Personal OS server. */
import("../server.mjs").then(({ startLocalServer }) => startLocalServer()).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
