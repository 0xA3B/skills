#!/usr/bin/env node

import { runCli } from "../cli.ts";
import { runNoticesGenerate } from "./runner.ts";

process.exitCode = await runCli(runNoticesGenerate);
