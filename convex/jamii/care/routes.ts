/** Reports, moderators and error alerts. */
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import type { Routes } from "../kit";
import * as errors from "./errors";
import * as reports from "./reports";

const C = internal.jamii.care;
export const careRoutes: Routes = {
  ...routesFrom(reports.handlers, C.reports.get, C.reports.post),
  ...routesFrom(errors.handlers, C.errors.get, C.errors.post),
};
