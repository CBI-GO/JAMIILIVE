/** Reports, moderators, error alerts, and requests about rights and the law. */
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import type { Routes } from "../kit";
import * as errors from "./errors";
import * as legal from "./legal";
import * as reports from "./reports";

const C = internal.jamii.care;
export const careRoutes: Routes = {
  ...routesFrom(reports.handlers, C.reports.get, C.reports.post),
  ...routesFrom(legal.handlers, C.legal.get, C.legal.post),
  ...routesFrom(errors.handlers, C.errors.get, C.errors.post),
};
