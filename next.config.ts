import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets phones on your Wi-Fi load the dev server by IP address.
  allowedDevOrigins: ["*.local", "192.168.*.*", "10.*.*.*", "172.*.*.*"],
};

export default nextConfig;
