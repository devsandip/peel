import { createRoot } from "react-dom/client";
import { IphoneApp } from "./phone";
import { NativeAccountBoundary } from "../../web/src/native-account-boundary";
import "../../web/src/styles.css";
import "./phone.css";

createRoot(document.getElementById("root")!).render(
  <NativeAccountBoundary>
    {(cloudAccount) => <IphoneApp cloudAccount={cloudAccount} />}
  </NativeAccountBoundary>,
);
