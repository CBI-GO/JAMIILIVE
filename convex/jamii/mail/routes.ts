/** Chat Mail's addresses under /api/mail. */
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import { requireAdmin, type Routes } from "../kit";
import * as data from "./data";

const M = internal.jamii.mail;
export const mailRoutes: Routes = {
  ...routesFrom(data.handlers, M.data.get, M.data.post),
  "POST /mail/admin/test": async (ctx, req) => { await requireAdmin(ctx, req); return { json: await ctx.runAction(M.host.test, {}) }; },
};
