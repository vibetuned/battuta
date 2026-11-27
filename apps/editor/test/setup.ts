/**
 * The editor loads `@battuta/core/rare` after it has started (src/rare.ts);
 * a test has no "after": the commands are put in place before any runs.
 */
import * as commands from "@battuta/core/rare";
import { installRare } from "../src/rare";

installRare(commands);
