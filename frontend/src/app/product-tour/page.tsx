import type { Metadata } from "next";
import { PublicProductTour } from "../../concepts/PublicProductTour";
import "../concepts/studio.css";

export const metadata: Metadata = {
  title: "Product Tour · AI Sale Agent",
  description: "Explore the sales workspace, inquiry review, room planning, stock checks and quotations.",
  icons: { icon: "/nineclaw-logo.webp" },
};

export default function Page() { return <PublicProductTour/>; }
