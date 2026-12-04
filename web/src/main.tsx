import { createRoot } from "react-dom/client";
import { PrivyProvider } from "@privy-io/react-auth";
import { I18nProvider } from "@/lib/i18n";
import { WalletProvider } from "@/lib/wallet";
import { RindeProvider } from "@/lib/rinde";
import App from "@/app/App";
import "./index.css";

document.documentElement.dataset.theme = "cuaderno";

createRoot(document.getElementById("root")!).render(
  <PrivyProvider appId={import.meta.env.VITE_PRIVY_APP_ID || "cmx5ax0ui00ju0jjy0olgdjkm"} config={{ loginMethods: ["email", "google"], appearance: { theme: "light", accentColor: "#0E9F6E" } }}>
    <I18nProvider>
      <WalletProvider>
        <RindeProvider>
          <App />
        </RindeProvider>
      </WalletProvider>
    </I18nProvider>
  </PrivyProvider>,
);
