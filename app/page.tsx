import ThemeToggle from "@/components/ThemeToggle";
import Reveal from "@/components/Reveal";
import { profile, projects, services, education, experiences } from "@/lib/content";

export default function Home() {
  return (
    <>
      <header className="nav">
        <a href="#top" className="brand">{profile.name}</a>
        <nav className="nav-right">
          <a className="pill" href="#projets">Projets</a>
          <a className="pill" href="#parcours">Parcours</a>
          <a className="pill" href="#contact">Contact</a>
          <ThemeToggle />
        </nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="glow" aria-hidden />
          <p className="eyebrow">{profile.role} · {profile.city}</p>
          <h1>{profile.tagline}</h1>
          <p className="lead">{profile.availability}</p>
          <a className="pill big" href={`mailto:${profile.email}`}>Discutons de votre projet</a>
        </section>

        <section id="projets" className="section">
          <Reveal>
            <h2 className="section-title">Projets</h2>
          </Reveal>
          <div className="cards">
            {projects.map((p) => {
              const Tag = p.href ? "a" : "div";
              return (
                <Reveal key={p.title}>
                  <Tag className="card" {...(p.href ? { href: p.href, target: "_blank", rel: "noreferrer" } : {})}>
                    <div className="card-visual" style={{ background: p.accent }}>
                      <span>{p.title}</span>
                    </div>
                    <div className="card-body">
                      <div className="card-head">
                        <h3>{p.title}</h3>
                        <span className="muted">{p.year}</span>
                      </div>
                      <p>{p.description}</p>
                      <p className="muted small">{p.role}</p>
                      <div className="tags">
                        {p.tags.map((t) => (
                          <span key={t} className="tag">{t}</span>
                        ))}
                      </div>
                    </div>
                  </Tag>
                </Reveal>
              );
            })}
          </div>
        </section>

        <section className="section about">
          <Reveal>
            <h2 className="big-text">{profile.about}</h2>
            <p className="lead">{profile.goal}</p>
          </Reveal>
        </section>

        <section className="section">
          <Reveal>
            <h2 className="section-title">Ce que je fais</h2>
          </Reveal>
          <div className="grid">
            {services.map((s) => (
              <Reveal key={s.title}>
                <div className="service">
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                  <div className="tags">
                    {s.tools.map((t) => (
                      <span key={t} className="tag">{t}</span>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section id="parcours" className="section">
          <Reveal>
            <h2 className="section-title">Parcours</h2>
          </Reveal>
          <div className="two">
            <Reveal>
              <h3 className="list-title">Expériences</h3>
              <ul className="list">
                {experiences.map((e) => (
                  <li key={e.title}>
                    <div><strong>{e.title}</strong><span className="muted">{e.place}</span></div>
                    <span className="muted">{e.period}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal>
              <h3 className="list-title">Formation</h3>
              <ul className="list">
                {education.map((e) => (
                  <li key={e.title}>
                    <div><strong>{e.title}</strong></div>
                    <span className="muted">{e.period}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>
      </main>

      <footer id="contact" className="footer">
        <Reveal>
          <h2 className="big-text">Prêt pour la suite ?</h2>
          <a className="mail" href={`mailto:${profile.email}`}>{profile.email}</a>
          <div className="links">
            {profile.links.map((l) => (
              <a key={l.href} className="pill" href={l.href} target="_blank" rel="noreferrer">{l.label}</a>
            ))}
          </div>
          <p className="muted small">© {new Date().getFullYear()} {profile.name} · {profile.city}</p>
        </Reveal>
      </footer>
    </>
  );
}
