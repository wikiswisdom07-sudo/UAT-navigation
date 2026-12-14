import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { Container } from '../../components/ui/Container';

export function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#17231E]">
      <Header />
      <main className="flex-1 py-12 sm:py-16">
        <Container className="max-w-3xl">
          <p className="text-sm font-semibold text-[#39865F]">Privacy Information</p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-[#17231E]">
            Your Location &amp; Data Privacy
          </h1>

          <div className="mt-6 space-y-5 text-base text-[#43554D] leading-relaxed">
            <section>
              <h2 className="text-lg font-bold text-[#17231E]">Browser Location Permission</h2>
              <p className="mt-1.5 text-sm sm:text-base">
                You can browse campus maps, search facilities, and inspect entrance guidance
                without sharing your device location. When device positioning is used, browser GPS
                permissions are requested explicitly and may be revoked at any time in your browser
                settings.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-[#17231E]">Campus Photographs &amp; Metadata</h2>
              <p className="mt-1.5 text-sm sm:text-base">
                Campus building photographs published on UAT Navigate are reviewed before
                publication and stripped of embedded device EXIF metadata prior to storage.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-[#17231E]">Administrator Accounts</h2>
              <p className="mt-1.5 text-sm sm:text-base">
                Public visitors do not need accounts to use UAT Navigate. Authentication is used
                exclusively by authorized campus data administrators and reviewers.
              </p>
            </section>
          </div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}
