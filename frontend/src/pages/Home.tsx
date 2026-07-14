import Header from '../components/layout/Header'
import Footer from '../components/layout/Footer'
import HeroSection from '../components/home/HeroSection'
import TrustStrip from '../components/home/TrustStrip'
import HowItWorks from '../components/home/HowItWorks'
import StakeholderValue from '../components/home/StakeholderValue'
import AuditTrailSection from '../components/home/AuditTrailSection'
import FinalCTA from '../components/home/FinalCTA'

export default function Home() {
  return (
    <>
      <title>BPOptima — Governed Decision Infrastructure</title>
      <meta name="description" content="BPOptima structures your policy documents, evidence, and operational records into versioned, human-approved rule systems. Every decision is traceable. No rule activates without approval." />
      <Header />
      <main>
        <HeroSection />
        <TrustStrip />
        <HowItWorks />
        <StakeholderValue />
        <AuditTrailSection />
        <FinalCTA />
      </main>
      <Footer />
    </>
  )
}
