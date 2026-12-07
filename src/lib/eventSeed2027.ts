/**
 * Oil, gas and energy conferences, summits and exhibitions for 2027,
 * supplied by the admin on 7 Dec 2026. Imported from Admin → Events.
 * Dates are ISO (YYYY-MM-DD) like the Events form. Ids are fixed, so the
 * import can be run again without creating duplicates.
 * No registration links yet: add each organiser's own page via Edit.
 */
export interface EventSeedRow {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  location: string;
  description: string;
  region: string;
  /** Cloudinary links: cover 1920x640, logo 400x400 transparent PNG. Fill in, then re-import or use Edit. */
  imageUrl?: string;
  logoUrl?: string;
}

export const EVENT_SEED_2027: EventSeedRow[] = [
  // Asia & Middle East
  { id: "india-energy-week-2027", title: "India Energy Week 2027", date: "2027-01-28", endDate: "2027-01-31", location: "New Town Convention Centre, Kolkata, India", region: "Asia & Middle East",
    description: "The 5th edition brings together global exhibitors and startups across oil, gas, biofuels and green hydrogen." },
  { id: "spe-hses-2027", title: "SPE International Health, Safety, Environment, and Sustainability Conference and Exhibition", date: "2027-01-18", endDate: "2027-01-20", location: "Abu Dhabi, UAE", region: "Asia & Middle East",
    description: "Health, safety, environment and sustainability in oil and gas." },
  { id: "iptc-2027", title: "International Petroleum Technology Conference (IPTC) 2027", date: "2027-03-24", endDate: "2027-03-26", location: "Bangkok, Thailand", region: "Asia & Middle East",
    description: "Drilling, completions, reservoir management and energy analytics." },
  { id: "meos-geo-2027", title: "MEOS GEO 2027", date: "2027-09-14", endDate: "2027-09-16", location: "Exhibition World Bahrain, Bahrain", region: "Asia & Middle East",
    description: "Middle East oil, gas and geosciences." },
  { id: "adipec-2027", title: "ADIPEC 2027", date: "2027-11-01", endDate: "2027-11-04", location: "Abu Dhabi, UAE", region: "Asia & Middle East",
    description: "One of the largest global energy exhibitions and conferences, covering upstream, downstream, AI and the energy transition." },
  // North America
  { id: "nape-summit-2027", title: "NAPE Summit 2027", date: "2027-02-03", endDate: "2027-02-05", location: "Houston, Texas, USA", region: "North America",
    description: "Upstream energy dealmaking and exploration." },
  { id: "spe-hftc-2027", title: "SPE Hydraulic Fracturing Technology Conference and Exhibition 2027", date: "2027-02-02", endDate: "2027-02-04", location: "The Woodlands, Texas, USA", region: "North America",
    description: "Completions and production operations." },
  { id: "otc-2027", title: "Offshore Technology Conference (OTC) 2027", date: "2027-05-03", endDate: "2027-05-05", location: "Houston, Texas, USA", region: "North America",
    description: "Offshore energy development and technology." },
  { id: "urtec-2027", title: "Unconventional Resources Technology Conference (URTeC) 2027", date: "2027-05-03", endDate: "2027-05-05", location: "Houston, Texas, USA", region: "North America",
    description: "Unconventional oil and gas exploration and production." },
  { id: "seg-aapg-image-2027", title: "SEG-AAPG IMAGE 2027", date: "2027-08-30", endDate: "2027-09-02", location: "Houston, Texas, USA", region: "North America",
    description: "Applied geoscience and energy." },
  { id: "gastech-2027", title: "Gastech 2027", date: "2027-09-14", endDate: "2027-09-17", location: "George R. Brown Convention Center, Houston, Texas, USA", region: "North America",
    description: "Natural gas, LNG, hydrogen and climate technology." },
  { id: "pbios-2027", title: "Permian Basin International Oil Show (PBIOS 2027)", date: "2027-10-19", endDate: "2027-10-21", location: "Ector County Coliseum, Odessa, Texas, USA", region: "North America",
    description: "Permian Basin oil and gas industry show." },
  // Europe
  { id: "stocexpo-2027", title: "StocExpo 2027", date: "2027-03-09", endDate: "2027-03-10", location: "", region: "Europe",
    description: "Tank storage and energy infrastructure." },
  { id: "methane-mitigation-europe-2027", title: "Methane Mitigation Europe Summit 2027", date: "2027-03-16", endDate: "2027-03-18", location: "Amsterdam, Netherlands", region: "Europe",
    description: "Reducing methane emissions across energy operations." },
  { id: "asme-pvp-2027", title: "ASME PVP 2027: Pressure Vessels & Piping Conference", date: "2027-07-25", endDate: "2027-07-30", location: "Paris Marriott Rive Gauche Hotel & Conference Center, Paris, France", region: "Europe",
    description: "Pressure vessels and piping." },
  { id: "spe-offshore-europe-2027", title: "SPE Offshore Europe 2027", date: "2027-09-07", endDate: "2027-09-09", location: "P&J Live, Aberdeen, UK", region: "Europe",
    description: "North Sea and international offshore oil and gas." },
  // Latin America, Africa & Oceania
  { id: "fpso-brazil-2027", title: "FPSO Brazil Congress 2027", date: "2027-02-23", endDate: "2027-02-26", location: "Rio de Janeiro, Brazil", region: "Latin America, Africa & Oceania",
    description: "Floating production, storage and offloading projects." },
  { id: "offshore-decommissioning-apac-2027", title: "Offshore Decommissioning APAC Summit 2027", date: "2027-03-18", endDate: "2027-03-19", location: "Perth, Australia", region: "Latin America, Africa & Oceania",
    description: "Offshore infrastructure decommissioning in Asia-Pacific." },
  { id: "fpso-africa-2027", title: "FPSO Africa Congress 2027", date: "2027-04-07", endDate: "2027-04-10", location: "Cape Town, South Africa", region: "Latin America, Africa & Oceania",
    description: "Offshore oil and gas development in Africa." },
  { id: "seogs-2027", title: "Suriname Energy, Oil & Gas Summit (SEOGS) 2027", date: "2027-06-01", location: "Paramaribo, Suriname", region: "Latin America, Africa & Oceania",
    description: "Held in June 2027; exact dates to be confirmed." },
  { id: "otc-brasil-2027", title: "OTC Brasil 2027", date: "2027-10-26", endDate: "2027-10-28", location: "Rio de Janeiro, Brazil", region: "Latin America, Africa & Oceania",
    description: "Offshore oil and gas technology." },
];
