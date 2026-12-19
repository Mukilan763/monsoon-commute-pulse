import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Monsoon & Commute Pulse",
    short_name: "MonsoonPulse",
    description:
      "Live Indian metro weather radar, two-wheeler & cab surge risk index, and crowdsourced waterlogging pulse.",
    start_url: "/",
    display: "standalone",
    background_color: "#070B14",
    theme_color: "#070B14",
  };
}
