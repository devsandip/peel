import { createRoot } from "react-dom/client";
import { IphoneApp } from "./phone";
import "../../web/src/styles.css";
import "./phone.css";

createRoot(document.getElementById("root")!).render(<IphoneApp />);
