/* =====================================================================
   THE RED AND WHITE DESIGN STUDIO — SINGLE SOURCE OF CONTENT
   ---------------------------------------------------------------------
   Everything the client must supply lives in this one file.
   Anything marked "TBC" or placeholder:true is NOT real data.
   After editing, run:  node build.mjs   (regenerates every HTML page)
   ===================================================================== */
window.SITE = {
  studio: {
    name: "The Red and White Design Studio",
    mark: "THE RED AND WHITE",
    sub: "DESIGN STUDIO",
    handle: "@the.redandwhite",
    instagram: "https://www.instagram.com/the.redandwhite/",
    category: "Architecture | Interior design",
    city: "Trichy",
    introTitle: "Spaces that feel like you",
    introSub: "Architecture & Interior Design for Modern Living",
    introLines: ["Thoughtful spaces.", "Timeless design.", "Built around your life."],
    guideName: "Layla",             // the guide character (brand ambassador)
    tagline: "Better spaces, bigger lives",
    // ---- PLACEHOLDERS: replace with real values (all TBC) ----
    phone: "",                      // e.g. "+91 00000 00000"
    email: "",                      // e.g. "hello@yourdomain.com"
    whatsapp: "",                   // digits only with country code, e.g. "919876543210"
    address: "",                    // Trichy street address
    mapUrl: "",                     // Google Maps link
    bio: "",                        // studio bio
  },

  config: {
    // Form delivery: leave blank = front-end demo only (nothing is sent).
    formEndpoint: "",
    // Language: English only for now; copy is structured so a second language can be added.
    languages: ["en"],
    // Brand red is TBC. Terracotta drives the lobby; --brand-red (CSS) is a stand-in.
    brandRed: "TBC",
    conceptImages: true,            // true = project pictures are AI-made concept images (shows a "Concept image" tag). Set false once real photos replace the files in assets/img/projects/
    siteUrl: "",                    // set once a domain is chosen (used for canonical/SEO)
  },

  /* Draft copy — flagged as such in the UI. */
  about: {
    story: "Draft copy: The studio's story goes here. A short, warm paragraph about who you are, where you work and what you care about.",
    approach: [
      { t: "Listen first", d: "Draft copy: how the studio learns how you live or trade before drawing a line." },
      { t: "Design with light", d: "Draft copy: daylight, material and proportion before decoration." },
      { t: "Build it right", d: "Draft copy: detailing and site supervision through to handover." },
    ],
    values: ["Calm", "Honest materials", "Clear communication"],
  },

  services: [
    { t: "Architecture", d: "Draft copy: planning and design of new buildings and extensions." },
    { t: "Interior design", d: "Draft copy: layouts, joinery, lighting and finishes for homes and businesses." },
    { t: "Execution", d: "Draft copy: managing the build so the design arrives as drawn." },
  ],
  process: ["Consult", "Concept", "Detail design", "Build", "Handover"],

  /* Six projects — working titles from the studio's public Instagram captions.
     Pairing (commercial LEFT / homes RIGHT, one of each per stop) is ASSUMED.
     Place/area/year/scope/materials/story are all TBC. hue = placeholder colour only. */
  projects: [
    { slug: "menswear-store-trichy", hero: "assets/img/projects/menswear-store-trichy-1.jpg", stop: 1, side: "L", type: "commercial", typeLabel: "Commercial · Retail",
      name: "The Godfather Menswear", floorName: "GODFATHER", place: "Trichy", hue: 28,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: a two-sentence story about this store will go here once the studio supplies it.", renovation: false },
    { slug: "villa-living-tv-unit", hero: "assets/img/projects/villa-living-tv-unit-1.jpg", stop: 1, side: "R", type: "home", typeLabel: "Home · Renovation",
      name: "Villa Shera: Living Area & TV Unit", floorName: "SHERA LIVING", place: "Location TBC", hue: 22,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: renovation of a 32-year-old villa's living area and TV unit. Real story to come.", renovation: true },
    { slug: "food-court", hero: "assets/img/projects/food-court-1.jpg", stop: 2, side: "L", type: "commercial", typeLabel: "Commercial · Hospitality",
      name: "Food Court", floorName: "FOOD COURT", place: "Location TBC", hue: 12,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: a two-sentence story about this food court will go here.", renovation: false },
    { slug: "walk-in-wardrobe", hero: "assets/img/projects/walk-in-wardrobe-1.jpg", stop: 2, side: "R", type: "home", typeLabel: "Home · Interior",
      name: "Villa Shera: Master Walk-in Wardrobe", floorName: "SHERA WARDROBE", place: "Location TBC", hue: 34,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: a two-sentence story about this wardrobe will go here.", renovation: false },
    { slug: "ice-cream-hub", hero: "assets/img/projects/ice-cream-hub-1.jpg", stop: 3, side: "L", type: "commercial", typeLabel: "Commercial · Retail",
      name: "Ice-Cream Hub", floorName: "ICE-CREAM", place: "Location TBC", hue: 340,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: a two-sentence story about this ice-cream hub will go here.", renovation: false },
    { slug: "olive-bedroom", hero: "assets/img/projects/olive-bedroom-1.jpg", stop: 3, side: "R", type: "home", typeLabel: "Home · Interior",
      name: "Villa Shera: Daughter's Bedroom in Soft Olive", floorName: "SHERA OLIVE", place: "Location TBC", hue: 78,
      area: "TBC", year: "TBC", scope: "TBC", status: "TBC", materials: ["TBC", "TBC", "TBC"],
      story: "Placeholder: a two-sentence story about this bedroom will go here.", renovation: false },
  ],
};
