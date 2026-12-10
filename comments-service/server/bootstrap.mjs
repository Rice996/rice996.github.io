import { createBootstrapToken } from "./storage.mjs";

process.umask(0o077);
createBootstrapToken(process.env.DATA_DIR);
console.info("Owner setup token written to the private owner-bootstrap.token file. Restart the service to load it.");
