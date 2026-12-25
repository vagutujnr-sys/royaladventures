import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Facebook,
  Instagram,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  UserRound,
  X,
  Youtube,
} from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { AccountLoginDialog } from "@/components/account-login-dialog";
import logo from "@/assets/logo.png";

const navigation = [
  ["Home", "/"],
  ["About Us", "/about"],
  ["Explore Cayman", "/explore-cayman"],
  ["Rental Gear", "/rental-gear"],
  ["Boats", "/boats"],
  ["Packages", "/packages"],
  ["Contact Us", "/contact"],
] as const;

const footerNavigation = [
  ["Home", "/"],
  ["Explore Cayman", "/explore-cayman"],
  ["Rental Gear", "/rental-gear"],
  ["Boats", "/boats"],
  ["Packages", "/packages"],
  ["FAQs", "/faqs"],
  ["About Us", "/about"],
  ["Contact Us", "/contact"],
] as const;

export function SiteLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  function openLogin() {
    setMenuOpen(false);
    setLoginOpen(true);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 35);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  if (pathname.startsWith("/admin")) {
    return (
      <>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <main id="main">{children}</main>
      </>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className={`site-header ${scrolled || menuOpen || loginOpen ? "is-scrolled" : ""}`}>
        <div className="nav-container">
          <a href="/" aria-label="Royal Adventures Cayman home" className="brand">
            <img src={logo} alt="Royal Adventures Cayman" width="184" height="100" />
          </a>
          <nav aria-label="Main navigation" className="desktop-nav">
            {navigation.map(([name, path]) => (
              <a
                key={path}
                href={path}
                className={pathname === path ? "active" : undefined}
                aria-current={pathname === path ? "page" : undefined}
              >
                {name}
              </a>
            ))}
            <button
              className="account-login-link account-login-icon-button"
              type="button"
              aria-label="Account Login"
              title="Account Login"
              aria-haspopup="dialog"
              aria-expanded={loginOpen}
              onClick={openLogin}
            >
              <span className="account-login-icon" aria-hidden="true">
                <UserRound size={20} />
                <LockKeyhole className="account-login-lock" size={11} />
              </span>
              <span>Login</span>
            </button>
          </nav>
          <button
            className="menu-toggle"
            type="button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
        {menuOpen && (
          <nav id="mobile-navigation" className="mobile-nav" aria-label="Mobile navigation">
            {navigation.map(([name, path]) => (
              <a
                key={path}
                href={path}
                onClick={() => setMenuOpen(false)}
                aria-current={pathname === path ? "page" : undefined}
              >
                {name}
                <ArrowRight size={16} />
              </a>
            ))}
            <button
              className="account-login-link"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={loginOpen}
              onClick={openLogin}
            >
              Account Login
              <span className="account-login-icon" aria-hidden="true">
                <UserRound size={20} />
                <LockKeyhole className="account-login-lock" size={11} />
              </span>
            </button>
          </nav>
        )}
      </header>
      <AccountLoginDialog open={loginOpen} onOpenChange={setLoginOpen} />
      <main id="main">{children}</main>
      <footer>
        <div className="container footer-grid">
          <div className="footer-brand">
            <img src={logo} alt="Royal Adventures Cayman" width="174" height="94" />
            <p>
              Explore. Discover. Adventure.
              <br />
              Grand Cayman awaits!
            </p>
          </div>
          <div className="footer-column">
            <h3>Quick links</h3>
            {footerNavigation.map(([name, path]) => (
              <a key={path} href={path}>
                {name}
              </a>
            ))}
          </div>
          <div className="footer-column">
            <h3>Rental categories</h3>
            {["Snorkel Gear", "Paddleboards", "Kayaks", "Beach Gear", "Coolers & Accessories"].map(
              (name) => (
                <a href="/rental-gear" key={name}>
                  {name}
                </a>
              ),
            )}
          </div>
          <div className="footer-column contact-column">
            <h3>Get in touch</h3>
            <a className="footer-contact-link" href="/contact">
              <MapPin size={16} /> Grand Cayman, Cayman Islands
            </a>
            <a className="footer-contact-link" href="/contact">
              <Mail size={16} /> Contact details coming soon
            </a>
            <div className="socials" aria-label="Social profiles coming soon">
              <span aria-label="Facebook profile coming soon" title="Facebook · coming soon">
                <Facebook size={16} />
              </span>
              <span aria-label="Instagram profile coming soon" title="Instagram · coming soon">
                <Instagram size={16} />
              </span>
              <span aria-label="YouTube profile coming soon" title="YouTube · coming soon">
                <Youtube size={17} />
              </span>
            </div>
            <span className="contact-note">Reservation contact details coming soon.</span>
          </div>
        </div>
        <div className="container footer-bottom">
          <p>© 2026 Royal Adventures Cayman. All rights reserved.</p>
          <span>Experience the Cayman difference.</span>
          <div className="developer-credit">
            Developed by <strong>CodemathPHP</strong>
          </div>
          <a href="/">Back to top ↑</a>
        </div>
      </footer>
    </>
  );
}
