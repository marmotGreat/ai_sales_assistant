import type { Metadata } from "next";
import Workspace from "../../concepts/Workspace";
import "./studio.css";
import "./sales-order.css";
import "./room-studio.css";
export const metadata: Metadata = {
  title: "NineClaw · AI Sales Agent",
  icons: { icon: { url: "/nineclaw-logo.webp", type: "image/webp", sizes: "96x96" } },
  description: "Sales inquiries, source review and room planning.",
};
export default function Page(){return <Workspace/>;}
