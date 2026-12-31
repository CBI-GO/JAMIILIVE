import { defineSchema } from "convex/server";
import { jamiiAuthTables } from "./schema/jamiiAuth";
import { jamiiClientTables } from "./schema/jamiiClient";
import { jamiiCoreTables } from "./schema/jamiiCore";
import { jamiiWalletTables } from "./schema/jamiiWallet";
import { jamiiBillsTables } from "./schema/jamiiBills";
import { jamiiMarketTables } from "./schema/jamiiMarket";
import { jamiiEventsTables } from "./schema/jamiiEvents";
import { jamiiSocialTables } from "./schema/jamiiSocial";
import { jamiiTravelTables } from "./schema/jamiiTravel";
import { jamiiBusinessTables } from "./schema/jamiiBusiness";
import { jamiiSchoolsTables } from "./schema/jamiiSchools";
import { jamiiCoverTables } from "./schema/jamiiCover";
import { jamiiAdminTables } from "./schema/jamiiAdmin";
import { jamiiErpTables } from "./schema/jamiiErp";
import { jamiiCountyTables } from "./schema/jamiiCounty";
import { jamiiChatTables } from "./schema/jamiiChat";
import { jamiiAiTables } from "./schema/jamiiAi";
import { jamiiNetiplayTables } from "./schema/jamiiNetiplay";
import { jamiiPlusTables } from "./schema/jamiiPlus";
import { jamiiMailTables } from "./schema/jamiiMail";
import { jamiiPhoneTables } from "./schema/jamiiPhone";
import { jamiiCbiTables } from "./schema/jamiiCbi";
import { jamiiBookTables } from "./schema/jamiiBook";
import { jamiiProsTables } from "./schema/jamiiPros";
import { jamiiAdvertsTables } from "./schema/jamiiAdverts";
import { jamiiNewsTables } from "./schema/jamiiNews";
import { jamiiVoiceTables } from "./schema/jamiiVoice";
import { jamiiCareTables } from "./schema/jamiiCare";

export default defineSchema({
  ...jamiiAuthTables,
  ...jamiiClientTables,
  ...jamiiCoreTables,
  ...jamiiWalletTables,
  ...jamiiBillsTables,
  ...jamiiMarketTables,
  ...jamiiEventsTables,
  ...jamiiSocialTables,
  ...jamiiTravelTables,
  ...jamiiBusinessTables,
  ...jamiiSchoolsTables,
  ...jamiiCoverTables,
  ...jamiiAdminTables,
  ...jamiiErpTables,
  ...jamiiCountyTables,
  ...jamiiChatTables,
  ...jamiiAiTables,
  ...jamiiNetiplayTables,
  ...jamiiPlusTables,
  ...jamiiCareTables,
  ...jamiiMailTables,
  ...jamiiPhoneTables,
  ...jamiiCbiTables,
  ...jamiiVoiceTables,
  ...jamiiNewsTables,
  ...jamiiAdvertsTables,
  ...jamiiBookTables,
  ...jamiiProsTables,
});
