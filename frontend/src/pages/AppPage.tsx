import { Link } from "react-router-dom";
import { useAccount, useChainId } from "wagmi";
import { usePrivy } from "@privy-io/react-auth";
import { Logo } from "../components/Logo";
import { STACKUP_ADDRESS, STACKUP_CHAIN_ID, DealStatusLabel } from "../lib/contract";
import { useDeal, useMyBid } from "../lib/useDeal";
import { TierLadder } from "../components/TierLadder";
import { BidForm } from "../components/BidForm";
import { MyBidPanel } from "../components/MyBidPanel";
import { AdminPanel } from "../components/AdminPanel";
import { Countdown } from "../components/Countdown";
import { WrongNetworkBanner } from "../components/WrongNetworkBanner";

function ConnectButton() {
  const { address, isConnected } = useAccount();
  const { ready, authenticated, login, logout } = usePrivy();

  if (isConnected && address) {
    return (
      <button className="num" onClick={() => logout()}>
        {address.slice(0, 6)}…{address.slice(-4)}
      </button>
    );
  }

  return (
    <button className="primary" disabled={!ready || authenticated} onClick={() => login()}>
      {!ready ? "Loading…" : authenticated ? "Connecting…" : "Connect wallet"}
    </button>
  );
}

export default function AppPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const onRightNetwork = !isConnected || chainId === STACKUP_CHAIN_ID;
  const deal = useDeal();
  const bid = useMyBid(address);

  const statusClass = ["status-open", "status-evaluating", "status-cleared", "status-dissolved"][
    deal.status ?? 0
  ];

  const isSeller =
    Boolean(address && deal.seller && address.toLowerCase() === deal.seller.toLowerCase());

  const seatsLeft =
    deal.maxBidders !== undefined && deal.biddersCount !== undefined
      ? deal.maxBidders - deal.biddersCount
      : undefined;

  const refetchAll = () => {
    deal.refetch();
    bid.refetch?.();
  };

  const showLifecycleActions =
    address &&
    onRightNetwork &&
    (deal.status === 0 || deal.status === 1 || (isSeller && (deal.status === 2 || deal.status === 3)));

  return (
    <>
      <nav className="app-nav">
        <Link to="/" className="logo-link">
          <Logo size={24} />
        </Link>
        <ConnectButton />
      </nav>

      <div className="app-body">
        <WrongNetworkBanner />
        {!STACKUP_ADDRESS ? (
          <div className="card">
            <h2>No deal configured</h2>
            <p className="muted">
              Set <code>VITE_STACKUP_ADDRESS</code> in <code>frontend/.env.local</code> to the deployed StackUp
              contract address (see <code>contracts/scripts/deploy.ts</code>), then reload.
            </p>
          </div>
        ) : deal.loadError ? (
          <div className="card">
            <h2>Couldn't load deal</h2>
            <p className="muted">
              Check that <code>VITE_STACKUP_ADDRESS</code> and <code>VITE_CHAIN_ID</code> match a deployed
              StackUp contract on the network your wallet is using, then reload.
            </p>
          </div>
        ) : deal.status === undefined ? (
          <div className="card skeleton-card">
            <div className="skeleton-line" style={{ width: "40%" }} />
            <div className="skeleton-line" style={{ width: "70%" }} />
          </div>
        ) : (
          <>
            <div className="card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ marginBottom: 0 }}>Deal status</h2>
                <span className={`status-pill ${statusClass}`}>{DealStatusLabel[deal.status ?? 0]}</span>
              </div>
              <p className="muted">
                <span className="num">{deal.biddersCount ?? "…"}</span> sealed bid(s)
                {deal.maxBidders !== undefined && (
                  <>
                    {" "}
                    · <span className="num">{seatsLeft ?? "…"}</span> seat(s) left of {deal.maxBidders}
                  </>
                )}
              </p>
              <p className="muted" style={{ fontSize: "0.85rem" }}>
                Encryption hides bid contents, not identities — one person can still bid from many wallets.
                After clearing, claim before the window ends or forfeit the refund to the seller.
              </p>
              {deal.status === 0 && deal.biddingDeadline && (
                <Countdown deadline={deal.biddingDeadline} />
              )}
              {deal.status === 2 && deal.claimDeadline !== undefined && deal.claimDeadline > 0 && (
                <Countdown
                  deadline={deal.claimDeadline}
                  openSuffix="left in the claim window"
                  closedLabel="Claim window closed"
                />
              )}
            </div>

            <TierLadder
              priceTiers={deal.priceTiers}
              minQualifyingQty={deal.minQualifyingQty}
              status={deal.status}
              clearingPrice={deal.clearingPrice}
              clearingTierIndex={deal.clearingTierIndex}
              weiPerCredit={deal.weiPerCredit}
            />

            {!address && (
              <div className="card">
                <p className="muted">Connect a wallet to bid or manage this deal.</p>
              </div>
            )}

            {address && onRightNetwork && deal.status === 0 && !bid.exists && (
              <BidForm
                depositWei={deal.depositWei}
                priceTiers={deal.priceTiers}
                maxQuantityPerBidder={deal.maxQuantityPerBidder}
                biddersCount={deal.biddersCount}
                maxBidders={deal.maxBidders}
                onSubmitted={refetchAll}
              />
            )}

            {address && onRightNetwork && bid.exists && (
              <MyBidPanel
                status={deal.status}
                claimDeadline={deal.claimDeadline}
                bid={bid}
                onChanged={refetchAll}
              />
            )}

            {showLifecycleActions && (
              <AdminPanel
                status={deal.status}
                tierCount={deal.tierCount}
                biddingDeadline={deal.biddingDeadline}
                claimDeadline={deal.claimDeadline}
                isSeller={isSeller}
                onChanged={refetchAll}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
