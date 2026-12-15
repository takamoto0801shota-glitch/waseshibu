import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AstroFocus",
    short_name: "AstroFocus",
    description: "勉強しなきゃ、でもしたくない。そんな時に。",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "browser"],
    background_color: "#0a1424",
    theme_color: "#0a1424",
    lang: "ja",
    dir: "ltr",
    orientation: "portrait",
    categories: ["education", "productivity"],
    icons: [
      {
        src: "/icon",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
