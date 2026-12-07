import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: lets phones and other devices on the network load the dev server and its HMR socket.
  // Next matches hostnames label by label: `*` is exactly one label, `**` (leading only) is one or more.
  allowedDevOrigins: [
    "*.*.*.*", // any IPv4 address, e.g. 192.168.1.23 or 10.0.0.5
    "**.local", // mDNS names, e.g. my-laptop.local
    "**.lan",
    "**.ngrok-free.app", // tunnels
    "**.ngrok.io",
    "**.trycloudflare.com",
    "**.loca.lt",
  ],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "utfs.io" },
      { protocol: "https", hostname: "*.ufs.sh" },
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "fastly.picsum.photos" },
    ],
  },
  serverExternalPackages: ["qrcode"],
};

export default nextConfig;
