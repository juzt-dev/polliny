import Link from "next/link";

export function Brand() {
  return (
    <Link href="/demo" className="brand" aria-label="Polliny home">
      <span className="brand-dot" aria-hidden />
      polliny
    </Link>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <p className="disclosure">Affiliate link: the recommender may earn a commission.</p>
        <p>Runs on Solana devnet with test USDC. No real money moves.</p>
      </div>
    </footer>
  );
}
