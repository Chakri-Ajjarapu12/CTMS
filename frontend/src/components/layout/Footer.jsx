import { Link, useLocation } from 'react-router-dom';
import { Bus, Clock, Mail, MapPin, Phone } from 'lucide-react';
import './Footer.css';

/**
 * Institutional footer with clearly marked replaceable contact placeholders.
 */
export function Footer() {
  const currentYear = new Date().getFullYear();
  const location = useLocation();
  const onHomePage = location.pathname === '/';

  return (
    <footer id="contact" className="ctms-footer">
      <div className="container">
        <div className="ctms-footer__grid">
          <div>
            <div className="ctms-footer__brand">
              <span className="ctms-footer__mark" aria-hidden="true">
                <Bus size={20} />
              </span>
              <div>
                <div style={{ color: '#FFFFFF', fontWeight: 800, fontSize: '1.05rem' }}>
                  CTMS
                </div>
                <div style={{ color: 'rgba(255,255,255,0.72)', fontSize: '0.78rem' }}>
                  College Transportation Management System
                </div>
              </div>
            </div>
            <p className="ctms-footer__text">
              Centralized campus transportation platform for Aditya Institute of Technology and
              Management (AITAM), connecting administrators, students, drivers, and faculty.
            </p>
          </div>

          <div>
            <h2 className="ctms-footer__heading">Quick Links</h2>
            <ul className="ctms-footer__list">
              <li>
                <Link className="ctms-footer__link" to="/">
                  Home
                </Link>
              </li>
              <li>
                <a className="ctms-footer__link" href={onHomePage ? '#roles' : '/#roles'}>
                  User Roles
                </a>
              </li>
              <li>
                <a className="ctms-footer__link" href={onHomePage ? '#features' : '/#features'}>
                  Planned Capabilities
                </a>
              </li>
              <li>
                <a className="ctms-footer__link" href={onHomePage ? '#status' : '/#status'}>
                  System Status
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="ctms-footer__heading">Transport Office (Placeholders)</h2>
            <ul className="ctms-footer__list">
              <li className="ctms-footer__item">
                <MapPin size={16} aria-hidden="true" />
                <span>AITAM Campus Address Placeholder, Tekkali, AP</span>
              </li>
              <li className="ctms-footer__item">
                <Phone size={16} aria-hidden="true" />
                <span>+91 (000) 000-0000 [placeholder]</span>
              </li>
              <li className="ctms-footer__item">
                <Mail size={16} aria-hidden="true" />
                <span>transport@example-aitam.edu [placeholder]</span>
              </li>
              <li className="ctms-footer__item">
                <Clock size={16} aria-hidden="true" />
                <span>Mon - Sat: 07:30 AM - 06:00 PM [placeholder]</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="ctms-footer__bottom">
          <span>
            &copy; {currentYear} CTMS &mdash; Aditya Institute of Technology and Management
            (AITAM).
          </span>
          <span>Project Foundation &bull; Replace placeholders with official institute details.</span>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
