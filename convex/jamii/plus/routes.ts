// 26. NEW FILE: convex/jamii/plus/routes.ts
/** Every HTTP route added in Batches 5–16, in one list for router.ts. */
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import type { Routes } from "../kit";
import { accountRoutes } from "./account";
import { exportRoutes } from "./chat";
import { cloudRoutes } from "./cloud";
import { parentalRoutes } from "./watch";
import { jobRoutes } from "./admin";
import * as school from "./school";
import * as stock from "./stock";
import * as market from "./market";
import * as travel from "./travel";
import * as social from "./social";
import * as chat from "./chat";
import * as watch from "./watch";
import * as ai from "./ai";
import * as field from "./field";
import * as cloud from "./cloud";
import * as automation from "./automation";
import * as spaces from "./spaces";
import * as modules from "./modules";
import * as admin from "./admin";

const P = internal.jamii.plus;
export const plusRoutes: Routes = {
  ...accountRoutes,
  ...routesFrom(school.handlers, P.school.get, P.school.post),
  ...routesFrom(stock.handlers, P.stock.get, P.stock.post),
  ...routesFrom(market.handlers, P.market.get, P.market.post),
  ...routesFrom(travel.handlers, P.travel.get, P.travel.post),
  ...routesFrom(social.handlers, P.social.get, P.social.post),
  ...routesFrom(chat.handlers, P.chat.get, P.chat.post),
  ...exportRoutes,
  ...routesFrom(watch.handlers, P.watch.get, P.watch.post),
  ...parentalRoutes,
  ...routesFrom(ai.handlers, P.ai.get, P.ai.post),
  ...routesFrom(field.handlers, P.field.get, P.field.post),
  ...routesFrom(cloud.handlers, P.cloud.get, P.cloud.post),
  ...cloudRoutes,
  ...routesFrom(automation.handlers, P.automation.get, P.automation.post),
  ...routesFrom(spaces.handlers, P.spaces.get, P.spaces.post),
  ...routesFrom(modules.handlers, P.modules.get, P.modules.post),
  ...routesFrom(admin.handlers, P.admin.get, P.admin.post),
  ...jobRoutes,
};