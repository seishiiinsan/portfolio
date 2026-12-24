export const profile = {
  name: "Gabin Hallosserie",
  role: "Développeur web / logiciel et formateur en IA",
  city: "Castres, France",
  tagline: "De l'idée au produit, je construis des solutions qui ont du sens.",
  about:
    "Actuellement en Master EADL et en alternance, je m'intéresse au développement web, à l'architecture logicielle et aux nouvelles possibilités offertes par l'intelligence artificielle. J'aime concevoir des solutions concrètes et transformer des idées en produits utiles. Je travaille également sur des projets SaaS personnels.",
  goal:
    "Je cherche à développer mon expérience en alternance, lancer des projets SaaS et me construire une activité freelance dans le développement de solutions web.",
  availability: "Alternance en cours · ouvert aux projets freelance et SaaS",
  email: "gabinhalloss@gmail.com",
  links: [
    { label: "GitHub", href: "https://github.com/seishiiinsan" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/gabin-hallosserie/" },
    { label: "Rinku Studio", href: "https://rinku-studio.fr" },
  ],
};

export type Project = {
  title: string;
  year: string;
  role: string;
  description: string;
  tags: string[];
  href?: string;
  /** Capture du projet (chemin sous /public), affichée dans sa boutique. */
  image?: string;
  accent: string;
};

// Contenu provisoire : technologies, liens et visuels à préciser.
export const projects: Project[] = [
  {
    title: "SIVAT",
    year: "2026",
    role: "Chef de projet",
    description:
      "Application web et mobile avec API et synchronisation du système d'information.",
    tags: ["Web", "Mobile", "API"],
    accent: "#e9e4d8",
  },
  {
    title: "Onbo",
    year: "2026",
    role: "Conception et développement, avec Rinku Studio",
    description:
      "SaaS de gestion de l'onboarding client pour agences, freelances et PME.",
    tags: ["SaaS", "Produit"],
    accent: "#dfe6f0",
  },
  {
    title: "Rinku Studio",
    year: "2026",
    role: "Fondation du studio",
    description: "Studio indépendant de deux développeurs, qui conçoit et édite ses propres SaaS.",
    tags: ["Studio", "SaaS"],
    href: "https://rinku-studio.fr",
    image: "/projets/rinku.webp",
    accent: "#f0e0dc",
  },
];

export const services = [
  {
    title: "Développement web full stack",
    text: "Des applications web rapides et maintenables, du front à la base de données.",
    tools: ["Next.js", "TypeScript", "Svelte", "FastAPI"],
  },
  {
    title: "Architecture logicielle",
    text: "Structurer un produit pour qu'il puisse évoluer sans se compliquer.",
    tools: ["PostgreSQL", "MySQL", "Drizzle"],
  },
  {
    title: "SaaS et applications",
    text: "Transformer une idée en produit utilisable, du prototype à la mise en ligne.",
    tools: ["SwiftUI", "API", "Web"],
  },
  {
    title: "IA et formation",
    text: "Intégrer l'IA dans des produits concrets et former les équipes à s'en servir.",
    tools: ["IA générative", "Formation"],
  },
];

export const education = [
  { title: "Master EADL (en alternance)", place: "", period: "2026 – 2028" },
  { title: "Bachelor Développeur Web Full Stack", place: "", period: "2025 – 2026" },
  { title: "BTS Services Informatiques aux Organisations", place: "", period: "2022 – 2024" },
];

export const experiences = [
  { title: "Alternance (Master)", place: "BeProject", period: "En cours" },
  { title: "Stage (Bachelor)", place: "BeProject", period: "2025 – 2026" },
];
