/** Which papers each kind of business must show, and the 47 counties. The admin checks every paper by hand on the official register. */
export const COUNTIES = ["Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo Marakwet", "Embu", "Garissa", "Homa Bay", "Isiolo", "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa", "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya", "Taita Taveta", "Tana River", "Tharaka Nithi", "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga", "Wajir", "West Pokot"] as const;

export type Paper = { key: string; label: string; must: boolean; expires?: boolean; by?: string; hint?: string };
const ID: Paper[] = [{ key: "id_front", label: "Your ID, front", must: true }, { key: "id_back", label: "Your ID, back", must: false }];
const BIZ: Paper[] = [
  { key: "registration", label: "Business registration certificate", must: true, by: "Business Registration Service (eCitizen)" },
  { key: "permit", label: "County business permit", must: true, expires: true, by: "Your county" },
  { key: "kra_pin", label: "KRA PIN certificate", must: false, by: "KRA iTax" },
];
const lic = (label: string, by: string, must = true): Paper => ({ key: "licence", label, by, must, expires: true });
const place = (label: string, by: string, must = true): Paper => ({ key: "licence2", label, by, must, expires: true });
const FOOD = lic("Food hygiene licence", "County public health office", false);

/** Extra papers by "category" or "category/kind" (the more exact one wins). */
const EXTRA: Record<string, Paper[]> = {
  "retail/liquor": [lic("Liquor licence", "County liquor board")], "retail/butchery": [FOOD], "retail/agrovet": [lic("Agrovet licence", "Pest Control Products Board / Veterinary Medicines Directorate")],
  food: [FOOD], "food/bar": [lic("Liquor licence", "County liquor board"), place("Food hygiene licence", "County public health office", false)], "food/club": [lic("Liquor licence", "County liquor board"), place("Food hygiene licence", "County public health office", false)],
  stays: [lic("Tourism licence", "Tourism Regulatory Authority", false)],
  health: [lic("Practising licence", "Kenya Medical Practitioners and Dentists Council, Clinical Officers Council or Nursing Council"), place("Health facility licence", "Kenya Medical Practitioners and Dentists Council")],
  "health/pharmacy": [lic("Pharmacist or technologist licence", "Pharmacy and Poisons Board"), place("Premises licence", "Pharmacy and Poisons Board")],
  "health/lab": [lic("Laboratory licence", "Kenya Medical Laboratory Technicians and Technologists Board")], "health/vet": [lic("Practising licence", "Kenya Veterinary Board")],
  "health/optical": [lic("Practising licence", "Health regulator for your profession")], "health/physio": [lic("Practising licence", "Health regulator for your profession")],
  "media/tv": [lic("Broadcasting licence", "Communications Authority of Kenya")], "media/radio": [lic("Broadcasting licence", "Communications Authority of Kenya")], "media/news": [lic("Media council registration", "Media Council of Kenya", false)],
  education: [lic("School registration certificate", "Ministry of Education or TVETA")],
  transport: [lic("Operator licence", "National Transport and Safety Authority", false)], "transport/sacco": [lic("SACCO or company operator licence", "National Transport and Safety Authority")], "transport/bus": [lic("Operator licence", "National Transport and Safety Authority")], "transport/courier": [lic("Courier licence", "Communications Authority of Kenya", false)],
  "auto/fuel": [lic("Petroleum licence", "Energy and Petroleum Regulatory Authority")],
  "events/tours": [lic("Tour operator licence", "Tourism Regulatory Authority")],
  "professional/law": [lic("Practising certificate of the advocate", "Law Society of Kenya")], "professional/accounting": [lic("Practising certificate", "Institute of Certified Public Accountants of Kenya")],
  "professional/realestate": [lic("Estate agent registration", "Estate Agents Registration Board")], "professional/insurance": [lic("Insurance agent licence", "Insurance Regulatory Authority")],
  "professional/architect": [lic("Practising licence", "Engineers Board of Kenya or Board of Registration of Architects")],
  "property/manager": [lic("Estate agent registration", "Estate Agents Registration Board")],
  "faith/church": [lic("Society registration certificate", "Registrar of Societies", false)], "faith/ngo": [lic("NGO registration certificate", "Public Benefit Organisations Authority", false)],
  "trades/electrician": [lic("Electrician licence", "Energy and Petroleum Regulatory Authority", false)], "trades/security": [lic("Security company registration", "Private Security Regulatory Authority")], "trades/gas": [lic("LPG licence", "Energy and Petroleum Regulatory Authority")],
};
/** Small traders and groups can start with an ID only: they may have no registration certificate. */
const LIGHT = new Set(["trades", "online", "faith", "agri", "other", "media/podcast", "food/kibanda", "retail/duka", "transport/boda", "transport/taxi", "stays/airbnb", "property/landlord"]);

export function papersFor(cat?: string, sub?: string): Paper[] {
  const light = LIGHT.has(cat ?? "") || LIGHT.has(`${cat}/${sub}`), extra = EXTRA[`${cat}/${sub}`] ?? EXTRA[cat ?? ""] ?? [];
  return [...ID, ...BIZ.map((p) => (light ? { ...p, must: false } : p)), ...extra];
}
export const PAPER_KEYS = ["id_front", "id_back", "kra_pin", "registration", "permit", "licence", "licence2"] as const;
/** What is still missing before Jamii can say yes. */
export const missingPapers = (cat: string | undefined, sub: string | undefined, have: Iterable<string>) => { const h = new Set(have); return papersFor(cat, sub).filter((p) => p.must && !h.has(p.key)); };
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 30, 7 and 0 days before a paper ends, then once a week for a month. */
export function remindNow(expiresOn: string, today: string) {
  const left = Math.round((Date.parse(expiresOn) - Date.parse(today)) / 864e5);
  return { left, tell: left === 30 || left === 7 || left === 0 || (left < 0 && left >= -28 && left % 7 === 0) };
}
