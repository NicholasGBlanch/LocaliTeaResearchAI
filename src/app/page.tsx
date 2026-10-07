import Link from "next/link";
import Image from "next/image";
import { InfoNote } from "@/components/site-shell";

const features = [
  { title: "Cafés", text: "" },
  { title: "Packing", text: "" },
  { title: "Customs and etiquette", text: "" },
];
// Introduce the app and link visitors to destination previews.
export default function Landing() {
  return (
    <main id="main" className="page landing-page">
      <section className="landing-intro">
        <h1>Get the tea on how to experience a place like a local</h1>
        <p>Cafés, packing list and local etiquette in one place.</p>
        <Link className="button" href="/home">
          Get started
        </Link>
      </section>
      <div className="hero-placeholder">
        <Image
          src="/lightskin-stare.png"
          alt="Close-up portrait of a man looking at the camera"
          fill
          sizes="180px"
          preload
          className="hero-image"
        />
      </div>
      <section className="feature-grid" aria-label="Features">
        {features.map((feature) => (
          <Link href="/home" className="feature-card" key={feature.title}>
            <h2>{feature.title}</h2>
            <p>{feature.text}</p>
          </Link>
        ))}
      </section>
      <InfoNote />
    </main>
  );
}
