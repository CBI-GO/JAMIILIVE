/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as jamii_accounts from "../jamii/accounts.js";
import type * as jamii_admin_agents from "../jamii/admin/agents.js";
import type * as jamii_admin_general from "../jamii/admin/general.js";
import type * as jamii_admin_hooks from "../jamii/admin/hooks.js";
import type * as jamii_admin_office from "../jamii/admin/office.js";
import type * as jamii_admin_olefi from "../jamii/admin/olefi.js";
import type * as jamii_admin_routes from "../jamii/admin/routes.js";
import type * as jamii_ai_claude from "../jamii/ai/claude.js";
import type * as jamii_ai_data from "../jamii/ai/data.js";
import type * as jamii_ai_nvidia from "../jamii/ai/nvidia.js";
import type * as jamii_ai_routes from "../jamii/ai/routes.js";
import type * as jamii_bills_data from "../jamii/bills/data.js";
import type * as jamii_bills_engine from "../jamii/bills/engine.js";
import type * as jamii_bills_hooks from "../jamii/bills/hooks.js";
import type * as jamii_bills_routes from "../jamii/bills/routes.js";
import type * as jamii_business_catalog from "../jamii/business/catalog.js";
import type * as jamii_business_collections from "../jamii/business/collections.js";
import type * as jamii_business_data from "../jamii/business/data.js";
import type * as jamii_business_hooks from "../jamii/business/hooks.js";
import type * as jamii_business_partner from "../jamii/business/partner.js";
import type * as jamii_business_public from "../jamii/business/public.js";
import type * as jamii_business_routes from "../jamii/business/routes.js";
import type * as jamii_business_seats from "../jamii/business/seats.js";
import type * as jamii_business_team from "../jamii/business/team.js";
import type * as jamii_business_tickets from "../jamii/business/tickets.js";
import type * as jamii_business_toolRoutes from "../jamii/business/toolRoutes.js";
import type * as jamii_care_errors from "../jamii/care/errors.js";
import type * as jamii_care_reports from "../jamii/care/reports.js";
import type * as jamii_care_routes from "../jamii/care/routes.js";
import type * as jamii_chat_calls from "../jamii/chat/calls.js";
import type * as jamii_chat_data from "../jamii/chat/data.js";
import type * as jamii_chat_routes from "../jamii/chat/routes.js";
import type * as jamii_client from "../jamii/client.js";
import type * as jamii_core_area from "../jamii/core/area.js";
import type * as jamii_core_charge from "../jamii/core/charge.js";
import type * as jamii_core_codes from "../jamii/core/codes.js";
import type * as jamii_core_customers from "../jamii/core/customers.js";
import type * as jamii_core_escrow from "../jamii/core/escrow.js";
import type * as jamii_core_holder from "../jamii/core/holder.js";
import type * as jamii_core_hooks from "../jamii/core/hooks.js";
import type * as jamii_core_ledger from "../jamii/core/ledger.js";
import type * as jamii_core_media from "../jamii/core/media.js";
import type * as jamii_core_merchants from "../jamii/core/merchants.js";
import type * as jamii_core_money from "../jamii/core/money.js";
import type * as jamii_core_moneyOut from "../jamii/core/moneyOut.js";
import type * as jamii_core_olefi from "../jamii/core/olefi.js";
import type * as jamii_core_papers from "../jamii/core/papers.js";
import type * as jamii_core_payments from "../jamii/core/payments.js";
import type * as jamii_core_push from "../jamii/core/push.js";
import type * as jamii_core_pushSend from "../jamii/core/pushSend.js";
import type * as jamii_core_reawap from "../jamii/core/reawap.js";
import type * as jamii_core_vouchers from "../jamii/core/vouchers.js";
import type * as jamii_core_webhooks from "../jamii/core/webhooks.js";
import type * as jamii_county_data from "../jamii/county/data.js";
import type * as jamii_county_hooks from "../jamii/county/hooks.js";
import type * as jamii_county_routes from "../jamii/county/routes.js";
import type * as jamii_cover_daily from "../jamii/cover/daily.js";
import type * as jamii_cover_data from "../jamii/cover/data.js";
import type * as jamii_cover_hooks from "../jamii/cover/hooks.js";
import type * as jamii_cover_routes from "../jamii/cover/routes.js";
import type * as jamii_erp_data from "../jamii/erp/data.js";
import type * as jamii_erp_depth from "../jamii/erp/depth.js";
import type * as jamii_erp_engine from "../jamii/erp/engine.js";
import type * as jamii_erp_hooks from "../jamii/erp/hooks.js";
import type * as jamii_erp_invoices from "../jamii/erp/invoices.js";
import type * as jamii_erp_pay from "../jamii/erp/pay.js";
import type * as jamii_erp_records from "../jamii/erp/records.js";
import type * as jamii_erp_routes from "../jamii/erp/routes.js";
import type * as jamii_erp_shop from "../jamii/erp/shop.js";
import type * as jamii_events_data from "../jamii/events/data.js";
import type * as jamii_events_hooks from "../jamii/events/hooks.js";
import type * as jamii_events_routes from "../jamii/events/routes.js";
import type * as jamii_hub from "../jamii/hub.js";
import type * as jamii_kit from "../jamii/kit.js";
import type * as jamii_lib from "../jamii/lib.js";
import type * as jamii_mail_box from "../jamii/mail/box.js";
import type * as jamii_mail_data from "../jamii/mail/data.js";
import type * as jamii_mail_host from "../jamii/mail/host.js";
import type * as jamii_mail_routes from "../jamii/mail/routes.js";
import type * as jamii_market_data from "../jamii/market/data.js";
import type * as jamii_market_engine from "../jamii/market/engine.js";
import type * as jamii_market_routes from "../jamii/market/routes.js";
import type * as jamii_more_data from "../jamii/more/data.js";
import type * as jamii_more_routes from "../jamii/more/routes.js";
import type * as jamii_more_totp from "../jamii/more/totp.js";
import type * as jamii_netiplay_data from "../jamii/netiplay/data.js";
import type * as jamii_netiplay_routes from "../jamii/netiplay/routes.js";
import type * as jamii_phone_data from "../jamii/phone/data.js";
import type * as jamii_phone_routes from "../jamii/phone/routes.js";
import type * as jamii_phone_rules from "../jamii/phone/rules.js";
import type * as jamii_plus_account from "../jamii/plus/account.js";
import type * as jamii_plus_admin from "../jamii/plus/admin.js";
import type * as jamii_plus_ai from "../jamii/plus/ai.js";
import type * as jamii_plus_automation from "../jamii/plus/automation.js";
import type * as jamii_plus_chat from "../jamii/plus/chat.js";
import type * as jamii_plus_cloud from "../jamii/plus/cloud.js";
import type * as jamii_plus_common from "../jamii/plus/common.js";
import type * as jamii_plus_field from "../jamii/plus/field.js";
import type * as jamii_plus_market from "../jamii/plus/market.js";
import type * as jamii_plus_modules from "../jamii/plus/modules.js";
import type * as jamii_plus_routes from "../jamii/plus/routes.js";
import type * as jamii_plus_school from "../jamii/plus/school.js";
import type * as jamii_plus_social from "../jamii/plus/social.js";
import type * as jamii_plus_spaces from "../jamii/plus/spaces.js";
import type * as jamii_plus_stock from "../jamii/plus/stock.js";
import type * as jamii_plus_travel from "../jamii/plus/travel.js";
import type * as jamii_plus_watch from "../jamii/plus/watch.js";
import type * as jamii_router from "../jamii/router.js";
import type * as jamii_safety from "../jamii/safety.js";
import type * as jamii_schools_desk from "../jamii/schools/desk.js";
import type * as jamii_schools_edu from "../jamii/schools/edu.js";
import type * as jamii_schools_engine from "../jamii/schools/engine.js";
import type * as jamii_schools_hooks from "../jamii/schools/hooks.js";
import type * as jamii_schools_portal from "../jamii/schools/portal.js";
import type * as jamii_schools_routes from "../jamii/schools/routes.js";
import type * as jamii_schools_timetable from "../jamii/schools/timetable.js";
import type * as jamii_social_channels from "../jamii/social/channels.js";
import type * as jamii_social_core from "../jamii/social/core.js";
import type * as jamii_social_data from "../jamii/social/data.js";
import type * as jamii_social_feed from "../jamii/social/feed.js";
import type * as jamii_social_feedManager from "../jamii/social/feedManager.js";
import type * as jamii_social_leaders from "../jamii/social/leaders.js";
import type * as jamii_social_live from "../jamii/social/live.js";
import type * as jamii_social_media from "../jamii/social/media.js";
import type * as jamii_social_routes from "../jamii/social/routes.js";
import type * as jamii_social_seedData from "../jamii/social/seedData.js";
import type * as jamii_social_sounds from "../jamii/social/sounds.js";
import type * as jamii_social_stats from "../jamii/social/stats.js";
import type * as jamii_social_studio from "../jamii/social/studio.js";
import type * as jamii_travel_engine from "../jamii/travel/engine.js";
import type * as jamii_travel_hooks from "../jamii/travel/hooks.js";
import type * as jamii_travel_jobs from "../jamii/travel/jobs.js";
import type * as jamii_travel_layouts from "../jamii/travel/layouts.js";
import type * as jamii_travel_routes from "../jamii/travel/routes.js";
import type * as jamii_travel_seats from "../jamii/travel/seats.js";
import type * as jamii_wallet_approvals from "../jamii/wallet/approvals.js";
import type * as jamii_wallet_customer from "../jamii/wallet/customer.js";
import type * as jamii_wallet_data from "../jamii/wallet/data.js";
import type * as jamii_wallet_family from "../jamii/wallet/family.js";
import type * as jamii_wallet_familyRoutes from "../jamii/wallet/familyRoutes.js";
import type * as jamii_wallet_hooks from "../jamii/wallet/hooks.js";
import type * as jamii_wallet_pay from "../jamii/wallet/pay.js";
import type * as jamii_wallet_routes from "../jamii/wallet/routes.js";
import type * as schema_jamiiAdmin from "../schema/jamiiAdmin.js";
import type * as schema_jamiiAi from "../schema/jamiiAi.js";
import type * as schema_jamiiAuth from "../schema/jamiiAuth.js";
import type * as schema_jamiiBills from "../schema/jamiiBills.js";
import type * as schema_jamiiBusiness from "../schema/jamiiBusiness.js";
import type * as schema_jamiiCare from "../schema/jamiiCare.js";
import type * as schema_jamiiChat from "../schema/jamiiChat.js";
import type * as schema_jamiiClient from "../schema/jamiiClient.js";
import type * as schema_jamiiCore from "../schema/jamiiCore.js";
import type * as schema_jamiiCounty from "../schema/jamiiCounty.js";
import type * as schema_jamiiCover from "../schema/jamiiCover.js";
import type * as schema_jamiiErp from "../schema/jamiiErp.js";
import type * as schema_jamiiEvents from "../schema/jamiiEvents.js";
import type * as schema_jamiiMail from "../schema/jamiiMail.js";
import type * as schema_jamiiMarket from "../schema/jamiiMarket.js";
import type * as schema_jamiiNetiplay from "../schema/jamiiNetiplay.js";
import type * as schema_jamiiPhone from "../schema/jamiiPhone.js";
import type * as schema_jamiiPlus from "../schema/jamiiPlus.js";
import type * as schema_jamiiSchools from "../schema/jamiiSchools.js";
import type * as schema_jamiiSocial from "../schema/jamiiSocial.js";
import type * as schema_jamiiTravel from "../schema/jamiiTravel.js";
import type * as schema_jamiiWallet from "../schema/jamiiWallet.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  http: typeof http;
  "jamii/accounts": typeof jamii_accounts;
  "jamii/admin/agents": typeof jamii_admin_agents;
  "jamii/admin/general": typeof jamii_admin_general;
  "jamii/admin/hooks": typeof jamii_admin_hooks;
  "jamii/admin/office": typeof jamii_admin_office;
  "jamii/admin/olefi": typeof jamii_admin_olefi;
  "jamii/admin/routes": typeof jamii_admin_routes;
  "jamii/ai/claude": typeof jamii_ai_claude;
  "jamii/ai/data": typeof jamii_ai_data;
  "jamii/ai/nvidia": typeof jamii_ai_nvidia;
  "jamii/ai/routes": typeof jamii_ai_routes;
  "jamii/bills/data": typeof jamii_bills_data;
  "jamii/bills/engine": typeof jamii_bills_engine;
  "jamii/bills/hooks": typeof jamii_bills_hooks;
  "jamii/bills/routes": typeof jamii_bills_routes;
  "jamii/business/catalog": typeof jamii_business_catalog;
  "jamii/business/collections": typeof jamii_business_collections;
  "jamii/business/data": typeof jamii_business_data;
  "jamii/business/hooks": typeof jamii_business_hooks;
  "jamii/business/partner": typeof jamii_business_partner;
  "jamii/business/public": typeof jamii_business_public;
  "jamii/business/routes": typeof jamii_business_routes;
  "jamii/business/seats": typeof jamii_business_seats;
  "jamii/business/team": typeof jamii_business_team;
  "jamii/business/tickets": typeof jamii_business_tickets;
  "jamii/business/toolRoutes": typeof jamii_business_toolRoutes;
  "jamii/care/errors": typeof jamii_care_errors;
  "jamii/care/reports": typeof jamii_care_reports;
  "jamii/care/routes": typeof jamii_care_routes;
  "jamii/chat/calls": typeof jamii_chat_calls;
  "jamii/chat/data": typeof jamii_chat_data;
  "jamii/chat/routes": typeof jamii_chat_routes;
  "jamii/client": typeof jamii_client;
  "jamii/core/area": typeof jamii_core_area;
  "jamii/core/charge": typeof jamii_core_charge;
  "jamii/core/codes": typeof jamii_core_codes;
  "jamii/core/customers": typeof jamii_core_customers;
  "jamii/core/escrow": typeof jamii_core_escrow;
  "jamii/core/holder": typeof jamii_core_holder;
  "jamii/core/hooks": typeof jamii_core_hooks;
  "jamii/core/ledger": typeof jamii_core_ledger;
  "jamii/core/media": typeof jamii_core_media;
  "jamii/core/merchants": typeof jamii_core_merchants;
  "jamii/core/money": typeof jamii_core_money;
  "jamii/core/moneyOut": typeof jamii_core_moneyOut;
  "jamii/core/olefi": typeof jamii_core_olefi;
  "jamii/core/papers": typeof jamii_core_papers;
  "jamii/core/payments": typeof jamii_core_payments;
  "jamii/core/push": typeof jamii_core_push;
  "jamii/core/pushSend": typeof jamii_core_pushSend;
  "jamii/core/reawap": typeof jamii_core_reawap;
  "jamii/core/vouchers": typeof jamii_core_vouchers;
  "jamii/core/webhooks": typeof jamii_core_webhooks;
  "jamii/county/data": typeof jamii_county_data;
  "jamii/county/hooks": typeof jamii_county_hooks;
  "jamii/county/routes": typeof jamii_county_routes;
  "jamii/cover/daily": typeof jamii_cover_daily;
  "jamii/cover/data": typeof jamii_cover_data;
  "jamii/cover/hooks": typeof jamii_cover_hooks;
  "jamii/cover/routes": typeof jamii_cover_routes;
  "jamii/erp/data": typeof jamii_erp_data;
  "jamii/erp/depth": typeof jamii_erp_depth;
  "jamii/erp/engine": typeof jamii_erp_engine;
  "jamii/erp/hooks": typeof jamii_erp_hooks;
  "jamii/erp/invoices": typeof jamii_erp_invoices;
  "jamii/erp/pay": typeof jamii_erp_pay;
  "jamii/erp/records": typeof jamii_erp_records;
  "jamii/erp/routes": typeof jamii_erp_routes;
  "jamii/erp/shop": typeof jamii_erp_shop;
  "jamii/events/data": typeof jamii_events_data;
  "jamii/events/hooks": typeof jamii_events_hooks;
  "jamii/events/routes": typeof jamii_events_routes;
  "jamii/hub": typeof jamii_hub;
  "jamii/kit": typeof jamii_kit;
  "jamii/lib": typeof jamii_lib;
  "jamii/mail/box": typeof jamii_mail_box;
  "jamii/mail/data": typeof jamii_mail_data;
  "jamii/mail/host": typeof jamii_mail_host;
  "jamii/mail/routes": typeof jamii_mail_routes;
  "jamii/market/data": typeof jamii_market_data;
  "jamii/market/engine": typeof jamii_market_engine;
  "jamii/market/routes": typeof jamii_market_routes;
  "jamii/more/data": typeof jamii_more_data;
  "jamii/more/routes": typeof jamii_more_routes;
  "jamii/more/totp": typeof jamii_more_totp;
  "jamii/netiplay/data": typeof jamii_netiplay_data;
  "jamii/netiplay/routes": typeof jamii_netiplay_routes;
  "jamii/phone/data": typeof jamii_phone_data;
  "jamii/phone/routes": typeof jamii_phone_routes;
  "jamii/phone/rules": typeof jamii_phone_rules;
  "jamii/plus/account": typeof jamii_plus_account;
  "jamii/plus/admin": typeof jamii_plus_admin;
  "jamii/plus/ai": typeof jamii_plus_ai;
  "jamii/plus/automation": typeof jamii_plus_automation;
  "jamii/plus/chat": typeof jamii_plus_chat;
  "jamii/plus/cloud": typeof jamii_plus_cloud;
  "jamii/plus/common": typeof jamii_plus_common;
  "jamii/plus/field": typeof jamii_plus_field;
  "jamii/plus/market": typeof jamii_plus_market;
  "jamii/plus/modules": typeof jamii_plus_modules;
  "jamii/plus/routes": typeof jamii_plus_routes;
  "jamii/plus/school": typeof jamii_plus_school;
  "jamii/plus/social": typeof jamii_plus_social;
  "jamii/plus/spaces": typeof jamii_plus_spaces;
  "jamii/plus/stock": typeof jamii_plus_stock;
  "jamii/plus/travel": typeof jamii_plus_travel;
  "jamii/plus/watch": typeof jamii_plus_watch;
  "jamii/router": typeof jamii_router;
  "jamii/safety": typeof jamii_safety;
  "jamii/schools/desk": typeof jamii_schools_desk;
  "jamii/schools/edu": typeof jamii_schools_edu;
  "jamii/schools/engine": typeof jamii_schools_engine;
  "jamii/schools/hooks": typeof jamii_schools_hooks;
  "jamii/schools/portal": typeof jamii_schools_portal;
  "jamii/schools/routes": typeof jamii_schools_routes;
  "jamii/schools/timetable": typeof jamii_schools_timetable;
  "jamii/social/channels": typeof jamii_social_channels;
  "jamii/social/core": typeof jamii_social_core;
  "jamii/social/data": typeof jamii_social_data;
  "jamii/social/feed": typeof jamii_social_feed;
  "jamii/social/feedManager": typeof jamii_social_feedManager;
  "jamii/social/leaders": typeof jamii_social_leaders;
  "jamii/social/live": typeof jamii_social_live;
  "jamii/social/media": typeof jamii_social_media;
  "jamii/social/routes": typeof jamii_social_routes;
  "jamii/social/seedData": typeof jamii_social_seedData;
  "jamii/social/sounds": typeof jamii_social_sounds;
  "jamii/social/stats": typeof jamii_social_stats;
  "jamii/social/studio": typeof jamii_social_studio;
  "jamii/travel/engine": typeof jamii_travel_engine;
  "jamii/travel/hooks": typeof jamii_travel_hooks;
  "jamii/travel/jobs": typeof jamii_travel_jobs;
  "jamii/travel/layouts": typeof jamii_travel_layouts;
  "jamii/travel/routes": typeof jamii_travel_routes;
  "jamii/travel/seats": typeof jamii_travel_seats;
  "jamii/wallet/approvals": typeof jamii_wallet_approvals;
  "jamii/wallet/customer": typeof jamii_wallet_customer;
  "jamii/wallet/data": typeof jamii_wallet_data;
  "jamii/wallet/family": typeof jamii_wallet_family;
  "jamii/wallet/familyRoutes": typeof jamii_wallet_familyRoutes;
  "jamii/wallet/hooks": typeof jamii_wallet_hooks;
  "jamii/wallet/pay": typeof jamii_wallet_pay;
  "jamii/wallet/routes": typeof jamii_wallet_routes;
  "schema/jamiiAdmin": typeof schema_jamiiAdmin;
  "schema/jamiiAi": typeof schema_jamiiAi;
  "schema/jamiiAuth": typeof schema_jamiiAuth;
  "schema/jamiiBills": typeof schema_jamiiBills;
  "schema/jamiiBusiness": typeof schema_jamiiBusiness;
  "schema/jamiiCare": typeof schema_jamiiCare;
  "schema/jamiiChat": typeof schema_jamiiChat;
  "schema/jamiiClient": typeof schema_jamiiClient;
  "schema/jamiiCore": typeof schema_jamiiCore;
  "schema/jamiiCounty": typeof schema_jamiiCounty;
  "schema/jamiiCover": typeof schema_jamiiCover;
  "schema/jamiiErp": typeof schema_jamiiErp;
  "schema/jamiiEvents": typeof schema_jamiiEvents;
  "schema/jamiiMail": typeof schema_jamiiMail;
  "schema/jamiiMarket": typeof schema_jamiiMarket;
  "schema/jamiiNetiplay": typeof schema_jamiiNetiplay;
  "schema/jamiiPhone": typeof schema_jamiiPhone;
  "schema/jamiiPlus": typeof schema_jamiiPlus;
  "schema/jamiiSchools": typeof schema_jamiiSchools;
  "schema/jamiiSocial": typeof schema_jamiiSocial;
  "schema/jamiiTravel": typeof schema_jamiiTravel;
  "schema/jamiiWallet": typeof schema_jamiiWallet;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
