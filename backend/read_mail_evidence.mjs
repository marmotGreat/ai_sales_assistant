import { readFileSync } from "node:fs";
import { documentEvidence } from "../shared/mail-evidence.mjs";

import { createCatalogMatcher } from "../frontend/src/lib/catalogMatch.ts";

const catalog = JSON.parse(readFileSync(new URL("./data/catalog.json", import.meta.url), "utf8"));
const match = createCatalogMatcher(catalog);
const documents = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(documents.map((document, tab) => documentEvidence(document, tab, {}, match))));
