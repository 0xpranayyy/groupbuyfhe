import React from "react";
import ReactDOM from "react-dom/client";
import { usePublicClient, useWalletClient } from "wagmi";
// PrivyProvider drives wagmi's connector state, so WagmiProvider must come from @privy-io/wagmi,
// not wagmi itself, to stay in sync with it.
import { WagmiProvider } from "@privy-io/wagmi";
import { PrivyProvider } from "@privy-io/react-auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CofheProvider } from "@cofhe/react";
import { wagmiConfig } from "./lib/wagmi";
import { cofheConfig } from "./lib/cofhe";
import { PRIVY_APP_ID, privyConfig } from "./lib/privy";
import App from "./App";
import { ToastContainer } from "./components/ToastContainer";
import "./index.css";

const queryClient = new QueryClient();

function CofheBridge({ children }: { children: React.ReactNode }) {
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  return (
    <CofheProvider config={cofheConfig} publicClient={publicClient} walletClient={walletClient ?? undefined}>
      {children}
    </CofheProvider>
  );
}

function Root() {
  if (!PRIVY_APP_ID) {
    return (
      <div style={{ padding: 40, fontFamily: "monospace" }}>
        Set <code>VITE_PRIVY_APP_ID</code> in <code>frontend/.env.local</code> (see{" "}
        <code>frontend/.env.example</code>), then reload.
      </div>
    );
  }

  return (
    <PrivyProvider appId={PRIVY_APP_ID} config={privyConfig}>
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig}>
          <CofheBridge>
            <App />
            <ToastContainer />
          </CofheBridge>
        </WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
