import type { Metadata } from "next";
import Workspace from "../../concepts/Workspace";
import "./studio.css";
import "./sales-order.css";
import "./room-studio.css";
export const metadata:Metadata={title:"AI Sales Agent · Sales workspace",description:"Sales inquiries, source review and room planning."};
export default function Page(){return <Workspace/>;}
