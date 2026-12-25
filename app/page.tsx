import EnterShop from "@/components/EnterShop";
import ModeToggle from "@/components/ModeToggle";
import SoundToggle from "@/components/SoundToggle";
import WorldLayer from "@/components/WorldLayer";
import type { ShopId } from "@/lib/visit";
import { education, experiences, profile, projects, services } from "@/lib/content";

// Le contenu est toujours présent dans le HTML. En mode 3D il devient invisible à l'écran
// (mais lisible par les lecteurs d'écran et les moteurs) et la rue l'affiche sur ses enseignes ;
// en mode texte, c'est la page elle-même.

function Project({ id }: { id: ShopId }) {
  const p = projects.find((q) => q.title.toLowerCase().startsWith(id))!;
  return (
    <section id={id} className="chapter project" data-project={id}>
      <div className="content">
        <h2>{p.title}</h2>
        <p className="meta">{p.role} · {p.year}</p>
        <p>{p.description}</p>
        <p className="tags">{p.tags.join(" · ")}</p>
        <EnterShop id={id}>{`Entrer dans la boutique ${p.title}`}</EnterShop>
        {id === "sivat" && <EnterShop id="chat">Caresser le chat du quartier</EnterShop>}
        {id === "onbo" && <EnterShop id="arcade">Jouer à la borne d&apos;arcade</EnterShop>}
        {p.href && (
          <a className="link" href={p.href} target="_blank" rel="noreferrer">Visiter {p.title}</a>
        )}
      </div>
    </section>
  );
}

function Timeline({ title, items }: { title: string; items: { title: string; place: string; period: string }[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {items.map((e) => (
          <li key={e.title}>
            <strong>{e.title}</strong>
            <span>{[e.place, e.period].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <WorldLayer />

      <header className="nav">
        <a href="#hero" className="brand">{profile.name}</a>
        <nav aria-label="Navigation principale">
          <a href="#sivat">Projets</a>
          <a href="#parcours">Parcours</a>
          <a href="#contact">Contact</a>
          <SoundToggle />
          <ModeToggle />
        </nav>
      </header>

      <main>
        <section id="hero" className="chapter hero">
          <div className="hero-text">
            <h1><span className="hero-name">{profile.name}, {profile.role.toLowerCase().replace(" ia", " IA")}. </span>{profile.tagline}</h1>
            <p className="hint">Faites défiler pour descendre la rue</p>
          </div>
        </section>

        <Project id="sivat" />
        <Project id="onbo" />
        <Project id="rinku" />

        <section id="about" className="chapter">
          <div className="content">
            <h2>À propos</h2>
            <p>{profile.about}</p>
            <p>{profile.goal}</p>
          </div>
        </section>

        <section id="services" className="chapter">
          <div className="content">
            <h2>Ce que je fais</h2>
            <div className="columns">
              {services.map((s) => (
                <div key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                  <p className="tags">{s.tools.join(" · ")}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="parcours" className="chapter">
          <div className="content">
            <h2>Parcours</h2>
            <div className="columns">
              <Timeline title="Expériences" items={experiences} />
              <Timeline title="Formation" items={education} />
            </div>
            <EnterShop id="ruelle">Entrer dans la ruelle du parcours</EnterShop>
          </div>
        </section>

        <section id="contact" className="chapter contact">
          <div className="content">
            <h2>Prêt pour la suite ?</h2>
            <p>{profile.availability}</p>
          </div>
          <div className="contact-links">
            <a className="primary" href={`mailto:${profile.email}`}>{profile.email}</a>
            {profile.links.map((l) => (
              <a key={l.href} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>
            ))}
            <a className="credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Météo : Open-Meteo</a>
          </div>
        </section>
      </main>
    </>
  );
}
