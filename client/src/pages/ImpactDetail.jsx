import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineSparkles, HiOutlineArrowLeft } from 'react-icons/hi2';
import { IconTile } from '../components/ui';
import './LandingPage.css';
import './Dashboard.css';

const ImpactDetail = () => {
  const { id } = useParams();
  const { t } = useTranslation();

  const titleMap = {
    'women-empowerment': t('impactDetail.womenEmpowerment', 'Women Empowerment'),
    'first-job': t('impactDetail.firstJob', 'First Job Initiatives'),
    'local-heroes': t('impactDetail.localHeroes', 'Local Hero Stories'),
    'ngo-partners': t('impactDetail.ngoPartners', 'NGO Partnerships')
  };

  const title = titleMap[id] || t('impactDetail.socialImpact', 'Social Impact');

  return (
    <div className="lp-root" style={{ padding: '48px 16px 64px' }}>
      <div className="container" style={{ maxWidth: '640px' }}>
        <div className="gl gl-static" style={{ padding: '40px 28px', textAlign: 'center', borderRadius: '30px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
            <IconTile icon={HiOutlineSparkles} tone="inf" size="lg" />
          </div>
          <span className="pl inf" style={{ marginBottom: '12px' }}>Community Impact</span>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2.1rem)', fontWeight: 900, color: 'var(--navy, #0B1E4F)', margin: '0 0 12px' }}>{title}</h1>
          <p style={{ color: 'var(--ink-2, #4E5F85)', fontSize: '0.96rem', lineHeight: 1.6, margin: '0 0 28px' }}>
            {t('impactDetail.workingOnIt', { title, defaultValue: `We are actively working on bringing you more details about our ${title} initiatives. Please check back soon for updates.` })}
          </p>
          <Link to="/" className="pb">
            <HiOutlineArrowLeft /> {t('impactDetail.returnHome', 'Return to Home')}
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ImpactDetail;
