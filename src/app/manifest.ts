import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PropertyHub", short_name: "PropertyHub", description: "Property sales, associates and commission.",
    start_url: "/", scope: "/", display: "standalone", orientation: "portrait", background_color: "#14213d", theme_color: "#14213d",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Associate portal", url: "/associate" }, { name: "Customer portal", url: "/customer" }],
  };
}
